/**
 * Le schéma du réseau en blocs (croquis 234 et 235), calculé une seule fois ici pour le mur, le PC et le téléphone :
 * les sorties vers Internet, le routeur, les équipements, le serveur, un bloc par réseau, et les échanges en cours.
 *
 * Tout vient du modèle des machines et de `nives.net_map` (débits : différence de deux relevés d'OPNsense). Rien n'est
 * inventé : un débit, une charge ou un état que personne ne donne est absent. Les débits sont en Mbit/s et se lisent du
 * côté de la maison : `recu` entre chez l'appareil, `envoye` en sort. Ce fichier est pur.
 */
import { debitsHa, entitesOpnsense, type LigneTrafic } from "../homelab/interfaces.js";
import { nomNu, type ElementModele, type EtatElement, type Modele, type Sources } from "./machines-modele.js";

export interface Debit { recu: number; envoye: number }
export interface Sortie { nom: string; etat: "on" | "lent" | "off" | "inconnu"; active: boolean; debit?: Debit; delai?: number; perte?: number }
export interface BlocServeur { id: string; nom: string; etat: EtatElement; cpu?: number; machines: number; aVoir: number }
export interface SchemaReseau {
  internet: { fibre?: Sortie; mobile?: Sortie; tunnel?: Sortie };
  routeur?: { nom: string; debit?: Debit; refus?: number; cpu?: number; memoire?: number };
  equipements: { id: string; nom: string; etat: EtatElement }[];
  wifi?: { n: number };
  /** Les serveurs, le plus chargé en machines d'abord ; `serveur` est le premier. */
  serveurs: BlocServeur[];
  serveur?: BlocServeur;
  /** `appareils` : ceux qui répondent en ce moment. */
  reseaux: { id: string; nom: string; appareils: number; debit?: Debit }[];
  echanges: { de: string; vers: string; sous?: string; internet: boolean; debit: number }[];
}

export const RESEAUX_MAX = 12, ECHANGES_MAX = 20, EQUIPEMENTS_MAX = 6, SERVEURS_MAX = 6;
/** En dessous, un échange n'en est pas un (des paquets de présence). */
const ECHANGE_MIN = 0.01;

const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const liste = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter(objet) : []);
const texte = (x: unknown, n = 60): string => (typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");
const positif = (x: unknown): number | undefined => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : undefined);
const rond = (x: number): number => Math.round(x * 100) / 100;
const vivant = (e: ElementModele): boolean => e.etat === "on" || e.etat === "alerte";

const CPU = /^sensor\..*_(cpu_usage|cpu_used|cpu_utilise|utilisation_du_processeur)$/;
const MEMOIRE = /^sensor\..*_(memory_used_percentage|memoire_utilisee_en_pourcentage|pourcentage_de_memoire_utilisee)$/;
const ETATS: Record<string, Sortie["etat"]> = { ok: "on", lente: "lent", coupee: "off" };

/** Le trafic de chaque interface : `net_map`, et à défaut les capteurs de débit de l'intégration OPNsense. */
export function traficInterfaces(carte: Record<string, unknown> | undefined, s: Pick<Sources, "registres" | "etat">, lisible: (id: string) => boolean): Map<string, LigneTrafic> {
  const trafic = new Map<string, LigneTrafic>();
  const lire = (l: Record<string, unknown>[]): void => {
    for (const t of l.slice(0, 80)) {
      const dedans = positif(t.in), dehors = positif(t.out), cle = texte(t.key, 40);
      if (cle && dedans !== undefined && dehors !== undefined) trafic.set(cle, { key: cle, name: texte(t.name), in: dedans, out: dehors });
    }
  };
  lire(liste(carte?.traffic));
  if (!trafic.size) lire(debitsHa(entitesOpnsense(s, lisible)) as unknown as Record<string, unknown>[]);
  return trafic;
}

