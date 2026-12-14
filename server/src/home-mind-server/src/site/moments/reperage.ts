/**
 * Le repérage autonome (conception « widget vivant v2 » du 11 décembre 2026, dans l'atelier) : ce
 * qu'Igor remarque de lui-même dans les états des entités exposées à Assist, d'après la table par
 * type de `sources.ts`. Pur, sauf `SuiviAppareils`, la petite mémoire des cycles (en mémoire seulement).
 *
 *   media_player qui joue (titre, série, appli, avancement)   → loisirs
 *   binary_sensor problem/smoke/moisture/gas/safety/CO à on  → alerte
 *   piles sous 15 %                                         → savoir (une seule situation pour toutes)
 *   ouvertures de plus de 2 h                               → savoir (la sécurité reste à `findIssues`)
 *   lave-linge, lave-vaisselle passés de marche à fini      → savoir
 *
 * Toujours ignorées : une entité restaurée (`restored: true`, orpheline), une entité de santé, un
 * lecteur indisponible, en veille ou éteint.
 */
import { createHash } from "node:crypto";
import type { EntityState } from "../../ha/client.js";
import { cleanText } from "../device-messages.js";
import {
  APPAREILS, appareilPersonnel, CLASSES_ALERTE, CLASSES_COVER_OUVERTURE, CLASSES_OUVERTURE, classeDe, FINI_TENUE_MS, MACHINE, MOTS_ALERTE,
  OUVERTURE_LONGUE_MS, phaseAppareil, PILE_FAIBLE, restauree, sante, sorteAppareil,
} from "./sources.js";

export type NiveauTrouve = "alerte" | "savoir" | "loisirs";
export interface MediaTrouve { appli: string; titre: string; texte: string; avancement?: number }
export interface Trouve {
  id: string;
  /** L'entité (pour écouter ses changements et dédoublonner avec la veille) ; jamais journalisée ni envoyée. */
  entites: string[];
  sorte: "media" | "alerte" | "piles" | "ouverture" | "appareil";
  niveau: NiveauTrouve;
  sujet: string;
  nom: string;
  phrase: string;
  mot: string | null;
  donnees: string[];
  cle: string;
  media?: MediaTrouve;
}
export interface Reperage {
  trouves: Trouve[];
  /** Ouvertures ouvertes maintenant, et capteurs d'ouverture vus (pour la case « maison »). */
  ouvertes: number;
  capteursOuverture: number;
  piles: number;
  /** Les entités dont un changement doit relancer le calcul. */
  ecoutees: Set<string>;
}

export const hache = (x: string) => createHash("sha256").update(x).digest("hex").slice(0, 12);
export const net = (s: string, max: number) => cleanText(s.slice(0, max * 8), max, false);

export type NatureMedia = "jeu" | "musique" | "video" | "autre";
const CONSOLE = /play\s?station|\bps[2-5]\b|\bxbox\b|nintendo|\bswitch\b|steam\s?deck|console/i;
const TYPES_JEU = new Set(["game", "games", "jeu", "jeux"]);
const TYPES_MUSIQUE = new Set(["music", "musique", "playlist", "album", "track", "artist", "podcast"]);
const TYPES_VIDEO = new Set(["video", "movie", "tvshow", "episode", "channel", "film", "series"]);

/**
 * Ce qui joue : un jeu (type « game », ou n'importe quel type sur une console), de la musique, de la vidéo,
 * sinon « autre ». Sert au verbe de la phrase : on joue à un jeu, on écoute, on regarde, jamais « on lit ».
 */
export function natureMedia(e: EntityState): NatureMedia {
  const type = typeof e.attributes?.media_content_type === "string" ? e.attributes.media_content_type.trim().toLowerCase() : "";
  if (TYPES_JEU.has(type)) return "jeu";
  const marques = [e.entity_id, e.attributes?.friendly_name, e.attributes?.app_name, e.attributes?.source].filter((x): x is string => typeof x === "string").join(" ");
  if (CONSOLE.test(marques)) return "jeu";
  if (TYPES_MUSIQUE.has(type)) return "musique";
  if (TYPES_VIDEO.has(type)) return "video";
  return "autre";
}

export function nomDe(e: EntityState, max = 40): string {
  const f = e.attributes?.friendly_name;
  return net(typeof f === "string" && f.trim() ? f : e.entity_id.split(".")[1] ?? e.entity_id, max) || "Entité";
}

