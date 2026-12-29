/**
 * La page Machines du mur (croquis 197) : toute l'architecture, par VLAN ou par serveur, et ses corrections.
 *
 *   GET /homelab/machines          → le modèle (machines-modele.ts), les corrections et leur empreinte (`rev`)
 *   PUT /homelab/machines          { rev, corrections } : l'écran « Modifier » ; tout le jeu de corrections, d'un coup
 *   GET /homelab/machines/entites  ?element=&nom=&q= → les entités que l'on peut relier (celles que le rôle lit)
 *
 * Mêmes contrôles que l'écran Homelab (homelab.ts), en lecture comme en écriture : le rôle du mur, la clé en place,
 * sinon 403. Écrire demande en plus le propriétaire d'Igor, jamais verrouillé, en alarme ni en mode invité (comme
 * plan.ts). Cette porte n'agit sur rien : un bouton relié passe par la porte `/service` du mur, avec sa question.
 *
 * Deux fichiers privés du dossier de données, jamais dans ce dépôt : `mur_machines.json` (les corrections, qui
 * l'emportent toujours sur la découverte) et `mur_machines_vues.json` (la dernière vue de chaque élément, pour griser
 * ce qui a disparu). Écriture atomique, bornée, 0600. Le journal ne dit ni nom, ni adresse, ni entité.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express, { Router, type Request, type Response } from "express";
import { z } from "zod";
import { canRead, type Role } from "../roles.js";
import { etatCle, type LireEtat } from "../mur-types.js";
import type { HaGate } from "../router.js";
import type { HaAsk } from "../ha-ws.js";
import type { Reseau } from "./reseau.js";
import { PLATEFORMES_HOMELAB } from "./plateformes.js";
import { SANS_CORRECTION, SANS_VUE, TYPES_ELEMENT, construireModele, decouvrir, decrireEntite, mac, nomNu, noterVues, type Corrections, type EtatLu, type Modele, type Registres, type Sources, type Vues } from "./machines-modele.js";
import { aVoirDe } from "../homelab/avoir.js";
import { conteneursLus } from "../homelab/conteneurs.js";
import { creerNouveaux, sourceDe, type Nouveaux } from "../homelab/nouveaux.js";
import { schemaReseau } from "./schema-reseau.js";

export const FICHIER_CORRECTIONS = "mur_machines.json";
export const FICHIER_VUES = "mur_machines_vues.json";
export const LECTURES_MACHINES_PAR_MINUTE = 60;
export const ECRITURES_MACHINES_PAR_MINUTE = 10;
/** Un élément qui n'est ni revu ni corrigé s'oublie au bout de 30 jours. */
export const OUBLI_MS = 30 * 86_400_000;
const TAILLE_MAX = 256 * 1024, SOURCES_TTL_MS = 8_000, REGISTRES_TTL_MS = 60_000, VUES_TTL_MS = 5 * 60_000, DELAI_MS = 12_000, PROPOSITIONS = 60;

const nom = z.string().trim().min(1).max(40).regex(/^[^\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]*$/);
const idElement = z.string().regex(/^[hra]_[a-z0-9]{6,16}$/);
const idZone = z.string().regex(/^(?!__)[A-Za-z0-9_.-]{1,40}$/);
const entite = z.string().max(120).regex(/^[a-z_]+\.[a-z0-9_]+$/);
const bornee = (n: number) => (r: object): boolean => Object.keys(r).length <= n;
const schemaCorrections = z.strictObject({
  v: z.literal(1),
  vlans: z.array(z.strictObject({ id: z.string().regex(/^v_[a-z0-9]{6,16}$/), nom })).max(20),
  ajouts: z.array(z.strictObject({ id: z.string().regex(/^a_[a-z0-9]{6,16}$/), type: z.enum(TYPES_ELEMENT) })).max(100),
  zones: z.record(idZone, z.strictObject({ nom })).refine(bornee(80)),
  elements: z.record(idElement, z.strictObject({
    nom: nom.optional(), type: z.enum(TYPES_ELEMENT).optional(), zone: idZone.optional(), hote: idElement.nullable().optional(),
    retire: z.boolean().optional(), meme: idElement.optional(), entites: z.array(entite).max(12).optional(),
  })).refine(bornee(600)),
}).refine((c) => new Set(c.vlans.map((v) => v.id)).size === c.vlans.length && new Set(c.ajouts.map((a) => a.id)).size === c.ajouts.length)
  // Un élément ajouté a toujours un nom.
  .refine((c) => c.ajouts.every((a) => !!c.elements[a.id]?.nom));

