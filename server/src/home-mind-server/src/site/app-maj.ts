/**
 * Les mises à jour, pour l'application du téléphone administrateur (porte signée,
 * site/app-router.ts) :
 *
 *   GET  /maj                    l'écran entier (Igor, l'application, la maison)
 *   GET  /maj/igor/etat          le suivi d'une mise à jour d'Igor
 *   POST /maj/igor/preparer      ce qui serait installé, et un jeton à usage unique
 *   POST /maj/igor/lancer        dépose la demande pour le service de la machine
 *   GET  /maj/maison             les mises à jour de Home Assistant (update.*)
 *   POST /maj/maison/notes, /maj/maison/preparer, /maj/maison/installer
 *
 * Droit : rôle d'appareil `admin` ET appareil confirmé (`owner`), sinon 403 `not allowed`, journalisé.
 * Un seul autre chemin vers `update.install`, pour les conteneurs : la page Homelab (site/homelab/maj.ts). /service et les tours d'Igor le refusent.
 *
 * Ce fichier porte les routes et l'assemblage ; le travail est dans maj-igor.ts (la demande, l'état,
 * les jetons), maj-maison.ts (update.*), maj-veille.ts (les sources, les annonces) et maj-journal.ts.
 * Le branchement est fait par le socle :
 * - app-router.ts appelle `appMajRoutes(router, { ...options.maj, messages, tell, now, log, bodyOf })`,
 *   et /me dit `updates: true` à un administrateur confirmé dès que `options.maj` existe ;
 * - index.ts appelle `majDeps(contexte)` et passe le résultat en `maj`.
 *
 * Les journaux ne portent ni jeton, ni signature, ni texte venu d'Internet.
 */
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Request, Response, Router } from "express";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import { cleanText, type DeviceMessages } from "./device-messages.js";
import type { SiteContexte } from "./contexte.js";
import { createMajIgor, MAJ_VERSION, Quota, type IgorVue, type MajIgor } from "./maj-igor.js";
import { createMajMaison, UPDATE_ID, type MajMaison } from "./maj-maison.js";
import { createMajJournal, type MajJournal } from "./maj-journal.js";
import { annonceAdmins, apkSure, derniereApk, garde, infraDeMaster, veilleMaj, versionDeMaster, type ApkAnnonce } from "./maj-veille.js";

export { MAJ_CODES, MAJ_PHASES, MAJ_SERVICES, MAJ_VERSION } from "./maj-igor.js";
export type { IgorVue, Lance, MajCode, MajIgor, MajPhase, MajRetour, MajService, Pret, Refus } from "./maj-igor.js";
export type { Ligne, LanceMaison, MajGenre, MajMaison, PretMaison } from "./maj-maison.js";
export type { MajJournal } from "./maj-journal.js";
export type { ApkAnnonce } from "./maj-veille.js";

export interface MajDeps {
  igor?: MajIgor;
  maison?: MajMaison;
  application?: () => Promise<ApkAnnonce | null>;
  messages?: DeviceMessages;
  /** Signale le geste au propriétaire dans Home Assistant (le `tell` d'app-router.ts). */
  tell: (message: string) => void;
  journal?: MajJournal;
  /** Prévient les autres appareils administrateurs (tous sauf `sauf`, celui qui a fait le geste). */
  annonce?: (texte: string, sauf: string) => void;
  now?: () => number;
  log: (line: string) => void;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
  /** L'administration du site (site/admin-routes.ts) : qui demande, à la place d'un appareil signé ; undefined si elle a déjà refusé. */
  demandeur?: (req: Request, res: Response) => Pick<Device, "id" | "name"> | undefined;
}

/** Ce que `majDeps` prépare ; le reste (messages, tell, now, log, bodyOf) vient de la porte. */
export type MajOptions = Pick<MajDeps, "igor" | "maison" | "application" | "journal" | "annonce">;

const IGOR_ABSENT: IgorVue = { installee: null, disponible: null, verifiee_a: null, a_jour: false, service: "absent", etat: null, journal: [] };
const MAJ_DOSSIER = /^\/[A-Za-z0-9/_.-]{1,200}$/;
const APK_TOUTES_LES_MS = 6 * 3_600_000;
/**
 * La génération du service de mise à jour que cette version attend quand `IGOR_MAJ_GENERATION` n'est pas posée :
 * la même que `server/deploiement.json` (`{"infra": n}`). 2 depuis la 0.87.0 (le son de la maison : la machine du son et son
 * jeton posés par maj-tout.sh) ; un service plus ancien fait dire « intervention » à l'écran des mises à jour.
 */
