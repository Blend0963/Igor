/**
 * Les résolveurs des formes du mur autonome : `mosaique` (une tuile par machine), `schema` (le réseau par VLAN)
 * et `chronologie` (l'agenda ou l'historique d'une entité). Le modèle choisit la source et un filtre, le serveur
 * remplit : jamais une adresse ni un nom de machine ne vient du modèle. L'ancien type `homelab` est la mosaïque.
 *
 * - Les machines sont celles de « Réseau et home lab » (site/mur/maison.ts `machinesReseau`), filtrées par ce que
 *   le rôle lit ; le VLAN d'une machine vient de son adresse (attributs de ses entités), puis du motif de son
 *   nom (site/mur/reseau.ts). Sans `reseau.json` : tout est « Non classé », sans erreur.
 * - Jamais une carte vide : sans machine, sans rendez-vous ou sans historique, la résolution échoue en clair.
 * - Le `resume` rendu au modèle ne porte que des comptes, jamais un nom ni une adresse.
 */
import { enregistrerResolveur, type ContexteResolution, type EtatHa, type Resolution } from "./resolveurs.js";
import { BORNES } from "./schema.js";
import { appareilsReseau, machinesReseau, type MachineVue } from "../site/mur/maison.js";
import { NON_CLASSE, vlanDe, type Reseau } from "../site/mur/reseau.js";

type EtatForme = "allume" | "eteint" | "muet" | "inconnu";

interface Machine {
  id: string;
  nom: string;
  etat: EtatForme;
  vlan: string;
  mesure?: { libelle: string; valeur: number };
  /** L'entité qui porte la fiche de la machine. */
  entite: string;
}

const CLES_ADRESSE = ["ip_address", "ip", "host", "address", "ipv4", "ipv4_address"];
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** L'adresse d'une machine, lue dans les attributs de ses entités (jamais rendue à la page). */
function adresseDe(m: MachineVue, parId: ReadonlyMap<string, EtatHa>): string | undefined {
  for (const d of m.details) {
    const a = parId.get(d.entite)?.attributes;
    if (!a) continue;
    for (const k of CLES_ADRESSE) {
      const v = a[k];
      const s = typeof v === "string" ? v.trim().split(":")[0] : "";
      if (IPV4.test(s)) return s;
    }
  }
  return undefined;
}

const reseauDe = (ctx: ContexteResolution): Reseau => {
  try {
    return ctx.reseau?.() ?? { vlans: [] };
  } catch {
    return { vlans: [] };
  }
};

function etatDe(m: MachineVue): EtatForme {
  if (m.etat === "marche") return "allume";
  if (m.etat === "arret") return "eteint";
  return m.details.some((d) => d.etat === "unavailable") ? "muet" : "inconnu";
}

/** Les machines lisibles par ce rôle, avec leur état, leur VLAN et une mesure en pourcentage s'il y en a une. */
async function machinesDe(ctx: ContexteResolution): Promise<Machine[]> {
  const etats = await ctx.etats().catch(() => [] as EtatHa[]);
  const parId = new Map(etats.map((e) => [e.entity_id, e]));
  const reseau = reseauDe(ctx);
  let registre;
  try { registre = ctx.registre?.(); } catch { registre = undefined; }
  const apps = appareilsReseau(etats, ctx.lisible, registre).map((a) => ({ ...a, jetons: {} }));
  // Sans limite : elle s'applique après les filtres (vlan, état), pas avant.
  return machinesReseau(apps, Infinity).map((m) => {
    const pct = m.details.find((d) => d.unite === "%" && /^-?\d+(\.\d+)?$/.test(d.etat));
    const temoin = m.details.find((d) => ["binary_sensor", "switch", "device_tracker"].includes(d.domaine)) ?? m.details[0];
    const mesure = pct ? { libelle: pct.libelle.slice(0, 40), valeur: Math.max(0, Math.min(1, Number(pct.etat) / 100)) } : undefined;
    return {
      id: m.id, nom: m.nom, etat: etatDe(m),
      vlan: vlanDe({ nom: m.nom, adresse: adresseDe(m, parId) }, reseau) ?? NON_CLASSE,
      ...(mesure ? { mesure } : {}), entite: temoin.entite,
    };
  });
}

function filtrer(machines: Machine[], filtre: unknown): Machine[] {
  const f = (filtre && typeof filtre === "object" ? filtre : {}) as { vlan?: string; etat?: string };
  return machines.filter((m) => (!f.vlan || m.vlan === f.vlan) && (!f.etat || m.etat === f.etat));
}

const AUCUNE = "Aucune machine du home lab n'est lisible ici avec ce filtre.";
const s = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

