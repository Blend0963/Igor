/**
 * Le routeur OPNsense, ses sorties vers Internet, le débit et la coupure de chaque réseau, et le résumé d'AdGuard.
 * Pur. Deux sources : `nives.net_map` (débits, passerelles, connexions) et l'intégration OPNsense de Home Assistant
 * (hass-opnsense ; l'intégration officielle ne donne que la présence des appareils).
 */
import { nomNet } from "../app-bureau-maison.js";
import { empreinteId, nomNu, type Modele } from "../mur/machines-modele.js";
import { appareilsVivants, debitReseau, debitSortie, interfacesDesZones, traficInterfaces, type Debit, type Sortie } from "../mur/schema-reseau.js";
import { chiffre, cite, lisible, liste, objet, quand, trouver, type Commande, type Droits } from "./commandes.js";
import { chercher, debitsHa, entitesOpnsense, type EntiteLue } from "./interfaces.js";

export interface ServiceRouteur { nom: string; marche: boolean; ref?: string }
export interface Routeur { nom: string; version?: string; depuis?: number; temperature?: number; cpu?: number; memoire?: number; connexions?: number; avis?: number; debit?: Debit; mois?: Mois; services: ServiceRouteur[] }
/** `depuis` : le compte ne commence qu'à cet instant, après le début du mois. */
export interface Mois { recu: number; envoye: number; depuis?: number }
export interface Passerelle { id: string; nom: string; genre: "fibre" | "mobile" | "tunnel" | "autre"; etat: Sortie["etat"]; delai?: number; perte?: number; debit?: Debit; secours?: true }
/** Une passerelle et ses capteurs chez Home Assistant : pour ses courbes, jamais montrés. */
export interface PasserelleLue { vue: Passerelle; cle: string; capteurs: { delai?: string; debit?: { in: string; out: string } }; interfaceHa?: string }

type Lecteur = Pick<Droits, "s" | "reach">;
const carteDe = (d: Lecteur, m: Modele): Record<string, unknown> | undefined => (m.sources.reseau === "ok" && objet(d.s.carte) ? d.s.carte : undefined);
const entites = (d: Lecteur): EntiteLue[] => entitesOpnsense(d.s, (id) => d.reach.mayRead(id));
const pour100 = (x: EntiteLue | undefined): number | undefined => { const n = chiffre(x?.st); return n !== undefined && n <= 100 ? Math.round(n * 10) / 10 : undefined; };

/** Les services du routeur : un interrupteur chacun, que l'intégration laisse désactivé. */
export function servicesDe(l: readonly EntiteLue[]): (EntiteLue & { nom: string })[] {
  return l.flatMap((x) => {
    if (!x.e.id.startsWith("switch.") || (x.st.state !== "on" && x.st.state !== "off")) return [];
    const parNom = /(?:^|\s)Service (.+) status$/i.exec(x.e.nom ?? "")?.[1], a = x.st.attributes;
    if (!parNom && !/_service_.+_status(_\d+)?$/.test(x.e.id)) return [];
    const nom = nomNet(parNom ?? a?.service_name, 60);
    return nom ? [{ ...x, nom }] : [];
  }).sort((a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true })).slice(0, 60);
}
const NOM_SERVICE = /^[^\u0000-\u001f\u007f]{1,80}$/;
/** « Relancer » de chaque service en marche, si le rôle peut l'appeler ; à lecture.ts de vérifier que Home Assistant a l'action. */
export function relancesDe(d: Droits): Commande[] {
  return servicesDe(entites(d)).flatMap(({ e, st, nom }): Commande[] => {
    const id = st.attributes?.service_id, court = st.attributes?.service_name;
    const relance = typeof id === "string" && NOM_SERVICE.test(id) ? { service_id: id } : typeof court === "string" && NOM_SERVICE.test(court) ? { service_name: court } : undefined;
    if (!relance || st.state !== "on" || d.interdites.has(e.id) || !d.reach.mayCall("opnsense.restart_service", [e.id])) return [];
    return [{ ref: empreinteId("c", `relance:${e.id}`), entite: e.id, nom: "Relancer", genre: "bouton", relance, question: { press: `Relancer le service « ${cite(nom)} » du routeur ? Il s'arrêtera un instant.` } }];
  });
}