export const GENERATION_ATTENDUE = 2;

/**
 * Les dépendances des mises à jour, tirées du site tel qu'il s'assemble (index.ts).
 * - Igor : seulement si `IGOR_MAJ_DIR` nomme un dossier qui existe (sinon l'écran dit « service absent ») ;
 *   `IGOR_MAJ_GENERATION` (`GENERATION_ATTENDUE` par défaut) est la génération du service que le site attend,
 *   `IGOR_IMAGE_VERSION` la version de l'image en service.
 * - La maison : toujours (la passerelle vers Home Assistant existe).
 * - Le journal et « déjà annoncé » : dans le dossier des données, s'il y en a un.
 * - La veille démarre ici quand le site a des appareils et un dossier partagé avec la machine.
 */
export function majDeps(site: SiteContexte): MajOptions | undefined {
  const log = site.log;
  const journal = createMajJournal({ ...(site.dataDir ? { file: join(site.dataDir, "maj-journal.jsonl") } : {}), log });
  const maison = createMajMaison({ ha: site.ha, ...(site.ask ? { ask: site.ask } : {}), log });
  const application = garde(() => derniereApk(), APK_TOUTES_LES_MS);

  const dossier = (site.env.IGOR_MAJ_DIR ?? "").trim();
  let igor: MajIgor | undefined;
  if (dossier) {
    let existe = false;
    try {
      existe = MAJ_DOSSIER.test(dossier) && !dossier.includes("..") && existsSync(dossier) && statSync(dossier).isDirectory();
    } catch { /* pas de dossier */ }
    const generation = Number((site.env.IGOR_MAJ_GENERATION ?? String(GENERATION_ATTENDUE)).trim());
    const installee = (site.env.IGOR_IMAGE_VERSION ?? "").trim();
    if (!existe) log("[maj] IGOR_MAJ_DIR ne nomme pas un dossier : la mise à jour d'Igor depuis l'application est fermée");
    else {
      igor = createMajIgor({
        dossier,
        ...(MAJ_VERSION.test(installee) ? { installee } : {}),
        generation: Number.isInteger(generation) && generation >= 1 && generation <= 9999 ? generation : GENERATION_ATTENDUE,
        versionDeMaster: () => versionDeMaster(),
        infraDeMaster: () => infraDeMaster(),
        quiALance: (id) => journal.parDe(id),
      });
      log(`[maj] la mise à jour d'Igor depuis l'application est ouverte (version en service : ${MAJ_VERSION.test(installee) ? installee : "inconnue"})`);
    }
  }

  const messages = site.messages;
  if (messages) {
    // Sans dossier partagé, la veille annonce quand même l'application et la maison.
    const absent = { ok: false as const, status: 503, error: "service absent" };
    const igorVeille: MajIgor = igor ?? { lire: async () => IGOR_ABSENT, preparer: async () => absent, lancer: async () => absent };
    veilleMaj({ maison, igor: igorVeille, application, messages, roles: site.roles, ...(site.dataDir ? { file: join(site.dataDir, "maj-vues.json") } : {}), log }).demarre();
  }
  return {
    ...(igor ? { igor } : {}), maison, application, journal,
    annonce: (texte, sauf) => { annonceAdmins(messages, site.roles, texte, sauf); },
  };
}

const CORPS_MAX = 12 * 1024;
const MINUTE = 60_000;

