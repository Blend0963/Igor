/**
 * « Pas de paramétrage de Home Assistant dans Igor » (déménagement du cœur, §10) : les boutons
 * « ↗ » d'un tableau qui ouvrent une page de Home Assistant (Réglages, Modules, Console,
 * Historique, Journal, Énergie, Profil, Médias, l'édition d'un tableau…) sont retirés des
 * tableaux que le site et l'application reçoivent. « Mises à jour » (`mdi:update`) reste :
 * l'application l'ouvre sur son écran à elle.
 *
 * Seuls les boutons de `custom:igor-buttons-card` sont regardés (`navigate:` ou un `tap_action`
 * de sorte `navigate`) ; une carte de boutons vidée disparaît (le site refuserait de la
 * dessiner), et une carte conditionnelle qui n'avait qu'elle aussi. L'original n'est pas
 * touché : l'éditeur des tableaux lit Home Assistant lui-même et réécrit le tableau entier.
 */
import type { Dashboard } from "./router.js";

/** Les pages de Home Assistant (préfixes de chemin). */
export const HA_PAGES = ["/config", "/hassio", "/developer-tools", "/history", "/logbook", "/energy", "/profile", "/media-browser"] as const;
/** L'icône du bouton gardé : l'écran des mises à jour de l'application. */
export const KEPT_ICON = "mdi:update";

/** Un chemin vers une page de Home Assistant (relatif seulement : un lien complet n'est pas jugé). */
export function isHaPage(target: unknown): boolean {
  if (typeof target !== "string" || !target.startsWith("/")) return false;
  const lower = target.toLowerCase();
  const cut = lower.search(/[?#]/);
  const path = cut < 0 ? lower : lower.slice(0, cut);
  const query = cut < 0 ? "" : lower.slice(cut + 1);
  if (HA_PAGES.some((p) => path === p || path.startsWith(`${p}/`))) return true;
  // Le mode d'édition d'un tableau : « ?edit=1 », ou « /lovelace…/edit ».
  if (/(^|&)edit=1(&|$)/.test(query)) return true;
  return /^\/lovelace[^/]*(\/.*)?\/edit$/.test(path);
}

function leadsToHa(button: unknown): boolean {
  if (!button || typeof button !== "object") return false;
  const b = button as Record<string, unknown>;
  if (b.icon === KEPT_ICON) return false;
  if (isHaPage(b.navigate)) return true;
  const tap = b.tap_action as Record<string, unknown> | undefined;
  return !!tap && typeof tap === "object" && tap.action === "navigate" && isHaPage(tap.navigation_path);
}

const DROP = Symbol("drop");

function walk(value: unknown): unknown {
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value) {
      const w = walk(item);
      if (w !== DROP) out.push(w);
    }
    return out;
  }
  if (!value || typeof value !== "object") return value;
  const o = value as Record<string, unknown>;
  let source = o;
  if (o.type === "custom:igor-buttons-card" && Array.isArray(o.buttons)) {
    const kept = o.buttons.filter((b) => !leadsToHa(b));
    if (!kept.length) return DROP;
    source = { ...o, buttons: kept };
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(source)) {
    const w = walk(v);
    if (w === DROP) {
      // La seule carte d'une carte conditionnelle (ou d'une enveloppe) : l'enveloppe part aussi.
      if (k === "card") return DROP;
      continue;
    }
    out[k] = w;
  }
  return out;
}

/** Une copie du tableau sans les boutons vers Home Assistant. */
export function withoutHaPageButtons(dashboard: Dashboard): Dashboard {
  const views = walk(dashboard.views);
  return { ...(dashboard.title !== undefined ? { title: dashboard.title } : {}), views: Array.isArray(views) ? views : [] };
}

/**
 * Enveloppe la source des tableaux (site/dashboards.ts `liveDashboards`) : ce qu'elle rend est
 * filtré, une fois par lecture (la même carte sortie tant que la source rend la même), et ses
 * autres membres (`invalidate`) restent.
 */
export function filterHaPages<T extends () => Promise<ReadonlyMap<string, Dashboard>>>(live: T): T {
  const done = new WeakMap<ReadonlyMap<string, Dashboard>, ReadonlyMap<string, Dashboard>>();
  const filtered = async () => {
    const all = await live();
    let out = done.get(all);
    if (!out) {
      out = new Map([...all].map(([name, d]) => [name, withoutHaPageButtons(d)]));
      done.set(all, out);
    }
    return out;
  };
  return Object.assign(filtered, Object.fromEntries(Object.entries(live).map(([k, v]) => [k, typeof v === "function" ? v.bind(live) : v]))) as unknown as T;
}
