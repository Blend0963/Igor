/**
 * Les routes de l'agenda d'Igor (conception du 10 décembre 2026, atelier), pour le navigateur
 * (`/site/api/agenda`) et pour l'application (`/site/app/agenda`, appareil administrateur signé).
 * Chacun ne voit que ses calendriers ; un événement d'une autre personne répond 404.
 *
 * Qui : le propriétaire d'Igor ; une autre personne du site si son rôle a la page « agenda » ;
 * un appareil administrateur, pour son propriétaire.
 *
 *   GET    /agenda/calendriers                 { fuseau, calendriers: [...], alertes, synchro? } (synchro : la personne du compte Nextcloud)
 *   PATCH  /agenda/preferences                 { alertes: bool } → { alertes } (« Alertes de l'agenda par Igor », par personne)
 *   POST   /agenda/synchro                     → { ok, synchro } (la personne du compte Nextcloud ; 429 sous 10 s)
 *   POST   /agenda/calendriers                 { nom, couleur? } → { calendrier } (un calendrier local)
 *   PATCH  /agenda/calendriers/:id             { nom?, couleur?, montre?, defaut?, ecriture? } → { calendrier }
 *   DELETE /agenda/calendriers/:id             → { ok } (local seulement)
 *   GET    /agenda/evenements?de=&a=[&tous=1]  { fuseau, occurrences } (jours « YYYY-MM-DD », 100 jours au plus)
 *   POST   /agenda/evenements                  { titre, debut, fin?, journee?, lieu?, notes?, calendrier?, repetition?, alerteMin? } → { occurrence }
 *   PATCH  /agenda/evenements/:id              { titre?, debut?, fin?, lieu?, notes?, alerteMin?, portee? } → { occurrence }
 *   DELETE /agenda/evenements/:id?portee=      → { ok }
 *
 * Le journal ne dit que qui et quoi (« événement ajouté »), jamais un titre, un lieu ni une note.
 */
import { json, type NextFunction, type Request, type Response, type Router } from "express";
import { z } from "zod";
import { corpsDe, demandeur, ID_ADRESSE, type Demandeur, type PorteCoeur } from "./coeur-acces.js";
import { AgendaErreur, COULEUR, type Agenda, type Calendrier, type Portee } from "../agenda/agenda.js";
import { ajouterJours, lireLocale, versUtc } from "../agenda/temps.js";
import type { EtatSynchro } from "../agenda/synchro.js";

export const AGENDA_CORPS_MAX = 16 * 1024;
/** Une lecture couvre 100 jours au plus (un mois affiché avec ses bords tient largement). */
export const AGENDA_JOURS_MAX = 100;

export interface AgendaRoutesDeps {
  agenda: Agenda;
  proprietaire: () => string | undefined;
  log: (line: string) => void;
  /** La synchronisation avec Nextcloud (agenda/synchro.ts), pour la personne du compte seulement. */
  synchro?: { etat: () => EtatSynchro; tourner: () => Promise<void>; personne: () => string | undefined };
}

/** « Synchroniser » : une fois toutes les 10 secondes au plus. */
export const SYNCHRO_ECART_MS = 10_000;

const PORTEES = ["celle_ci", "suivantes", "serie"] as const;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;

const repetitionSchema = z
  .object({
    frequence: z.enum(["jour", "semaine", "mois", "annee"]),
    jours: z.array(z.number().int().min(1).max(7)).min(1).max(7).optional(),
    fois: z.number().int().min(1).max(1000).optional(),
    jusqua: z.string().regex(JOUR).optional(),
  })
  .strict();

const entreeSchema = z
  .object({
    titre: z.string().max(400),
    debut: z.string().max(20),
    fin: z.string().max(20).optional(),
    journee: z.boolean().optional(),
    lieu: z.string().max(400).optional(),
    notes: z.string().max(4000).optional(),
    calendrier: z.string().regex(ID_ADRESSE).optional(),
    repetition: repetitionSchema.optional(),
    alerteMin: z.number().int().min(0).max(40_320).optional(),
  })
  .strict();

const changementSchema = z
  .object({
    titre: z.string().max(400).optional(),
    debut: z.string().max(20).optional(),
    fin: z.string().max(20).optional(),
    lieu: z.string().max(400).optional(),
    notes: z.string().max(4000).optional(),
    alerteMin: z.number().int().min(0).max(40_320).nullable().optional(),
    portee: z.enum(PORTEES).optional(),
  })
  .strict();

const nouveauCalendrierSchema = z.object({ nom: z.string().min(1).max(60), couleur: z.string().regex(COULEUR).optional() }).strict();
const reglageCalendrierSchema = z
  .object({
    nom: z.string().min(1).max(60).optional(),
    couleur: z.string().regex(COULEUR).optional(),
    montre: z.boolean().optional(),
    defaut: z.literal(true).optional(),
    ecriture: z.boolean().optional(),
  })
  .strict();

