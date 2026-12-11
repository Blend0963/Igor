/**
 * Les routes de la page « Rappels » (contrat K5), pour le navigateur (`/site/api/rappels`) et pour
 * l'application (`/site/app/rappels`, appareil administrateur signé). Chacun ne voit que ses rappels
 * et les rappels communs ; un rappel d'une autre personne répond 404 (rien n'est révélé).
 *
 * Qui : le propriétaire ; une autre personne du site si son rôle a `talk` et la page « rappels » ;
 * un appareil administrateur, pour son propriétaire. Seul le propriétaire crée un rappel commun ou
 * une tâche (une tâche coûte une requête au modèle), et règle un rappel « maison » (la voix et le
 * mur de toute la maison). « Essayer » : trois fois par minute et par personne au plus (429).
 *
 *   GET    /rappels                 { rappels: [K5…] }
 *   POST   /rappels                 { texte, quand, repete?, ou?, commun?, sorte?, note? } → { id }
 *   PATCH  /rappels/:id             { texte?, quand?, repete?, ou?, commun?, etat?, suspenduJusqua?, note? } → { rappel }
 *
 * `note` : l'identifiant d'une note que la personne peut lire (la sienne, ou une liste commune ; hors
 * corbeille), sinon 400 « note inconnue » ; un rappel commun ne porte qu'une note commune ; une tâche
 * n'en porte pas ; `note: null` la détache (site/rappels-note.ts).
 *   DELETE /rappels/:id             → { ok }
 *   POST   /rappels/:id/essai       → { ok, telephone, autoradio, maison }
 */
import { json, type NextFunction, type Request, type Response, type Router } from "express";
import { corpsDe, demandeur, ID_ADRESSE, type Demandeur, type PorteCoeur } from "./coeur-acces.js";
import { aSoi, creationSchema, lister, livraisonRappels, MAISON_RESERVEE, modificationSchema, programmation, versRappel, type RappelsDeps } from "./rappels.js";
import type { ScheduledTask } from "../jobs/scheduler.js";
import { noteDe } from "./rappels-note.js";

export const RAPPELS_CORPS_MAX = 8 * 1024;
/** « Essayer » fait sonner tout de suite : trois fois par minute et par personne au plus. */
export const ESSAIS_PAR_MINUTE = 3;