const texteAttr = (e: EntityState, k: string, max: number): string => {
  const v = e.attributes?.[k];
  return typeof v === "string" ? net(v, max) : "";
};
const nombreAttr = (e: EntityState, k: string): number | undefined => {
  const v = e.attributes?.[k];
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
};
const depuisMs = (iso: string | undefined, now: number): number => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? Math.max(0, now - t) : 0;
};
const sujetDe = (e: EntityState): string => (MACHINE.test(e.entity_id) || MACHINE.test(String(e.attributes?.friendly_name ?? "")) ? "homelab" : "maison");

/** L'avancement d'un média qui joue (0..1), si la position et la durée sont connues. */
export function avancementDe(e: EntityState, now: number): number | undefined {
  const pos = nombreAttr(e, "media_position"), duree = nombreAttr(e, "media_duration");
  if (pos === undefined || duree === undefined || duree <= 0) return undefined;
  const maj = e.attributes?.media_position_updated_at;
  const t = typeof maj === "string" ? Date.parse(maj) : NaN;
  const ecoule = e.state === "playing" && Number.isFinite(t) ? Math.max(0, (now - t) / 1000) : 0;
  return Math.round(Math.min(1, Math.max(0, (pos + ecoule) / duree)) * 100) / 100;
}

/** La mémoire des cycles des appareils : vu en marche, puis fini. En mémoire seulement. */
export class SuiviAppareils {
  private readonly enMarche = new Map<string, number>();
  private readonly finis = new Map<string, number>();

  /** Lit les états du tour ; rend les sortes d'appareils finies depuis moins de 2 h. */
  observer(etats: readonly EntityState[], now: number): Map<string, number> {
    const vus = new Set<string>();
    for (const e of etats) {
      if (restauree(e) || appareilPersonnel(e)) continue;
      const a = sorteAppareil(e);
      if (!a) continue;
      const phase = phaseAppareil(e);
      if (!phase) continue;
      vus.add(e.entity_id);
      if (phase === "marche") {
        this.enMarche.set(e.entity_id, now);
        this.finis.delete(a.sorte);
      } else if (this.enMarche.has(e.entity_id)) {
        this.enMarche.delete(e.entity_id);
        this.finis.set(a.sorte, now);
      }
    }
    for (const id of [...this.enMarche.keys()]) if (!vus.has(id)) this.enMarche.delete(id);
    for (const [s, t] of [...this.finis]) if (now - t >= FINI_TENUE_MS || now < t) this.finis.delete(s);
    return new Map(this.finis);
  }
}

