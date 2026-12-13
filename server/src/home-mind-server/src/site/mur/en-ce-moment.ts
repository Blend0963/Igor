/**
 * « En ce moment » sur l'accueil du mur (planches 1 à 3) : au plus trois cartes, du plus urgent au moins urgent,
 * le reste derrière « et N autres ». Module pur : il ne lit ni fichier ni horloge, tout lui arrive en paramètre
 * (les états lisibles par le rôle, la table des transitions, l'agenda, la musique, les minuteurs, les épinglés,
 * les réglages de `mur-moments.json`, la mémoire des « Plus tard », l'heure).
 *
 * Ordre et durées (le tableau de la planche 3) :
 *   sonnette    1 min                                  alerte    tant qu'elle dure (« Plus tard » : 10 min)
 *   fin         10 min après l'arrêt                   bientôt   dès 1 h avant
 *   proposition d'Igor (propositions.ts)               en cours  tant que ça dure
 *   épinglé     jusqu'à ce qu'on l'enlève
 *
 * L'identifiant d'une sonnette ou d'une alerte porte l'heure de son passage à « on » : une nouvelle sonnerie, un
 * nouveau déclenchement, est un nouveau moment, même si le précédent a été mis de côté.
 *
 * Jamais un moment au titre vide, jamais un bouton sans texte, jamais plus de trois boutons. Les identifiants
 * des moments sont opaques (une empreinte), jamais un identifiant d'entité ; la page répond par `choix`, et la
 * suite (la fiche, l'écran, l'action) se décide côté cœur, au toucher (`POST /toile/moment/repondre`).
 */
import { createHash } from "node:crypto";
import type { EtatHa } from "../../pieces/resolveurs.js";
import type { MemoireMur } from "./memoire-mur.js";
import { nomDe } from "./maison.js";
import type { Transitions } from "./transitions.js";

export type GenreMoment = "sonnette" | "alerte" | "fin" | "bientot" | "en_cours" | "epingle" | "proposition";
export type Choix = "oui" | "non" | "plus_tard";

export interface Bouton {
  libelle: string;
  /** La réponse que la page envoie à `POST /toile/moment/repondre`. */
  choix?: Choix;
  /** Ou un jeton opaque d'action (`POST /pieces/agir`). */
  jeton?: string;
  lourd?: boolean;
}

export interface MomentMur {
  id: string;
  genre: GenreMoment;
  titre: string;
  sous_titre?: string;
  icone: string;
  camera?: string;
  boutons: Bouton[];
  jusqua?: number;
}

/** Un moment et l'entité qu'il regarde (pour « Voir » ; jamais rendue à la page). */
export interface Candidat {
  moment: MomentMur;
  entite?: string;
}

export interface RendezVousMoment {
  titre: string;
  debut: number;
  journee: boolean;
}

export interface ReglagesMoments {
  /** Les `binary_sensor` de sonnette. */
  sonnettes: string[];
  /** Des entités d'alerte en plus de celles par défaut. */
  alertes?: string[];
  /** Les machines dont la fin compte (lave-linge, lave-vaisselle…). */
  fins?: string[];
}

export interface Musique {
  titre: string;
  sous_titre?: string;
}

export interface Minuteur {
  id: string;
  titre: string;
  fin: number;
}

export interface Epingle {
  id: string;
  titre: string;
}

export interface EntreeMoments {
  etats: readonly EtatHa[];
  lisible: (id: string) => boolean;
  transitions: Pick<Transitions, "depuis" | "avant" | "origine">;
  agenda: readonly RendezVousMoment[];
  musique?: Musique;
  minuteurs: readonly Minuteur[];
  epingles: readonly Epingle[];
  reglages: ReglagesMoments;
  memoire: MemoireMur;
  /** `maison-eteinte.json › alarmes` : elles déclenchent déjà l'alarme plein écran, pas une carte. */
  alarmes?: readonly string[];
  now: number;
  /** La proposition d'Igor du moment (propositions.ts), s'il y en a une. */
  proposition?: MomentMur;
}

export const MOMENTS_MAX = 3;
export const SONNETTE_MS = 60_000;
export const FIN_MS = 10 * 60_000;
export const BIENTOT_MS = 3_600_000;
export const PLUS_TARD_MS = 3_600_000;
/** « Plus tard » sur une alerte (fumée, gaz, eau, alarme) : elle revient après 10 minutes, jamais une heure. */
export const PLUS_TARD_ALERTE_MS = 10 * 60_000;

