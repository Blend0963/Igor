/**
 * Les routes des notes (conception « notes » du 10 décembre 2026), sur les deux portes du site :
 * `/site/api/notes` (le navigateur, derrière le portier) et `/site/app/notes` (appareils signés).
 *
 * Qui : une personne du portail (jamais un rôle d'appareil) dont le rôle a `talk` ou la page « notes »,
 * ou le propriétaire d'Igor ; un appareil dont un propriétaire a répondu et dont le rôle a `admin` ou
 * `talk` (la personne est ce propriétaire). Chacun voit ses notes et les listes communes ; la note d'un
 * autre répond 404 comme une inconnue. Le journal dit qui a fait quoi, jamais un titre ni un texte.
 *
 *   GET    /notes[?depuis=ms]            { notes, maintenant }   (avec depuis : corbeille comprise)
 *   POST   /notes                        { id?, corps, sorte?, etiquettes?, epinglee?, commune?, igor?, local? } → { note, deja }
 *   GET    /notes/:id                    { note }
 *   PUT    /notes/:id                    { corps, base } → { note, fusion: aucune|fusionnee|copie, copie? }
 *   POST   /notes/:id/ops                { ops: [{op, texte?, quantite?}] } → { note, ajoutes, deja, inconnus, refuses }
 *   POST   /notes/:id/dicter             { phrase } → idem (la phrase coupée en éléments, liste seulement)
 *   PATCH  /notes/:id                    { etiquettes?, epinglee?, igor?, local?, commune? } → { note }
 *   DELETE /notes/:id                    { ok }       (corbeille, 30 jours)
 *   POST   /notes/:id/restaurer          { note }
 *   GET    /notes/:id/versions           { versions: [{version, modifiee, par}] }
 *   POST   /notes/:id/revenir            { version } → { note }
 */
import { json, type Request, type Response, type Router } from "express";
import { z } from "zod";
import { corpsDe, ID_ADRESSE, type Demandeur, type PorteCoeur } from "../site/coeur-acces.js";
import type { Device } from "../site/devices.js";
import type { Identity, Role } from "../site/roles.js";
import { appareilPersonnel } from "../site/roles.js";
import { decouperDictee, type OpListe } from "./markdown.js";
import { CORPS_MAX, ErreurNotes, NIVEAUX_IGOR, OPERATIONS_MAX, type CodeErreur, type NotesStore, type Par } from "./store.js";

/** Le plus gros corps reçu : une note entière, plus son enveloppe JSON. */
export const NOTES_CORPS_MAX = CORPS_MAX + 16 * 1024;

export interface NotesDeps {
  store: () => NotesStore | undefined;
  proprietaire: () => string | undefined;
  log: (line: string) => void;
}

const STATUT: Partial<Record<CodeErreur, number>> = {
  inconnue: 404, version_inconnue: 404, identifiant_pris: 409, trop_de_notes: 409, reserve_a_l_auteur: 403, trop_longue: 413,
};
const MESSAGE: Record<CodeErreur, string> = {
  inconnue: "note inconnue", version_inconnue: "version inconnue", identifiant_pris: "identifiant déjà pris",
  trop_de_notes: "2 000 notes au plus : supprimez-en d'abord", reserve_a_l_auteur: "réservé à l'auteur de la note",
  trop_longue: "note trop longue (100 Ko au plus)", pas_une_liste: "cette note n'est pas une liste",
  trop_d_elements: "500 éléments au plus dans une liste", trop_d_operations: "200 opérations au plus par envoi", mal_formee: "requête mal formée",
};

const etiquettes = z.array(z.string().max(200)).max(20);
const creationSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{8,80}$/).optional(),
  corps: z.string().max(CORPS_MAX * 2),
  sorte: z.enum(["note", "liste"]).optional(),
  etiquettes: etiquettes.optional(),
  epinglee: z.boolean().optional(),
  commune: z.boolean().optional(),
  igor: z.enum(NIVEAUX_IGOR).optional(),
  local: z.boolean().optional(),
}).strict();
const envoiSchema = z.object({ corps: z.string().max(CORPS_MAX * 2), base: z.number().int().min(1) }).strict();
const opSchema = z.union([
  z.object({ op: z.literal("ajoute"), texte: z.string().max(500), quantite: z.string().max(100).optional() }).strict(),
  z.object({ op: z.enum(["coche", "decoche", "retire"]), texte: z.string().max(500) }).strict(),
  z.object({ op: z.literal("vide_panier") }).strict(),
]);
const opsSchema = z.object({ ops: z.array(opSchema).max(OPERATIONS_MAX * 2) }).strict();
const dicteeSchema = z.object({ phrase: z.string().min(1).max(2000) }).strict();
const reglageSchema = z.object({
  etiquettes: etiquettes.optional(), epinglee: z.boolean().optional(), igor: z.enum(NIVEAUX_IGOR).optional(),
  local: z.boolean().optional(), commune: z.boolean().optional(),
}).strict();
const revenirSchema = z.object({ version: z.number().int().min(1) }).strict();