/** null : rien ne parle du routeur. */
export function routeurDe(d: Lecteur, m: Modele, relances: readonly Commande[], mois?: Mois, debit?: Debit): Routeur | null {
  const l = entites(d), carte = carteDe(d, m);
  if (!l.length && !carte) return null;
  const maj = l.find((x) => x.e.id.startsWith("update.") && typeof x.st.attributes?.installed_version === "string"), version = nomNet(maj?.st.attributes?.installed_version, 30);
  const depuis = quand(chercher(l, /System Boottime$/i, /^sensor\..*_system_boottime(_\d+)?$/)?.st);
  // Les disques ont leur propre température : elle n'est pas celle du routeur.
  const chaudes = l.filter((x) => x.e.id.startsWith("sensor.") && x.st.attributes?.device_class === "temperature" && x.st.attributes?.unit_of_measurement === "°C" && !/smart/i.test(`${x.e.nom ?? ""} ${x.e.id}`) && chiffre(x.st) !== undefined);
  const coeurs = chaudes.filter((x) => /cpu|core/i.test(`${x.e.nom ?? ""} ${x.e.id.replace(/^[^.]*\./, "")}`)), temps = (coeurs.length ? coeurs : chaudes).map((x) => Number(x.st.state));
  const cpu = pour100(chercher(l, /CPU Usage$/i, /^sensor\..*_cpu_usage(_\d+)?$/)), memoire = pour100(chercher(l, /Memory Used Percentage$/i, /^sensor\..*_memory_used_percentage(_\d+)?$/));
  const dites = carte?.states_total, connexions = chiffre(chercher(l, /pf State Table Used$/i, /^sensor\..*_pf_state_table_used(_\d+)?$/)?.st) ?? (typeof dites === "number" && Number.isInteger(dites) && dites >= 0 ? dites : undefined);
  const notes = chercher(l, /Pending Notices Present$/i, /^binary_sensor\..*_pending_notices_present(_\d+)?$/)?.st, n = Array.isArray(notes?.attributes?.pending_notices) ? notes.attributes.pending_notices.length : 0;
  const avis = notes?.state === "off" ? 0 : notes?.state === "on" ? Math.max(1, n) : undefined;
  const refs = new Map(relances.map((c) => [c.entite, c.ref]));
  return {
    nom: "OPNsense", ...(version ? { version } : {}), ...(depuis !== undefined ? { depuis } : {}), ...(temps.length ? { temperature: Math.round(Math.max(...temps) * 10) / 10 } : {}),
    ...(cpu !== undefined ? { cpu } : {}), ...(memoire !== undefined ? { memoire } : {}), ...(connexions !== undefined ? { connexions } : {}), ...(avis !== undefined ? { avis } : {}),
    ...(debit ? { debit } : {}), ...(mois ? { mois } : {}), services: servicesDe(l).map(({ e, st, nom }) => ({ nom, marche: st.state === "on", ...(refs.has(e.id) ? { ref: refs.get(e.id)! } : {}) })),
  };
}

const GENRES: Record<string, Passerelle["genre"]> = { internet: "fibre", mobile: "mobile", tunnel: "tunnel" }, NOMS: Record<string, string> = { fibre: "Fibre", mobile: "4G", tunnel: "Tunnel VPN" };
const ETATS: Record<string, Sortie["etat"]> = { ok: "on", lente: "lent", coupee: "off" };
const etatDit = (x: string | undefined): Sortie["etat"] => (!x ? "inconnu" : /down|offline/i.test(x) ? "off" : /loss|delay/i.test(x) ? "lent" : /^(online|none|up)$/i.test(x) ? "on" : "inconnu");
const genreDit = (nom: string): Passerelle["genre"] => (/wireguard|openvpn|ipsec|vpn|(^|[^a-z])(wg|tun)/i.test(nom) ? "tunnel" : /(^|[^a-z0-9])([45]g|lte|gsm|mobile|cellul)/i.test(nom) ? "mobile" : /^wan/i.test(nom) ? "fibre" : "autre");

