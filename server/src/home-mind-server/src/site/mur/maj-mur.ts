/**
 * Les mises à jour au mur (croquis 136, planche 4). Monté dans `api` de mur-router.ts (donc atteint même verrouillé) ;
 * chaque route vérifie elle-même le rôle `wall` ET la clé « on » (comme les notifications) : sinon 403, rien n'est lu
 * ni lancé.
 *
 *   GET  /toile/maj             → { lignes: [{ id, genre, nom, de, a, etat, progression? }], total, tout? }
 *        genre : "ha" (Home Assistant : cœur, système, superviseur, intégrations, appareils), "module" (les add-ons),
 *        "igor", "conteneur" (Portainer). etat : "dispo" | "en_cours" | "fait" | "erreur". `total` : celles à faire
 *        ou en cours. `tout` : { phase } tant que « Tout mettre à jour » travaille.
 *   POST /toile/maj/installer {id}  → { ok, id, etat } : UNE ligne, listée au moment du geste (jamais un identifiant
 *        pris tel quel : site/maj-maison.ts, maj-igor.ts et maj-conteneurs.ts le revérifient).
 *   POST /toile/maj/tout        → { ok, demarre } : dans l'ordre, les modules, les conteneurs, puis le cœur de Home
 *        Assistant (avec sauvegarde quand il en a une), puis Igor en dernier. Une seule fois à la fois.
 *
 * Les installations sont celles de l'application du téléphone (mêmes jetons à usage unique, mêmes quotas, même route
 * unique vers `update.install`). Le journal ne dit ni jeton ni clé.
 * `annoncer` : la notification du mur « N mises à jour » (`ouvre: "maj"`), remplacée quand la liste change, jamais
 * répétée à l'identique.
 */
import express, { Router, type Request, type Response } from "express";
import { z } from "zod";
import type { Role } from "../roles.js";
import type { Device } from "../devices.js";
import { etatCle, type LireEtat } from "../mur-types.js";
import { Quota, type MajIgor } from "../maj-igor.js";
import { UPDATE_ID, type Ligne as LigneMaison, type MajGenre, type MajMaison } from "../maj-maison.js";
import { ID_CONTENEUR, type EtatLigne, type MajConteneurs } from "../maj-conteneurs.js";
import type { JournalNotifications } from "./notifications.js";

export type GenreMur = "ha" | "module" | "igor" | "conteneur";
export interface LigneMur { id: string; genre: GenreMur; nom: string; de: string; a: string; etat: EtatLigne; progression?: number }
interface Interne extends LigneMur { sous?: MajGenre }

export const MAJ_PAR_MINUTE = 120;
const SUIVI_MS = 10 * 60_000;
const ECHEC_APRES_MS = 3 * 60_000;
const ATTENTE_MODULES_MS = 30 * 60_000;
const ATTENTE_COEUR_MS = 45 * 60_000;
const SONDE_MS = 5_000;
const ANNONCE_MS = 10 * 60_000;
const SANS_REDEMARRAGE: readonly MajGenre[] = ["module", "integration", "appareil", "autre"];
const LOURDS: readonly MajGenre[] = ["superviseur", "systeme", "coeur"];
const RANG: Record<string, number> = { module: 0, conteneur: 1, ha: 2, igor: 3 };
const RANG_HA: Record<MajGenre, number> = { integration: 0, appareil: 0, autre: 0, module: 0, superviseur: 1, systeme: 2, coeur: 3 };
const ID_IGOR = "igor";

type AvecRole = Request & { role?: Role };
const estMur = (role: Role | undefined): role is Role => !!role && (role as { wall?: boolean }).wall === true;
const UN = z.strictObject({ id: z.string().max(200) });

export interface MajMurDeps {
  maison?: MajMaison;
  igor?: MajIgor;
  conteneurs?: MajConteneurs;
  devices: { list(): Device[] };
  roles: readonly Role[];
  readState: LireEtat;
  /** Le journal des notifications du mur (celui du routeur des notifications). */
  journal?: JournalNotifications;
  now?: () => number;
  /** L'attente entre deux sondages (les essais la suppriment). */
  pause?: (ms: number) => Promise<void>;
  log?: (ligne: string) => void;
}

export interface MajMur {
  router: Router;
  /** La notification « N mises à jour » : à rappeler de temps en temps ; sans effet clé retirée. */
  annoncer(): Promise<void>;
  /** « Tout mettre à jour » (le routeur l'appelle ; les essais aussi) ; rend quand tout est fini. */
  tout(appareil: string): Promise<{ ok: boolean; demarre: boolean }>;
  arreter(): void;
}