/** L'interface de chaque réseau : par sa passerelle (un réseau se renomme sur la page), sinon par son nom. */
export function interfacesDesZones(m: Modele, carte: Record<string, unknown> | undefined, trafic: ReadonlyMap<string, LigneTrafic>, sorties: ReadonlySet<string>): Map<string, LigneTrafic> {
  const parZone = new Map<string, LigneTrafic>(), sansVpn = (x: string): string => nomNu(x.replace(/^VPN · /, ""));
  const passerelleDe = new Map(liste(carte?.vlans).map((v) => [nomNu(texte(v.name)), texte(v.gateway, 45)]));
  for (const [cle, t] of trafic) {
    if (sorties.has(cle)) continue;
    const g = passerelleDe.get(nomNu(t.name));
    const z = (g ? m.zones.find((x) => x.passerelle === g) : undefined) ?? m.zones.find((x) => (x.distant ? sansVpn(x.nom) : nomNu(x.nom)) === nomNu(t.name));
    if (z && !parZone.has(z.id)) parZone.set(z.id, t);
  }
  return parZone;
}
/** Vers Internet, ce que l'interface reçoit entre dans la maison ; sur un réseau, c'est l'inverse. */
export const debitSortie = (t: LigneTrafic): Debit => ({ recu: rond(t.in), envoye: rond(t.out) });
export const debitReseau = (t: LigneTrafic): Debit => ({ recu: rond(t.out), envoye: rond(t.in) });
/** Les appareils d'un réseau qui répondent en ce moment. */
export const appareilsVivants = (m: Modele, zone: string): number => m.elements.filter((e) => e.zone === zone && e.type !== "ct" && vivant(e)).length;

export function schemaReseau(m: Modele, s: Pick<Sources, "carte" | "registres" | "etat">, lisible: (id: string) => boolean): SchemaReseau | undefined {
  const carte = m.sources.reseau === "ok" && objet(s.carte) ? s.carte : undefined;
  const serveurs = blocsServeur(m), serveur = serveurs[0];
  if (!carte && !serveur) return undefined;
  const trafic = traficInterfaces(carte, s, lisible);
  const dehors = (cle: string): Debit | undefined => { const t = trafic.get(cle); return t && debitSortie(t); };

  const internet: SchemaReseau["internet"] = {}, sorties = new Set<string>();
  const passerelles = liste(carte?.gateways).sort((a, b) => Number(b.active === true) - Number(a.active === true));
  for (const g of passerelles) {
    const cle = texte(g.key, 40), place = g.genre === "tunnel" ? "tunnel" : g.genre === "mobile" ? "mobile" : "fibre";
    sorties.add(cle);
    if (internet[place]) continue;
    const debit = dehors(cle), delai = positif(g.delai), perte = positif(g.perte);
    internet[place] = {
      nom: place === "tunnel" ? "Tunnel VPN" : place === "mobile" ? "4G" : "Internet", etat: ETATS[String(g.etat)] ?? "inconnu", active: g.active === true,
      ...(debit ? { debit } : {}), ...(delai !== undefined ? { delai } : {}), ...(perte !== undefined ? { perte } : {}),
    };
  }
  // Sans le droit de lire les passerelles : l'interface nommée WAN suffit à dire le débit, pas l'état.
  if (!internet.fibre) for (const [cle, t] of trafic) if (/^wan/i.test(cle) || /^wan/i.test(t.name)) { internet.fibre = { nom: "Internet", etat: "inconnu", active: true, debit: dehors(cle)! }; sorties.add(cle); break; }

  const parZone = interfacesDesZones(m, carte, trafic, sorties);
  const reseaux: SchemaReseau["reseaux"] = m.zones.filter((z) => !z.distant).slice(0, RESEAUX_MAX).map((z) => {
    const t = parZone.get(z.id);
    return { id: z.id, nom: z.nom, appareils: appareilsVivants(m, z.id), ...(t ? { debit: debitReseau(t) } : {}) };
  });

  const jauge = (regle: RegExp): number | undefined => {
    const e = s.registres?.entites.find((x) => x.plateforme === "opnsense" && regle.test(x.id) && lisible(x.id)), lu = e ? s.etat(e.id)?.state : undefined;
    const n = lu === undefined || lu.trim() === "" ? undefined : positif(Number(lu));
    return n !== undefined && n <= 100 ? Math.round(n) : undefined;
  };
  // Le tunnel passe déjà par la fibre ou la 4G : il ne se compte pas deux fois.
  const lignes = [internet.fibre?.debit, internet.mobile?.debit].filter((x): x is Debit => !!x), cpu = jauge(CPU), memoire = jauge(MEMOIRE);
  const wifi = m.elements.filter((e) => e.wifi?.signal !== undefined && vivant(e)).length;
  return {
    internet,
    ...(carte ? { routeur: { nom: "OPNsense", ...(lignes.length ? { debit: { recu: rond(lignes.reduce((n, x) => n + x.recu, 0)), envoye: rond(lignes.reduce((n, x) => n + x.envoye, 0)) } } : {}),
      ...(m.resume.bloques !== undefined ? { refus: m.resume.bloques } : {}), ...(cpu !== undefined ? { cpu } : {}), ...(memoire !== undefined ? { memoire } : {}) } } : {}),
    equipements: m.elements.filter((e) => e.type === "reseau").slice(0, EQUIPEMENTS_MAX).map((e) => ({ id: e.id, nom: e.nom, etat: e.etat })),
    ...(wifi ? { wifi: { n: wifi } } : {}), serveurs, ...(serveur ? { serveur } : {}),
    reseaux, echanges: echangesDe(m, carte),
  };
}

