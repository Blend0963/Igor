/**
 * L'adresse de la maison, connue des deux modèles (le modèle local et Mistral en ligne) : sans elle, « combien de
 * temps jusqu'à Orléans ? » partait de Paris, et « la ligne J » de nulle part (décision de l'utilisateur du
 * 16 décembre 2026 : l'adresse complète, Mistral en ligne la reçoit).
 *
 * D'abord le réglage « Adresse de la maison » (`adresse_maison` → HOME_ADDRESS, lu à chaud) ; sinon la rue et la
 * ville de l'épingle de la maison (`zone.home`), lues une fois par jour par igor-geo (`car_limit` : le géocodage
 * inverse de TomTom, position au dix-millième, comme la fiche d'un point d'Explorer). Rien n'est écrit dans le
 * dépôt : l'adresse est lue sur la machine, jamais journalisée.
 */
import type { GeoRelay } from "../site/geo-relay.js";

type Etat = { entity_id: string; attributes?: Record<string, unknown> };

export interface SourceAdresse {
  geo?: Pick<GeoRelay, "internal" | "enabled">;
  etats: () => Promise<readonly Etat[]>;
  env?: NodeJS.ProcessEnv;
  log?: (l: string) => void;
}

const ADRESSE_MAX = 160;
const JOUR_MS = 24 * 3_600_000;
const REESSAI_MS = 10 * 60_000;

let auto: string | undefined;

/** Une ligne d'adresse : ni contrôles, ni chevrons, espaces resserrés, 160 caractères au plus. */
function nette(x: unknown): string {
  return typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, ADRESSE_MAX) : "";
}

/** L'adresse de la maison : le réglage, sinon celle trouvée par la carte, sinon rien. */
export function adresseMaison(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return nette(env.HOME_ADDRESS) || auto || undefined;
}

/** Pour les essais. */
export function oublierAdresseAuto(): void {
  auto = undefined;
}

const nombre = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const r4 = (x: number): number => Math.round(x * 10_000) / 10_000;

/** Relit la rue et la ville de l'épingle de la maison (rien si le réglage est posé). Ne lève jamais ; vrai si c'est fait. */
export async function rafraichirAdresseAuto(s: SourceAdresse): Promise<boolean> {
  if (nette((s.env ?? process.env).HOME_ADDRESS)) return true;
  try {
    if (!s.geo?.enabled) return false;
    const z = (await s.etats()).find((e) => e.entity_id === "zone.home");
    const lat = z?.attributes?.latitude, lon = z?.attributes?.longitude;
    if (!nombre(lat) || !nombre(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return false;
    const r = await s.geo.internal("POST", "/geo/call/car_limit", "maison:adresse", { latitude: r4(lat), longitude: r4(lon) });
    const b = r.body as Record<string, unknown> | undefined;
    if (r.status !== 200 || !b || b.ok !== true) return false;
    const texte = [nette(b.street), nette(b.town)].filter(Boolean).join(", ").slice(0, ADRESSE_MAX);
    if (!texte) return false;
    auto = texte;
    return true;
  } catch (e) {
    s.log?.(`[maison] adresse introuvable : ${e instanceof Error ? e.message.slice(0, 80) : "erreur"}`);
    return false;
  }
}

/** Au démarrage, puis une fois par jour (toutes les 10 min tant que rien n'est trouvé). */
export function brancherAdresseMaison(s: SourceAdresse): void {
  const tour = (): void => {
    void rafraichirAdresseAuto(s).then((ok) => {
      setTimeout(tour, ok ? JOUR_MS : REESSAI_MS).unref?.();
    });
  };
  tour();
}

/** La section de la consigne des modèles en ligne (et de la parole non entraînée). */
export function sectionMaison(env: NodeJS.ProcessEnv = process.env): string {
  const a = adresseMaison(env);
  return [
    "## Home",
    ...(a ? [`- Address: ${a}`] : []),
    "- Every trip, distance, travel time, route or public transport question (a line, the next train or bus) starts from home unless the person names another starting point. Never assume another city as the start.",
    "- For a trip or a distance use the `trajet` tool; for the next departures of a line use the `horaires` tool. Never guess a duration, a distance or a timetable.",
  ].join("\n");
}

/** La même chose pour la parole entraînée, en français, dans le contexte du moment. */
export function sectionMaisonParole(env: NodeJS.ProcessEnv = process.env): string {
  const a = adresseMaison(env);
  return [
    "## Maison",
    ...(a ? [`Adresse : ${a}`] : []),
    "Un trajet, une distance ou des horaires se comptent depuis la maison, sauf si la personne nomme un autre départ.",
  ].join("\n");
}
