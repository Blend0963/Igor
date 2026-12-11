/**
 * La vigilance de la maison lue dans Home Assistant (contrat § 4.2) : l'intégration Météo-France
 * de Home Assistant tient un capteur `sensor.<…>_weather_alert` dont l'état est la couleur du
 * département (« Vert », « Jaune »…, parfois en anglais) et dont les attributs nomment les
 * phénomènes avec leur couleur. Lu défensivement : tout ce qui n'est pas une couleur connue est
 * ignoré, les noms sont nettoyés et coupés. Utilisée seulement quand igor-geo n'a pas de vigilance.
 */
import { cleanText } from "../device-messages.js";
import { RISQUE_NOM_MAX, RISQUES_MAX, type Couleur, type Vigilance } from "./contrat.js";

const CAPTEUR = /^sensor\.[a-z0-9_]+_weather_alert$/;
const MOTS: Record<string, Couleur> = {
  green: "verte", vert: "verte", verte: "verte",
  yellow: "jaune", jaune: "jaune",
  orange: "orange",
  red: "rouge", rouge: "rouge",
};
/** Des attributs qui ne sont jamais des phénomènes. */
const PAS_UN_RISQUE = new Set(["attribution", "friendly_name", "icon", "device_class", "unit_of_measurement", "state_class"]);

/** Une couleur de vigilance en français, ou null. */
export function couleurFr(v: unknown): Couleur | null {
  if (typeof v !== "string") return null;
  return MOTS[v.trim().toLowerCase()] ?? null;
}

interface Etat { entity_id?: unknown; state?: unknown; attributes?: unknown }

/** La vigilance du premier capteur d'alerte de Météo-France, ou null. */
export function vigilanceDeHa(etats: readonly Etat[]): Vigilance | null {
  const capteur = etats.find((e) => typeof e?.entity_id === "string" && CAPTEUR.test(e.entity_id));
  const couleur = couleurFr(capteur?.state);
  if (!capteur || !couleur) return null;
  const risques: Vigilance["risques"] = [];
  const attrs = capteur.attributes && typeof capteur.attributes === "object" && !Array.isArray(capteur.attributes) ? (capteur.attributes as Record<string, unknown>) : {};
  for (const [cle, valeur] of Object.entries(attrs).slice(0, 100)) {
    if (PAS_UN_RISQUE.has(cle.toLowerCase())) continue;
    const c = couleurFr(valeur);
    if (!c || c === "verte") continue;
    const nom = cleanText(cle.slice(0, 400), RISQUE_NOM_MAX, false);
    if (nom) risques.push({ nom, couleur: c });
    if (risques.length >= RISQUES_MAX) break;
  }
  return { couleur, risques, fin: null, source: "ha" };
}
