/**
 * La fenêtre « Maison » du PC (conception du 27 décembre 2026) : toute la maison en une réponse. Sur la porte des
 * appareils (requêtes signées), derrière le refus de `appBureauRoutes`, et réservée au PC ADMINISTRATEUR (rôle
 * `bureau` ET `admin`, quelqu'un en répond) : le PC borné et tout autre rôle reçoivent 403.
 *
 *   GET /bureau/maison/vue → Vue
 *
 *   Vue     = { pieces: [Piece] (≤ 30), ailleurs: [TuileLarge] (≤ 40),
 *               securite: { alarme: Alarme | null, serrures: [{ id (une référence), nom (≤ 40), commandable, etat }] (≤ 6),
 *                            alertes: [{ genre: "fumee" | "gaz" | "monoxyde" | "eau", nom (≤ 40) }] (≤ 6) },
 *               ambiances: [{ id (≤ 80), nom (≤ 40), piece | null }] (≤ 20), dehors: nombre | null, jour: bool }
 *   Piece   = { nom (≤ 40), temperature: nombre | null, tuiles: [TuileLarge] (≤ 40) }
 *   Alarme  = { etat: "desarmee" | "armee" | "en_cours" | "declenchee" | "inconnue",
 *               mode: "absence" | "presence" | "nuit" | "vacances" | null, modes: [mode] (≤ 4), desarmable: bool }
 *   serrure.etat = "verrouillee" | "ouverte" | "inconnue"
 *
 * Les règles :
 *  - tout est borné par ce que le rôle lit et commande (`deviceReach`), relu à chaque requête ; une entité protégée
 *    (`protectedEntities`) n'est rendue nulle part, pas même en lecture ;
 *  - les pièces sont les zones de Home Assistant, dans l'ordre du registre ; une zone sans tuile n'est pas rendue ;
 *    sans registre, aucune pièce : tout est « ailleurs » ;
 *  - les tuiles suivent les choix du mur (`mur_maison_perso` : nom, masque ; une prise sans pièce est masquée par
 *    défaut) ; les entités du réseau et du home lab n'y sont pas ;
 *  - la serrure et l'alarme ne sont JAMAIS des tuiles : elles ne sont que dans `securite`, en lecture. Une serrure
 *    n'a ni identifiant ni action ; l'alarme n'a pas d'identifiant, et ses `modes` sont ceux qu'on peut armer d'ici
 *    sans code (`app-bureau-maison-gestes.ts`) ; `desarmable` : le rôle porte `disarm`, l'appareil n'est pas bloqué,
 *    et l'alarme n'est pas désarmée (le désarmement lui-même passe par `POST /alarme/desarmer`, avec le code) ;
 *  - `alertes` : les détecteurs (fumée, gaz, monoxyde, eau) qui se déclenchent en ce moment, par leur nom seulement, le
 *    plus grave d'abord ; ceux que le mur masque n'y sont pas ;
 *  - les ambiances sont celles que le mur montre : les scènes non masquées, et les scripts et boutons d'ambiance que
 *    la personne a démasqués au mur ; seulement celles que le rôle peut lancer ;
 *  - `dehors` : la température de la première entité météo lue ; `jour` : le soleil de la maison (vrai à défaut) ;
 *  - 60 lectures par minute et par PC (429) ; Home Assistant muet : 503. La réponse n'est que des données.
 */
import { createHash } from "node:crypto";
import type { Request, Response, Router } from "express";
import type { Role } from "./roles.js";
import type { HaGate, SiteState } from "./router.js";
import type { DeviceReach } from "../llm/device-turn.js";
import type { Registry } from "./app-read.js";
import { ID_MAX, nomNet, type OutilsMaison, type TuileLarge } from "./app-bureau-maison.js";
import type { PersoMaison } from "./mur/maison-perso.js";
import { estReseau } from "./mur/maison.js";
import { isTechnical } from "../train/house-inventory.js";

export const VUE_PAR_MINUTE = 60;
export const PIECES_MAX = 30;
export const TUILES_MAX = 40;
export const AMBIANCES_MAX = 20;
export const SERRURES_MAX = 6;
/** La serrure telle que le PC la désigne : une empreinte, jamais son identifiant. */
export const refSerrure = (id: string): string => `s_${createHash("sha256").update(id).digest("hex").slice(0, 12)}`;
export const ALERTES_MAX = 6;
const NOM_COURT = 40;
const ID = /^[a-z_]+\.[a-z0-9_]+$/;
const PANNE = { error: "unavailable" };

