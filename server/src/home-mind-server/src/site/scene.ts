/**
 * What the screen shows when Igor answers.
 *
 * Igor (the model) never draws anything. It is shown the cards the visitor's
 * role already has on its dashboards, by a short label each, and names those
 * that answer the question. The site then shows those very cards. So the
 * choice is closed by construction: nothing a role could not already open.
 */
import type { Dashboard } from "./router.js";

export interface SceneCard {
  id: string;
  label: string;
  config: Record<string, unknown>;
}

/** Cards that only hold others, or lead elsewhere: never shown as an answer. */
const NOT_AN_ANSWER = ["custom:igor-wall", "custom:igor-buttons-card", "custom:igor-standby-card", "custom:igor-assist-card", "grid", "vertical-stack", "horizontal-stack", "conditional"];
const MAX_CARDS = 80;

function labelOf(card: Record<string, unknown>, view: string): string {
  const type = String(card.type).replace(/^custom:igor-/, "").replace(/-card$/, "");
  const words = [card.title, card.name, card.show, card.entity, card.by].filter((x): x is string => typeof x === "string" && x.length > 0);
  return [type, ...words.slice(0, 3)].join(" · ") + ` (page ${view})`;
}

/** Every card of the named dashboards that could answer something, once each. */
export function catalogue(dashboards: ReadonlyMap<string, Dashboard>, names: readonly string[]): SceneCard[] {
  const found: SceneCard[] = [];
  const seen = new Set<string>();
  const walk = (node: unknown, where: string, view: string): void => {
    if (found.length >= MAX_CARDS) return;
    if (Array.isArray(node)) {
      node.forEach((n) => walk(n, where, view));
      return;
    }
    if (!node || typeof node !== "object") return;
    const card = node as Record<string, unknown>;
    if (typeof card.type === "string" && !NOT_AN_ANSWER.includes(card.type) && card.type.startsWith("custom:igor-")) {
      const key = JSON.stringify(card);
      if (!seen.has(key)) {
        seen.add(key);
        found.push({ id: `c${found.length + 1}`, label: labelOf(card, view), config: card });
      }
      return;
    }
    for (const [k, v] of Object.entries(card)) if (k !== "bar") walk(v, where, view);
  };
  for (const name of names) {
    const dashboard = dashboards.get(name);
    for (const view of (dashboard?.views ?? []) as { path?: string; title?: string; cards?: unknown }[]) {
      walk(view.cards, name, String(view.title ?? view.path ?? name));
    }
  }
  return found;
}

export const SCENE_SYSTEM = [
  "Tu choisis ce qu'un écran de la maison affiche pendant qu'Igor, l'assistant, répond à voix haute.",
  "On te donne la demande, la réponse d'Igor, et la liste des cartes disponibles (un identifiant, puis ce que la carte montre).",
  "Réponds uniquement par un objet JSON : {\"cartes\": [\"c3\", \"c12\"]}.",
  "Au plus quatre cartes, la plus utile d'abord. Ne choisis que ce qui aide vraiment à répondre à la demande.",
  "Si aucune carte n'aide (une question générale, une plaisanterie, un simple ordre déjà exécuté), réponds {\"cartes\": []}.",
].join("\n");

export function sceneQuestion(question: string, answer: string, cards: readonly SceneCard[]): string {
  return `Demande : ${question.slice(0, 500)}\nRéponse d'Igor : ${answer.slice(0, 800)}\n\nCartes :\n${cards.map((c) => `${c.id} — ${c.label}`).join("\n")}`;
}

/** The model's choice, kept to ids that exist: at most four, in its order. */
export function parsePick(text: string | undefined, cards: readonly SceneCard[]): SceneCard[] {
  const m = /\{[\s\S]*\}/.exec(text ?? "");
  if (!m) return [];
  try {
    const ids = (JSON.parse(m[0]) as { cartes?: unknown }).cartes;
    if (!Array.isArray(ids)) return [];
    const picked: SceneCard[] = [];
    for (const id of ids) {
      const card = cards.find((c) => c.id === id);
      if (card && !picked.includes(card)) picked.push(card);
    }
    return picked.slice(0, 4);
  } catch {
    return [];
  }
}