function blocsServeur(m: Modele): BlocServeur[] {
  const machines = (id: string): ElementModele[] => m.elements.filter((e) => e.hote === id && e.type !== "ct" && e.etat !== "absent");
  return m.elements.filter((e) => e.type === "hote").map((e) => ({ e, l: machines(e.id) })).filter((x) => x.l.length || x.e.cpu !== undefined).sort((a, b) => b.l.length - a.l.length).slice(0, SERVEURS_MAX)
    .map(({ e, l }) => ({ id: e.id, nom: e.nom, etat: e.etat, ...(e.cpu !== undefined ? { cpu: Math.round(e.cpu) } : {}), machines: l.length, aVoir: l.filter((x) => x.etat === "alerte").length }));
}

/** Qui échange avec qui en ce moment : les deux sens d'une paire ne font qu'une ligne, l'appareil de la maison d'abord. */
function echangesDe(m: Modele, carte: Record<string, unknown> | undefined): SchemaReseau["echanges"] {
  const qui = new Map<string, { nom: string; zone?: string; internet: boolean }>([["router", { nom: "OPNsense", internet: false }]]);
  for (const n of liste(carte?.nodes)) if (typeof n.id === "string" && n.kind !== "router") qui.set(n.id, { nom: n.kind === "remote" && n.name === "internet" ? "Internet" : texte(n.name) || texte(n.ip, 45), internet: n.kind === "remote" });
  const zones = new Map(m.zones.map((z) => [z.id, z.nom]));
  for (const e of m.elements) for (const n of e.noeuds ?? []) if (qui.has(n)) { const zone = e.zone ? zones.get(e.zone) : undefined; qui.set(n, { nom: e.nom, internet: false, ...(zone ? { zone } : {}) }); }
  const paires = new Map<string, SchemaReseau["echanges"][number]>();
  for (const x of liste(carte?.edges)) {
    const debit = positif(x.mbps), ia = String(x.a), ib = String(x.b), a = qui.get(ia), b = qui.get(ib);
    if (!debit || !a?.nom || !b?.nom) continue;
    const [de, vers] = a.internet && !b.internet ? [b, a] : [a, b], cle = JSON.stringify([ia, ib].sort()), la = paires.get(cle);
    if (la) la.debit += debit; else paires.set(cle, { de: de.nom, vers: vers.nom, ...(de.zone ? { sous: de.zone } : {}), internet: vers.internet, debit });
  }
  return [...paires.values()].filter((x) => x.debit >= ECHANGE_MIN).sort((a, b) => b.debit - a.debit).slice(0, ECHANGES_MAX).map((x) => ({ ...x, debit: rond(x.debit) }));
}