export type ModeAlarme = "absence" | "presence" | "nuit" | "vacances";
export interface Alarme { etat: "desarmee" | "armee" | "en_cours" | "declenchee" | "inconnue"; mode: ModeAlarme | null; modes: ModeAlarme[]; desarmable: boolean }
export type GenreAlerte = "fumee" | "gaz" | "monoxyde" | "eau";
const DETECTEURS: Readonly<Record<string, GenreAlerte>> = { smoke: "fumee", gas: "gaz", carbon_monoxide: "monoxyde", moisture: "eau" };
/** Du plus grave au moins grave : au-delà de six, ce sont les fuites d'eau qui manquent, jamais la fumée. */
const GRAVITE: readonly GenreAlerte[] = ["monoxyde", "fumee", "gaz", "eau"];
export interface Ambiance { id: string; nom: string; piece: string | null }
export interface Vue {
  pieces: { nom: string; temperature: number | null; tuiles: TuileLarge[] }[];
  ailleurs: TuileLarge[];
  securite: { alarme: Alarme | null; serrures: { id: string; nom: string; commandable: boolean; etat: "verrouillee" | "ouverte" | "inconnue" }[]; alertes: { genre: GenreAlerte; nom: string }[] };
  ambiances: Ambiance[];
  dehors: number | null;
  jour: boolean;
}

/** Les modes qu'une centrale peut offrir : son bit de `supported_features`, le service fixe qui l'arme, l'état qui le dit. */
export const MODES: readonly { mode: ModeAlarme; bit: number; service: string; etat: string; dit: string }[] = [
  { mode: "absence", bit: 2, service: "alarm_control_panel.alarm_arm_away", etat: "armed_away", dit: "absence" },
  { mode: "presence", bit: 1, service: "alarm_control_panel.alarm_arm_home", etat: "armed_home", dit: "présence" },
  { mode: "nuit", bit: 4, service: "alarm_control_panel.alarm_arm_night", etat: "armed_night", dit: "nuit" },
  { mode: "vacances", bit: 32, service: "alarm_control_panel.alarm_arm_vacation", etat: "armed_vacation", dit: "vacances" },
];
/** Les services des ambiances, par domaine : rien d'autre ne se lance par là. */
export const AMBIANCES: Readonly<Record<string, string>> = { scene: "scene.turn_on", script: "script.turn_on", input_button: "input_button.press" };

const domaine = (id: string): string => id.slice(0, id.indexOf("."));
const objet = (id: string): string => id.slice(id.indexOf(".") + 1).replace(/_/g, " ");
const nombre = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const lisible = (reach: DeviceReach, protegees: ReadonlySet<string> | undefined, dom: string, id: string): boolean =>
  ID.test(id) && id.length <= ID_MAX && domaine(id) === dom && !protegees?.has(id) && reach.mayRead(id);
const parId = (a: SiteState, b: SiteState): number => (a.entity_id < b.entity_id ? -1 : a.entity_id > b.entity_id ? 1 : 0);

/** L'alarme choisie dans les Réglages : `armee` dit si elle veille (et s'arme), `sonne` dit qu'elle s'est déclenchée. */
export interface AlarmeChoisie { armee?: string; sonne?: string }
export interface Lecture { reach: DeviceReach; etats: readonly SiteState[]; protegees?: ReadonlySet<string>; alarme?: AlarmeChoisie }
/** Une alarme qui n'est qu'un interrupteur n'a qu'une façon d'être armée : elle se dit « absence ». */
export const ARMER_INTERRUPTEUR = "input_boolean.turn_on";

/**
 * L'alarme de la maison pour ce rôle : la première centrale qu'il lit (hors entités protégées), et ce qu'il peut
 * en faire. `id` ne sort jamais du site. `peutDesarmer` : le rôle porte `disarm` et l'appareil n'est pas bloqué.
 */
