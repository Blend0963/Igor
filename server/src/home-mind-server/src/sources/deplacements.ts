/**
 * Les déplacements lus à voix haute (0.96.1, demande de l'utilisateur du 16 décembre 2026) : jusqu'ici, un trajet ou
 * des horaires n'existaient que comme pièces du mur, et le modèle devinait (« environ 1 h 30 », depuis Paris).
 *
 *   trajet({destination, depart?})  → la durée réelle en voiture (trafic), en transports, à pied et à vélo, et la
 *                                     distance en voiture, depuis la maison sauf départ nommé (pieces/itineraire-modes.ts)
 *   horaires({ligne?, sens?})       → les prochains départs d'une ligne à l'arrêt le plus proche de la maison qui la
 *                                     dessert, par sens (site/mur/passages.ts `horaires`)
 *
 * Lecture seule : rien ne change dans la maison, aucun réglage du mur n'est gardé. La maison part arrondie comme pour
 * le mur (trajet : au millième ; recherche du lieu : biais au centième). Ne lève jamais.
 */
import type { ToolDefinition } from "../llm/tool-definitions.js";
import { chercher, type GeoItineraire } from "../pieces/itineraire.js";
import { trajetQuatreModes, type ModeCalcule } from "../pieces/itineraire-modes.js";
import { horairesPresDeLaMaison, type Depart, type Horaires } from "../site/mur/passages.js";

export const TRAJET = "trajet";
export const HORAIRES = "horaires";

export const DEPLACEMENTS_TOOL_DEFS: ToolDefinition[] = [
  {
    name: TRAJET,
    description:
      "The real travel time to a place, computed now: by car (with live traffic, and the distance), by public transport, on foot and by bike. " +
      "It starts from home unless the person names another starting point. Use it for « combien de temps pour aller à Orléans ? », « c'est à " +
      "quelle distance ? », « il me faut combien de temps en transports pour aller au travail ? ». Pass the place as heard. Never guess a " +
      "duration or a distance: call this.",
    parameters: {
      type: "object",
      properties: {
        destination: { type: "string", description: "Where to go, as heard (a town, an address, a shop, a station)." },
        depart: { type: "string", description: "Only when the person names another starting point than home." },
      },
      required: ["destination"],
    },
  },
  {
    name: HORAIRES,
    description:
      "The next departures of a public transport line at the stop nearest home that serves it (live times). Use it for « la ligne J, c'est " +
      "dans combien de temps ? », « le prochain train pour Saint-Lazare », « le prochain bus ». `ligne`: the line as heard (J, RER A, 258). " +
      "`sens`: a direction or terminus only when the person says one; without it both directions come back. Without a line: the departures " +
      "of the nearest stop. Never guess a timetable: call this.",
    parameters: {
      type: "object",
      properties: {
        ligne: { type: "string", description: "The line, e.g. J, RER A, 258." },
        sens: { type: "string", description: "A direction or terminus, only when said (e.g. Saint-Lazare)." },
      },
      required: [],
    },
  },
];

const NOMS = new Set([TRAJET, HORAIRES]);
export const isDeplacementsOutil = (name: string): boolean => NOMS.has(name);

type Etat = { entity_id: string; attributes?: Record<string, unknown> };
export interface DepsDeplacements {
  geo?: GeoItineraire;
  etats: () => Promise<readonly Etat[]>;
  horaires?: (d: { ligne?: string; sens?: string }) => Promise<Horaires>;
}

let deps: DepsDeplacements | undefined;
/** Branché au démarrage (index.ts), avec le relais d'igor-geo et les états de Home Assistant. */
export function brancherDeplacements(d: DepsDeplacements | undefined): void {
  deps = d;
}