type Demande = Request & { who?: Identity; role?: Role; device?: Device };

/**
 * Le droit des notes, sur une porte (aussi pour les musiques reconnues, musique/reconnues-routes.ts) : le
 * demandeur, ou undefined quand le refus est parti. Site : une personne du portail (jamais un rôle
 * d'appareil) dont le rôle a `talk` ou la page « notes », ou le propriétaire ; `X-Igor-Site` sur les gestes.
 * Application : un appareil dont un propriétaire a répondu et dont le rôle a `admin` ou `talk`. Jamais un rôle `bureau` (le PC).
 */
export function droitNotes(req: Request, res: Response, porte: PorteCoeur, proprietaire: string | undefined, log: (line: string) => void, prefixe = "notes"): Demandeur | undefined {
  const r = req as Demande;
  if (porte === "site") {
    if (!r.who || !r.role) {
      res.status(401).json({ error: "not signed in" });
      return undefined;
    }
    const personne = r.who.user;
    if (r.role.device || !(r.role.talk || r.role.pages.includes("notes") || personne === proprietaire)) {
      log(`[${prefixe}] ${personne} (${r.role.name}): REFUSED the ${prefixe}`);
      res.status(403).json({ error: "not allowed" });
      return undefined;
    }
    if (req.method !== "GET" && req.method !== "HEAD" && req.headers["x-igor-site"] !== "1") {
      res.status(400).json({ error: "missing X-Igor-Site" });
      return undefined;
    }
    return { personne, qui: personne, depuis: "le site", role: r.role };
  }
  const d = r.device;
  // Le PC sans `admin` (rôle `bureau`) parle à Igor (`talk`) sans ouvrir les notes : sa clé, volée, ne doit rien donner
  // de privé. Le PC administrateur les ouvre comme le téléphone.
  // Seulement l'appareil personnel de la personne (son téléphone `phone: "tout"`, son PC administrateur) : un autoradio,
  // un mur ou une tablette qui « parle » n'ouvre pas les notes privées (relecture de sécurité, janvier 2027).
  // La musique reconnue (prefixe « musique ») garde l'ancien droit et pose sa propre règle (roleRecoitCle).
  const droit = !!r.role && (prefixe === "notes" ? appareilPersonnel(r.role) : (r.role.admin || r.role.talk) && !(r.role.bureau && !r.role.admin));
  if (!d || !r.role || !d.owner || !droit) {
    log(`[${prefixe}] ${d?.id ?? "?"} (${r.role?.name ?? "?"}): REFUSED the ${prefixe} (no owner or no right)`);
    res.status(403).json({ error: "not allowed" });
    return undefined;
  }
  return { personne: d.owner, qui: `« ${d.name} » (${d.owner})`, depuis: "le téléphone", role: r.role, appareil: d };
}

