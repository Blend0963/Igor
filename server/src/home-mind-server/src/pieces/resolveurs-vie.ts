/**
 * Les pièces de la vie de la maison (conception du 12 décembre 2026 § 7 « conversation totale », croquis 131) :
 * `agenda`, `taches`, `courses`, `page`, `suivi`. Le modèle choisit, le serveur remplit : les données viennent de
 * l'agenda d'Igor et des notes, pour la personne du tour (`ctx.personne`), sinon le propriétaire d'Igor (le mur,
 * clé présente).
 *
 * Règles :
 * - une note fermée à Igor (`igor: "fermee"`) n'est jamais montrée par une pièce : le modèle n'a pas pu la voir ;
 * - le `resume` (ce que le modèle relit de l'écran) ne porte que des comptes, jamais un titre de rendez-vous ni
 *   un élément de liste ;
 * - `page` ne lit pas la page (le navigateur du mur et le relais le font) : elle montre le site et le titre donné.
 * - `suivi` : un gabarit écrit une fois par le modèle, une ligne par élément, `Libellé : {source}` où source vaut
 *   `{taches:Liste}` (« 3/7 faits »), `{reste:Liste}` (les 3 premiers à faire), `{agenda:mot}` (la prochaine
 *   échéance dont le titre contient le mot, 90 jours) ; une ligne sans accolades reste du texte.
 */
import { adresseAcceptable, hotesMaison } from "../site/lecture/fetch-sur.js";
import type { Agenda, Occurrence } from "../agenda/agenda.js";
import { ajouterJours, versLocal, versUtc } from "../agenda/temps.js";
import type { Note, NotesStore } from "../notes/store.js";
import { cases } from "../notes/markdown.js";
import { enregistrerResolveur, type ContexteResolution, type Resolution } from "./resolveurs.js";

export interface AccesVie {
  agenda?: Agenda;
  notes?: NotesStore;
  proprietaire: () => string | undefined;
  fuseau: () => string;
}

let acces: AccesVie | undefined;

/** Posé par le cœur au démarrage (coeur.ts). */
export function setVieAcces(a: AccesVie | undefined): void {
  acces = a;
}

const personneDe = (ctx: ContexteResolution): string | undefined =>
  (ctx.personne && ctx.personne !== "maison" ? ctx.personne : undefined) ?? acces?.proprietaire();

const plier = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Le début et la fin d'un jour de la maison. */
export function bornesDuJour(jour: string | undefined, now: number, tz: string): { de: number; a: number; date: string } {
  const ici = versLocal(now, tz);
  let l = { a: ici.a, m: ici.m, j: ici.j, h: 0, mi: 0 };
  if (jour === "demain") l = ajouterJours(l, 1);
  else if (jour && /^\d{4}-\d{2}-\d{2}$/.test(jour)) {
    const [a, m, j] = jour.split("-").map(Number);
    l = { a, m, j, h: 0, mi: 0 };
  }
  const de = versUtc(l, tz);
  const a = versUtc(ajouterJours(l, 1), tz);
  return { de, a, date: `${l.a}-${String(l.m).padStart(2, "0")}-${String(l.j).padStart(2, "0")}` };
}

const heure = (ms: number, tz: string): string => {
  const l = versLocal(ms, tz);
  return `${String(l.h).padStart(2, "0")}:${String(l.mi).padStart(2, "0")}`;
};

/** Les rendez-vous de la personne du tour entre deux instants (ms), triés ; undefined si l'agenda n'est pas branché. */
export function occurrencesAgenda(ctx: ContexteResolution, de: number, a: number): Occurrence[] | undefined {
  const p = personneDe(ctx);
  if (!acces?.agenda || !p) return undefined;
  return acces.agenda.occurrences(p, de, a).sort((x, y) => x.debut - y.debut);
}