const ORDRE: readonly GenreMoment[] = ["sonnette", "alerte", "fin", "bientot", "proposition", "en_cours", "epingle"];
const CLASSES_ALERTE: Readonly<Record<string, string>> = {
  smoke: "mdi:smoke-detector-variant-alert",
  moisture: "mdi:water-alert",
  gas: "mdi:gas-burner",
  carbon_monoxide: "mdi:molecule-co",
};
const ETATS_ALERTE = new Set(["on", "triggered", "problem"]);
const ETATS_ARRET = new Set(["off", "idle", "standby", "stopped"]);

export const idDe = (genre: string, cle: string): string => `${genre}-${createHash("sha1").update(cle).digest("hex").slice(0, 12)}`;
const domaine = (id: string): string => id.slice(0, id.indexOf("."));
const net = (s: string, n: number): string => s.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);

/** « 5 min », « 2 h », « 1 h 20 ». */
export function dureeFr(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60_000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r}` : `${h} h`;
}

/** Ce qui joue (le premier lecteur lisible en lecture). */
export function musiqueDe(etats: readonly EtatHa[], lisible: (id: string) => boolean): Musique | undefined {
  for (const e of etats) {
    if (domaine(e.entity_id) !== "media_player" || e.state !== "playing" || !lisible(e.entity_id)) continue;
    const t = typeof e.attributes?.media_title === "string" ? net(e.attributes.media_title, 80) : "";
    const a = typeof e.attributes?.media_artist === "string" ? net(e.attributes.media_artist, 80) : "";
    if (t) return { titre: t, sous_titre: a || nomDe(e) };
    return { titre: nomDe(e) };
  }
  return undefined;
}

/** Les minuteurs en route (`timer.*` actifs dont la fin est à venir, dans la journée). */
export function minuteursDe(etats: readonly EtatHa[], lisible: (id: string) => boolean, now: number): Minuteur[] {
  const r: Minuteur[] = [];
  for (const e of etats) {
    if (domaine(e.entity_id) !== "timer" || e.state !== "active" || !lisible(e.entity_id)) continue;
    const fin = typeof e.attributes?.finishes_at === "string" ? Date.parse(e.attributes.finishes_at) : Number.NaN;
    if (!Number.isFinite(fin) || fin <= now || fin > now + 86_400_000) continue;
    r.push({ id: e.entity_id, titre: nomDe(e), fin });
  }
  return r.sort((a, b) => a.fin - b.fin);
}

function alerteDe(e: EtatHa, extra: ReadonlySet<string>): { icone: string } | undefined {
  const d = domaine(e.entity_id);
  const classe = typeof e.attributes?.device_class === "string" ? e.attributes.device_class : "";
  if (d === "binary_sensor" && e.state === "on" && CLASSES_ALERTE[classe]) return { icone: CLASSES_ALERTE[classe] };
  if (d === "alarm_control_panel" && e.state === "triggered") return { icone: "mdi:shield-alert" };
  if (extra.has(e.entity_id) && ETATS_ALERTE.has(e.state)) return { icone: "mdi:alert" };
  return undefined;
}

const valide = (c: Candidat): boolean => c.moment.titre.trim() !== "" && c.moment.id !== "";

function propre(c: Candidat): Candidat {
  const boutons = c.moment.boutons.filter((b) => b.libelle.trim() !== "").slice(0, 3);
  return { ...c, moment: { ...c.moment, boutons } };
}

/** Tous les moments possibles, du plus urgent au moins urgent, sans le plafond de trois. */
export function candidatsDuMur(e: EntreeMoments): Candidat[] {
  const { now } = e;
  const par: Record<GenreMoment, Candidat[]> = { sonnette: [], alerte: [], fin: [], bientot: [], proposition: [], en_cours: [], epingle: [] };
  const etat = new Map(e.etats.map((x) => [x.entity_id, x]));
  const lu = (id: string): EtatHa | undefined => {
    const x = etat.get(id);
    return x && e.lisible(id) ? x : undefined;
  };

  for (const id of new Set(e.reglages.sonnettes)) {
    const x = lu(id);
    const depuis = e.transitions.depuis(id);
    if (!x || x.state !== "on" || depuis === undefined || now - depuis >= SONNETTE_MS || now < depuis) continue;
    const nom = nomDe(x);
    par.sonnette.push({ entite: id, moment: { id: idDe("sonnette", `${id}|${e.transitions.origine(id)}`), genre: "sonnette", titre: "On sonne", sous_titre: nom, icone: "mdi:bell-ring", boutons: [{ libelle: "Ignorer", choix: "non" }], jusqua: depuis + SONNETTE_MS } });
  }

  const alarmes = new Set(e.alarmes ?? []);
  const extra = new Set(e.reglages.alertes ?? []);
  for (const x of e.etats) {
    if (alarmes.has(x.entity_id) || !e.lisible(x.entity_id)) continue;
    const a = alerteDe(x, extra);
    if (!a) continue;
    const depuis = e.transitions.depuis(x.entity_id);
    par.alerte.push({ entite: x.entity_id, moment: { id: idDe("alerte", `${x.entity_id}|${e.transitions.origine(x.entity_id) ?? ""}`), genre: "alerte", titre: nomDe(x), ...(depuis !== undefined && depuis <= now ? { sous_titre: `depuis ${dureeFr(now - depuis)}` } : {}), icone: a.icone, boutons: [{ libelle: "Voir", choix: "oui" }, { libelle: "Plus tard", choix: "plus_tard" }] } });
  }
  par.alerte.sort((a, b) => (e.transitions.depuis(a.entite!) ?? now) - (e.transitions.depuis(b.entite!) ?? now));

  for (const id of new Set(e.reglages.fins ?? [])) {
    const x = lu(id);
    const depuis = e.transitions.depuis(id);
    if (!x || !ETATS_ARRET.has(x.state) || depuis === undefined || now < depuis || now - depuis >= FIN_MS) continue;
    // Une fin, c'est une machine vue en marche puis arrêtée : un retour de unavailable ou unknown (Home Assistant
    // qui redémarre) n'en est pas une.
    const avant = e.transitions.avant(id);
    if (avant === undefined || ETATS_ARRET.has(avant) || avant === "unavailable" || avant === "unknown") continue;
    par.fin.push({ entite: id, moment: { id: idDe("fin", `${id}|${e.transitions.origine(id)}`), genre: "fin", titre: `${nomDe(x)} : terminé`, sous_titre: `il y a ${dureeFr(now - depuis)}`, icone: "mdi:check-circle-outline", boutons: [{ libelle: "OK", choix: "non" }], jusqua: depuis + FIN_MS } });
  }
  par.fin.sort((a, b) => (b.moment.jusqua ?? 0) - (a.moment.jusqua ?? 0));

  for (const r of [...e.agenda].sort((a, b) => a.debut - b.debut)) {
    const titre = net(r.titre, 80);
    if (!titre || r.journee || r.debut < now || r.debut - now > BIENTOT_MS) continue;
    par.bientot.push({ moment: { id: idDe("bientot", `${titre}|${r.debut}`), genre: "bientot", titre, sous_titre: `dans ${dureeFr(r.debut - now)}`, icone: "mdi:calendar-clock", boutons: [], jusqua: r.debut } });
  }

  if (e.proposition) par.proposition.push({ moment: e.proposition });

  if (e.musique && net(e.musique.titre, 80)) {
    par.en_cours.push({ moment: { id: idDe("en_cours", "musique"), genre: "en_cours", titre: net(e.musique.titre, 80), ...(e.musique.sous_titre && net(e.musique.sous_titre, 80) ? { sous_titre: net(e.musique.sous_titre, 80) } : {}), icone: "mdi:music", boutons: [] } });
  }
  for (const m of [...e.minuteurs].sort((a, b) => a.fin - b.fin)) {
    const titre = net(m.titre, 80);
    if (!titre || m.fin <= now) continue;
    par.en_cours.push({ moment: { id: idDe("en_cours", `minuteur|${m.id}`), genre: "en_cours", titre, sous_titre: `reste ${dureeFr(m.fin - now)}`, icone: "mdi:timer-sand", boutons: [], jusqua: m.fin } });
  }

  for (const p of e.epingles) {
    const titre = net(p.titre, 80);
    if (!titre) continue;
    par.epingle.push({ moment: { id: `epingle-${p.id}`.slice(0, 100), genre: "epingle", titre, icone: "mdi:pin", boutons: [{ libelle: "Retirer", choix: "non" }] } });
  }

  const vus = new Set<string>();
  const tous: Candidat[] = [];
  for (const g of ORDRE) {
    for (const c of par[g]) {
      const p = propre(c);
      if (!valide(p) || vus.has(p.moment.id) || e.memoire.masque(p.moment.id, now)) continue;
      if (p.moment.jusqua !== undefined && p.moment.jusqua < now) continue;
      vus.add(p.moment.id);
      tous.push(p);
    }
  }
  return tous;
}

/** Les trois moments à montrer, et combien d'autres restent derrière « et N autres ». */
export function momentsDuMur(e: EntreeMoments): { moments: MomentMur[]; autres: number } {
  const tous = candidatsDuMur(e);
  return { moments: tous.slice(0, MOMENTS_MAX).map((c) => c.moment), autres: Math.max(0, tous.length - MOMENTS_MAX) };
}