const preferencesSchema = z.object({ alertes: z.boolean() }).strict();

/** Ce que le navigateur et l'application voient d'un calendrier : jamais son chemin CalDAV ni ses jetons. */
export function calendrierPublic(c: Calendrier): Pick<Calendrier, "id" | "nom" | "couleur" | "sorte" | "ecriture" | "montre" | "defaut"> {
  return { id: c.id, nom: c.nom, couleur: c.couleur, sorte: c.sorte, ecriture: c.ecriture, montre: c.montre, defaut: c.defaut };
}

export function mountAgenda(router: Router, deps: AgendaRoutesDeps, porte: PorteCoeur): void {
  const { agenda, log } = deps;
  if (porte === "site") router.use("/agenda", json({ limit: AGENDA_CORPS_MAX }));

  const qui = (req: Request, res: Response): Demandeur | undefined => {
    const d = demandeur(req, res, porte, log);
    if (!d) return undefined;
    if (porte === "site" && d.personne !== deps.proprietaire() && !d.role.pages.includes("agenda")) {
      log(`[agenda] ${d.qui} (${d.role.name}): REFUSED the agenda`);
      res.status(403).json({ error: "not allowed" });
      return undefined;
    }
    return d;
  };
  const corps = <T>(req: Request, res: Response, schema: z.ZodType<T>): T | undefined => {
    const b = corpsDe(req);
    const p = b ? schema.safeParse(b) : undefined;
    if (!p?.success) {
      res.status(400).json({ error: "requête refusée" });
      return undefined;
    }
    return p.data;
  };
  const idDe = (req: Request, res: Response, quoi: string): string | undefined => {
    const id = String(req.params.id ?? "");
    if (!ID_ADRESSE.test(id)) {
      res.status(404).json({ error: `${quoi} inconnu` });
      return undefined;
    }
    return id;
  };
  /** Une erreur de l'agenda : son texte (écrit pour la personne) ; 404 pour un inconnu. */
  const echec = (e: unknown, res: Response, d: Demandeur, geste: string) => {
    if (e instanceof AgendaErreur) {
      const inconnu = /inconnu/.test(e.message);
      res.status(inconnu ? 404 : 400).json({ error: e.message });
      return;
    }
    log(`[agenda] ${d.qui}: ${geste} failed`);
    res.status(500).json({ error: "agenda indisponible" });
  };

  router.get("/agenda/calendriers", (req, res) => {
    const d = qui(req, res);
    if (!d) return;
    const synchro = deps.synchro && deps.synchro.personne() === d.personne ? { synchro: deps.synchro.etat() } : {};
    res.json({ fuseau: agenda.fuseau(), calendriers: agenda.calendriers(d.personne).map(calendrierPublic), alertes: agenda.alertesActives(d.personne), ...synchro });
  });

  router.patch("/agenda/preferences", (req, res) => {
    const d = qui(req, res);
    if (!d) return;
    const b = corps(req, res, preferencesSchema);
    if (!b) return;
    agenda.reglerAlertes(d.personne, b.alertes);
    log(`[agenda] ${d.qui}: alertes par Igor ${b.alertes ? "allumées" : "éteintes"} depuis ${d.depuis}`);
    res.json({ alertes: agenda.alertesActives(d.personne) });
  });

  let derniereSynchro = 0;
  router.post("/agenda/synchro", async (req, res) => {
    const d = qui(req, res);
    if (!d) return;
    if (!deps.synchro || deps.synchro.personne() !== d.personne) {
      res.status(403).json({ error: "Nextcloud n'est pas réglé pour vous" });
      return;
    }
    const t = Date.now();
    if (t - derniereSynchro < SYNCHRO_ECART_MS) {
      res.status(429).json({ error: "une synchronisation vient de partir : réessayez dans un instant" });
      return;
    }
    derniereSynchro = t;
    await deps.synchro.tourner();
    res.json({ ok: true, synchro: deps.synchro.etat() });
  });

  router.post("/agenda/calendriers", (req, res) => {
    const d = qui(req, res);
    if (!d) return;
    const b = corps(req, res, nouveauCalendrierSchema);
    if (!b) return;
    try {
      const c = agenda.creerCalendrier(d.personne, { nom: b.nom.trim() || "Calendrier", couleur: b.couleur, sorte: "local", ecriture: true });
      log(`[agenda] ${d.qui}: calendrier créé depuis ${d.depuis}`);
      res.json({ calendrier: calendrierPublic(c) });
    } catch (e) {
      echec(e, res, d, "create calendar");
    }
  });

  router.patch("/agenda/calendriers/:id", (req, res) => {
    const d = qui(req, res);
    if (!d) return;
    const id = idDe(req, res, "calendrier");
    if (!id) return;
    const b = corps(req, res, reglageCalendrierSchema);
    if (!b) return;
    const c = agenda.calendrier(d.personne, id);
    if (!c) {
      res.status(404).json({ error: "calendrier inconnu" });
      return;
    }
    // Un calendrier local s'écrit toujours ; un de Nextcloud seulement si la personne l'a coché.
    if (b.ecriture === false && c.sorte === "local") {
      res.status(400).json({ error: "un calendrier d'Igor s'écrit toujours" });
      return;
    }
    try {
      const r = agenda.reglerCalendrier(d.personne, id, b);
      log(`[agenda] ${d.qui}: calendrier réglé depuis ${d.depuis}`);
      res.json({ calendrier: calendrierPublic(r) });
    } catch (e) {
      echec(e, res, d, "set calendar");
    }
  });

  router.delete("/agenda/calendriers/:id", (req, res) => {
    const d = qui(req, res);
    if (!d) return;
    const id = idDe(req, res, "calendrier");
    if (!id) return;
    const c = agenda.calendrier(d.personne, id);
    if (!c) {
      res.status(404).json({ error: "calendrier inconnu" });
      return;
    }
    if (c.sorte !== "local") {
      res.status(400).json({ error: "un calendrier de Nextcloud se retire dans Nextcloud" });
      return;
    }
    try {
      agenda.retirerCalendrier(d.personne, id);
      log(`[agenda] ${d.qui}: calendrier retiré depuis ${d.depuis}`);
      res.json({ ok: true });
    } catch (e) {
      echec(e, res, d, "remove calendar");
    }
  });

  router.get("/agenda/evenements", (req, res) => {
    const d = qui(req, res);
    if (!d) return;
    const de = lireLocale(String(req.query.de ?? ""));
    const a = lireLocale(String(req.query.a ?? ""));
    if (!de || !a || !JOUR.test(String(req.query.de)) || !JOUR.test(String(req.query.a))) {
      res.status(400).json({ error: "« de » et « a » : des jours YYYY-MM-DD" });
      return;
    }
    const tz = agenda.fuseau();
    const debut = versUtc(de, tz);
    const fin = versUtc(ajouterJours(a, 1), tz);
    if (fin <= debut || fin - debut > (AGENDA_JOURS_MAX + 1) * 86_400_000) {
      res.status(400).json({ error: `${AGENDA_JOURS_MAX} jours au plus` });
      return;
    }
    res.json({ fuseau: tz, occurrences: agenda.occurrences(d.personne, debut, fin, { tous: req.query.tous === "1" }) });
  });

  router.post("/agenda/evenements", (req, res) => {
    const d = qui(req, res);
    if (!d) return;
    const b = corps(req, res, entreeSchema);
    if (!b) return;
    try {
      const o = agenda.ajouter(d.personne, b);
      log(`[agenda] ${d.qui}: événement ajouté depuis ${d.depuis}`);
      res.json({ occurrence: o });
    } catch (e) {
      echec(e, res, d, "add event");
    }
  });

  router.patch("/agenda/evenements/:id", (req, res) => {
    const d = qui(req, res);
    if (!d) return;
    const id = idDe(req, res, "événement");
    if (!id) return;
    const b = corps(req, res, changementSchema);
    if (!b) return;
    const { portee, ...changement } = b;
    try {
      const o = agenda.modifier(d.personne, id, changement, portee ?? "serie");
      log(`[agenda] ${d.qui}: événement modifié depuis ${d.depuis}`);
      res.json({ occurrence: o });
    } catch (e) {
      echec(e, res, d, "change event");
    }
  });

  router.delete("/agenda/evenements/:id", (req, res) => {
    const d = qui(req, res);
    if (!d) return;
    const id = idDe(req, res, "événement");
    if (!id) return;
    const p = req.query.portee === undefined ? "serie" : String(req.query.portee);
    if (!(PORTEES as readonly string[]).includes(p)) {
      res.status(400).json({ error: "« portee » : celle_ci, suivantes ou serie" });
      return;
    }
    try {
      agenda.supprimer(d.personne, id, p as Portee);
      log(`[agenda] ${d.qui}: événement supprimé depuis ${d.depuis}`);
      res.json({ ok: true });
    } catch (e) {
      echec(e, res, d, "delete event");
    }
  });

  router.use("/agenda", (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status === 413 ? 413 : 400;
    res.status(status).json({ error: status === 413 ? "trop gros" : "requête illisible" });
  });
}