/** Les sorties vers Internet, celle qui sert d'abord. Le nom et l'identifiant ne changent pas selon la source qui répond. */
export function passerellesDe(d: Lecteur, m: Modele): PasserelleLue[] {
  const l = entites(d), carte = carteDe(d, m), trafic = traficInterfaces(carte, d.s, (id) => d.reach.mayRead(id)), ha = debitsHa(l);
  const dites = new Map<string, { etat?: string; delai?: number; perte?: number; capteur?: string }>();
  for (const { e, st } of l) {
    const x = e.id.startsWith("sensor.") ? /(?:^|\s)Gateway (.+) (status|delay|loss)$/i.exec(e.nom ?? "") : null;
    if (!x) continue;
    const g = dites.get(x[1]) ?? {}, quoi = x[2].toLowerCase();
    if (quoi === "status") g.etat = st.state; else if (quoi === "delay") { g.delai = chiffre(st); g.capteur = e.id; } else g.perte = chiffre(st);
    dites.set(x[1], g);
  }
  /** L'interface d'une passerelle dont OPNsense ne donne que le nom : « WAN_DHCP » est celle de WAN. */
  const interfaceDe = (nom: string): string | undefined => [...trafic.values()].filter((t) => t.name && (nomNu(nom) === nomNu(t.name) || nomNu(nom).startsWith(`${nomNu(t.name)}_`))).sort((a, b) => b.name.length - a.name.length)[0]?.key;
  const lues = liste(carte?.gateways);
  const brutes = lues.length ? lues.map((g) => ({ nom: nomNet(g.name, 60), cle: nomNet(g.key, 40), genre: GENRES[String(g.genre)] ?? "autre", etat: ETATS[String(g.etat)], active: g.active === true, delai: g.delai, perte: g.perte }))
    : [...dites.keys()].map((nom) => ({ nom, cle: interfaceDe(nom) ?? "", genre: genreDit(nom), etat: undefined, active: undefined, delai: undefined, perte: undefined }));
  const active = brutes.some((g) => g.active && g.genre !== "tunnel"), pris = new Set<string>();
  return brutes.filter((g) => g.nom || g.cle).sort((a, b) => Number(!!b.active) - Number(!!a.active) || Number(a.genre === "tunnel") - Number(b.genre === "tunnel")).slice(0, 12).map((g) => {
    const x = dites.get(g.nom), t = trafic.get(g.cle), nombre = (a: unknown, b?: number): number | undefined => (typeof a === "number" && Number.isFinite(a) && a >= 0 ? a : b);
    const delai = nombre(g.delai, x?.delai), perte = nombre(g.perte, x?.perte), connu = NOMS[g.genre], nom = connu && !pris.has(g.genre) ? connu : g.nom || g.cle, debits = ha.find((y) => y.key === g.cle) ?? ha.find((y) => t && nomNu(y.name) === nomNu(t.name));
    pris.add(g.genre);
    return {
      cle: g.cle, capteurs: { ...(x?.capteur ? { delai: x.capteur } : {}), ...(debits ? { debit: debits.entites } : {}) }, ...(debits || t ? { interfaceHa: debits?.name ?? t!.name } : {}),
      vue: { id: empreinteId("g", g.nom || g.cle), nom, genre: g.genre, etat: g.etat ?? etatDit(x?.etat), ...(delai !== undefined ? { delai } : {}), ...(perte !== undefined ? { perte } : {}), ...(t ? { debit: debitSortie(t) } : {}), ...(active && g.active === false && g.genre !== "tunnel" ? { secours: true as const } : {}) },
    };
  });
}

/** Chaque réseau, avec son débit, ses appareils et, s'il peut l'être, sa coupure (la règle « IGOR couper … »). */
export function zonesDe(d: Lecteur, m: Modele, coupures: readonly { zone: string; commande: Commande }[], passerelles: readonly PasserelleLue[]): (Modele["zones"][number] & { appareils: number; debit?: Debit; coupe?: boolean; ref?: string })[] {
  const carte = carteDe(d, m), trafic = traficInterfaces(carte, d.s, (id) => d.reach.mayRead(id)), par = interfacesDesZones(m, carte, trafic, new Set(passerelles.map((p) => p.cle)));
  return m.zones.map((z) => {
    const t = par.get(z.id), c = coupures.find((x) => x.zone === z.id)?.commande;
    return { ...z, appareils: appareilsVivants(m, z.id), ...(t ? { debit: debitReseau(t) } : {}), ...(c?.actif !== undefined ? { coupe: c.actif } : {}), ...(c ? { ref: c.ref } : {}) };
  });
}

export interface AdGuard { requetes?: number; bloquees?: number; part?: number; protection?: boolean }
/** Les compteurs d'AdGuard, sur la durée que ses propres statistiques gardent (24 heures d'office). null : rien. */
export function adguardDe(d: Lecteur): AdGuard | null {
  const l = (d.s.registres?.entites ?? []).filter((e) => e.plateforme === "adguard"), capteurs = l.filter((e) => e.id.startsWith("sensor."));
  const lu = (cle: string, r: RegExp): number | undefined => chiffre(lisible(d, trouver(capteurs, [cle], r)?.id));
  const requetes = lu("dns_queries", /_(dns_queries|requetes_dns)(_\d+)?$/), bloquees = lu("dns_queries_blocked", /_(dns_queries_blocked|requetes_dns_bloquees)(_\d+)?$/), part = lu("dns_queries_blocked_ratio", /_(dns_queries_blocked_ratio|taux_de_requetes_dns_bloquees)(_\d+)?$/);
  const p = lisible(d, trouver(l.filter((e) => e.id.startsWith("switch.")), ["protection"], /_protection(_\d+)?$/)?.id)?.state;
  const r: AdGuard = { ...(requetes !== undefined ? { requetes } : {}), ...(bloquees !== undefined ? { bloquees } : {}), ...(part !== undefined && part <= 100 ? { part: Math.round(part * 10) / 10 } : {}), ...(p === "on" || p === "off" ? { protection: p === "on" } : {}) };
  return Object.keys(r).length ? r : null;
}
