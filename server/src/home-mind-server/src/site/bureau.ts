/**
 * Le mode Bureau du mur (conception du 12 décembre 2026 § 4, croquis 131, variante A « colonne du jour »).
 *
 * - Entrée par la main (l'écran Bureau) et par la voix (« Igor, je travaille », « j'ai fini » : niveau 1, sans
 *   modèle) ; jamais seul.
 * - Ne pas déranger : pendant le Bureau, les annonces non urgentes de la maison (la voix des rappels) sont
 *   retenues et dites à la pause (ou à la fin du Bureau) ; l'alarme, la fumée, les fuites d'eau, la sonnette et un appel
 *   passent toujours (`URGENTES`).
 * - Concentration : séances 25/5 réglables (5 à 90 / 1 à 30 min) ; la fin d'une séance est muette (B) : l'écran
 *   le montre, rien ne sonne.
 * - Réunion : notes horodatées, chacune `note`, `action` ou `decision` (le premier mot le dit : « action … »,
 *   « décision … ») ; à la fin, la liste des actions, rangée en note fermée à Igor. Igor n'écoute pas : seul ce
 *   que la personne dicte ou tape est noté.
 * Tout est en mémoire (un redémarrage sort du Bureau) ; la personne est le propriétaire du mur.
 *
 * Routes sous la porte du mur, rôle `wall` et clé présente (403 sinon) :
 *   GET  /toile/bureau                 → {actif, depuis, seance, reunion, retenues: n, agenda, taches}
 *   POST /toile/bureau {actif}         → l'état
 *   POST /toile/bureau/seance {action: debut|fin, travail?, pause?} → l'état
 *   POST /toile/bureau/note {texte}    → {ok} : une note dictée (note fermée à Igor), ou une note de réunion
 *   POST /toile/bureau/reunion {action: debut|fin} → l'état (+ {actions} à la fin)
 *   POST /toile/bureau/tache {ligne, coche} → {ok} : coche une ligne de la liste « Travail »
 *   POST /toile/bureau/liste {}        → l'état : crée la liste « Travail » si elle manque (une note de sorte
 *                                        liste, ouverte à Igor en ajout) ; ne fait rien si elle existe
 */
import { json, Router, type Request, type Response } from "express";
import { z } from "zod";
import type { NotesStore } from "../notes/store.js";
import { cases } from "../notes/markdown.js";
import { resoudreAgenda, trouverListe } from "../pieces/resolveurs-vie.js";

export const URGENTES = new Set(["appel", "alarme", "fumee", "fumée", "fuite", "eau", "sonnette", "securite", "alerte"]);
export const RETENUES_MAX = 20;

export interface Seance { debut: number; travail: number; pause: number }
export interface NoteReunion { a: number; sorte: "note" | "action" | "decision"; texte: string }

export interface EtatBureau {
  actif: boolean;
  depuis: number | null;
  seance: (Seance & { phase: "travail" | "pause"; resteS: number; numero: number }) | null;
  reunion: { debut: number; notes: NoteReunion[] } | null;
  retenues: number;
}

export function phaseDe(s: Seance, now: number): { phase: "travail" | "pause"; resteS: number; numero: number } {
  const cycle = (s.travail + s.pause) * 60_000;
  const ecoule = Math.max(0, now - s.debut);
  const dans = ecoule % cycle;
  const numero = Math.floor(ecoule / cycle) + 1;
  return dans < s.travail * 60_000
    ? { phase: "travail", resteS: Math.ceil((s.travail * 60_000 - dans) / 1000), numero }
    : { phase: "pause", resteS: Math.ceil((cycle - dans) / 1000), numero };
}

export function sorteDeNote(texte: string): NoteReunion["sorte"] {
  const t = texte.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (/^action\b/.test(t)) return "action";
  if (/^decision\b/.test(t)) return "decision";
  return "note";
}

export class Bureau {
  private actif = false;
  private depuis: number | null = null;
  private seance: Seance | null = null;
  private reunion: { debut: number; notes: NoteReunion[] } | null = null;
  private retenues: Array<() => unknown> = [];
  private dernierePhase?: string;

  constructor(private readonly now: () => number = Date.now) {}

  etat(): EtatBureau {
    const t = this.now();
    return {
      actif: this.actif, depuis: this.depuis,
      seance: this.seance ? { ...this.seance, ...phaseDe(this.seance, t) } : null,
      reunion: this.reunion ? { debut: this.reunion.debut, notes: [...this.reunion.notes] } : null,
      retenues: this.retenues.length,
    };
  }

  regler(actif: boolean): EtatBureau {
    if (actif && !this.actif) { this.actif = true; this.depuis = this.now(); }
    if (!actif && this.actif) {
      this.actif = false; this.depuis = null; this.seance = null; this.reunion = null;
      this.liberer();
    }
    return this.etat();
  }

  /** Vrai si l'annonce est retenue (elle sera dite à la pause ou à la fin du Bureau). */
  retenir(sorte: string, dire: () => unknown): boolean {
    if (!this.actif || URGENTES.has(sorte)) return false;
    if (this.seance && phaseDe(this.seance, this.now()).phase === "pause") return false;
    if (this.retenues.length >= RETENUES_MAX) this.retenues.shift();
    this.retenues.push(dire);
    return true;
  }

