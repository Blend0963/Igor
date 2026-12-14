/**
 * Les jetons « avec valeur » de la feuille d'options du mur (conception du mur complet, L1) : un curseur
 * (intensité, blanc, vitesse, position, volume, consigne), une couleur ou un préréglage. Le jeton, fabriqué par le
 * serveur pour CE mur, pour UNE entité et UN service, garde aussi la clé de la donnée et ses bornes ; la page
 * n'envoie que la valeur, au toucher (`POST /pieces/agir {jeton, valeur}`), et le serveur la vérifie :
 *
 *   brightness_pct     light.turn_on            entier 1..100
 *   color_temp_kelvin  light.turn_on            entier, dans les bornes de la lampe (1 000..12 000 au plus)
 *   rgb_color          light.turn_on            [r, g, b], trois entiers 0..255
 *   percentage         fan.set_percentage       entier 0..100
 *   preset_mode        fan|climate.set_preset_mode  un des préréglages de l'entité (12 au plus)
 *   position           cover.set_cover_position entier 0..100
 *   volume_level       media_player.volume_set  réel 0..1 (deux décimales)
 *   temperature        climate.set_temperature  réel, dans les bornes de l'entité (0..40 au plus, une décimale)
 *   time               time.set_value           « HH:MM » (00:00..23:59), envoyé à Home Assistant en « HH:MM:00 » (le réveil)
 *
 * Le couple service-clé et les limites extérieures sont une liste fermée ici : des bornes écrites dans le jeton
 * ne peuvent jamais les élargir. Le droit (`peutAppeler`, rôle effectif selon la clé) est recalculé au toucher
 * comme pour tout jeton (agir-routes.ts). Cet outil n'est pas proposable par le modèle (`proposable: false`).
 */
import { enregistrerActionPiece, lireAppel } from "./agir.js";
import { ENTITE } from "./schema.js";

export const OUTIL_VALEUR = "call_service_valeur";

export type Borne =
  | { genre: "entier"; min: number; max: number }
  | { genre: "reel"; min: number; max: number }
  | { genre: "rgb" }
  | { genre: "heure" }
  | { genre: "choix"; choix: string[] };

type Regle = { services: readonly string[]; genre: Borne["genre"]; min?: number; max?: number; decimales?: number };

/** La liste fermée : quelle clé va avec quel service, et ses limites extérieures. */
export const CLES_VALEUR: Readonly<Record<string, Regle>> = {
  brightness_pct: { services: ["light.turn_on"], genre: "entier", min: 1, max: 100 },
  color_temp_kelvin: { services: ["light.turn_on"], genre: "entier", min: 1000, max: 12000 },
  rgb_color: { services: ["light.turn_on"], genre: "rgb" },
  percentage: { services: ["fan.set_percentage"], genre: "entier", min: 0, max: 100 },
  preset_mode: { services: ["fan.set_preset_mode", "climate.set_preset_mode"], genre: "choix" },
  position: { services: ["cover.set_cover_position"], genre: "entier", min: 0, max: 100 },
  volume_level: { services: ["media_player.volume_set"], genre: "reel", min: 0, max: 1, decimales: 2 },
  temperature: { services: ["climate.set_temperature"], genre: "reel", min: 0, max: 40, decimales: 1 },
  time: { services: ["time.set_value"], genre: "heure" },
};

export const CHOIX_MAX = 12;

export interface AppelValeur {
  service: string;
  entite: string;
  cle: string;
  borne: Borne;
}

const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** La borne gardée, vérifiée contre la liste fermée ; undefined si elle sort des limites extérieures. */
function lireBorne(regle: Regle, b: unknown): Borne | undefined {
  if (!b || typeof b !== "object" || Array.isArray(b)) return undefined;
  const o = b as Record<string, unknown>;
  if (o.genre !== regle.genre) return undefined;
  if (regle.genre === "rgb") return { genre: "rgb" };
  if (regle.genre === "heure") return { genre: "heure" };
  if (regle.genre === "choix") {
    const c = o.choix;
    if (!Array.isArray(c) || !c.length || c.length > CHOIX_MAX || !c.every((x) => typeof x === "string" && x.length >= 1 && x.length <= 60)) return undefined;
    return { genre: "choix", choix: [...(c as string[])] };
  }
  if (!fini(o.min) || !fini(o.max) || o.min > o.max || o.min < regle.min! || o.max > regle.max!) return undefined;
  return { genre: regle.genre, min: o.min, max: o.max } as Borne;
}