async function resoudreMosaique(ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> {
  const gardees = filtrer(await machinesDe(ctx), ref.filtre).slice(0, BORNES.tuiles);
  if (!gardees.length) return { ok: false, erreur: AUCUNE };
  const tuiles = gardees.map((m) => {
    let jeton: string | undefined;
    try { jeton = ctx.jetonFiche?.(m.entite); } catch { jeton = undefined; }
    return { id: m.id, nom: m.nom, etat: m.etat, ...(m.mesure ? { mesure: m.mesure } : {}), ...(jeton ? { jeton } : {}) };
  });
  const eteintes = gardees.filter((m) => m.etat === "eteint").length;
  return { ok: true, titre: "Home lab", donnees: { tuiles }, resume: `${s(tuiles.length, "machine", "machines")}${eteintes ? `, dont ${s(eteintes, "éteinte", "éteintes")}` : ""}` };
}

async function resoudreSchema(ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> {
  const gardees = filtrer(await machinesDe(ctx), ref.filtre).slice(0, BORNES.boites);
  if (!gardees.length) return { ok: false, erreur: AUCUNE };
  const reseau = reseauDe(ctx);
  const presents = new Set(gardees.map((m) => m.vlan));
  const groupes = [
    ...reseau.vlans.filter((v) => presents.has(v.id)).map((v) => ({ id: v.id, nom: v.nom })),
    ...(presents.has(NON_CLASSE) ? [{ id: NON_CLASSE, nom: "Non classé" }] : []),
  ];
  const boites = gardees.map((m) => ({ id: m.id, nom: m.nom, groupe: m.vlan, etat: m.etat }));
  return { ok: true, titre: "Réseau", donnees: { groupes, boites, liens: [] }, resume: `schéma : ${s(boites.length, "machine", "machines")} en ${s(groupes.length, "groupe", "groupes")}` };
}

const LIBELLE_ETAT: Record<string, string> = {
  on: "allumé", off: "éteint", unavailable: "indisponible", unknown: "inconnu", open: "ouvert", closed: "fermé",
  locked: "verrouillé", unlocked: "déverrouillé", home: "présent", not_home: "absent", playing: "lecture", paused: "pause", idle: "au repos",
};

/** L'historique d'une entité : 7 jours et 500 points au plus (un capteur bavard ne remplit pas la mémoire du cœur). */
export const JOURS_HISTORIQUE_MAX = 7;
export const POINTS_HISTORIQUE_MAX = 500;

async function resoudreChronologie(ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> {
  const now = ctx.now();
  const joursDemandes = typeof ref.jours === "number" ? ref.jours : 7;
  const jours = ref.source === "agenda" ? joursDemandes : Math.min(joursDemandes, JOURS_HISTORIQUE_MAX);
  if (ref.source === "agenda") {
    // Chargé à la demande : le module de la vie de la maison enregistre ses propres résolveurs en se chargeant.
    const { occurrencesAgenda } = await import("./resolveurs-vie.js");
    const occ = occurrencesAgenda(ctx, now, now + jours * 86_400_000);
    if (!occ) return { ok: false, erreur: "L'agenda n'est pas disponible ici." };
    const evenements = occ.slice(0, BORNES.evenements).map((o) => ({
      a: o.debut, titre: o.titre.slice(0, 60) || "Rendez-vous",
      ...(o.lieu ? { detail: o.lieu.slice(0, 120) } : {}),
    }));
    if (!evenements.length) return { ok: false, erreur: "Aucun rendez-vous sur cette période." };
    return { ok: true, titre: "Agenda", donnees: { evenements }, resume: `agenda : ${s(evenements.length, "rendez-vous", "rendez-vous")} sur ${s(jours, "jour", "jours")}` };
  }
  const id = typeof ref.entite === "string" ? ref.entite : "";
  if (!id || !ctx.lisible(id)) return { ok: false, erreur: "Cette entité n'est pas lisible ici." };
  if (!ctx.historique) return { ok: false, erreur: "L'historique n'est pas disponible ici." };
  const lu = await ctx.historique(id, now - jours * 86_400_000, now).catch(() => undefined);
  if (!lu) return { ok: false, erreur: "L'historique n'a pas pu être lu." };
  // Un capteur qui change à la seconde : on ne garde que les plus récents (M-4).
  const brut = lu.slice(-POINTS_HISTORIQUE_MAX);
  const etat = (await ctx.etats().catch(() => [] as EtatHa[])).find((e) => e.entity_id === id);
  const nomBrut = etat?.attributes?.friendly_name;
  const nom = (typeof nomBrut === "string" && nomBrut.trim() ? nomBrut.trim() : id.slice(id.indexOf(".") + 1).replace(/_/g, " ")).slice(0, 40);
  // Les changements d'état seulement : deux relevés égaux d'affilée n'en font qu'un.
  const changements = brut.filter((h) => Number.isFinite(h.a) && typeof h.etat === "string").filter((h, i, l) => i === 0 || h.etat !== l[i - 1].etat);
  const evenements = changements.slice(-BORNES.evenements).map((h) => ({ a: h.a, titre: `${nom} : ${LIBELLE_ETAT[h.etat] ?? h.etat}`.slice(0, 60) }));
  if (!evenements.length) return { ok: false, erreur: "Aucun changement d'état sur cette période." };
  return { ok: true, titre: nom, donnees: { evenements }, resume: `historique : ${s(evenements.length, "changement", "changements")} sur ${s(jours, "jour", "jours")}` };
}

export function enregistrerResolveursFormes(): void {
  enregistrerResolveur("mosaique", resoudreMosaique);
  enregistrerResolveur("schema", resoudreSchema);
  enregistrerResolveur("chronologie", resoudreChronologie);
  // L'ancien type `homelab` : la mosaïque des machines.
  enregistrerResolveur("homelab", (_ref, ctx) => resoudreMosaique({}, ctx));
}

enregistrerResolveursFormes();