export function createMajMur(d: MajMurDeps): MajMur {
  const now = d.now ?? Date.now;
  const log = d.log ?? (() => {});
  const pause = d.pause ?? ((ms: number) => new Promise<void>((r) => { setTimeout(r, ms).unref?.(); }));
  const quota = new Quota(MAJ_PAR_MINUTE, 60_000);
  let phaseTout: string | undefined;
  let arrete = false;
  // Ce que CE site a lancé : pour dire « fait » une fois la ligne partie, « erreur » si elle ne bouge pas.
  const lances = new Map<string, { at: number; nom: string; de: string; a: string; genre: GenreMur; sous?: MajGenre; fini?: "fait" | "erreur" }>();

  /** Les lignes de l'écran : Home Assistant et ses modules, les conteneurs, Igor ; rien ne casse si une source se tait. */
  async function lignes(): Promise<Interne[]> {
    const out: Interne[] = [];
    if (d.maison) {
      try {
        for (const l of (await d.maison.vue()).lignes) {
          if (l.ignoree || (!l.installable && !l.en_cours)) continue;
          out.push(deHa(l));
        }
      } catch { /* Home Assistant injoignable : pas de lignes de la maison */ }
    }
    if (d.conteneurs) {
      try {
        for (const l of await d.conteneurs.liste()) out.push({ id: l.id, genre: "conteneur", nom: l.nom, de: l.de, a: l.a, etat: l.etat });
      } catch { /* Portainer muet */ }
    }
    if (d.igor) {
      try {
        const v = await d.igor.lire();
        const e = v.etat;
        const enCours = !!e && ["demandee", "telechargement", "redemarrage", "verification", "retour"].includes(e.phase);
        if (enCours && e) out.push({ id: ID_IGOR, genre: "igor", nom: "Igor", de: e.de, a: e.vers, etat: "en_cours" });
        else if (v.installee && v.disponible && !v.a_jour && v.service === "pret") out.push({ id: ID_IGOR, genre: "igor", nom: "Igor", de: v.installee, a: v.disponible, etat: "dispo" });
        else if (e && now() - e.depuis < SUIVI_MS && (e.phase === "fait" || e.phase === "echec" || e.phase === "panne")) {
          out.push({ id: ID_IGOR, genre: "igor", nom: "Igor", de: e.de, a: e.vers, etat: e.phase === "fait" ? "fait" : "erreur" });
        }
      } catch { /* le service d'Igor se tait */ }
    }
    // Ce que nous avons lancé : parti de la liste = fait ; toujours là sans bouger après 3 min = erreur.
    const t = now();
    for (const [id, s] of lances) {
      if (t - s.at >= SUIVI_MS && s.fini) { lances.delete(id); continue; }
      const present = out.find((l) => l.id === id);
      if (present) {
        if (present.etat === "en_cours") continue;
        if (!s.fini && t - s.at >= ECHEC_APRES_MS) s.fini = "erreur";
        if (s.fini === "erreur") present.etat = "erreur";
        else if (!s.fini && present.etat === "dispo") present.etat = "en_cours";
      } else {
        if (!s.fini) s.fini = "fait";
        if (s.fini === "fait") out.push({ id, genre: s.genre, nom: s.nom, de: s.de, a: s.a, etat: "fait", ...(s.sous ? { sous: s.sous } : {}) });
      }
    }
    out.sort((x, y) => (RANG[x.genre] - RANG[y.genre]) || (x.genre === "ha" ? RANG_HA[x.sous ?? "autre"] - RANG_HA[y.sous ?? "autre"] : 0) || x.nom.localeCompare(y.nom, "fr"));
    return out;
  }

  function deHa(l: LigneMaison): Interne {
    return {
      id: l.id, genre: l.genre === "module" ? "module" : "ha", sous: l.genre, nom: l.nom, de: l.installee ?? "", a: l.nouvelle ?? "",
      etat: l.en_cours ? "en_cours" : "dispo", ...(l.en_cours && l.progression !== null ? { progression: l.progression } : {}),
    };
  }
  const publique = ({ sous: _s, ...l }: Interne): LigneMur => l;
  const afaire = (ls: readonly Interne[]) => ls.filter((l) => l.etat === "dispo" || l.etat === "en_cours");

  const noter = (l: Interne | undefined, id: string): void => {
    lances.set(id, { at: now(), nom: l?.nom ?? id, de: l?.de ?? "", a: l?.a ?? "", genre: l?.genre ?? "ha", ...(l?.sous ? { sous: l.sous } : {}) });
  };

  /** Lance l'installation de lignes `update.*` (confirmation en deux temps du site, avec sauvegarde quand il en a une). */
  async function lancerHa(appareil: string, ids: string[], ls: readonly Interne[]): Promise<{ ok: true; lancees: string[] } | { ok: false; status: number; error: string }> {
    if (!d.maison) return { ok: false, status: 503, error: "service absent" };
    const pret = await d.maison.preparer(appareil, ids);
    if (!pret.ok) return pret;
    const lance = await d.maison.installer(appareil, pret.jeton, true);
    if (!lance.ok) return lance;
    for (const id of lance.lancees) noter(ls.find((l) => l.id === id), id);
    return lance.lancees.length ? { ok: true, lancees: lance.lancees } : { ok: false, status: 409, error: lance.refusees[0]?.raison ?? "rien à installer" };
  }

  async function lancerIgor(appareil: string, ls: readonly Interne[]): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
    if (!d.igor) return { ok: false, status: 503, error: "service absent" };
    const pret = await d.igor.preparer(appareil);
    if (!pret.ok) return pret;
    const lance = await d.igor.lancer(appareil, pret.jeton, "mur");
    if (!lance.ok) return lance;
    noter(ls.find((l) => l.id === ID_IGOR), ID_IGOR);
    return { ok: true };
  }

  /** Attend que ces lignes `update.*` ne soient plus en cours ; Home Assistant qui redémarre n'arrête pas l'attente. */
  async function attendre(ids: readonly string[], maxMs: number): Promise<void> {
    const debut = now();
    await pause(SONDE_MS * 2);
    while (!arrete && now() - debut < maxMs) {
      let fini = false;
      try {
        const v = await d.maison!.vue();
        fini = !v.lignes.some((l) => ids.includes(l.id) && l.en_cours);
      } catch { /* la maison redémarre : on attend encore */ }
      if (fini) return;
      await pause(SONDE_MS);
    }
  }

  let toutEnCours = false;
  async function tout(appareil: string): Promise<{ ok: boolean; demarre: boolean }> {
    if (toutEnCours) return { ok: false, demarre: false };
    toutEnCours = true;
    log(`[maj] mur ${appareil}: « tout mettre à jour » demandé`);
    try {
      const ls = await lignes();
      // 1. Les modules (et les intégrations), qui ne redémarrent pas la maison.
      const modules = ls.filter((l) => l.genre !== "igor" && l.genre !== "conteneur" && l.etat === "dispo" && l.sous !== undefined && SANS_REDEMARRAGE.includes(l.sous)).map((l) => l.id);
      if (modules.length) {
        phaseTout = "modules";
        const r = await lancerHa(appareil, modules, ls);
        if (r.ok) await attendre(r.lancees, ATTENTE_MODULES_MS);
        else log(`[maj] mur ${appareil}: modules refusés (${r.error})`);
      }
      // 2. Les conteneurs, un par un (Portainer rend quand la recréation est finie).
      if (d.conteneurs) {
        phaseTout = "conteneurs";
        for (const l of ls.filter((x) => x.genre === "conteneur" && x.etat === "dispo")) {
          if (arrete) break;
          noter(l, l.id);
          const r = await d.conteneurs.installer(l.id);
          const s = lances.get(l.id);
          if (s) s.fini = r.ok ? "fait" : "erreur";
        }
      }
      // 3. Le cœur de Home Assistant (superviseur, système, cœur : sauvegarde, redémarrage), après tout le reste.
      const lourds = (await lignes()).filter((l) => l.genre === "ha" && l.etat === "dispo" && l.sous !== undefined && LOURDS.includes(l.sous));
      if (lourds.length && !arrete) {
        phaseTout = "coeur";
        const r = await lancerHa(appareil, lourds.map((l) => l.id), lourds);
        if (r.ok) await attendre(r.lancees, ATTENTE_COEUR_MS);
        else log(`[maj] mur ${appareil}: cœur de Home Assistant refusé (${r.error})`);
      }
      // 4. Igor en dernier : sa mise à jour redémarre ce site.
      if (d.igor && !arrete) {
        phaseTout = "igor";
        const r = await lancerIgor(appareil, await lignes());
        if (!r.ok && r.error !== "à jour") log(`[maj] mur ${appareil}: Igor refusé (${r.error})`);
      }
      return { ok: true, demarre: true };
    } catch {
      log(`[maj] mur ${appareil}: « tout mettre à jour » interrompu`);
      return { ok: false, demarre: true };
    } finally {
      phaseTout = undefined;
      toutEnCours = false;
    }
  }

  // ----- les routes -----
  const router = Router();
  router.use("/toile/maj", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  /** Rôle `wall` ET clé « on » (mur-router.ts `murVerrouille` : la clé exactement « on »), sinon 403 : rien n'est lu ni lancé. */
  const garde = (req: AvecRole, res: Response): { appareil: string } | undefined => {
    const appareil = typeof res.locals.murDevice === "string" ? (res.locals.murDevice as string) : "";
    if (!estMur(req.role) || !appareil || res.locals.murVerrouille === true || etatCle(d.readState) !== "on") {
      res.status(403).json({ error: "not allowed" });
      return undefined;
    }
    return { appareil };
  };
  const limite = (appareil: string, res: Response): boolean => {
    if (!quota.prend(appareil, now())) {
      res.status(429).json({ error: "too many requests" });
      return false;
    }
    return true;
  };

  router.get("/toile/maj", async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g || !limite(g.appareil, res)) return;
    const ls = await lignes();
    res.json({ lignes: ls.map(publique), total: afaire(ls).length, ...(phaseTout ? { tout: { phase: phaseTout } } : {}) });
  });

  router.post("/toile/maj/installer", express.json({ limit: "1kb" }), async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const v = UN.safeParse(req.body);
    const id = v.success ? v.data.id : "";
    if (req.headers["x-igor-site"] !== "1" || !v.success || !(UPDATE_ID.test(id) || id === ID_IGOR || ID_CONTENEUR.test(id))) {
      res.status(400).json({ ok: false, error: "bad request" });
      return;
    }
    if (!limite(g.appareil, res)) return;
    const ls = await lignes();
    const ligne = ls.find((l) => l.id === id);
    if (!ligne || ligne.etat !== "dispo") {
      res.status(409).json({ ok: false, error: ligne?.etat === "en_cours" ? "en cours" : "à jour" });
      return;
    }
    let r: { ok: true } | { ok: false; status: number; error: string };
    if (ligne.genre === "igor") r = await lancerIgor(g.appareil, ls);
    else if (ligne.genre === "conteneur") {
      if (!d.conteneurs) r = { ok: false, status: 503, error: "service absent" };
      else {
        noter(ligne, id);
        // Long (tirage de l'image) : la réponse part tout de suite, le suivi dit la suite.
        void d.conteneurs.installer(id).then((x) => { const s = lances.get(id); if (s) s.fini = x.ok ? "fait" : "erreur"; });
        r = { ok: true };
      }
    } else r = await lancerHa(g.appareil, [id], ls);
    if (!r.ok) {
      log(`[maj] mur ${g.appareil}: ${id} refusé (${r.error})`);
      res.status(r.status).json({ ok: false, error: r.error });
      return;
    }
    log(`[maj] mur ${g.appareil}: ${id} lancé`);
    res.json({ ok: true, id, etat: "en_cours" });
  });

  router.post("/toile/maj/tout", express.json({ limit: "1kb" }), async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    if (req.headers["x-igor-site"] !== "1") { res.status(400).json({ ok: false, error: "bad request" }); return; }
    if (!limite(g.appareil, res)) return;
    if (toutEnCours) { res.status(409).json({ ok: false, error: "en cours" }); return; }
    // Le travail se poursuit sans la requête : une mise à jour dure bien plus qu'un appel.
    void tout(g.appareil);
    res.json({ ok: true, demarre: true });
  });

  // ----- la notification du mur -----
  let derniere = "";
  async function annoncer(): Promise<void> {
    if (!d.journal || etatCle(d.readState) !== "on") return;
    const murs = d.devices.list().filter((x) => x.state === "active" && d.roles.some((r) => r.name === x.role && estMur(r)));
    if (!murs.length) return;
    const faire = afaire(await lignes());
    const signature = faire.map((l) => `${l.id}@${l.a}`).sort().join("|");
    if (signature === derniere) return;
    derniere = signature;
    d.journal.oterOuvre("maj");
    if (!faire.length) return;
    d.journal.ajouter({
      titre: "Mises à jour",
      texte: `${faire.length} mise${faire.length > 1 ? "s" : ""} à jour`,
      ouvre: "maj", source: "igor",
      proprietaires: murs.map((m) => m.owner).filter((o): o is string => typeof o === "string" && !!o),
      appareils: murs.map((m) => m.id),
    });
    log(`[maj] notification du mur : ${faire.length}`);
  }

  return { router, annoncer, tout, arreter: () => { arrete = true; } };
}

export const ANNONCE_TOUTES_LES_MS = ANNONCE_MS;
