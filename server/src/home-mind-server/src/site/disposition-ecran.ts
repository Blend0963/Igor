/**
 * La page Maison d'un écran, pour l'éditer depuis le téléphone (croquis 249) : ses commandes dans l'ordre, et la page
 * refaite avec un autre ordre. Pur : une disposition entre, une nouvelle sort, tout ou rien, et chaque champ inconnu
 * (taille, couleurs, service d'un volet, sources d'un lecteur…) est gardé.
 */
import type { Role } from "./roles.js";
import type { Dashboard } from "./router.js";

type Obj = Record<string, unknown>;
const ENTITE = /^([a-z_]+)\.[a-z0-9_]+$/;
/** Ce qui peut devenir une commande. Jamais une serrure ni une alarme : elles ont leurs écrans. */
export const DOMAINES_COMMANDE = new Set(["light", "switch", "fan", "cover", "climate", "media_player", "vacuum", "humidifier", "input_boolean", "scene", "script"]);
/** La tablette (droits tirés de sa vue) ne lance pas de script (app-router.ts `deviceReach`) : lui en donner un ne servirait à rien. */
const REFUSES_AUX_VUES = new Set(["script"]);
export const MAX_COMMANDES = 80;

export const domaineDe = (entite: string): string => ENTITE.exec(entite)?.[1] ?? "";
export const peutSAjouter = (entite: string, ecranBorne: boolean): boolean => {
  const d = domaineDe(entite);
  return DOMAINES_COMMANDE.has(d) && !(ecranBorne && REFUSES_AUX_VUES.has(d));
};

/** Les cartes de commandes d'une vue, dans l'ordre où l'application les lit (colonnes, cartes, grilles). */
function cartes(noeud: unknown, out: Obj[] = []): Obj[] {
  if (Array.isArray(noeud)) noeud.forEach((n) => cartes(n, out));
  else if (noeud && typeof noeud === "object") {
    const o = noeud as Obj;
    if (o.type === "custom:igor-tiles-card" && Array.isArray(o.tiles)) out.push(o);
    else for (const v of Object.values(o)) if (v && typeof v === "object") cartes(v, out);
  }
  return out;
}
const vueDe = (d: Dashboard, chemin: string): Obj | undefined => d.views.find((v) => !!v && typeof v === "object" && (v as Obj).path === chemin) as Obj | undefined;

/** La vue qu'on modifie : celle demandée, sinon la première du rôle ; seulement si elle porte des commandes. */
export function vueModifiable(d: Dashboard, role: Pick<Role, "views">, demandee?: string): string | undefined {
  const chemins = demandee !== undefined ? [demandee] : (role.views ?? []);
  return chemins.find((c) => (!role.views || role.views.includes(c)) && cartes(vueDe(d, c)).length > 0);
}

/** Une commande : son identifiant (« carte.rang », valable pour cette version seulement), son entité et le nom choisi. */
export interface Commande { id: string; entite?: string; nom?: string }

export function commandesDe(d: Dashboard, chemin: string): Commande[] {
  return cartes(vueDe(d, chemin)).flatMap((c, i) => (c.tiles as unknown[]).map((t, j) => {
    const o = (t && typeof t === "object" ? t : {}) as Obj;
    return { id: `${i}.${j}`, ...(typeof o.entity === "string" ? { entite: o.entity } : {}), ...(typeof o.name === "string" ? { nom: o.name } : {}) };
  }));
}

/**
 * La disposition avec ces commandes, dans cet ordre : un identifiant (gardée) ou `{ entite }` (ajoutée) ; ce qui n'est
 * pas nommé est retiré. Plusieurs cartes : chacune garde son nombre de commandes restantes, les ajouts vont à la
 * dernière. Une carte vidée reste (la page existe toujours, on peut y ajouter). undefined : demande mal formée.
 */
export function recomposer(d: Dashboard, chemin: string, ordre: readonly unknown[]): Dashboard | undefined {
  const suite = structuredClone(d);
  const cs = cartes(vueDe(suite, chemin));
  if (!cs.length || ordre.length > MAX_COMMANDES) return undefined;
  const par = new Map<string, { carte: number; tuile: unknown }>();
  cs.forEach((c, i) => (c.tiles as unknown[]).forEach((tuile, j) => par.set(`${i}.${j}`, { carte: i, tuile })));
  const places = cs.map(() => 0), liste: unknown[] = [], pris = new Set<string>();
  for (const x of ordre) {
    if (typeof x === "string") {
      const t = par.get(x);
      if (!t || pris.has(x)) return undefined;
      pris.add(x); places[t.carte]++; liste.push(t.tuile);
    } else {
      const entite = (x as { entite?: unknown } | null)?.entite;
      if (typeof entite !== "string" || !ENTITE.test(entite)) return undefined;
      places[cs.length - 1]++; liste.push({ entity: entite });
    }
  }
  let k = 0;
  cs.forEach((c, i) => { c.tiles = liste.slice(k, k += places[i]); });
  return suite;
}

/** La page avec ces entités en plus, à la fin ; celles qui y sont déjà ne sont pas doublées. */
export function ajouter(d: Dashboard, chemin: string, entites: readonly string[]): Dashboard | undefined {
  const la = commandesDe(d, chemin), deja = new Set(la.map((c) => c.entite));
  return recomposer(d, chemin, [...la.map((c) => c.id), ...[...new Set(entites)].filter((e) => !deja.has(e)).map((entite) => ({ entite }))]);
}
