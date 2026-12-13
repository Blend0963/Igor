/**
 * Le registre de Home Assistant pour l'écran Maison du mur : quelles entités sont de diagnostic, de configuration
 * ou cachées, et à quel appareil chacune appartient (pour une tuile par machine dans « Réseau et home lab »).
 *
 * Lu en arrière-plan par le websocket du site (`config/entity_registry/list`, `config/device_registry/list`),
 * gardé 10 min ; une panne laisse le dernier registre connu, ou rien (l'écran regroupe alors par préfixe de nom).
 * Rien n'est écrit au journal ni rendu au mur en dehors des noms d'appareils déjà visibles dans Home Assistant.
 * NON ESSAYÉ contre un vrai Home Assistant : le websocket est simulé dans les essais.
 */
import type { RegistreHa } from "./maison.js";

export const REGISTRE_FRAIS_MS = 600_000;
export const REGISTRE_REESSAI_MS = 60_000;

type Demander = (commande: { type: string }) => Promise<unknown>;
const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const texte = (x: unknown): string => (typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 60) : "");

export class RegistreMur {
  private dernier?: RegistreHa;
  private luA = -Infinity;
  private essayeA = -Infinity;
  /** La lecture en cours (les essais l'attendent). */
  enCours?: Promise<void>;

  constructor(private readonly demander: Demander, private readonly now: () => number = Date.now) {}

  /** Le dernier registre connu (peut-être aucun) ; relance une lecture quand il a vieilli. Ne lève jamais. */
  courant(): RegistreHa | undefined {
    const t = this.now();
    if (!this.enCours && t - this.luA >= REGISTRE_FRAIS_MS && t - this.essayeA >= REGISTRE_REESSAI_MS) {
      this.essayeA = t;
      this.enCours = this.lire().then((r) => { this.dernier = r; this.luA = this.now(); }).catch(() => {}).finally(() => { this.enCours = undefined; });
    }
    return this.dernier;
  }

  private async lire(): Promise<RegistreHa> {
    const [entites, appareils] = await Promise.all([this.demander({ type: "config/entity_registry/list" }), this.demander({ type: "config/device_registry/list" })]);
    if (!Array.isArray(entites) || !Array.isArray(appareils)) throw new Error("registre illisible");
    const noms = new Map<string, string>();
    for (const a of appareils) {
      if (!objet(a) || typeof a.id !== "string") continue;
      const nom = texte(a.name_by_user) || texte(a.name);
      if (nom) noms.set(a.id, nom);
    }
    const caches = new Set<string>();
    const parEntite = new Map<string, { id: string; nom: string }>();
    for (const e of entites) {
      if (!objet(e) || typeof e.entity_id !== "string") continue;
      if (e.entity_category || e.hidden_by || e.disabled_by) caches.add(e.entity_id);
      const nom = typeof e.device_id === "string" ? noms.get(e.device_id) : undefined;
      if (nom) parEntite.set(e.entity_id, { id: e.device_id as string, nom });
    }
    return { caches, appareils: parEntite };
  }
}
