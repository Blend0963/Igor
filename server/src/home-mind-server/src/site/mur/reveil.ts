/**
 * Le réveil sur l'Accueil du mur (0.90.3) : l'intégration « Alarm Clocks » de Home Assistant, déjà réglée, comme
 * l'application du téléphone (Reveil.kt) la trouve : un appareil du registre qui a une entité `time.*_alarm_time`.
 * Aucune tuile, aucun état dans le cœur : le serveur ne fait que lire les états et fabriquer des jetons ⚡.
 *
 * Seules les entités de CET appareil entrent (heure, activation, jours, état, prochaine sonnerie, répéter, arrêter),
 * et seulement si le rôle du mur les lit. Chaque réglage est un jeton `POST /pieces/agir` revérifié au toucher
 * (droit du rôle recalculé) ; « Répéter » et « Arrêter » ne sont pas des actions lourdes (aucune confirmation).
 * Pas de réveil dans le registre, ou rien de permis : aucune carte (`undefined`).
 */
import type { EtatHa } from "../../pieces/resolveurs.js";
import type { FabriqueJetons } from "./jetons-mur.js";
import type { RegistreHa } from "./maison.js";

const JOURS = [["monday", "lun"], ["tuesday", "mar"], ["wednesday", "mer"], ["thursday", "jeu"], ["friday", "ven"], ["saturday", "sam"], ["sunday", "dim"]] as const;

export interface EntitesReveil {
  appareil: string;
  nom: string;
  heure: string;
  actif?: string;
  prochain?: string;
  etat?: string;
  repeter?: string;
  arreter?: string;
  avance?: string;
  monte?: string;
  sonnerie?: string;
  jours: Partial<Record<(typeof JOURS)[number][0], string>>;
}

/** Le premier réveil du registre (par nom) avec ses entités lisibles ; undefined s'il n'y en a pas. */
export function trouverReveil(registre: RegistreHa | undefined, lisible: (id: string) => boolean): EntitesReveil | undefined {
  return trouverReveils(registre, lisible)[0];
}