export function reperer(etats: readonly EntityState[], now: number, finis: ReadonlyMap<string, number> = new Map()): Reperage {
  const trouves: Trouve[] = [];
  const ecoutees = new Set<string>();
  const piles: Array<{ id: string; nom: string; v: number | null }> = [];
  let ouvertes = 0, capteursOuverture = 0;

  for (const e of etats) {
    if (!e || typeof e.entity_id !== "string" || typeof e.state !== "string") continue;
    if (restauree(e) || sante(e) || appareilPersonnel(e)) continue;
    const domaine = e.entity_id.split(".")[0];
    const cls = classeDe(e);
    const etat = e.state.trim().toLowerCase();

    if (domaine === "media_player") {
      ecoutees.add(e.entity_id);
      if (etat !== "playing") continue; // indisponible, en veille, éteint, en pause : rien
      const nom = nomDe(e);
      const titre = texteAttr(e, "media_title", 60), serie = texteAttr(e, "media_series_title", 40);
      const appli = texteAttr(e, "app_name", 30) || texteAttr(e, "source", 30);
      const ce = [serie, titre].filter(Boolean).join(" · ");
      const avancement = avancementDe(e, now);
      const id = `media-${hache(e.entity_id)}`;
      const nature = natureMedia(e);
      // Le verbe suit ce qui joue : un jeu se joue, une musique s'écoute, une vidéo se regarde (jamais « lisez »).
      const verbe = nature === "jeu" ? "Vous jouez à" : nature === "musique" ? "Vous écoutez" : nature === "video" ? "Vous regardez" : "";
      const ceTitre = nature === "jeu" ? titre || serie : ce;
      const dit = verbe && ceTitre ? `${verbe} ${ceTitre} sur ${nom}` : "";
      trouves.push({
        id, entites: [e.entity_id], sorte: "media", niveau: "loisirs", sujet: "loisirs", nom,
        phrase: net(nature === "jeu" ? (dit || `${nom} : en jeu`) : ce ? `${nom} : ${ce}` : `${nom} : en lecture`, 200), mot: titre || null,
        donnees: ["Sujet : loisirs", `${dit || `En lecture sur ${nom}${ce ? ` : ${ce}` : ""}`}${appli ? ` (${appli})` : ""}`],
        cle: `${id}|loisirs|${titre}|${serie}`,
        media: { appli: appli || nom, titre: titre || serie || "En lecture", texte: ce || nom, ...(avancement !== undefined ? { avancement } : {}) },
      });
      continue;
    }

    if (domaine === "binary_sensor") {
      if (CLASSES_ALERTE.has(cls)) {
        ecoutees.add(e.entity_id);
        if (etat !== "on") continue;
        const nom = nomDe(e), quoi = MOTS_ALERTE[cls] ?? "alerte";
        const id = `alerte-${hache(e.entity_id)}`;
        trouves.push({
          id, entites: [e.entity_id], sorte: "alerte", niveau: "alerte", sujet: "maison", nom,
          phrase: net(`${nom} : ${quoi}`, 200), mot: null, donnees: ["Sujet : maison", `${nom} : ${quoi}`], cle: `${id}|alerte`,
        });
        continue;
      }
      if (CLASSES_OUVERTURE.has(cls)) {
        ecoutees.add(e.entity_id);
        capteursOuverture++;
        if (etat === "on") {
          ouvertes++;
          ouvertureLongue(e, now, trouves);
        }
        continue;
      }
      if (cls === "battery" && etat === "on") piles.push({ id: e.entity_id, nom: nomDe(e), v: null });
      continue;
    }

    if (domaine === "cover" && CLASSES_COVER_OUVERTURE.has(cls)) {
      ecoutees.add(e.entity_id);
      capteursOuverture++;
      if (etat === "open") {
        ouvertes++;
        ouvertureLongue(e, now, trouves);
      }
      continue;
    }

    if (domaine === "sensor" && cls === "battery" && e.attributes?.unit_of_measurement === "%") {
      const v = Number(e.state);
      if (Number.isFinite(v) && v < PILE_FAIBLE) piles.push({ id: e.entity_id, nom: nomDe(e), v });
      continue;
    }

    if (sorteAppareil(e) && phaseAppareil(e)) ecoutees.add(e.entity_id);
  }

  if (piles.length) {
    piles.sort((a, b) => (a.v ?? 0) - (b.v ?? 0) || a.id.localeCompare(b.id));
    const p = piles[0];
    const phrase = piles.length === 1
      ? `Pile faible : ${p.nom}${p.v !== null ? ` (${Math.round(p.v)} %)` : ""}`
      : `${piles.length} piles faibles : ${piles.slice(0, 3).map((x) => x.nom).join(", ")}${piles.length > 3 ? "…" : ""}`;
    trouves.push({
      id: "piles", entites: piles.map((x) => x.id), sorte: "piles", niveau: "savoir", sujet: "maison", nom: "Piles",
      phrase: net(phrase, 200), mot: null, donnees: ["Sujet : maison", phrase],
      cle: `piles|${hache(piles.map((x) => x.id).sort().join(","))}`,
    });
  }

  for (const a of APPAREILS) {
    if (!finis.has(a.sorte)) continue;
    const id = `appareil-${a.sorte}`;
    const phrase = `${a.nom} : terminé`;
    trouves.push({
      id, entites: [], sorte: "appareil", niveau: "savoir", sujet: "maison", nom: a.nom,
      phrase, mot: "terminé", donnees: ["Sujet : maison", `Le ${a.nom.toLowerCase()} a fini son cycle`], cle: `${id}|${finis.get(a.sorte)}`,
    });
  }

  return { trouves, ouvertes, capteursOuverture, piles: piles.length, ecoutees };
}

function ouvertureLongue(e: EntityState, now: number, trouves: Trouve[]): void {
  const ms = depuisMs(e.last_changed, now);
  if (ms < OUVERTURE_LONGUE_MS) return;
  const nom = nomDe(e), h = Math.floor(ms / 3_600_000);
  const id = `ouverture-${hache(e.entity_id)}`;
  trouves.push({
    id, entites: [e.entity_id], sorte: "ouverture", niveau: "savoir", sujet: sujetDe(e), nom,
    phrase: net(`${nom} : ouvert depuis ${h} h`, 200), mot: `${h} h`,
    donnees: ["Sujet : maison", `${nom} ouvert depuis ${h} h`], cle: `${id}|savoir`,
  });
}
