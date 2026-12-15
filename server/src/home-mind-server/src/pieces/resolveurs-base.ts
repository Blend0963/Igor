/**
 * Les résolveurs construits avec le socle (phase A) : météo, explorer (minimal), appareils, commandes,
 * vignette, et les types qui n'ont pas de données à aller chercher (question, formulaire, texte,
 * graphique-valeurs, minuteur, calculatrice, tableau, caméra, graphique, recette). Le home lab est la mosaïque
 * des machines (resolveurs-formes.ts).
 * Les autres types (musique, bibliothèque, enceintes, morceau, agenda, tâches, courses, page, suivi, passages)
 * n'ont pas encore de résolveur : `resoudre` rend « pas encore disponible ».
 */
import { enregistrerResolveur, type BoutonResolu, type ContexteResolution, type EtatHa, type Resolution } from "./resolveurs.js";
import { NOMS_ONGLETS, type OngletMur, type TypePiece } from "./schema.js";
import { remiseLourde } from "./remise.js";
import { REFUS_GEO, resoudreItineraire, type RefItineraire } from "./itineraire.js";
// La mosaïque, le schéma et la chronologie (dont l'alias `homelab`) s'enregistrent en étant chargés.
import "./resolveurs-formes.js";
import { centieme, type Position } from "../site/meteo/service.js";
import type { Meteo } from "../site/meteo/contrat.js";

const nomDe = (e: EtatHa | undefined, id: string): string => {
  const n = e?.attributes?.friendly_name;
  return typeof n === "string" && n.trim() ? n.trim().slice(0, 60) : id;
};

function position(e: EtatHa | undefined): Position | undefined {
  const lat = e?.attributes?.latitude, lon = e?.attributes?.longitude;
  return typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : undefined;
}

export const LIEUX_MAX = 6;