  private liberer(): void {
    const l = this.retenues;
    this.retenues = [];
    for (const dire of l) { try { void Promise.resolve(dire()).catch(() => {}); } catch { /* une annonce perdue */ } }
  }

  /** Appelé toutes les 15 s : à l'entrée d'une pause, les annonces retenues sont dites. */
  tic(): void {
    if (!this.seance) return;
    const p = phaseDe(this.seance, this.now());
    const cle = `${p.numero}:${p.phase}`;
    if (cle !== this.dernierePhase) {
      this.dernierePhase = cle;
      if (p.phase === "pause") this.liberer();
    }
  }

  demarrerSeance(travail = 25, pause = 5): EtatBureau {
    this.regler(true);
    this.seance = { debut: this.now(), travail, pause };
    this.dernierePhase = "1:travail";
    return this.etat();
  }

  arreterSeance(): EtatBureau {
    this.seance = null;
    this.liberer();
    return this.etat();
  }

  demarrerReunion(): EtatBureau {
    this.regler(true);
    this.reunion = { debut: this.now(), notes: [] };
    return this.etat();
  }

  noterReunion(texte: string): NoteReunion | undefined {
    if (!this.reunion || this.reunion.notes.length >= 200) return undefined;
    const n = { a: this.now(), sorte: sorteDeNote(texte), texte: texte.trim().slice(0, 500) };
    this.reunion.notes.push(n);
    return n;
  }

  finirReunion(): { debut: number; notes: NoteReunion[] } | null {
    const r = this.reunion;
    this.reunion = null;
    return r;
  }
}

const hhmm = (ms: number, tz: string): string => new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(ms);

/** Le compte rendu d'une réunion en Markdown (titre, actions à cocher, décisions, notes horodatées). */
export function compteRendu(r: { debut: number; notes: NoteReunion[] }, tz: string): string {
  const date = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: tz }).format(r.debut);
  const actions = r.notes.filter((n) => n.sorte === "action");
  const decisions = r.notes.filter((n) => n.sorte === "decision");
  const sans = (t: string) => t.replace(/^\s*(action|d[ée]cision)\s*[:,-]?\s*/i, "");
  return [
    `# Réunion du ${date} à ${hhmm(r.debut, tz)}`,
    "", "## Actions", ...(actions.length ? actions.map((n) => `- [ ] ${sans(n.texte)}`) : ["(aucune)"]),
    "", "## Décisions", ...(decisions.length ? decisions.map((n) => `- ${sans(n.texte)}`) : ["(aucune)"]),
    "", "## Notes", ...r.notes.map((n) => `- ${hhmm(n.a, tz)} ${n.texte}`),
  ].join("\n");
}

export interface BureauDeps {
  bureau: Bureau;
  notes?: NotesStore;
  /** La personne du mur (son propriétaire), ou undefined (403). */
  personne: (req: Request, res: Response) => string | undefined;
  fuseau: () => string;
  log?: (l: string) => void;
  now?: () => number;
}

const erreur = (res: Response, code: number, error: string): void => { res.status(code).json({ ok: false, error }); };

const seanceSchema = z.object({ action: z.enum(["debut", "fin"]), travail: z.number().int().min(5).max(90).optional(), pause: z.number().int().min(1).max(30).optional() }).strict();
const noteSchema = z.object({ texte: z.string().trim().min(1).max(2000) }).strict();
const reunionSchema = z.object({ action: z.enum(["debut", "fin"]) }).strict();
const tacheSchema = z.object({ ligne: z.number().int().min(0).max(5000), coche: z.boolean() }).strict();

export type GardeBureau = (req: Request, res: Response) => boolean;