export function mountNotes(router: Router, deps: NotesDeps, porte: PorteCoeur): void {
  const log = deps.log;
  if (porte === "site") router.use("/notes", json({ limit: NOTES_CORPS_MAX }));

  const qui = (req: Request, res: Response): Demandeur | undefined => droitNotes(req, res, porte, deps.proprietaire(), log);
  const par: Par = porte === "site" ? "site" : "telephone";

  /** Le magasin, le demandeur et l'identifiant pris dans l'adresse ; undefined quand la réponse est partie. */
  const prendre = (req: Request, res: Response, avecId: boolean) => {
    const store = deps.store();
    if (!store) {
      res.status(503).json({ error: "notes indisponibles" });
      return undefined;
    }
    const d = qui(req, res);
    if (!d) return undefined;
    const id = String(req.params.id ?? "");
    if (avecId && !ID_ADRESSE.test(id)) {
      res.status(404).json({ error: MESSAGE.inconnue });
      return undefined;
    }
    return { store, d, id };
  };
  const lireCorps = <T>(req: Request, res: Response, schema: z.ZodType<T>): T | undefined => {
    const b = corpsDe(req);
    const lu = b ? schema.safeParse(b) : undefined;
    if (!lu?.success) {
      res.status(400).json({ error: MESSAGE.mal_formee });
      return undefined;
    }
    return lu.data;
  };
  const echec = (res: Response, e: unknown, d: Demandeur) => {
    if (e instanceof ErreurNotes) {
      res.status(STATUT[e.code] ?? 400).json({ error: MESSAGE[e.code] });
      return;
    }
    log(`[notes] ${d.qui}: erreur ${e instanceof Error ? e.name : "?"}`);
    res.status(500).json({ error: "erreur des notes" });
  };
  const noter = (d: Demandeur, quoi: string) => log(`[notes] ${quoi} par ${d.qui} depuis ${d.depuis}`);

  router.get("/notes", (req, res) => {
    const p = prendre(req, res, false);
    if (!p) return;
    const brut = req.query.depuis;
    let depuis: number | undefined;
    if (brut !== undefined) {
      depuis = Number(brut);
      if (typeof brut !== "string" || !/^\d{1,15}$/.test(brut)) {
        res.status(400).json({ error: MESSAGE.mal_formee });
        return;
      }
    }
    const maintenant = Date.now();
    res.json({ notes: p.store.lister(p.d.personne, depuis), maintenant });
  });

  router.post("/notes", (req, res) => {
    const p = prendre(req, res, false);
    const c = p && lireCorps(req, res, creationSchema);
    if (!p || !c) return;
    try {
      const r = p.store.creer(p.d.personne, c, par);
      if (!r.deja) noter(p.d, `note ${r.note.id} créée`);
      res.json(r);
    } catch (e) {
      echec(res, e, p.d);
    }
  });

  router.get("/notes/:id", (req, res) => {
    const p = prendre(req, res, true);
    if (!p) return;
    const note = p.store.lire(p.d.personne, p.id);
    if (!note) res.status(404).json({ error: MESSAGE.inconnue });
    else res.json({ note });
  });

  router.put("/notes/:id", (req, res) => {
    const p = prendre(req, res, true);
    const c = p && lireCorps(req, res, envoiSchema);
    if (!p || !c) return;
    try {
      const r = p.store.envoyer(p.d.personne, p.id, c.corps, c.base, par);
      noter(p.d, `note ${p.id} modifiée (${r.fusion})`);
      res.json(r);
    } catch (e) {
      echec(res, e, p.d);
    }
  });

  const appliquer = (req: Request, res: Response, ops: OpListe[] | undefined, p: NonNullable<ReturnType<typeof prendre>>) => {
    if (!ops) return;
    try {
      const { note, resultat } = p.store.operations(p.d.personne, p.id, ops, par);
      noter(p.d, `liste ${p.id} : ${ops.length} opération(s)`);
      res.json({ note, ajoutes: resultat.ajoutes, deja: resultat.deja, inconnus: resultat.inconnus, refuses: resultat.refuses });
    } catch (e) {
      echec(res, e, p.d);
    }
  };

  router.post("/notes/:id/ops", (req, res) => {
    const p = prendre(req, res, true);
    const c = p && lireCorps(req, res, opsSchema);
    if (!p || !c) return;
    appliquer(req, res, c.ops as OpListe[], p);
  });

  router.post("/notes/:id/dicter", (req, res) => {
    const p = prendre(req, res, true);
    const c = p && lireCorps(req, res, dicteeSchema);
    if (!p || !c) return;
    appliquer(req, res, decouperDictee(c.phrase).map((e) => ({ op: "ajoute" as const, ...e })), p);
  });

  router.patch("/notes/:id", (req, res) => {
    const p = prendre(req, res, true);
    const c = p && lireCorps(req, res, reglageSchema);
    if (!p || !c) return;
    try {
      const note = p.store.regler(p.d.personne, p.id, c, par);
      if (c.igor !== undefined || c.local !== undefined) noter(p.d, `note ${p.id} : accès d'Igor « ${note.igor}${note.local ? ", modèle local seulement" : ""} »`);
      res.json({ note });
    } catch (e) {
      echec(res, e, p.d);
    }
  });

  router.delete("/notes/:id", (req, res) => {
    const p = prendre(req, res, true);
    if (!p) return;
    try {
      p.store.supprimer(p.d.personne, p.id);
      noter(p.d, `note ${p.id} mise à la corbeille`);
      res.json({ ok: true });
    } catch (e) {
      echec(res, e, p.d);
    }
  });

  router.post("/notes/:id/restaurer", (req, res) => {
    const p = prendre(req, res, true);
    if (!p) return;
    try {
      res.json({ note: p.store.restaurer(p.d.personne, p.id) });
      noter(p.d, `note ${p.id} restaurée`);
    } catch (e) {
      echec(res, e, p.d);
    }
  });

  router.get("/notes/:id/versions", (req, res) => {
    const p = prendre(req, res, true);
    if (!p) return;
    try {
      res.json({ versions: p.store.versions(p.d.personne, p.id) });
    } catch (e) {
      echec(res, e, p.d);
    }
  });

  router.post("/notes/:id/revenir", (req, res) => {
    const p = prendre(req, res, true);
    const c = p && lireCorps(req, res, revenirSchema);
    if (!p || !c) return;
    try {
      const note = p.store.revenir(p.d.personne, p.id, c.version, par);
      noter(p.d, `note ${p.id} revenue à la version ${c.version}`);
      res.json({ note });
    } catch (e) {
      echec(res, e, p.d);
    }
  });
}