export function alarmeVue(l: Lecture, peutDesarmer: boolean): { id: string; alarme: Alarme } | undefined {
  // Celle des Réglages d'abord, même protégée ailleurs (le propriétaire l'a désignée) ; sinon la première centrale lue.
  const choisie = l.alarme?.armee ?? (l.alarme?.sonne?.startsWith("alarm_control_panel.") ? l.alarme.sonne : undefined);
  const s = choisie ? l.etats.find((x) => x.entity_id === choisie && l.reach.mayRead(choisie)) : l.etats.filter((x) => lisible(l.reach, l.protegees, "alarm_control_panel", x.entity_id)).sort(parId)[0];
  if (!s) return undefined;
  const alerte = l.alarme?.sonne && l.reach.mayRead(l.alarme.sonne) ? l.etats.find((x) => x.entity_id === l.alarme!.sonne)?.state : undefined;
  const sonne = alerte === "triggered" || (alerte === "on" && l.alarme?.sonne !== s.entity_id);
  if (s.entity_id.startsWith("input_boolean.")) {
    const etat: Alarme["etat"] = sonne ? "declenchee" : s.state === "on" ? "armee" : s.state === "off" ? "desarmee" : "inconnue";
    return { id: s.entity_id, alarme: { etat, mode: null, modes: etat !== "inconnue" && l.reach.mayCall(ARMER_INTERRUPTEUR, [s.entity_id]) ? ["absence"] : [], desarmable: peutDesarmer && etat !== "desarmee" } };
  }
  const etat: Alarme["etat"] = sonne ? "declenchee" : s.state === "disarmed" ? "desarmee" : /^armed_[a-z_]{1,30}$/.test(s.state) ? "armee" : s.state === "arming" || s.state === "pending" || s.state === "disarming" ? "en_cours" : s.state === "triggered" ? "declenchee" : "inconnue";
  const bits = nombre(s.attributes?.supported_features) ?? 0;
  // On arme d'ici sans code : une centrale qui demande son code pour armer n'offre aucun mode.
  const armable = etat !== "inconnue" && s.attributes?.code_arm_required !== true;
  const modes = armable ? MODES.filter((m) => (bits & m.bit) !== 0 && l.reach.mayCall(m.service, [s.entity_id])).map((m) => m.mode) : [];
  return { id: s.entity_id, alarme: { etat, mode: MODES.find((m) => m.etat === s.state)?.mode ?? null, modes, desarmable: peutDesarmer && etat !== "desarmee" } };
}

/** Les ambiances que le mur montre et que ce rôle peut lancer, rangées : scènes, scripts, boutons. */
export function ambiancesVues(l: Lecture, reg: Registry | undefined, pieces: ReadonlyMap<string, string>, perso: PersoMaison): Ambiance[] {
  const rang = (id: string): number => ["scene", "script", "input_button"].indexOf(domaine(id));
  const vues: Ambiance[] = [];
  for (const s of l.etats) {
    const id = s.entity_id, dom = typeof id === "string" ? domaine(id) : "";
    if (!Object.hasOwn(AMBIANCES, dom) || !lisible(l.reach, l.protegees, dom, id) || estReseau(id)) continue;
    // Les masques du mur : une scène se montre sauf si elle est masquée ; un script ou un bouton, seulement démasqué.
    const choix = Object.hasOwn(perso, id) ? perso[id] : undefined;
    if (choix?.masque ?? dom !== "scene") continue;
    if (dom !== "scene" && isTechnical({ entity_id: id, state: String(s.state), attributes: s.attributes ?? {}, last_changed: "", last_updated: "" })) continue;
    if (!l.reach.mayCall(AMBIANCES[dom], [id])) continue;
    const zone = reg?.entities.get(id)?.piece;
    vues.push({ id, nom: nomNet(choix?.nom, NOM_COURT) || nomNet(s.attributes?.friendly_name, NOM_COURT) || nomNet(objet(id), NOM_COURT), piece: (zone ? pieces.get(zone) : undefined) ?? null });
  }
  return vues.sort((a, b) => rang(a.id) - rang(b.id) || a.nom.localeCompare(b.nom, "fr") || a.id.localeCompare(b.id));
}

export interface AppBureauMaisonVueOptions {
  /** Ce que `appBureauMaisonRoutes` a rendu ; absent : pas de PC, pas de route. */
  outils?: OutilsMaison;
  ha: HaGate;
  reach: (role: Role) => Promise<DeviceReach>;
  protegees?: ReadonlySet<string>;
  /** Les choix du mur pour l'onglet Maison (`mur/maison-perso.ts`). */
  perso?: () => PersoMaison;
  /** Vrai : trois codes faux ont bloqué le désarmement sur cet appareil. */
  bloque: (appareil: string) => boolean;
  /** L'alarme choisie dans les Réglages d'Igor (`alarme_armee`, `alarme_entite`), relue à chaque fois. */
  alarme?: () => AlarmeChoisie;
}