/** Les arguments d'un jeton avec valeur, bien formés ; undefined sinon. */
export function lireAppelValeur(args: Record<string, unknown>): AppelValeur | undefined {
  const domain = typeof args.domain === "string" ? args.domain : "";
  const service = typeof args.service === "string" ? args.service : "";
  const cle = typeof args.cle === "string" ? args.cle : "";
  const regle = Object.prototype.hasOwnProperty.call(CLES_VALEUR, cle) ? CLES_VALEUR[cle] : undefined;
  const ids = Array.isArray(args.entity_id) ? args.entity_id : [];
  if (!regle || !regle.services.includes(`${domain}.${service}`) || ids.length !== 1 || typeof ids[0] !== "string" || !ENTITE.test(ids[0])) return undefined;
  const entite = ids[0];
  if (entite.slice(0, entite.indexOf(".")) !== domain) return undefined;
  const borne = lireBorne(regle, args.borne);
  if (!borne) return undefined;
  // La forme commune d'un appel (services jamais permis, cibles cachées dans `data`).
  if (!lireAppel({ domain, service, entity_id: [entite] })) return undefined;
  return { service: `${domain}.${service}`, entite, cle, borne };
}

/** La valeur reçue de la page, bornée et normalisée ; undefined si elle sort de la borne. */
export function valeurBornee(cle: string, borne: Borne, v: unknown): unknown {
  const regle = CLES_VALEUR[cle];
  if (!regle) return undefined;
  switch (borne.genre) {
    case "entier": {
      if (!fini(v)) return undefined;
      const n = Math.round(v);
      return n >= borne.min && n <= borne.max ? n : undefined;
    }
    case "reel": {
      if (!fini(v)) return undefined;
      const k = 10 ** (regle.decimales ?? 2);
      const n = Math.round(v * k) / k;
      return n >= borne.min && n <= borne.max ? n : undefined;
    }
    case "rgb":
      return Array.isArray(v) && v.length === 3 && v.every((x) => Number.isInteger(x) && x >= 0 && x <= 255) ? [...v] : undefined;
    case "choix":
      return typeof v === "string" && borne.choix.includes(v) ? v : undefined;
    case "heure":
      return typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? `${v}:00` : undefined;
    default:
      return undefined;
  }
}

/** Une valeur de démonstration (la borne basse) : pour vérifier le droit au moment de fabriquer le jeton. */
export function valeurExemple(b: Borne): unknown {
  return b.genre === "rgb" ? [255, 255, 255] : b.genre === "heure" ? "00:00" : b.genre === "choix" ? b.choix[0] : b.min;
}

enregistrerActionPiece(OUTIL_VALEUR, {
  permis: (args, droits) => {
    const a = lireAppelValeur(args);
    if (!a) return false;
    // Au toucher, la valeur est là (agir-routes.ts l'exige) : elle doit tenir dans la borne.
    if ("valeur" in args && valeurBornee(a.cle, a.borne, args.valeur) === undefined) return false;
    return droits.peutAppeler(a.service, [a.entite]);
  },
  executer: async (args, deps) => {
    const a = lireAppelValeur(args);
    const v = a ? valeurBornee(a.cle, a.borne, args.valeur) : undefined;
    if (!a || v === undefined) return { ok: false };
    const [d, s] = a.service.split(".");
    await deps.appeler(d, s, [a.entite], { [a.cle]: v });
    return { ok: true, entites: [a.entite] };
  },
  cible: (args) => {
    const a = lireAppelValeur(args);
    return a ? { service: a.service, entites: [a.entite] } : undefined;
  },
}, { proposable: false });