/** Les lieux proposés en boutons « local » : la maison, puis les zones de Home Assistant (noms seulement). */
export function lieuxMeteo(etats: readonly EtatHa[]): Array<{ id: string; nom: string }> {
  const zones = etats
    .filter((e) => e.entity_id.startsWith("zone.") && e.entity_id !== "zone.home" && position(e))
    .map((e) => ({ id: e.entity_id, nom: nomDe(e, e.entity_id.slice(5)) }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  return [{ id: "maison", nom: "Maison" }, ...zones].slice(0, LIEUX_MAX);
}

export interface MeteoDuLieu {
  etat: "ok" | "indisponible";
  lieu: { id: string; nom: string };
  meteo?: Meteo;
}

/**
 * La météo d'un lieu de la pièce : `maison` (zone.home, par le service météo d'Igor), une zone de Home Assistant
 * (sa position, arrondie au centième par le service), jamais une entité `weather.*` prise au hasard. Un uuid
 * (lieu enregistré par une personne) n'est pas encore lu ici : « lieu inconnu ». Ne lève jamais.
 */
export async function meteoDuLieu(ctx: Pick<ContexteResolution, "meteo" | "etats">, lieu: string): Promise<MeteoDuLieu | undefined> {
  const service = ctx.meteo?.();
  if (lieu === "maison") {
    if (!service?.pret) return { etat: "indisponible", lieu: { id: "maison", nom: "Maison" } };
    const { meteo } = await service.deLaMaison().catch(() => ({ meteo: null }));
    return meteo ? { etat: "ok", lieu: { id: "maison", nom: "Maison" }, meteo } : { etat: "indisponible", lieu: { id: "maison", nom: "Maison" } };
  }
  if (/^zone\.[a-z0-9_]{1,60}$/.test(lieu)) {
    const etats = await ctx.etats().catch(() => [] as EtatHa[]);
    const z = etats.find((e) => e.entity_id === lieu);
    const p = position(z);
    if (!z || !p) return undefined;
    const nom = nomDe(z, lieu.slice(5));
    if (!service?.pret) return { etat: "indisponible", lieu: { id: lieu, nom } };
    const meteo = await service.pour(p).catch(() => null);
    return meteo ? { etat: "ok", lieu: { id: lieu, nom }, meteo } : { etat: "indisponible", lieu: { id: lieu, nom } };
  }
  return undefined;
}

const degres = (v: number | null | undefined) => (typeof v === "number" ? `${Math.round(v)} °C` : "?");

async function resoudreMeteo(ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> {
  const lieu = typeof ref.lieu === "string" ? ref.lieu : "maison";
  const lu = await meteoDuLieu(ctx, lieu);
  if (!lu) return { ok: false, erreur: "Lieu inconnu : seulement « maison » ou une zone de Home Assistant (zone.<id>)." };
  const lieux = lieuxMeteo(await ctx.etats().catch(() => []));
  const boutons: BoutonResolu[] = lieux.filter((l) => l.id !== lu.lieu.id).slice(0, 3).map((l) => ({ libelle: l.nom, genre: "local", cible: { lieu: l.id } }));
  const quand = typeof ref.quand === "string" ? ref.quand : "maintenant";
  const donnees = { ...lu, quand, lieux };
  if (lu.etat !== "ok" || !lu.meteo) {
    return { ok: true, titre: `Météo · ${lu.lieu.nom}`, donnees, boutons, resume: `météo de ${lu.lieu.nom} : indisponible pour l'instant (dites-le simplement, sans inventer de valeur)` };
  }
  const m = lu.meteo;
  const demain = m.jours[1];
  const extrait = quand === "demain" && demain ? `demain entre ${degres(demain.min)} et ${degres(demain.max)}` : `${degres(m.maintenant.temp)} maintenant`;
  return { ok: true, titre: `Météo · ${lu.lieu.nom}`, donnees, boutons, resume: `météo de ${lu.lieu.nom} : ${extrait}` };
}

/** Le trajet d'un lieu à un autre (pieces/itineraire.ts) : les données du tracé, ni coordonnées ni position dans le résumé. */
async function resoudreTrajet(ref: RefItineraire, ctx: ContexteResolution): Promise<Resolution> {
  // Le droit du rôle d'abord : un rôle `geo: none` ne déclenche ni recherche de lieu ni calcul de trajet.
  if (ctx.geoNiveau !== "carte" && ctx.geoNiveau !== "tout") return { ok: false, erreur: REFUS_GEO };
  const etats = await ctx.etats().catch(() => [] as EtatHa[]);
  const r = await resoudreItineraire(ref, ctx.geo, position(etats.find((e) => e.entity_id === "zone.home")));
  if (!r.ok) return { ok: false, erreur: r.erreur };
  const d = r.donnees;
  const lignes = d.etapes.filter((e) => e.ligne).map((e) => `${e.mode} ${e.ligne}`);
  const resume = `trajet de ${d.de} à ${d.a} : ${d.minutes} min${lignes.length ? ` (${lignes.join(", ")})` : d.mode === "pied" ? " à pied" : d.mode === "voiture" ? " en voiture" : ""}${d.repli ? `. ${d.repli}` : ""}`;
  return { ok: true, titre: `Trajet · ${d.a}`.slice(0, 60), donnees: { itineraire: d }, resume: resume.slice(0, 200) };
}

async function resoudreExplorer(ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> {
  if (ref.itineraire && typeof ref.itineraire === "object") return resoudreTrajet(ref.itineraire as RefItineraire, ctx);
  // Résolveur minimal (phase A) : le centre est la maison, arrondie au centième (≈ 1 km) ; une recherche ou un
  // lieu d'igor-geo est passé tel quel à la carte, qui le cherche elle-même par sa porte (pas d'igor-geo ici).
  const etats = await ctx.etats().catch(() => [] as EtatHa[]);
  const maison = position(etats.find((e) => e.entity_id === "zone.home"));
  const centre = maison ? { lat: centieme(maison.lat), lon: centieme(maison.lon) } : null;
  const c = ref.centre;
  const donnees: Record<string, unknown> = { centre, zoom: 14, maison: !!maison };
  let resume = "carte centrée sur la maison";
  if (c && typeof c === "object" && "recherche" in c) {
    donnees.recherche = (c as { recherche: string }).recherche;
    resume = `carte : « ${donnees.recherche} » cherché autour de la maison`;
  } else if (c && typeof c === "object" && "lieu" in c) {
    donnees.lieu = (c as { lieu: string }).lieu;
    resume = "carte d'un lieu";
  }
  if (ref.calque === "transports") donnees.calque = "transports";
  return { ok: true, titre: "Carte", donnees, resume };
}

/** Les domaines montrés par défaut dans une pièce `appareils`. */
const DOMAINES_APPAREILS = ["light", "cover", "media_player", "switch", "climate", "fan"];
const APPAREILS_MAX = 12;

/** Le service d'un toucher sur un appareil, selon son état, ou undefined (rien à faire d'un toucher). */
export function serviceDuToucher(id: string, etat: string): string | undefined {
  const d = id.slice(0, id.indexOf("."));
  // `toggle` : le même bouton (répétable) bascule à chaque toucher, quel que soit l'état au moment de la pièce.
  if (["light", "switch", "fan", "input_boolean", "media_player", "climate", "humidifier", "cover"].includes(d)) return `${d}.toggle`;
  if (d === "lock") return etat === "locked" ? "lock.unlock" : "lock.lock";
  if (d === "scene") return "scene.turn_on";
  if (d === "button") return "button.press";
  return undefined;
}

async function resoudreAppareils(ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> {
  const etats = await ctx.etats();
  const parId = new Map(etats.map((e) => [e.entity_id, e]));
  let ids: string[];
  if (Array.isArray(ref.entites)) ids = (ref.entites as string[]).filter((id) => parId.has(id));
  else {
    const domaines = typeof ref.type === "string" ? [ref.type] : DOMAINES_APPAREILS;
    ids = etats.map((e) => e.entity_id).filter((id) => domaines.includes(id.slice(0, id.indexOf("."))));
    if (typeof ref.piece === "string") {
      const dansLaPiece = await ctx.entitesDeLaPiece?.(ref.piece).catch(() => undefined);
      if (!dansLaPiece) return { ok: false, erreur: "Pièce de la maison inconnue." };
      const set = new Set(dansLaPiece);
      ids = ids.filter((id) => set.has(id));
    }
  }
  ids = ids.filter((id) => ctx.lisible(id)).slice(0, APPAREILS_MAX);
  if (!ids.length) return { ok: false, erreur: "Aucun appareil lisible ici pour cette demande." };
  const appareils = ids.map((id) => {
    const e = parId.get(id);
    const etat = e?.state ?? "unknown";
    const service = serviceDuToucher(id, etat);
    const nom = nomDe(e, id);
    // Une serrure ou un bouton : à usage unique (l'état change le sens) ; les autres basculent, répétables.
    const usage = service?.endsWith(".toggle") ? "repetable" : "unique";
    const jeton = service ? ctx.jeton?.({ libelle: nom, outil: "call_service", arguments: { domain: service.split(".")[0], service: service.split(".")[1], entity_id: [id] }, usage }) : undefined;
    return { entite: id, nom, etat, domaine: id.slice(0, id.indexOf(".")), ...(jeton ? { jeton } : {}) };
  });
  const allumes = appareils.filter((a) => ["on", "open", "playing", "unlocked"].includes(a.etat)).length;
  return { ok: true, titre: "Appareils", donnees: { appareils }, resume: `${appareils.length} appareil(s), ${allumes} allumé(s) ou ouvert(s)` };
}

const REMETTABLES = new Set(["on", "off", "open", "closed"]);

async function resoudreCommandes(_ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> {
  const lignes = [...(ctx.commandes?.() ?? [])].slice(0, 12);
  if (!lignes.length) return { ok: false, erreur: "Aucune commande dans ce tour." };
  const etats = await ctx.etats().catch(() => [] as EtatHa[]);
  const parId = new Map(etats.map((e) => [e.entity_id, e]));
  const donnees = { lignes: lignes.map((l) => ({ ...l, nom: nomDe(parId.get(l.entite), l.entite) })) };
  // Jamais une remise lourde (éteindre une VM allumée, rouvrir le portail) : « Annuler » agit d'un seul toucher.
  const remettre = lignes.filter((l) => l.ok && l.avant && REMETTABLES.has(l.avant) && l.avant !== l.apres).map((l) => ({ entite: l.entite, etat: l.avant! })).filter((e) => !remiseLourde(e));
  const boutons: BoutonResolu[] = [];
  if (remettre.length) {
    const jeton = ctx.jeton?.({ libelle: "Annuler", outil: "annuler", arguments: { etats: remettre }, duree: 30_000 });
    if (jeton) boutons.push({ libelle: "Annuler", genre: "action", jeton });
  }
  const echecs = lignes.filter((l) => !l.ok).length;
  return { ok: true, titre: "Commandes", donnees, boutons, resume: `${lignes.length} commande(s)${echecs ? `, ${echecs} en échec` : ""}` };
}

async function resoudreVignette(ref: Record<string, unknown>, ctx: ContexteResolution): Promise<Resolution> {
  const c = ctx.cartes?.find((x) => x.id === ref.id);
  if (!c) return { ok: false, erreur: "Cette vignette n'est pas dans le catalogue de cet écran." };
  return { ok: true, titre: c.label.slice(0, 60), donnees: { config: c.config }, resume: `vignette « ${c.label.slice(0, 60)} »` };
}

/** Une pièce sans données à chercher : son `ref` suffit ; les entités nommées doivent être lisibles. */
function sansDonnees(type: TypePiece, resume: (ref: Record<string, unknown>) => string, entites?: (ref: Record<string, unknown>) => string[]) {
  enregistrerResolveur(type, async (ref, ctx) => {
    if (entites && !entites(ref).every((id) => ctx.lisible(id))) return { ok: false, erreur: "Une entité de cette pièce n'est pas lisible ici." };
    return { ok: true, donnees: {}, resume: resume(ref) };
  });
}

export function enregistrerResolveursDeBase(): void {
  enregistrerResolveur("meteo", resoudreMeteo);
  enregistrerResolveur("explorer", resoudreExplorer);
  enregistrerResolveur("appareils", resoudreAppareils);
  enregistrerResolveur("commandes", resoudreCommandes);
  enregistrerResolveur("vignette", resoudreVignette);
  sansDonnees("question", (r) => `question « ${String(r.question).slice(0, 60)} » (${(r.choix as unknown[]).length} choix)`);
  sansDonnees("formulaire", (r) => `formulaire de ${(r.champs as unknown[]).length} champ(s)`);
  sansDonnees("texte", (r) => `texte${r.titre ? ` « ${String(r.titre).slice(0, 40)} »` : ""}`);
  sansDonnees("graphique-valeurs", (r) => `graphique${r.title ? ` « ${String(r.title).slice(0, 40)} »` : ""}`);
  sansDonnees("minuteur", (r) => `minuteur de ${r.secondes} s`);
  sansDonnees("calculatrice", () => "calculatrice");
  sansDonnees("tableau", (r) => `tableau « ${String(r.titre).slice(0, 40)} »`);
  sansDonnees("camera", () => "caméra", (r) => [String(r.entite)]);
  sansDonnees("graphique", (r) => `graphique sur ${r.heures} h`, (r) => r.entites as string[]);
  // Un onglet du mur (L7) : la page l'ouvre elle-même ; rien de la maison n'est lu ici.
  enregistrerResolveur("onglet", async (ref) => {
    const o = ref.onglet as OngletMur;
    const plus = Object.fromEntries((["valeur", "periode", "graphique"] as const).filter((k) => typeof ref[k] === "string").map((k) => [k, ref[k] as string]));
    const sur = typeof plus.valeur === "string" ? ` sur ${plus.valeur}` : "";
    return { ok: true, donnees: { onglet: o, ...plus }, resume: `onglet ${NOMS_ONGLETS[o] ?? o} ouvert sur le mur${sur}` };
  });
  sansDonnees("recette", (r) => `recette en ${(r.etapes as unknown[]).length} étape(s)`);
}

enregistrerResolveursDeBase();