/** À brancher après `appBureauMaisonRoutes`. */
export function appBureauMaisonVueRoutes(router: Router, options: AppBureauMaisonVueOptions): void {
  const o = options.outils;
  if (!o) return;

  router.get("/bureau/maison/vue", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (!o.administrateur(req, res)) return;
    if (!o.quota(req, res, "vue", VUE_PAR_MINUTE)) return;
    const { device, role } = o.qui(req);
    try {
      const [reach, etats, reg] = await Promise.all([options.reach(role), options.ha.states(), o.registre()]);
      const perso = options.perso?.() ?? {};
      const l: Lecture = { reach, etats, protegees: options.protegees, alarme: options.alarme?.() };
      const noms = o.nomsDesPieces(reg);
      const etatDe = new Map(etats.map((s) => [s.entity_id, s]));

      // Les tuiles, avec les choix du mur (nom, masque).
      const parZone = new Map<string, TuileLarge[]>();
      const ailleurs: TuileLarge[] = [];
      for (const s of etats) {
        const id = s.entity_id;
        if (!o.visible(reach, id, true) || estReseau(id)) continue;
        const zone = reg?.entities.get(id)?.piece;
        const piece = zone !== undefined && noms.has(zone) ? zone : undefined;
        const choix = Object.hasOwn(perso, id) ? perso[id] : undefined;
        if (choix?.masque ?? (id.startsWith("switch.") && piece === undefined)) continue;
        const t = o.tuileLarge(reach, s, reg, noms);
        const tuile = { ...t, nom: nomNet(choix?.nom, 60) || t.nom };
        if (piece === undefined) ailleurs.push(tuile);
        else parZone.set(piece, [...(parZone.get(piece) ?? []), tuile]);
      }
      const pieces: Vue["pieces"] = [];
      for (const a of reg?.areas ?? []) {
        if (pieces.length >= PIECES_MAX) break;
        const tuiles = parZone.get(a.id);
        const nom = noms.get(a.id);
        if (!tuiles?.length || !nom) continue;
        // La température de la pièce : son premier capteur en °C que le rôle lit (le choix du mur).
        let temperature: number | null = null;
        for (const [id, info] of reg?.entities ?? []) {
          if (info.piece !== a.id || !lisible(reach, options.protegees, "sensor", id)) continue;
          const s = etatDe.get(id);
          if (!s || s.attributes?.device_class !== "temperature" || !/°C/.test(String(s.attributes?.unit_of_measurement ?? "").slice(0, 8)) || !/^-?\d{1,3}(\.\d{1,6})?$/.test(String(s.state))) continue;
          const t = Number(s.state);
          if (t >= -50 && t <= 100) { temperature = Math.round(t * 10) / 10; break; }
        }
        pieces.push({ nom, temperature, tuiles: tuiles.sort(o.rangees).slice(0, TUILES_MAX) });
      }

      const serrures = etats.filter((s) => lisible(reach, options.protegees, "lock", s.entity_id)).sort(parId).slice(0, SERRURES_MAX).map((s) => ({
        id: refSerrure(s.entity_id), commandable: s.state !== "unavailable" && reach.mayCall("lock.lock", [s.entity_id]) && reach.mayCall("lock.unlock", [s.entity_id]),
        nom: nomNet(s.attributes?.friendly_name, NOM_COURT) || nomNet(objet(s.entity_id), NOM_COURT),
        etat: s.state === "locked" ? "verrouillee" as const : ["unlocked", "open", "opening", "unlocking"].includes(s.state) ? "ouverte" as const : "inconnue" as const,
      }));
      const alertes = etats.filter((s) => s.state === "on" && lisible(reach, options.protegees, "binary_sensor", s.entity_id)).sort(parId).flatMap((s) => {
        if (Object.hasOwn(perso, s.entity_id) && perso[s.entity_id]?.masque) return [];       // (masqué au mur : un détecteur de pluie, par exemple)
        const classe = s.attributes?.device_class;
        const genre = typeof classe === "string" && Object.hasOwn(DETECTEURS, classe) ? DETECTEURS[classe] : undefined;
        return genre ? [{ genre, nom: nomNet(s.attributes?.friendly_name, NOM_COURT) || nomNet(objet(s.entity_id), NOM_COURT) }] : [];
      }).sort((a, b) => GRAVITE.indexOf(a.genre) - GRAVITE.indexOf(b.genre)).slice(0, ALERTES_MAX);
      const meteo = etats.filter((s) => lisible(reach, options.protegees, "weather", s.entity_id)).sort(parId)[0];
      const dehors = nombre(meteo?.attributes?.temperature);
      const soleil = etatDe.get("sun.sun");
      const vue: Vue = {
        pieces,
        ailleurs: ailleurs.sort(o.rangees).slice(0, TUILES_MAX),
        securite: { alarme: alarmeVue(l, role.disarm && !options.bloque(device.id))?.alarme ?? null, serrures, alertes },
        ambiances: ambiancesVues(l, reg, noms, perso).slice(0, AMBIANCES_MAX),
        dehors: dehors === undefined || dehors < -60 || dehors > 60 ? null : Math.round(dehors * 10) / 10,
        jour: !(soleil && reach.mayRead("sun.sun") && soleil.state === "below_horizon"),
      };
      res.json(vue);
    } catch {
      res.status(503).json(PANNE);
    }
  });
}