export function validerCorrections(x: unknown): Corrections | undefined {
  const lu = schemaCorrections.safeParse(x);
  return lu.success ? (lu.data as Corrections) : undefined;
}
const schemaVues = z.object({
  elements: z.record(z.string().max(40), z.object({ nom: z.string().max(80), type: z.enum(TYPES_ELEMENT), zone: z.string().max(40).optional(), hote: z.string().max(40).optional(), adresse: z.string().max(45).optional(), mac: z.string().max(17).optional(), vu: z.number() })),
  zones: z.record(z.string().max(40), z.object({ nom: z.string().max(80), passerelle: z.string().max(45).optional(), distant: z.boolean().optional(), vu: z.number() })),
});

const empreinte = (t: string): string => createHash("sha256").update(t).digest("hex").slice(0, 16);
function ecrireAtomique(fichier: string, texte: string): void {
  const tmp = `${fichier}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, texte, { mode: 0o600 });
  fs.renameSync(tmp, fichier);
}

export interface MemoireCorrections {
  /** `abime` : le fichier existe mais ne se lit pas ; rien n'est alors écrit par-dessus. */
  lire: () => { corrections: Corrections; rev: string; abime?: true };
  ecrire: (c: Corrections) => string;
}
export function memoireCorrections(dataDir: string | undefined): MemoireCorrections {
  const fichier = dataDir ? path.join(dataDir, FICHIER_CORRECTIONS) : undefined;
  const vide = { corrections: SANS_CORRECTION, rev: "neuf" };
  let vu = "", garde: ReturnType<MemoireCorrections["lire"]> = vide;
  return {
    lire: () => {
      if (!fichier) return vide;
      try {
        const s = fs.statSync(fichier), cle = `${s.mtimeMs}:${s.size}:${s.ino}`;
        if (cle === vu) return garde;
        garde = { ...vide, rev: "abime", abime: true };
        if (s.size <= TAILLE_MAX) {
          const texte = fs.readFileSync(fichier, "utf8"), c = validerCorrections(JSON.parse(texte));
          if (c) garde = { corrections: c, rev: empreinte(texte) };
        }
        vu = cle;
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        vu = "";
        garde = code === "ENOENT" ? vide : { ...vide, rev: "abime", abime: true };
      }
      return garde;
    },
    ecrire: (c) => {
      if (!fichier) throw new Error("pas de dossier de données");
      const texte = JSON.stringify(c);
      if (Buffer.byteLength(texte) > TAILLE_MAX) throw new Error("trop grand");
      ecrireAtomique(fichier, texte);
      vu = "";
      return empreinte(texte);
    },
  };
}

export interface MachinesDeps {
  ha: Pick<HaGate, "call">;
  ask?: HaAsk;
  readState: LireEtat;
  etats: () => Promise<readonly { entity_id: string; state: string; attributes?: Record<string, unknown> }[]>;
  reseau?: () => Reseau;
  dataDir?: string;
  proprietaireDIgor?: (appareil: string) => boolean;
  invite?: () => boolean;
  alarme?: () => boolean;
  now?: () => number;
  log?: (l: string) => void;
}

const MACHINES = new Set<string>(PLATEFORMES_HOMELAB);

type AvecRole = Request & { role?: Role };
const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const texte = (x: unknown, n: number): string => (typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, n) : "");
const avantDelai = <T>(p: Promise<T>): Promise<T> => {
  let m: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<T>((_, non) => { m = setTimeout(() => non(new Error("trop long")), DELAI_MS); m.unref?.(); })]).finally(() => clearTimeout(m));
};

export async function lireRegistres(ask: HaAsk): Promise<Registres> {
  const [entites, appareils] = await ask([{ type: "config/entity_registry/list" }, { type: "config/device_registry/list" }]);
  if (!Array.isArray(entites) || !Array.isArray(appareils)) throw new Error("registres illisibles");
  const r: Registres = { appareils: [], entites: [], eteintes: [] };
  for (const a of appareils) {
    if (!objet(a) || typeof a.id !== "string") continue;
    const brut = texte(a.name, 120), choisi = texte(a.name_by_user, 120);
    if (!brut && !choisi) continue;
    const macs = (Array.isArray(a.connections) ? a.connections : []).filter((c): c is [string, string] => Array.isArray(c) && c[0] === "mac").map((c) => mac(c[1])).filter(Boolean);
    r.appareils.push({ id: a.id, nom: choisi || brut, nomBrut: brut, macs, ...(typeof a.via_device_id === "string" ? { via: a.via_device_id } : {}) });
  }
  for (const e of entites) {
    // Une commande de machine que l'intégration a laissée désactivée : la fenêtre du PC propose de l'activer.
    if (objet(e) && e.disabled_by === "integration" && typeof e.device_id === "string" && MACHINES.has(texte(e.platform, 40)) && typeof e.entity_id === "string" && /^(button|switch)\.[a-z0-9_]+$/.test(e.entity_id)) r.eteintes.push({ id: e.entity_id, appareil: e.device_id });
    if (!objet(e) || typeof e.entity_id !== "string" || !/^[a-z_]+\.[a-z0-9_]+$/.test(e.entity_id) || e.disabled_by || typeof e.device_id !== "string" || !e.device_id) continue;
    const nomE = texte(e.name, 80) || texte(e.original_name, 80), cle = texte(e.translation_key, 80);
    r.entites.push({ id: e.entity_id, plateforme: texte(e.platform, 40), appareil: e.device_id, discrete: !!(e.entity_category || e.hidden_by), ...(nomE ? { nom: nomE } : {}), ...(cle ? { cle } : {}) });
  }
  return r;
}

export interface Machines {
  modele: (role: Role) => Promise<{ s: Sources; c: ReturnType<MemoireCorrections["lire"]>; m: Modele }>;
  corrections: MemoireCorrections;
  /** Ce qui n'est pas encore enregistré : une seule mémoire pour le mur, le PC et le téléphone. */
  nouveaux: Nouveaux;
}

/** Les sources, la dernière vue et les corrections : une seule fabrique pour le mur et pour le PC (site/app-bureau-homelab.ts). */
export function creerMachines(d: Pick<MachinesDeps, "ha" | "ask" | "etats" | "reseau" | "dataDir" | "now" | "log">): Machines {
  const now = d.now ?? Date.now, log = d.log ?? (() => {}), corrections = memoireCorrections(d.dataDir);
  // Les sources, lues au plus toutes les 8 s (les registres : une fois par minute) ; une source muette ne bloque pas les autres.
  let registres: { at: number; valeur: Registres } | undefined;
  let lecture: { at: number; valeur: Promise<Sources> } | undefined;
  const sources = (): Promise<Sources> => {
    const t = now();
    if (lecture && t - lecture.at < SOURCES_TTL_MS && t >= lecture.at) return lecture.valeur;
    const valeur = (async (): Promise<Sources> => {
      const [carte, reg, etats] = await Promise.allSettled([
        avantDelai(d.ha.call("nives", "net_map", [], {}, true)),
        registres && t - registres.at < REGISTRES_TTL_MS ? Promise.resolve(registres.valeur) : d.ask ? avantDelai(lireRegistres(d.ask)) : Promise.reject(new Error("sans registres")),
        avantDelai(Promise.resolve().then(d.etats)),
      ]);
      if (reg.status === "fulfilled" && registres?.valeur !== reg.value) registres = { at: t, valeur: reg.value };
      const parId = new Map<string, EtatLu>();
      if (etats.status === "fulfilled") for (const e of etats.value) parId.set(e.entity_id, { state: e.state, ...(e.attributes ? { attributes: e.attributes } : {}) });
      return { carte: carte.status === "fulfilled" ? carte.value : undefined, registres: reg.status === "fulfilled" ? reg.value : undefined, etat: (id) => parId.get(id), etatsLus: etats.status === "fulfilled", reseau: d.reseau?.() ?? { vlans: [] } };
    })();
    lecture = { at: t, valeur };
    return valeur;
  };

  // La dernière vue : en mémoire, écrite au plus toutes les 5 minutes (ou dès qu'un élément nouveau apparaît).
  const fichierVues = d.dataDir ? path.join(d.dataDir, FICHIER_VUES) : undefined;
  let vues: Vues | undefined, ecriteA = -Infinity;
  const lireVues = (): Vues => {
    if (vues) return vues;
    vues = SANS_VUE;
    try { if (fichierVues && fs.statSync(fichierVues).size <= TAILLE_MAX) { const lu = schemaVues.safeParse(JSON.parse(fs.readFileSync(fichierVues, "utf8"))); if (lu.success) vues = lu.data as Vues; } } catch { /* absent ou abîmé : il se refait */ }
    return vues;
  };
  const garderVues = (v: Vues): void => {
    const avant = lireVues(), neuf = Object.keys(v.elements).some((k) => !Object.hasOwn(avant.elements, k)), t = now();
    vues = v;
    if (!fichierVues || (!neuf && t - ecriteA < VUES_TTL_MS && t >= ecriteA)) return;
    ecriteA = t;
    try { ecrireAtomique(fichierVues, JSON.stringify(v)); } catch { log("[mur] machines : la dernière vue n'a pas pu être écrite"); }
  };

  const modele = async (role: Role) => {
    const s = await sources(), c = corrections.lire(), decouverte = decouvrir(s, lireVues()), t = now();
    garderVues(noterVues(lireVues(), decouverte, c.corrections, t, OUBLI_MS));
    return { s, c, m: construireModele(decouverte, c.corrections, lireVues(), s, (id) => canRead(role, id), t) };
  };
  return { modele, corrections, nouveaux: creerNouveaux(d.dataDir, log) };
}

export function createMachinesRouter(d: MachinesDeps & { machines?: Machines }): Router {
  const router = Router(), now = d.now ?? Date.now, log = d.log ?? (() => {});

  const garde = (req: AvecRole, res: Response): { role: Role; appareil: string } | undefined => {
    res.setHeader("Cache-Control", "no-store");
    const role = req.role, appareil = typeof res.locals.murDevice === "string" ? (res.locals.murDevice as string) : "";
    if (!role || (role as { wall?: boolean }).wall !== true || !appareil || res.locals.murVerrouille === true || etatCle(d.readState) !== "on") {
      res.status(403).json({ error: "not allowed" });
      return undefined;
    }
    return { role, appareil };
  };
  const permis = (appareil: string): boolean => !!d.dataDir && d.alarme?.() !== true && d.invite?.() !== true && d.proprietaireDIgor?.(appareil) === true;
  const debit = (max: number) => {
    const vus = new Map<string, number[]>();
    return (appareil: string, res: Response): boolean => {
      const t = now(), l = (vus.get(appareil) ?? []).filter((a) => t - a < 60_000 && a <= t), trop = l.length >= max;
      if (trop) res.status(429).json({ error: "too many requests" }); else l.push(t);
      vus.set(appareil, l);
      return trop;
    };
  };
  const tropLire = debit(LECTURES_MACHINES_PAR_MINUTE), tropEcrire = debit(ECRITURES_MACHINES_PAR_MINUTE);

  const { modele, corrections, nouveaux } = d.machines ?? creerMachines(d);

  router.get("/homelab/machines", async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g || tropLire(g.appareil, res)) return;
    try {
      const { s, c, m } = await modele(g.role), lisible = (id: string): boolean => canRead(g.role, id), schema = schemaReseau(m, s, lisible);
      // Les mêmes « À voir » et le même neuf que la page Homelab du PC ; lus seulement, sans aucune commande.
      const neufs = nouveaux.lire(m, c.corrections, sourceDe({ s }));
      const aVoir = aVoirDe(m, { s, reach: { mayRead: lisible, mayCall: () => false } as Parameters<typeof aVoirDe>[1]["reach"] }, conteneursLus(s, m, c.corrections, lisible, now()), neufs);
      // Une entité que ce rôle ne lit pas n'est jamais dite, même reliée.
      const elements = Object.fromEntries(Object.entries(c.corrections.elements).map(([id, e]) => [id, e.entites ? { ...e, entites: e.entites.filter((x) => canRead(g.role, x)) } : e]));
      res.json({ ...m, aVoir, nouveaux: neufs, ...(schema ? { schema } : {}), rev: c.rev, modifiable: !c.abime && permis(g.appareil), corrections: { ...c.corrections, elements }, ...(c.abime ? { abime: true } : {}) });
    } catch {
      res.status(502).json({ error: "maison injoignable" });
    }
  });

  router.put("/homelab/machines", express.json({ limit: "128kb" }), (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    if (!permis(g.appareil)) { res.status(403).json({ error: "réservé au propriétaire d'Igor" }); return; }
    if (req.headers["x-igor-site"] !== "1" || !objet(req.body) || typeof req.body.rev !== "string") { res.status(400).json({ error: "bad request" }); return; }
    if (tropEcrire(g.appareil, res)) return;
    const neuf = validerCorrections(req.body.corrections);
    if (!neuf) { res.status(400).json({ error: "bad request" }); return; }
    const avant = corrections.lire();
    if (avant.abime) { res.status(409).json({ error: "le fichier des corrections est abîmé" }); return; }
    if (req.body.rev !== avant.rev) { res.status(409).json({ error: "les corrections ont changé" }); return; }
    for (const [id, e] of Object.entries(neuf.elements)) {
      if (!e.entites) continue;
      const cachees = (Object.hasOwn(avant.corrections.elements, id) ? avant.corrections.elements[id].entites ?? [] : []).filter((x) => !canRead(g.role, x));
      e.entites = [...new Set([...e.entites.filter((x) => canRead(g.role, x)), ...cachees])].slice(0, 12);
    }
    try {
      const rev = corrections.ecrire(neuf);
      log(`[mur] ${g.appareil}: machines enregistrées (${Object.keys(neuf.elements).length} corrections, ${neuf.ajouts.length} éléments et ${neuf.vlans.length} VLAN ajoutés)`);
      res.json({ ok: true, rev });
    } catch {
      res.status(500).json({ error: "écriture impossible" });
    }
  });

  router.get("/homelab/machines/entites", async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const q = nomNu(texte(req.query.q, 60)), id = texte(req.query.element, 40);
    if (tropLire(g.appareil, res)) return;
    try {
      const { s, m } = await modele(g.role);
      if (!s.etatsLus) { res.status(502).json({ error: "maison injoignable" }); return; }
      const element = m.elements.find((e) => e.id === id), liees = new Set((element?.entites ?? []).map((e) => e.id));
      // D'abord celles déjà reliées, puis celles de ses appareils de Home Assistant, puis celles qui portent son nom.
      const appareils = new Set((s.registres?.entites ?? []).filter((e) => liees.has(e.id)).map((e) => e.appareil));
      const siennes = new Set((s.registres?.entites ?? []).filter((e) => appareils.has(e.appareil)).map((e) => e.id));
      const mots = q.split(/\s+/).filter(Boolean), nu = nomNu(texte(req.query.nom, 60) || (element?.nom ?? ""));
      const trouvees: { rang: number; id: string; nom: string }[] = [];
      for (const e of await d.etats()) {
        if (!canRead(g.role, e.entity_id)) continue;
        const ami = texte(e.attributes?.friendly_name, 80) || e.entity_id, ou = `${ami.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()} ${e.entity_id}`;
        if (!mots.every((x) => ou.includes(x))) continue;
        const rang = liees.has(e.entity_id) ? 0 : siennes.has(e.entity_id) ? 1 : nu && ou.includes(nu) ? 2 : 3;
        // Sans recherche : seulement ce qui a un rapport avec l'élément.
        if (rang === 3 && !mots.length) continue;
        trouvees.push({ rang, id: e.entity_id, nom: ami });
      }
      trouvees.sort((a, b) => a.rang - b.rang || a.nom.localeCompare(b.nom, "fr"));
      res.json({ entites: trouvees.slice(0, PROPOSITIONS).map((x) => decrireEntite(x.id, x.nom)), autres: Math.max(0, trouvees.length - PROPOSITIONS) });
    } catch {
      res.status(502).json({ error: "maison injoignable" });
    }
  });

  return router;
}