export function mountRappels(router: Router, deps: RappelsDeps, porte: PorteCoeur): void {
  const log = deps.log;
  if (porte === "site") router.use("/rappels", json({ limit: RAPPELS_CORPS_MAX }));
  const livrer = livraisonRappels(deps);
  /** Les essais récents (ms), par personne. */
  const essais = new Map<string, number[]>();
  const essaiPermis = (personne: string): boolean => {
    const t = Date.now();
    if (essais.size > 1000) essais.clear();
    const recents = (essais.get(personne) ?? []).filter((a) => t - a < 60_000);
    if (recents.length >= ESSAIS_PAR_MINUTE) {
      essais.set(personne, recents);
      return false;
    }
    recents.push(t);
    essais.set(personne, recents);
    return true;
  };
  /** « maison » demandé par une autre personne que le propriétaire : 403. */
  const maisonRefusee = (d: Demandeur, ou: readonly string[] | undefined, res: Response): boolean => {
    if (!ou?.includes("maison") || d.personne === deps.proprietaire()?.trim()) return false;
    res.status(403).json({ error: MAISON_RESERVEE });
    return true;
  };

  const qui = (req: Request, res: Response): Demandeur | undefined => {
    const d = demandeur(req, res, porte, log);
    if (!d) return undefined;
    const proprio = deps.proprietaire();
    if (porte === "site" && d.personne !== proprio && !(d.role.talk && d.role.pages.includes("rappels"))) {
      log(`[site] ${d.qui} (${d.role.name}): REFUSED the reminders`);
      res.status(403).json({ error: "not allowed" });
      return undefined;
    }
    return d;
  };
  const corps = (req: Request, res: Response) => {
    const b = corpsDe(req);
    if (!b) res.status(400).json({ error: "requête illisible" });
    return b;
  };
  /** Le rappel de la personne, ou 404 (celui d'un autre ne se distingue pas d'un inconnu). */
  const sien = (req: Request, res: Response, d: Demandeur): ScheduledTask | undefined => {
    const id = String(req.params.id ?? "");
    const t = ID_ADRESSE.test(id) ? aSoi(deps, d.personne, id) : undefined;
    if (!t) res.status(404).json({ error: "rappel inconnu" });
    return t;
  };
  /** La note demandée est-elle permise ? Sinon répond 400 et rend faux. */
  const notePermise = (d: Demandeur, note: string | null | undefined, commun: boolean, tache: boolean, res: Response): boolean => {
    if (note === undefined || note === null) return true;
    if (tache) {
      res.status(400).json({ error: "une note s'attache à un rappel, pas à une tâche" });
      return false;
    }
    const n = noteDe(deps.notes?.(), d.personne, note);
    if (!n) {
      res.status(400).json({ error: "note inconnue" });
      return false;
    }
    if (commun && !n.commune) {
      res.status(400).json({ error: "un rappel commun ne porte qu'une liste commune" });
      return false;
    }
    return true;
  };
  const erreurDe = (e: unknown) => (e instanceof Error && /past|passée/i.test(e.message) ? "cette heure est déjà passée" : e instanceof Error && /already \d+/.test(e.message) ? "50 rappels au plus : supprimez-en d'abord" : "rappel refusé");

  router.get("/rappels", (req, res) => {
    const d = qui(req, res);
    if (!d) return;
    res.json({ rappels: lister(deps, d.personne) });
  });

  router.post("/rappels", async (req, res) => {
    const d = qui(req, res);
    const b = d && corps(req, res);
    if (!d || !b) return;
    const lu = creationSchema.safeParse(b);
    if (!lu.success) {
      res.status(400).json({ error: "rappel mal formé" });
      return;
    }
    const v = lu.data;
    if ((v.commun || v.sorte === "tache") && d.personne !== deps.proprietaire()) {
      res.status(403).json({ error: "réservé au propriétaire" });
      return;
    }
    if (maisonRefusee(d, v.ou, res)) return;
    if (!notePermise(d, v.note, !!v.commun, v.sorte === "tache", res)) return;
    if (v.quand <= Date.now() && !v.repete) {
      res.status(400).json({ error: "cette heure est déjà passée" });
      return;
    }
    try {
      const tz = await deps.scheduler.timeZone();
      const t = await deps.scheduler.add({
        userId: d.personne, kind: v.sorte === "tache" ? "task" : "reminder", text: v.texte,
        schedule: programmation(v.quand, v.repete, tz), where: v.ou ?? ["telephone"], shared: !!v.commun,
        ...(v.note ? { note: v.note } : {}),
      });
      log(`[rappels] ${t.id} créé par ${d.qui} depuis ${d.depuis}`);
      res.json({ id: t.id });
    } catch (e) {
      res.status(400).json({ error: erreurDe(e) });
    }
  });

  router.patch("/rappels/:id", async (req, res) => {
    const d = qui(req, res);
    const t = d && sien(req, res, d);
    const b = t && corps(req, res);
    if (!d || !t || !b) return;
    const lu = modificationSchema.safeParse(b);
    if (!lu.success) {
      res.status(400).json({ error: "modification mal formée" });
      return;
    }
    const v = lu.data;
    if (t.builtin && (v.texte !== undefined || v.quand !== undefined || v.repete !== undefined || v.commun !== undefined)) {
      res.status(403).json({ error: "le résumé du matin se règle dans « Réglages d'Igor »" });
      return;
    }
    if (v.commun && d.personne !== deps.proprietaire()) {
      res.status(403).json({ error: "réservé au propriétaire" });
      return;
    }
    if (maisonRefusee(d, v.ou, res)) return;
    // La note (nouvelle, ou gardée quand le rappel devient commun) doit rester permise.
    const noteApres = v.note === undefined ? (v.commun ? t.note : undefined) : v.note;
    if (!notePermise(d, noteApres, v.commun ?? !!t.shared, t.kind === "task", res)) return;
    if (t.schedule.type === "when" && (v.quand !== undefined || v.repete !== undefined)) {
      res.status(400).json({ error: "un rappel « quand un état change » se redit à Igor" });
      return;
    }
    try {
      let schedule;
      if (v.quand !== undefined || v.repete !== undefined) {
        const tz = await deps.scheduler.timeZone();
        const avant = versRappel(t, d.personne);
        const quand = v.quand ?? avant.quand;
        const repete = v.repete === undefined ? avant.repete : v.repete;
        if (!repete && quand <= Date.now()) {
          res.status(400).json({ error: "cette heure est déjà passée" });
          return;
        }
        schedule = programmation(quand, repete, tz);
      }
      const apres = await deps.scheduler.update(t.id, {
        ...(v.texte !== undefined ? { text: v.texte } : {}),
        ...(schedule ? { schedule } : {}),
        ...(v.ou ? { where: v.ou } : {}),
        ...(v.commun !== undefined ? { shared: v.commun } : {}),
        ...(v.etat ? { paused: v.etat === "suspendu" } : {}),
        ...(v.note !== undefined ? { note: v.note } : {}),
        ...(v.suspenduJusqua !== undefined ? { pausedUntil: v.suspenduJusqua === null ? null : new Date(v.suspenduJusqua).toISOString() } : {}),
      });
      log(`[rappels] ${t.id} modifié par ${d.qui} depuis ${d.depuis}`);
      res.json({ rappel: lister(deps, d.personne).find((r) => r.id === t.id) ?? versRappel(apres!, d.personne) });
    } catch (e) {
      res.status(400).json({ error: erreurDe(e) });
    }
  });

  router.delete("/rappels/:id", (req, res) => {
    const d = qui(req, res);
    const t = d && sien(req, res, d);
    if (!d || !t) return;
    if (t.builtin) {
      res.status(403).json({ error: "le résumé du matin se règle dans « Réglages d'Igor »" });
      return;
    }
    deps.scheduler.cancel(d.personne, t.id);
    log(`[rappels] ${t.id} supprimé par ${d.qui} depuis ${d.depuis}`);
    res.json({ ok: true });
  });

  router.post("/rappels/:id/essai", async (req, res) => {
    const d = qui(req, res);
    const t = d && sien(req, res, d);
    if (!d || !t) return;
    if (!essaiPermis(d.personne)) {
      res.status(429).json({ error: "trois essais par minute au plus : réessayez dans un instant" });
      return;
    }
    try {
      const titre = t.kind === "reminder" ? "⏰ Rappel (essai)" : "Igor (essai)";
      const fait = await livrer(t, titre, t.text);
      log(`[rappels] ${t.id} essayé par ${d.qui}`);
      res.json({ ok: true, ...fait });
    } catch {
      res.status(502).json({ error: "l'essai n'a pas pu partir" });
    }
  });

  router.use("/rappels", (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status === 413 ? 413 : 400;
    res.status(status).json({ error: status === 413 ? "trop gros" : "requête illisible" });
  });
}