export function mountBureau(router: Router, d: BureauDeps, garde: GardeBureau): void {
  const log = d.log ?? (() => {});
  const now = d.now ?? Date.now;
  const corps = json({ limit: "8kb" });
  const b = d.bureau;

  const complet = async (personne: string | undefined) => {
    const e = b.etat();
    if (!personne) return e;
    const ctx = { ecran: "mur" as const, lisible: () => false, etats: async () => [], personne, now };
    // Une panne n'est pas « rien aujourd'hui » : `pannes` dit ce qui n'a pas pu être lu (le mur le montre).
    const pannes: string[] = [];
    const agenda = await resoudreAgenda({}, ctx).catch((err: unknown) => {
      log(`[bureau] agenda illisible : ${err instanceof Error ? err.message.slice(0, 120) : "?"}`);
      return undefined;
    });
    if (!agenda?.ok) pannes.push("agenda");
    let liste: ReturnType<typeof trouverListe>;
    try {
      liste = d.notes ? trouverListe(personne, "Travail", "Travail") : undefined;
    } catch {
      log("[bureau] listes illisibles");
      pannes.push("taches");
    }
    return {
      ...e,
      agenda: agenda?.ok ? agenda.donnees : null,
      taches: liste ? { liste: liste.id, nom: liste.titre.slice(0, 60), elements: cases(liste.corps).slice(0, 40) } : null,
      ...(pannes.length ? { pannes } : {}),
    };
  };

  router.get("/toile/bureau", async (req, res) => {
    if (!garde(req, res)) return;
    res.setHeader("Cache-Control", "no-store");
    res.json(await complet(d.personne(req, res)));
  });

  router.post("/toile/bureau", corps, async (req, res) => {
    if (!garde(req, res)) return;
    if (typeof req.body?.actif !== "boolean" || Object.keys(req.body).length !== 1) return erreur(res, 400, "requete");
    b.regler(req.body.actif);
    log(`[bureau] ${req.body.actif ? "entrée" : "sortie"}`);
    res.json(await complet(d.personne(req, res)));
  });

  router.post("/toile/bureau/seance", corps, (req, res) => {
    if (!garde(req, res)) return;
    const p = seanceSchema.safeParse(req.body);
    if (!p.success) return erreur(res, 400, "requete");
    res.json(p.data.action === "debut" ? b.demarrerSeance(p.data.travail, p.data.pause) : b.arreterSeance());
  });

  router.post("/toile/bureau/reunion", corps, (req, res) => {
    if (!garde(req, res)) return;
    const p = reunionSchema.safeParse(req.body);
    if (!p.success) return erreur(res, 400, "requete");
    if (p.data.action === "debut") return void res.json(b.demarrerReunion());
    const r = b.finirReunion();
    if (!r) return erreur(res, 409, "pas de réunion");
    const personne = d.personne(req, res);
    let note: string | undefined;
    if (personne && d.notes && r.notes.length) {
      try { note = d.notes.creer(personne, { corps: compteRendu(r, d.fuseau()), sorte: "note", igor: "fermee", etiquettes: ["réunion"] }, "site").note.id; } catch { /* gardée à l'écran seulement */ }
    }
    log(`[bureau] réunion finie : ${r.notes.length} note(s)`);
    res.json({ ...b.etat(), actions: r.notes.filter((n) => n.sorte === "action"), decisions: r.notes.filter((n) => n.sorte === "decision"), ...(note ? { note } : {}) });
  });

  router.post("/toile/bureau/note", corps, (req, res) => {
    if (!garde(req, res)) return;
    const p = noteSchema.safeParse(req.body);
    if (!p.success) return erreur(res, 400, "requete");
    const n = b.noterReunion(p.data.texte);
    if (n) return void res.json({ ok: true, reunion: n });
    const personne = d.personne(req, res);
    if (!personne || !d.notes) return erreur(res, 503, "non_reglee");
    try {
      const note = d.notes.creer(personne, { corps: p.data.texte, sorte: "note", igor: "fermee", etiquettes: ["bureau"] }, "site").note;
      log("[bureau] note dictée");
      res.json({ ok: true, note: note.id });
    } catch { erreur(res, 409, "refusee"); }
  });

  router.post("/toile/bureau/liste", corps, async (req, res) => {
    if (!garde(req, res)) return;
    if (req.body && Object.keys(req.body).length) return erreur(res, 400, "requete");
    const personne = d.personne(req, res);
    if (!personne) return;
    if (!d.notes) return erreur(res, 503, "non_reglee");
    if (!trouverListe(personne, "Travail", "Travail")) {
      try {
        d.notes.creer(personne, { corps: LISTE_TRAVAIL, sorte: "liste", igor: "ajout", etiquettes: ["bureau"] }, "site");
        log("[bureau] liste Travail créée");
      } catch { return erreur(res, 409, "refusee"); }
    }
    res.json(await complet(personne));
  });

  router.post("/toile/bureau/tache", corps, (req, res) => {
    if (!garde(req, res)) return;
    const p = tacheSchema.safeParse(req.body);
    if (!p.success) return erreur(res, 400, "requete");
    const personne = d.personne(req, res);
    const liste = personne && d.notes ? trouverListe(personne, "Travail", "Travail") : undefined;
    if (!personne || !liste || !d.notes) return erreur(res, 404, "introuvable");
    const c = cases(liste.corps).find((x) => x.ligne === p.data.ligne);
    if (!c) return erreur(res, 404, "introuvable");
    try {
      d.notes.operations(personne, liste.id, [{ op: p.data.coche ? "coche" : "decoche", texte: c.texte }], "site");
      res.json({ ok: true });
    } catch { erreur(res, 409, "refusee"); }
  });
}

/** Le texte de la liste « Travail » créée depuis le mur : son titre seul. */
export const LISTE_TRAVAIL = "# Travail\n";

/** Le niveau 1 du Bureau : « je travaille », « j'ai fini ». */
export function phraseBureau(question: string): "entrer" | "sortir" | undefined {
  const q = question.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[!.?,]/g, " ").replace(/\s+/g, " ").trim().replace(/^igor /, "");
  if (/^(je (travaille|bosse|me mets au travail)|mode (bureau|travail)|au travail)$/.test(q)) return "entrer";
  if (/^(j'?ai fini( (de travailler|le travail|ma journee))?|fin du (travail|bureau)|quitte(r)? (le )?(mode )?bureau)$/.test(q)) return "sortir";
  return undefined;
}