/** Tous les réveils du registre, par nom (le mur règle le premier et montre les autres). */
export function trouverReveils(registre: RegistreHa | undefined, lisible: (id: string) => boolean): EntitesReveil[] {
  if (!registre) return [];
  const parAppareil = new Map<string, { nom: string; ids: string[] }>();
  for (const [id, a] of registre.appareils) {
    if (!lisible(id)) continue;
    const x = parAppareil.get(a.id) ?? { nom: a.nom, ids: [] };
    x.ids.push(id);
    parAppareil.set(a.id, x);
  }
  const trouves: EntitesReveil[] = [];
  for (const [appareil, { nom, ids }] of parAppareil) {
    const un = (r: RegExp) => ids.find((i) => r.test(i));
    const heure = un(/^time\..*_alarm_time$/);
    if (!heure) continue;
    const jours: EntitesReveil["jours"] = {};
    for (const [j] of JOURS) { const i = un(new RegExp(`^switch\\..*_${j}$`)); if (i) jours[j] = i; }
    const r: EntitesReveil = { appareil, nom, heure, jours };
    for (const [cle, re] of [["actif", /^switch\..*_enabled$/], ["prochain", /^sensor\..*_next_alarm$/], ["etat", /^sensor\..*_state$/], ["repeter", /^button\..*_snooze$/], ["arreter", /^button\..*_dismiss$/],
      ["avance", /^number\..*_pre_offset$/], ["monte", /^number\..*_volume_ramp$/], ["sonnerie", /^select\..*_ringtone$/]] as const) {
      const i = un(re);
      if (i) r[cle] = i;
    }
    trouves.push(r);
  }
  return trouves.sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/** Une durée de Home Assistant en minutes, selon son unité ; undefined si elle est nulle, illisible ou sans unité connue. */
function minutesDe(e: EtatHa | undefined): number | undefined {
  const n = Number(e?.state), u = e?.attributes?.unit_of_measurement;
  if (!e || !Number.isFinite(n) || n <= 0) return undefined;
  const m = u === "s" ? n / 60 : u === "min" ? n : u === "h" ? n * 60 : undefined;
  return m === undefined ? undefined : Math.round(m * 10) / 10;
}

/** « HH:MM » d'une heure lue (« 07:30:00 », « 7:5 ») ; undefined sinon. */
export function heureDe(s: string | undefined): string | undefined {
  const m = /^(\d{1,2}):(\d{1,2})(:\d{1,2})?$/.exec((s ?? "").trim());
  if (!m) return undefined;
  const h = Number(m[1]), mn = Number(m[2]);
  return h > 23 || mn > 59 ? undefined : `${String(h).padStart(2, "0")}:${String(mn).padStart(2, "0")}`;
}

export interface VueReveil {
  nom: string;
  actif: boolean;
  heure: string;
  /** La prochaine sonnerie (date ISO lue du capteur), absente si éteint ou inconnue. */
  prochain?: string;
  sonne: boolean;
  /** « sonne » ou « en répétition ». */
  etat?: "sonne" | "repetition";
  /** Pendant la sonnerie : depuis quand (ISO, `last_changed` de l'état du réveil), quand Home Assistant le donne. */
  depuis?: string;
  jours: { j: string; nom: string; on: boolean; jeton?: string }[];
  /** Les autres réveils de la maison (croquis 193) : leur heure et leur interrupteur. */
  autres?: { nom: string; heure: string; actif: boolean; jeton?: string }[];
  /** Ce que le réveil fait vraiment autour de l'heure (minutes) ; absent si rien n'est réglé. */
  matin?: { avance?: number; monte?: number; sonnerie?: string };
  /** `pause` (pendant la sonnerie) : met en pause les lecteurs qui jouent ; le mur l'envoie juste après « Arrêter ». */
  jeton?: { actif?: string; heure?: string; repeter?: string; arreter?: string; pause?: string };
}

export function vueReveil(r: EntitesReveil, etats: readonly EtatHa[], f: FabriqueJetons, lisible: (id: string) => boolean = () => true, lesAutres: readonly EntitesReveil[] = []): VueReveil {
  const par = new Map(etats.map((e) => [e.entity_id, String(e.state)]));
  const lu = (id?: string) => (id ? par.get(id) : undefined);
  const actif = lu(r.actif) === "on";
  const etat = lu(r.etat);
  const sonne = etat === "ringing" || etat === "snoozed";
  const lecteurs = sonne ? etats.filter((e) => e.entity_id.startsWith("media_player.") && String(e.state) === "playing" && lisible(e.entity_id)).map((e) => e.entity_id) : [];
  const change = etats.find((e) => e.entity_id === r.etat)?.last_changed;
  const depuis = change && !Number.isNaN(Date.parse(change)) ? new Date(change).toISOString() : undefined;
  const prochain = lu(r.prochain);
  const iso = prochain && !Number.isNaN(Date.parse(prochain)) ? new Date(prochain).toISOString() : undefined;
  const jours = JOURS.map(([j, nom]) => {
    const id = r.jours[j];
    const on = lu(id) === "on";
    const jeton = id ? f.service(`${r.nom} : ${nom}`, on ? "switch.turn_off" : "switch.turn_on", [id], { repetable: true }) : undefined;
    return { j, nom, on, ...(jeton ? { jeton } : {}) };
  }).filter((x) => r.jours[x.j as (typeof JOURS)[number][0]]);
  const jeton = {
    ...(r.actif ? { actif: f.service(`${r.nom} : ${actif ? "éteindre" : "allumer"}`, actif ? "switch.turn_off" : "switch.turn_on", [r.actif], { repetable: true }) } : {}),
    heure: f.valeur(`${r.nom} : heure`, "time.set_value", r.heure, "time", { genre: "heure" }),
    ...(r.repeter ? { repeter: f.service(`${r.nom} : répéter`, "button.press", [r.repeter], { repetable: true }) } : {}),
    ...(r.arreter ? { arreter: f.service(`${r.nom} : arrêter`, "button.press", [r.arreter], { repetable: true }) } : {}),
    // 16 déc. 2026 : « Arrêter » coupe aussi la musique ; seulement les lecteurs qui jouent et que le mur lit.
    ...(sonne && lecteurs.length ? { pause: f.service(`${r.nom} : musique en pause`, "media_player.media_pause", lecteurs, { repetable: true }) } : {}),
  };
  const sans = Object.fromEntries(Object.entries(jeton).filter(([, v]) => v !== undefined)) as VueReveil["jeton"];
  const autres = lesAutres.flatMap((a) => {
    const heure = heureDe(lu(a.heure));
    if (!heure) return [];
    const on = lu(a.actif) === "on";
    const j = a.actif ? f.service(`${a.nom} : ${on ? "éteindre" : "allumer"}`, on ? "switch.turn_off" : "switch.turn_on", [a.actif], { repetable: true }) : undefined;
    return [{ nom: a.nom, heure, actif: on, ...(j ? { jeton: j } : {}) }];
  }).slice(0, 6);
  const etatDe = (id?: string) => (id ? etats.find((e) => e.entity_id === id) : undefined);
  const avance = minutesDe(etatDe(r.avance)), monte = minutesDe(etatDe(r.monte)), son = lu(r.sonnerie);
  const matin = {
    ...(avance ? { avance } : {}), ...(monte ? { monte } : {}),
    ...(son && !["unknown", "unavailable", ""].includes(son) ? { sonnerie: son.slice(0, 60) } : {}),
  };
  return {
    nom: r.nom, actif, heure: heureDe(lu(r.heure)) ?? "07:00",
    ...(actif && iso ? { prochain: iso } : {}),
    sonne, ...(sonne ? { etat: etat === "ringing" ? ("sonne" as const) : ("repetition" as const) } : {}), ...(etat === "ringing" && depuis ? { depuis } : {}),
    ...(autres.length ? { autres } : {}), ...(Object.keys(matin).length ? { matin } : {}),
    jours, ...(sans && Object.keys(sans).length ? { jeton: sans } : {}),
  };
}
