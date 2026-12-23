/**
 * La feuille d'options d'un appareil du mur (appui long sur sa ligne dans la Maison), reprise de la feuille du site
 * (`public/site/site-more.js`) et de celle du téléphone (igor-android `Looks.kt` `optionsFor`) : intensité, blanc
 * chaud ou froid, couleurs, effets d'une lumière ; marche, vitesse, préréglages et oscillation d'un ventilateur ;
 * position d'un volet ; lecture, volume et source d'un lecteur ; aspirateur (mode de nettoyage compris) ; consigne et
 * mode d'un thermostat. Chaque réglage suit ce que sait l'appareil (capacites.ts) : aucun bouton inventé.
 *
 * Rien ici ne porte une commande : un bouton a un jeton `call_service` (jetons-mur.ts), un curseur, une couleur ou
 * un préréglage un jeton « avec valeur » (pieces/agir-valeur.ts) dont le serveur borne la valeur au toucher. Une
 * action que le rôle effectif ne permet pas n'a pas de jeton : elle n'est pas offerte.
 */
import type { EtatHa } from "../../pieces/resolveurs.js";
import type { Borne } from "../../pieces/agir-valeur.js";
import type { FabriqueJetons } from "./jetons-mur.js";
import { saitFaire, textes } from "./capacites.js";
import { nomPropre } from "./noms.js";
import { couleurLampe } from "./maison.js";

export interface BoutonOption {
  libelle: string;
  jeton: string;
  choisi?: boolean;
}

export type GroupeOption =
  | { genre: "boutons"; libelle: string; boutons: BoutonOption[] }
  /** `diviseur` : la valeur envoyée est celle du curseur divisée par lui (le volume, 0..1, réglé de 0 à 100). */
  | { genre: "curseur"; libelle: string; min: number; max: number; pas: number; valeur: number; unite: string; diviseur?: number; jeton: string }
  | { genre: "couleurs"; libelle: string; couleurs: [number, number, number][]; /** La couleur de la lampe allumée (#rrggbb) : le mur entoure la pastille la plus proche. */ courante?: string; jeton: string }
  | { genre: "choix"; libelle: string; choix: { libelle: string; valeur: string; choisi: boolean }[]; jeton: string };

export interface OptionsAppareil {
  entite: string;
  titre: string;
  etat: string;
  faits: { libelle: string; valeur: string }[];
  groupes: GroupeOption[];
}

/** Les neuf pastilles de la feuille du mur (croquis 175, planche C). */
export const COULEURS: [number, number, number][] = [[255, 176, 92], [255, 241, 214], [229, 50, 59], [226, 169, 74], [127, 199, 154], [79, 200, 189], [98, 182, 234], [120, 108, 240], [208, 108, 240]];
const NETTOYAGE: Record<string, string> = { sweeping: "Balayage", mopping: "Serpillère", sweeping_and_mopping: "Balayage et serpillère", mopping_after_sweeping: "Serpillère après balayage" };
const CLIM: Record<string, string> = { off: "Arrêt", heat: "Chauffage", cool: "Climatisation", heat_cool: "Auto (chaud/froid)", auto: "Auto", dry: "Déshumidification", fan_only: "Ventilation" };
const FAITS: [string, string, string?][] = [["battery_level", "Batterie", "%"], ["current_temperature", "Température", "°"], ["humidity", "Humidité", "%"], ["media_title", "Titre"], ["media_artist", "Artiste"], ["status", "État"]];