export async function resoudreAgenda(ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> {
  const p = personneDe(ctx);
  if (!acces?.agenda || !p) return { ok: false, erreur: "L'agenda n'est pas disponible ici." };
  const tz = acces.fuseau();
  const now = ctx.now();
  const { de, a, date } = bornesDuJour(typeof ref.jour === "string" ? ref.jour : undefined, now, tz);
  const occ = acces.agenda.occurrences(p, de, a).sort((x, y) => x.debut - y.debut).slice(0, 30);
  const evenements = occ.map((o: Occurrence) => ({
    id: o.id, titre: o.titre.slice(0, 120), journee: o.journee,
    ...(o.journee ? {} : { debut: heure(o.debut, tz), fin: heure(o.fin, tz) }),
    ...(o.lieu ? { lieu: o.lieu.slice(0, 80) } : {}),
    passe: o.fin <= now, enCours: o.debut <= now && o.fin > now,
    ...(o.notes && /https:\/\/\S+/.test(o.notes) ? { lien: /https:\/\/[^\s<>"]+/.exec(o.notes)![0].slice(0, 500) } : {}),
  }));
  const prochain = occ.find((o) => !o.journee && o.debut > now);
  return {
    ok: true,
    donnees: { date, evenements, ...(prochain ? { prochain: prochain.id } : {}) },
    resume: `agenda du ${date} : ${evenements.length} rendez-vous`,
    titre: ref.jour === "demain" ? "Demain" : "Aujourd'hui",
  };
}

/** Une liste lisible par les pièces : une liste à cases, pas fermée à Igor, hors corbeille. */
function listes(p: string): Note[] {
  return (acces?.notes?.lister(p) ?? []).filter((n) => !n.supprimee && n.igor !== "fermee" && (n.sorte === "liste" || cases(n.corps).length > 0));
}

export function trouverListe(p: string, nom: string | undefined, defaut: string, commune = false): Note | undefined {
  const toutes = listes(p);
  const cherche = plier(nom || defaut);
  return toutes.find((n) => plier(n.titre) === cherche) ?? toutes.find((n) => plier(n.titre).includes(cherche)) ?? (commune ? toutes.find((n) => n.commune) : undefined);
}

function resoudreListe(defaut: string, commune: boolean) {
  return async (ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> => {
    const p = personneDe(ctx);
    if (!acces?.notes || !p) return { ok: false, erreur: "Les listes ne sont pas disponibles ici." };
    const n = trouverListe(p, typeof ref.liste === "string" ? ref.liste : undefined, defaut, commune);
    if (!n) return { ok: true, donnees: { liste: null, nom: String(ref.liste ?? defaut), elements: [] }, resume: `liste « ${defaut} » introuvable`, titre: String(ref.liste ?? defaut) };
    const elements = cases(n.corps).slice(0, 60).map((c) => ({ ligne: c.ligne, texte: c.texte.slice(0, 200), coche: c.coche }));
    const restant = elements.filter((e) => !e.coche).length;
    return {
      ok: true,
      donnees: { liste: n.id, nom: n.local ? "Liste privée" : n.titre.slice(0, 60), version: n.version, elements },
      resume: `liste : ${restant} à faire sur ${elements.length}`,
      titre: n.local ? "Liste privée" : n.titre.slice(0, 40),
    };
  };
}

export async function resoudrePage(ref: Record<string, unknown>): Promise<Resolution> {
  // Publique seulement (https, 443, ni nom local ni adresse privée, ni la maison) : la pièce s'ouvre dans le vrai
  // navigateur du mur, et l'adresse vient du modèle. La route d'ouverture revérifie en résolvant le nom.
  const u = adresseAcceptable(String(ref.url ?? ""));
  if (!u || hotesMaison().includes(u.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase())) return { ok: false, erreur: "Adresse refusée (seules les pages publiques s'ouvrent ici)." };
  return { ok: true, donnees: { url: u.toString(), site: u.hostname.replace(/^www\./, "") }, resume: `page de ${u.hostname}`, titre: u.hostname.replace(/^www\./, "") };
}

export interface LigneSuivi { libelle: string; valeur: string; ton?: "fait" | "attention" }

/** Remplit un gabarit de suivi (voir l'en-tête). */
export function remplirSuivi(gabarit: string, p: string, now: number, tz: string): LigneSuivi[] {
  const lignes: LigneSuivi[] = [];
  for (const brut of gabarit.split(/\n/).slice(0, 12)) {
    const ligne = brut.trim();
    if (!ligne) continue;
    const m = /^(.{1,60}?)\s*:\s*\{(taches|reste|agenda):([^}]{1,60})\}\s*$/.exec(ligne);
    if (!m) { lignes.push({ libelle: ligne.slice(0, 120), valeur: "" }); continue; }
    const [, libelle, source, arg] = m;
    if (source === "agenda") {
      const occ = acces?.agenda?.occurrences(p, now, now + 90 * 86_400_000).filter((o) => plier(o.titre).includes(plier(arg))).sort((a, b) => a.debut - b.debut)[0];
      if (!occ) { lignes.push({ libelle, valeur: "aucune échéance" }); continue; }
      const l = versLocal(occ.debut, tz);
      const jours = Math.ceil((occ.debut - now) / 86_400_000);
      lignes.push({ libelle, valeur: `${String(l.j).padStart(2, "0")}/${String(l.m).padStart(2, "0")} (dans ${jours} j)`, ...(jours <= 7 ? { ton: "attention" as const } : {}) });
      continue;
    }
    const n = trouverListe(p, arg, arg);
    if (!n) { lignes.push({ libelle, valeur: "liste introuvable" }); continue; }
    const c = cases(n.corps);
    const faits = c.filter((x) => x.coche).length;
    if (source === "taches") lignes.push({ libelle, valeur: `${faits}/${c.length} faits`, ...(c.length && faits === c.length ? { ton: "fait" as const } : {}) });
    else {
      const reste = c.filter((x) => !x.coche).slice(0, 3).map((x) => x.texte.slice(0, 40));
      lignes.push({ libelle, valeur: reste.length ? reste.join(", ") : "rien", ...(reste.length ? {} : { ton: "fait" as const }) });
    }
  }
  return lignes;
}

export async function resoudreSuivi(ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> {
  const p = personneDe(ctx);
  if (!acces || !p) return { ok: false, erreur: "Le suivi n'est pas disponible ici." };
  const lignes = remplirSuivi(String(ref.gabarit ?? ""), p, ctx.now(), acces.fuseau());
  return { ok: true, donnees: { lignes }, resume: `suivi de ${lignes.length} ligne(s)` };
}

export function enregistrerResolveursVie(): void {
  enregistrerResolveur("agenda", resoudreAgenda);
  enregistrerResolveur("taches", resoudreListe("Travail", false));
  enregistrerResolveur("courses", resoudreListe("Courses", true));
  enregistrerResolveur("page", resoudrePage);
  enregistrerResolveur("suivi", resoudreSuivi);
}

enregistrerResolveursVie();