/** Les routes des mises à jour sur la porte des applications. */
export function appMajRoutes(router: Router, deps: MajDeps): void {
  const now = deps.now ?? (() => Date.now());
  const { log } = deps;
  const lectures = new Quota(30, MINUTE);
  const suivis = new Quota(60, MINUTE);
  const lecturesMaison = new Quota(30, MINUTE);
  const notes = new Quota(20, MINUTE);

  const non = (res: Response, status: number, error: string) => { res.status(status).json({ ok: false, error }); };
  type Signe = Request & { device?: Device; role?: Role };
  const qui = (req: Request) => `${(req as Signe).device?.id ?? "?"} (${(req as Signe).role?.name ?? "?"})`;

  /** L'appareil qui demande, quand son rôle est administrateur ET qu'il est confirmé ; sinon 403, journalisé. */
  const admin = (req: Request, res: Response): Pick<Device, "id" | "name"> | undefined => {
    if (deps.demandeur) return deps.demandeur(req, res);
    const s = req as Signe;
    if (s.role?.device && s.role.admin === true && s.device && s.device.state === "active" && typeof s.device.owner === "string" && s.device.owner) return s.device;
    log(`[maj] ${qui(req)}: REFUSÉ, les mises à jour sont pour un appareil administrateur confirmé`);
    non(res, 403, "not allowed");
    return undefined;
  };
  /** Le corps : 12 Ko au plus, un objet, `v` absent ou 1, et rien d'autre que les champs attendus. */
  const corps = (req: Request, res: Response, champs: readonly string[]): Record<string, unknown> | undefined => {
    const brut: unknown = req.body;
    const body = Buffer.isBuffer(brut) && brut.length > CORPS_MAX ? undefined : deps.bodyOf(req);
    if (!body || (body.v !== undefined && body.v !== 1) || Object.keys(body).some((k) => k !== "v" && !champs.includes(k))) {
      non(res, 400, "requête refusée");
      return undefined;
    }
    return body;
  };
  const quota = (q: Quota, d: Pick<Device, "id">, res: Response): boolean => {
    if (q.prend(d.id, now())) return true;
    non(res, 429, "too soon");
    return false;
  };
  const nomDe = (d: Pick<Device, "name">) => cleanText(d.name, 80, false) || "un appareil";

  const blocIgor = async (): Promise<IgorVue> => {
    if (!deps.igor) return IGOR_ABSENT;
    try {
      return await deps.igor.lire();
    } catch {
      return IGOR_ABSENT;
    }
  };

  router.get("/maj", async (req: Request, res: Response) => {
    const d = admin(req, res);
    if (!d || !quota(lectures, d, res)) return;
    const [igor, application, maison] = await Promise.all([
      blocIgor(),
      deps.application ? deps.application().then(apkSure).catch(() => null) : Promise.resolve(null),
      deps.maison
        ? deps.maison.liste().then((l) => ({ joignable: true, disponibles: l.filter((x) => !x.en_cours).length, en_cours: l.filter((x) => x.en_cours).length })).catch(() => ({ joignable: false, disponibles: 0, en_cours: 0 }))
        : Promise.resolve({ joignable: false, disponibles: 0, en_cours: 0 }),
    ]);
    res.json({ ok: true, at: now(), igor, application, maison });
  });

  router.get("/maj/igor/etat", async (req: Request, res: Response) => {
    const d = admin(req, res);
    if (!d || !quota(suivis, d, res)) return;
    res.json({ ok: true, at: now(), igor: await blocIgor() });
  });

  router.post("/maj/igor/preparer", async (req: Request, res: Response) => {
    const d = admin(req, res);
    if (!d || !corps(req, res, [])) return;
    if (!deps.igor) return non(res, 503, "service absent");
    let r: Awaited<ReturnType<MajIgor["preparer"]>>;
    try {
      r = await deps.igor.preparer(d.id);
    } catch {
      return non(res, 503, "service absent");
    }
    if (!r.ok) {
      log(`[maj] ${qui(req)}: préparation de la mise à jour d'Igor refusée (${r.error})`);
      return non(res, r.status, r.error);
    }
    log(`[maj] ${qui(req)}: mise à jour d'Igor préparée (${r.de} → ${r.vers})`);
    res.json({ ok: true, jeton: r.jeton, de: r.de, vers: r.vers, expire_dans_s: r.expire_dans_s });
  });

  router.post("/maj/igor/lancer", async (req: Request, res: Response) => {
    const d = admin(req, res);
    if (!d) return;
    const body = corps(req, res, ["jeton"]);
    if (!body) return;
    if (typeof body.jeton !== "string") return non(res, 400, "requête refusée");
    if (!deps.igor) return non(res, 503, "service absent");
    const par = nomDe(d);
    let r: Awaited<ReturnType<MajIgor["lancer"]>>;
    try {
      r = await deps.igor.lancer(d.id, body.jeton, par);
    } catch {
      return non(res, 503, "service absent");
    }
    if (!r.ok) {
      log(`[maj] ${qui(req)}: lancement de la mise à jour d'Igor REFUSÉ (${r.error})`);
      return non(res, r.status, r.error);
    }
    log(`[maj] ${qui(req)}: mise à jour d'Igor LANCÉE (${r.de ?? "?"} → ${r.vers}, demande ${r.id})`);
    const texte = `Mise à jour d'Igor lancée (${r.de ?? "?"} → ${r.vers}) depuis ${par}`;
    try {
      deps.journal?.note({ at: now(), quoi: "igor", par, id: r.id, ...(r.de ? { de: r.de } : {}), vers: r.vers });
      deps.tell(`${texte}.`);
      deps.annonce?.(`${texte}.`, d.id);
    } catch {
      log("[maj] le lancement n'a pas pu être noté ou annoncé");
    }
    res.status(202).json({ ok: true, id: r.id, vers: r.vers });
  });

  router.get("/maj/maison", async (req: Request, res: Response) => {
    const d = admin(req, res);
    if (!d || !quota(lecturesMaison, d, res)) return;
    if (!deps.maison) return non(res, 503, "non réglé");
    try {
      const vue = await deps.maison.vue();
      res.json({ ok: true, at: now(), a_jour: vue.a_jour, mises_a_jour: vue.lignes });
    } catch {
      non(res, 502, "maison injoignable");
    }
  });

  router.post("/maj/maison/notes", async (req: Request, res: Response) => {
    const d = admin(req, res);
    if (!d) return;
    const body = corps(req, res, ["id"]);
    if (!body) return;
    if (typeof body.id !== "string" || !UPDATE_ID.test(body.id)) return non(res, 400, "requête refusée");
    if (!quota(notes, d, res)) return;
    if (!deps.maison) return non(res, 503, "non réglé");
    try {
      const texte = await deps.maison.notes(body.id);
      if (texte === undefined) return non(res, 404, "inconnue");
      res.json({ ok: true, notes: texte });
    } catch {
      non(res, 502, "maison injoignable");
    }
  });

  router.post("/maj/maison/preparer", async (req: Request, res: Response) => {
    const d = admin(req, res);
    if (!d) return;
    const body = corps(req, res, ["ids"]);
    if (!body) return;
    if (!Array.isArray(body.ids)) return non(res, 400, "requête refusée");
    if (!deps.maison) return non(res, 503, "non réglé");
    let r: Awaited<ReturnType<MajMaison["preparer"]>>;
    try {
      r = await deps.maison.preparer(d.id, body.ids as string[]);
    } catch {
      return non(res, 502, "maison injoignable");
    }
    if (!r.ok) {
      log(`[maj] ${qui(req)}: préparation des mises à jour de la maison refusée (${r.error})`);
      return non(res, r.status, r.error);
    }
    log(`[maj] ${qui(req)}: ${r.lignes.length} mise(s) à jour de la maison préparée(s)`);
    res.json({ ok: true, jeton: r.jeton, expire_dans_s: r.expire_dans_s, lignes: r.lignes, refusees: r.refusees });
  });

  router.post("/maj/maison/installer", async (req: Request, res: Response) => {
    const d = admin(req, res);
    if (!d) return;
    const body = corps(req, res, ["jeton", "sauvegarde"]);
    if (!body) return;
    if (typeof body.jeton !== "string" || typeof body.sauvegarde !== "boolean") return non(res, 400, "requête refusée");
    if (!deps.maison) return non(res, 503, "non réglé");
    const par = nomDe(d);
    let r: Awaited<ReturnType<MajMaison["installer"]>>;
    try {
      r = await deps.maison.installer(d.id, body.jeton, body.sauvegarde);
    } catch {
      return non(res, 502, "maison injoignable");
    }
    if (!r.ok) {
      log(`[maj] ${qui(req)}: installation des mises à jour de la maison REFUSÉE (${r.error})`);
      return non(res, r.status, r.error);
    }
    log(`[maj] ${qui(req)}: update.install LANCÉ sur ${r.lancees.join(",") || "(rien)"}${r.refusees.length ? `, refusé sur ${r.refusees.map((x) => x.id).join(",")}` : ""}`);
    if (r.lancees.length) {
      const texte = `${r.lancees.length} mise${r.lancees.length > 1 ? "s" : ""} à jour de Home Assistant lancée${r.lancees.length > 1 ? "s" : ""} depuis ${par}`;
      try {
        deps.journal?.note({ at: now(), quoi: "maison", par, ids: r.lancees });
        deps.tell(`${texte} : ${r.lancees.join(", ")}.`);
        deps.annonce?.(`${texte}.`, d.id);
      } catch {
        log("[maj] l'installation n'a pas pu être notée ou annoncée");
      }
    }
    res.status(202).json({ ok: true, lancees: r.lancees, refusees: r.refusees });
  });
}