const nombre = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const net = (v: unknown, n = 60): string => (typeof v === "string" || typeof v === "number" ? String(v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");
const borneDans = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

/**
 * Les options de cette entité pour ce mur. `autres` : les autres états que le rôle LIT (le mode de nettoyage d'un
 * aspirateur est sa propre entité `select`) ; undefined pour une entité illisible.
 */
export function optionsAppareil(e: EtatHa, f: FabriqueJetons, autres: (id: string) => EtatHa | undefined = () => undefined): OptionsAppareil {
  const id = e.entity_id;
  const d = id.slice(0, id.indexOf("."));
  const a = e.attributes ?? {};
  const s = saitFaire(e);
  const nom = nomPropre(e);
  const etat = String(e.state);
  const on = ["on", "open", "playing", "cleaning", "heat", "cool", "auto", "heat_cool", "dry", "fan_only"].includes(etat);
  const groupes: GroupeOption[] = [];
  const hors = etat === "unavailable" || etat === "unknown";

  /** Un bouton : un jeton `call_service`, ou rien si le rôle ne le permet pas. */
  const bouton = (libelle: string, service: string, data?: Record<string, unknown>, choisi?: boolean, cible = id): BoutonOption | undefined => {
    const jeton = f.service(`${libelle} ${nom}`, service, [cible], { repetable: true, ...(data ? { data } : {}), ...(service === "scene.turn_on" ? { toucher: true } : {}) });
    return jeton ? { libelle: libelle.slice(0, 60), jeton, ...(choisi ? { choisi: true } : {}) } : undefined;
  };
  const rangee = (libelle: string, bs: (BoutonOption | undefined)[]): void => {
    const boutons = bs.filter((b): b is BoutonOption => !!b);
    if (boutons.length) groupes.push({ genre: "boutons", libelle, boutons });
  };
  const curseur = (libelle: string, service: string, cle: string, borne: Borne & { genre: "entier" | "reel" }, valeur: number, unite: string, pas = 1, diviseur?: number): void => {
    const jeton = f.valeur(`${libelle} ${nom}`, service, id, cle, borne);
    if (!jeton) return;
    const min = diviseur ? borne.min * diviseur : borne.min, max = diviseur ? borne.max * diviseur : borne.max;
    groupes.push({ genre: "curseur", libelle, min, max, pas, valeur: Math.round(borneDans(valeur, min, max) * 10) / 10, unite, ...(diviseur ? { diviseur } : {}), jeton });
  };
  const choix = (libelle: string, service: string, liste: string[], courant: unknown, noms: Record<string, string> = {}): void => {
    if (!liste.length) return;
    const jeton = f.valeur(`${libelle} ${nom}`, service, id, "preset_mode", { genre: "choix", choix: liste });
    if (jeton) groupes.push({ genre: "choix", libelle, jeton, choix: liste.map((m) => ({ libelle: noms[m] ?? m, valeur: m, choisi: courant === m })) });
  };

  if (!hors) switch (d) {
    case "light": {
      rangee("Lumière", [bouton("Allumer", "light.turn_on", undefined, etat === "on"), bouton("Éteindre", "light.turn_off", undefined, etat === "off")]);
      if (s.intensite) curseur("Intensité", "light.turn_on", "brightness_pct", { genre: "entier", min: 1, max: 100 }, nombre(a.brightness) !== undefined ? Math.round(nombre(a.brightness)! / 2.55) : on ? 100 : 1, "%");
      if (s.blanc) curseur("Chaleur du blanc", "light.turn_on", "color_temp_kelvin", { genre: "entier", min: s.blanc.min, max: s.blanc.max }, nombre(a.color_temp_kelvin) ?? Math.round((s.blanc.min + s.blanc.max) / 2), "K", 50);
      if (s.couleur) {
        const jeton = f.valeur(`Couleur ${nom}`, "light.turn_on", id, "rgb_color", { genre: "rgb" });
        const courante = couleurLampe(e);
        if (jeton) groupes.push({ ...(courante ? { courante } : {}), genre: "couleurs", libelle: "Couleur", couleurs: COULEURS.map((c) => [...c] as [number, number, number]), jeton });
      }
      rangee("Effet", s.effets.map((x) => bouton(x, "light.turn_on", { effect: x }, a.effect === x)));
      break;
    }
    case "fan":
      rangee("Ventilateur", [s.allumer ? bouton("Marche", "fan.turn_on", undefined, etat === "on") : undefined, s.eteindre ? bouton("Arrêt", "fan.turn_off", undefined, etat === "off") : undefined]);
      if (s.vitesse) curseur("Vitesse", "fan.set_percentage", "percentage", { genre: "entier", min: 0, max: 100 }, nombre(a.percentage) ?? 0, "%", Math.max(1, Math.min(50, Math.round(nombre(a.percentage_step) ?? 1))));
      choix("Mode", "fan.set_preset_mode", s.presets, a.preset_mode);
      if (s.oscillation) rangee("Oscillation", [bouton(a.oscillating ? "Oscillation : oui" : "Oscillation : non", "fan.oscillate", { oscillating: !a.oscillating }, a.oscillating === true)]);
      break;
    case "cover":
      rangee("Volet", [s.ouvrir ? bouton("Ouvrir", "cover.open_cover") : undefined, s.stop ? bouton("Stop", "cover.stop_cover") : undefined, s.fermer ? bouton("Fermer", "cover.close_cover") : undefined]);
      if (s.position) curseur("Position", "cover.set_cover_position", "position", { genre: "entier", min: 0, max: 100 }, nombre(a.current_position) ?? 0, "%");
      break;
    case "media_player": {
      const eteint = etat === "off" || etat === "standby";
      rangee("Appareil", [s.allumer ? bouton("Allumer", "media_player.turn_on", undefined, !eteint) : undefined, s.eteindre ? bouton("Éteindre", "media_player.turn_off", undefined, eteint) : undefined]);
      if (!eteint) {
        rangee("Lecture", [
          s.precedent ? bouton("Précédent", "media_player.media_previous_track") : undefined,
          s.lecture ? bouton(etat === "playing" ? "Pause" : "Lecture", "media_player.media_play_pause", undefined, etat === "playing") : undefined,
          s.suivant ? bouton("Suivant", "media_player.media_next_track") : undefined,
        ]);
        if (s.volumeNiveau) curseur("Volume", "media_player.volume_set", "volume_level", { genre: "reel", min: 0, max: 1 }, Math.round((nombre(a.volume_level) ?? 0) * 100), "%", 1, 100);
        else if (s.volumePas) rangee("Volume", [bouton("Moins fort", "media_player.volume_down"), bouton("Plus fort", "media_player.volume_up")]);
      }
      rangee("Source", s.sources.map((x) => bouton(x, "media_player.select_source", { source: x }, a.source === x)));
      break;
    }
    case "vacuum": {
      rangee("Aspirateur", [
        s.demarrer ? bouton("Aspirer", "vacuum.start", undefined, etat === "cleaning") : undefined,
        s.pause ? bouton("Pause", "vacuum.pause") : undefined,
        s.base ? bouton("Retour à la base", "vacuum.return_to_base") : undefined,
      ]);
      // Le mode de nettoyage : son `select` du même nom (intégration Dreame), quand le rôle le lit.
      const modeId = `select.${id.slice(id.indexOf(".") + 1)}_cleaning_mode`;
      const m = autres(modeId);
      const opts = m && m.state !== "unavailable" && m.state !== "unknown" ? textes(m.attributes?.options, 8) : [];
      rangee("Nettoyage", opts.map((o) => bouton(NETTOYAGE[o] ?? o, "select.select_option", { option: o }, m!.state === o, modeId)));
      rangee("Puissance", s.puissances.map((x) => bouton(x, "vacuum.set_fan_speed", { fan_speed: x }, a.fan_speed === x)));
      if (s.localiser) rangee("Trouver", [bouton("Le faire sonner", "vacuum.locate")]);
      break;
    }
    case "climate":
      if (s.consigne) curseur("Consigne", "climate.set_temperature", "temperature", { genre: "reel", min: s.consigne.min, max: s.consigne.max }, nombre(a.temperature) ?? s.consigne.min, "°", s.consigne.pas);
      rangee("Mode", s.modesClim.map((x) => bouton(CLIM[x] ?? x, "climate.set_hvac_mode", { hvac_mode: x }, etat === x)));
      choix("Préréglage", "climate.set_preset_mode", s.presets, a.preset_mode);
      break;
    case "switch": case "input_boolean":
      rangee("Interrupteur", [bouton("Activer", `${d}.turn_on`, undefined, etat === "on"), bouton("Désactiver", `${d}.turn_off`, undefined, etat === "off")]);
      break;
    case "lock":
      rangee("Serrure", [bouton("Verrouiller", "lock.lock", undefined, etat === "locked"), bouton("Déverrouiller", "lock.unlock", undefined, etat === "unlocked")]);
      break;
    case "alarm_control_panel":
      rangee("Alarme", [
        s.armerAbsent ? bouton("Armer", "alarm_control_panel.alarm_arm_away", undefined, etat === "armed_away") : undefined,
        s.armerMaison ? bouton("Armer (présence)", "alarm_control_panel.alarm_arm_home", undefined, etat === "armed_home") : undefined,
        s.armerNuit ? bouton("Armer (nuit)", "alarm_control_panel.alarm_arm_night", undefined, etat === "armed_night") : undefined,
        bouton("Désarmer", "alarm_control_panel.alarm_disarm", undefined, etat === "disarmed"),
      ]);
      break;
    case "scene": case "script":
      rangee("Lancer", [bouton("Lancer", `${d}.turn_on`)]);
      break;
    case "button": case "input_button":
      rangee("Bouton", [bouton("Appuyer", `${d}.press`)]);
      break;
    default:
      break;
  }

  const faits: { libelle: string; valeur: string }[] = [];
  for (const [k, libelle, unite] of FAITS) {
    const v = net(a[k]);
    if (!v || faits.length >= 6) continue;
    faits.push({ libelle, valeur: unite ? `${v} ${unite}` : v });
  }
  // Jamais une date brute en sous-titre (l'état d'une scène est la date de son dernier lancement).
  return { entite: id, titre: nom, etat: /^\d{4}-\d\d-\d\d[T ]\d\d:/.test(etat) ? "" : etat.slice(0, 40), faits, groupes };
}
