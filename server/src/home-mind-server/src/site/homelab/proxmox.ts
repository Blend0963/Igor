/** Les stockages et la dernière sauvegarde de Proxmox (`proxmoxve` et `proxmoxve_custom`), et le bouton d'instantané d'une machine. Pur. */
import { nomNet } from "../app-bureau-maison.js";
import { nomStockage, type AppareilHa, type EntiteHa, type EtatLu, type Sources } from "../mur/machines-modele.js";
import { PLATEFORMES_PROXMOX } from "../mur/plateformes.js";
import { chiffre, lisible, octets, quand, trouver, type Droits } from "./commandes.js";

/** Un serveur Proxmox. `hote` : son élément ; null si rien ne dit à quel serveur est le stockage. */
export interface Proxmox { hote: string | null; stockages: { nom: string; utilise: number; total: number; partage?: true }[]; sauvegarde: { quand: number | null; ok: boolean | null; duree?: number } | null }

const PVE = new Set<string>(PLATEFORMES_PROXMOX);
const UTILISE = /^sensor\..*_(disk_used|used_storage|disque_utilise|stockage_utilise)(_\d+)?$/, TOTAL = /^sensor\..*_(disk_total|disk_max|total_storage|disque_espace_total|stockage_total)(_\d+)?$/;
const LIBRE = /^sensor\..*_(disk_free|available_storage|disque_libre|stockage_disponible)(_\d+)?$/, PART = /^sensor\..*_(disk_used_percentage|storage_usage_percentage|used_percentage|disque_utilise_en_pourcentage|utilise_en_pourcentage)(_\d+)?$/;

const EN_MS: Record<string, number> = { ms: 1, s: 1000, min: 60_000, h: 3600_000, d: 86_400_000 };
/** Une durée de Home Assistant, en ms ; undefined si l'unité n'est pas dite. */
function duree(st: EtatLu | undefined): number | undefined {
  const n = chiffre(st), u = EN_MS[String(st?.attributes?.unit_of_measurement ?? "")];
  return n !== undefined && u ? Math.round(n * u) : undefined;
}

/** Les entités de Proxmox, par appareil de Home Assistant. */
export function appareilsPve(s: Pick<Sources, "registres">): Map<string, EntiteHa[]> {
  const m = new Map<string, EntiteHa[]>();
  for (const e of s.registres?.entites ?? []) if (PVE.has(e.plateforme)) { const l = m.get(e.appareil); if (l) l.push(e); else m.set(e.appareil, [e]); }
  return m;
}

export function proxmoxDe(d: Pick<Droits, "s" | "reach">, elementDe: (appareil: string) => { id: string } | undefined): Proxmox[] {
  const appareils = new Map((d.s.registres?.appareils ?? []).map((a) => [a.id, a])), parServeur = new Map<string, { hote: string | null; stockages: Proxmox["stockages"]; dates: number[]; durees: number[]; etats: boolean[] }>();
  const pve = appareilsPve(d.s), nomNoeud = (a: AppareilHa): string => /^Node (.+)$/.exec(a.nomBrut)?.[1] ?? a.nomBrut;
  const noeuds = [...pve].flatMap(([id, l]) => { const a = appareils.get(id); return a && !nomStockage(a) && (/^Node /.test(a.nomBrut) || l.some((e) => e.cle?.startsWith("node_"))) ? [a] : []; });
  const serveur = (hote: string | null) => { const k = hote ?? "", la = parServeur.get(k); if (la) return la; const x = { hote, stockages: [], dates: [], durees: [], etats: [] }; parServeur.set(k, x); return x; };
  /** Le serveur d'un stockage : celui auquel Home Assistant le relie, celui que dit son nom, ou le seul qui existe. */
  const noeudDe = (a: AppareilHa): AppareilHa | undefined => {
    const dit = /^Storage \(?([^/()]+)\//.exec(a.nomBrut)?.[1];
    return noeuds.find((n) => n.id === a.via) ?? (dit ? noeuds.find((n) => nomNoeud(n) === dit) : undefined) ?? (noeuds.length === 1 ? noeuds[0] : undefined);
  };
  for (const [id, l] of pve) {
    const a = appareils.get(id), nom = a && nomStockage(a), lu = (cles: string[], r: RegExp) => lisible(d, trouver(l, cles, r)?.id);
    if (!a) continue;
    if (nom) {
      const total = octets(lu(["storage_total"], TOTAL)), libre = octets(lu(["storage_available"], LIBRE)), part = chiffre(lu(["storage_used_percentage"], PART));
      // Sans la valeur même, ce que deux autres mesures donnent exactement ; un pourcentage seul ne donne pas d'octets.
      const utilise = octets(lu(["storage_used"], UTILISE)) ?? (total === undefined ? undefined : libre !== undefined && libre <= total ? total - libre : part !== undefined && part <= 100 ? Math.round((total * part) / 100) : undefined);
      if (!total || utilise === undefined) continue;
      const n = noeudDe(a), x = serveur((n && elementDe(n.id)?.id) ?? null);
      if (x.stockages.length < 20) x.stockages.push({ nom: nomNet(nom, 40), utilise, total, ...(lu(["storage_shared"], /^binary_sensor\..*_storage_shared(_\d+)?$/)?.state === "on" ? { partage: true as const } : {}) });
      continue;
    }
    if (!noeuds.includes(a)) continue;
    const derniere = quand(lu(["node_backup_last_backup", "backup_last", "last_backup"], /^sensor\..*_(last_backup|derniere_sauvegarde)(_\d+)?$/));
    // « Backup status » est un problème quand il est allumé.
    const etat = lu(["node_backup_status", "backup_status"], /^binary_sensor\..*_(backup_status|etat_de_la_sauvegarde)(_\d+)?$/)?.state;
    if (derniere === undefined && etat !== "on" && etat !== "off") continue;
    const x = serveur(elementDe(id)?.id ?? null);
    if (derniere !== undefined) {
      x.dates.push(derniere);
      const d2 = duree(lu(["node_backup_duration", "backup_duration"], /^sensor\..*_(backup_duration|duree_de_la_sauvegarde)(_\d+)?$/));
      if (d2 !== undefined) x.durees.push(d2);
    }
    if (etat === "on" || etat === "off") x.etats.push(etat === "off");
  }
  return [...parServeur.values()].map((x) => ({
    hote: x.hote, stockages: x.stockages.sort((a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true })),
    sauvegarde: x.dates.length || x.etats.length ? { quand: x.dates.length ? Math.min(...x.dates) : null, ok: x.etats.length ? x.etats.every(Boolean) : null, ...(x.dates.length === 1 && x.durees.length ? { duree: x.durees[0] } : {}) } : null,
  }));
}