const nombre = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const texte = (x: unknown, n: number): string => (typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");

async function maison(d: DepsDeplacements): Promise<{ lat: number; lon: number } | undefined> {
  const z = (await d.etats()).find((e) => e.entity_id === "zone.home");
  const lat = z?.attributes?.latitude, lon = z?.attributes?.longitude;
  return nombre(lat) && nombre(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : undefined;
}

/** « 1 h 32 », « 45 min ». */
export function duree(min: number): string {
  const m = Math.max(1, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${String(r).padStart(2, "0")}` : `${h} h`;
}

const NOM_MODE: Record<ModeCalcule["mode"], string> = { voiture: "en voiture", transports: "en transports", pied: "à pied", velo: "à vélo" };

/** Les modes calculés, en une phrase par mode (la distance en voiture quand elle est connue). */
export function phrasesTrajet(modes: readonly ModeCalcule[]): string[] {
  return modes.map((m) => {
    let p = `${NOM_MODE[m.mode]} : ${duree(m.minutes)}`;
    if (m.mode === "voiture" && nombre(m.distance_m) && m.distance_m > 0) p += ` (${m.distance_m >= 10_000 ? Math.round(m.distance_m / 1000) : Math.round(m.distance_m / 100) / 10} km)`;
    if (m.mode === "voiture" && nombre(m.retard_min) && m.retard_min >= 5) p += `, dont ${duree(m.retard_min)} de bouchons`;
    if (m.mode === "transports" && m.options[0]) {
      const o = m.options[0];
      const lignes = o.lines.map((l) => l.line).filter(Boolean).slice(0, 3).join(", ");
      if (lignes) p += ` (${lignes}${o.transfers ? `, ${o.transfers} correspondance${o.transfers > 1 ? "s" : ""}` : ""}${o.dep ? `, départ ${o.dep}` : ""})`;
    }
    return p;
  });
}

/** Les départs regroupés par sens : « vers Saint-Lazare dans 6 et 21 min ». */
export function phrasesHoraires(departs: readonly Depart[]): string[] {
  const parSens = new Map<string, { ligne: string; mins: number[] }>();
  for (const d of departs) {
    const cle = `${d.ligne}|${d.direction}`;
    const g = parSens.get(cle) ?? { ligne: d.ligne || d.mode, mins: [] };
    if (g.mins.length < 3) g.mins.push(Math.max(0, Math.round(d.min)));
    parSens.set(cle, g);
  }
  return [...parSens.entries()].map(([cle, g]) => {
    const dir = cle.slice(cle.indexOf("|") + 1);
    const quand = g.mins.map((m) => (m === 0 ? "à l'instant" : String(m)));
    const liste = quand.length > 1 ? `${quand.slice(0, -1).join(", ")} et ${quand[quand.length - 1]}` : quand[0];
    return `ligne ${g.ligne}${dir ? ` vers ${dir}` : ""} : dans ${liste}${g.mins.some((m) => m > 0) ? " min" : ""}`;
  });
}

/** Exécute `trajet` ou `horaires` ; ne lève jamais. */
export async function executerDeplacement(nom: string, input: Record<string, unknown>, d: DepsDeplacements | undefined = deps): Promise<unknown> {
  try {
    if (!d) return { error: "Trips and timetables are not available on this Igor. Say so; never guess." };
    if (nom === TRAJET) {
      const destination = texte(input?.destination, 100);
      const depart = texte(input?.depart, 100);
      if (!destination) return { error: "A destination is required." };
      if (!d.geo?.enabled) return { error: "The map service is not set up. Say trips are unavailable; never guess a duration." };
      const m = await maison(d);
      let de: { nom: string; lat: number; lon: number };
      if (depart && !/^(la )?maison$|^chez (moi|nous)$/i.test(depart)) {
        const r = await chercher(d.geo, { recherche: depart }, m);
        if ("erreur" in r) return { error: r.erreur };
        de = r.lieu;
      } else {
        if (!m) return { error: "The home position is unknown: ask where to start from." };
        de = { nom: "Maison", ...m };
      }
      const r = await chercher(d.geo, { recherche: destination }, m);
      if ("erreur" in r) return { error: r.erreur };
      const t = await trajetQuatreModes(d.geo, de, r.lieu);
      if (!t.ok) return { error: t.erreur };
      return { de: de.nom === "Maison" ? "la maison" : de.nom, a: r.lieu.nom, maintenant: phrasesTrajet(t.modes), note: "Durations computed now. Say the one asked (by car by default), briefly." };
    }
    if (nom === HORAIRES) {
      const ligne = texte(input?.ligne, 20), sens = texte(input?.sens, 80);
      const h = await (d.horaires ?? horairesPresDeLaMaison)({ ...(ligne ? { ligne } : {}), ...(sens ? { sens } : {}) });
      if (h.etat === "ok") return { arret: h.arret, departs: h.departs.length ? phrasesHoraires(h.departs) : ["aucun départ dans les 2 prochaines heures"] };
      if (h.etat === "sans_depart") return { arret: h.arret, departs: [`ligne ${h.ligne} : aucun départ dans les 2 prochaines heures`] };
      if (h.etat === "aucun") return { error: "There is no stop near home." };
      if (h.etat === "introuvable") return { error: `No stop near home serves line ${ligne || "?"}${sens ? ` towards ${sens}` : ""}. Say so; never guess.` };
      return { error: "Timetables are unavailable right now. Say so; never guess." };
    }
  } catch (e) {
    console.warn(`[deplacements] ${nom} a échoué : ${e instanceof Error ? e.message.slice(0, 120) : "erreur"}`);
    return { error: `${nom} failed. Say it is unavailable; never guess.` };
  }
  return { error: `Unknown tool ${nom}.` };
}
