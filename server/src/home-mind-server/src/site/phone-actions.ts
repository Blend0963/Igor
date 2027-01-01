/**
 * What Igor may ask a phone of his (role `phone: "tout"`), a CLOSED list:
 * the action's name, the capability the phone must announce for it, the
 * shape of its arguments and the shape of its result. The site checks both
 * (site/phone-bridge.ts); the AI's tools take the argument schemas from here.
 *
 * Arguments are strict (an unknown key is refused); results drop the keys
 * they do not know and are bounded, so a phone can never hand the model more
 * than the contract says.
 */

import { z } from "zod";

/** What a phone can announce it does (each one off by default on the phone). */
export const CAPACITES = ["contacts", "appels", "journal_appels", "sms", "notifications", "son", "minuteur", "agenda", "medias", "lampe", "applications", "telecommande"] as const;
export type Capacite = (typeof CAPACITES)[number];

/** The phone's triggers (POST /site/app/declencheur). */
export const DECLENCHEURS = ["voiture", "chargeur", "wifi_maison", "maison"] as const;
export type Declencheur = (typeof DECLENCHEURS)[number];

/** The only error codes an answer carries. */
export const ERREURS = ["hors_ligne", "delai", "refuse", "introuvable", "invalide", "limite", "echec", "pas_de_reponse"] as const;
export type PhoneError = (typeof ERREURS)[number];

const DAY = 86_400_000;
const text = (max: number) => z.string().max(max);
const said = (max: number) => z.string().trim().min(1).max(max);
const ms = z.number().int().min(0);
const percent = z.number().int().min(0).max(100);
/** A number to call or write to: digits, spaces, dots, dashes, brackets, a leading +. No * nor # (no service codes). */
const numero = z.string().trim().regex(/^\+?[0-9 ().-]{2,30}$/).refine((n) => n.replace(/\D/g, "").length >= 2, "a phone number");
const modeSon = z.enum(["normal", "vibreur", "silencieux", "ne_pas_deranger"]);
const empty = z.object({}).strict();
/**
 * Control characters, invisible ones and the marks that turn text around (bidi): U+0000–0008,
 * U+000B–001F, U+007F–009F, U+200B–200F, U+202A–202E, U+2060–2069, U+FEFF. Shared with
 * site/device-messages.ts (cleanText).
 */
export const HIDDEN = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
/**
 * Un texte du guidage, nettoyé : retours à la ligne et tabulations en espaces, les autres caractères
 * de contrôle (U+0000–U+001F, U+007F–U+009F), les caractères invisibles et ceux qui retournent le
 * texte (HIDDEN) retirés, espaces de début et de fin retirées. La même règle que l'application
 * (la trame de guidage, site/guidage-relais.ts).
 */
export function texteNet(value: string): string {
  return value.replace(/\r\n|[\r\n\t]/g, " ").replace(HIDDEN, "").trim();
}
/** Un lieu où aller, choisi sur l'autoradio : des coordonnées bornées et un nom de 1 à 60 caractères une fois nettoyé (trop long : refusé). */
const lieu = z.object({
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
  nom: z.string().max(1000).transform(texteNet).refine((v) => v.length >= 1 && v.length <= 60),
}).strict();
const nothing = z.object({});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** L'identifiant d'un message tel que le téléphone l'a donné à l'autoradio (site/phone-messages.ts). */
const idMessage = z.string().regex(UUID);

/** What a phone answers about a number it knows (never checked as a number: « Inconnu » happens). */
const numeroLu = text(40);

const ACTIONS_ = {
  contacts_chercher: {
    capacite: "contacts",
    arguments: z.object({ requete: said(60) }).strict(),
    resultat: z.object({ contacts: z.array(z.object({ nom: text(100), numeros: z.array(z.object({ numero: numeroLu, type: text(30) })).max(10) })).max(10) }),
  },
  // `hautParleur` (faux par défaut) : le téléphone met le haut-parleur une fois l'appel lancé ou pris (le mur, l'appel entrant).
  appeler: { capacite: "appels", arguments: z.object({ numero, hautParleur: z.boolean().optional() }).strict(), resultat: nothing },
  appel_repondre: { capacite: "appels", arguments: z.object({ hautParleur: z.boolean().optional() }).strict(), resultat: nothing },
  appel_raccrocher: { capacite: "appels", arguments: empty, resultat: nothing },
  appel_en_cours: {
    capacite: "appels",
    arguments: empty,
    resultat: z.object({ etat: z.enum(["aucun", "sonne", "en_cours"]), numero: numeroLu.optional(), nom: text(100).optional() }),
  },
  appels_journal: {
    capacite: "journal_appels",
    arguments: z.object({ limite: z.number().int().min(1).max(20).optional() }).strict(),
    resultat: z.object({
      appels: z.array(z.object({ numero: numeroLu, nom: text(100).optional(), type: z.enum(["entrant", "sortant", "manque", "refuse"]), at: ms, duree_s: z.number().int().min(0) })).max(20),
    }),
  },
  sms_envoyer: { capacite: "sms", arguments: z.object({ numero, texte: said(480) }).strict(), resultat: nothing },
  sms_lire: {
    capacite: "sms",
    arguments: z.object({ numero: numero.optional(), limite: z.number().int().min(1).max(10).optional() }).strict(),
    resultat: z.object({ sms: z.array(z.object({ de: numeroLu, nom: text(100).optional(), texte: text(2000), at: ms })).max(10) }),
  },
  notifications_lire: {
    capacite: "notifications",
    arguments: z.object({ application: said(100).optional(), limite: z.number().int().min(1).max(20).optional() }).strict(),
    resultat: z.object({
      // texte: 900 characters (not 2000), so that 20 of them hold in an answer's 64 KB (site/phone-bridge.ts).
      notifications: z.array(z.object({ cle: text(300), application: text(100), titre: text(200), texte: text(900), at: ms, repondre: z.boolean() })).max(20),
    }),
  },
  notification_repondre: { capacite: "notifications", arguments: z.object({ cle: said(300), texte: said(480) }).strict(), resultat: nothing },
  notifications_vider: { capacite: "notifications", arguments: z.object({ application: said(100).optional() }).strict(), resultat: nothing },
  son_regler: {
    capacite: "son",
    arguments: z.object({ mode: modeSon.optional(), sonnerie: percent.optional(), medias: percent.optional() }).strict(),
    resultat: z.object({ mode: modeSon, sonnerie: percent, medias: percent }),
  },
  minuteur: { capacite: "minuteur", arguments: z.object({ secondes: z.number().int().min(1).max(86_400), nom: said(40).optional() }).strict(), resultat: nothing },
  reveil_regler: {
    capacite: "minuteur",
    arguments: z.object({ heure: z.number().int().min(0).max(23), minute: z.number().int().min(0).max(59), nom: said(40).optional(), jours: z.array(z.number().int().min(1).max(7)).min(1).max(7).optional() }).strict(),
    resultat: nothing,
  },
  reveil_prochain: { capacite: "minuteur", arguments: empty, resultat: z.object({ at: ms.optional() }) },
  agenda_lire: {
    capacite: "agenda",
    arguments: z.object({ debut: ms, fin: ms }).strict().refine((a) => a.fin > a.debut && a.fin - a.debut <= 31 * DAY, "31 days at most, the end after the start"),
    resultat: z.object({ evenements: z.array(z.object({ titre: text(200), debut: ms, fin: ms, lieu: text(200).optional(), journee: z.boolean() })).max(50) }),
  },
  agenda_creer: {
    capacite: "agenda",
    arguments: z.object({ titre: said(100), debut: ms, fin: ms, lieu: said(100).optional(), journee: z.boolean().optional() }).strict().refine((a) => a.fin >= a.debut, "the end after the start"),
    resultat: nothing,
  },
  medias: { capacite: "medias", arguments: z.object({ commande: z.enum(["lecture", "pause", "basculer", "suivant", "precedent"]) }).strict(), resultat: nothing },
  medias_etat: {
    capacite: "medias",
    arguments: empty,
    resultat: z.object({ application: text(100).optional(), titre: text(200).optional(), artiste: text(200).optional(), lecture: z.boolean() }),
  },
  lampe: { capacite: "lampe", arguments: z.object({ allumee: z.boolean() }).strict(), resultat: nothing },
  application_ouvrir: { capacite: "applications", arguments: z.object({ nom: said(40) }).strict(), resultat: z.object({ ouverte: text(100) }) },
  // Le trajet, piloté depuis l'autoradio (site/guidage-relais.ts) : le téléphone calcule, l'autoradio choisit.
  trajet_aller: { capacite: "telecommande", arguments: lieu, resultat: nothing },
  trajet_etape: { capacite: "telecommande", arguments: lieu, resultat: nothing },
  /** L'itinéraire `n` (0 : le premier) de l'offre datée `a` (ms), telle que la trame de guidage l'a donnée. */
  trajet_choisir: { capacite: "telecommande", arguments: z.object({ a: z.number().int().min(0).max(9_999_999_999_999), n: z.number().int().min(0).max(4) }).strict(), resultat: nothing }, // 5 itinéraires au plus (GUIDAGE_CHOIX)
  trajet_arreter: { capacite: "telecommande", arguments: empty, resultat: nothing },
  /** La carte de l'écran déporté (le téléphone sur son socle) : selon l'heure, ou l'ancien thème tout noir d'Igor. */
  trajet_carte: { capacite: "telecommande", arguments: z.object({ theme: z.enum(["heure", "noir"]) }).strict(), resultat: nothing },
  /** Croquis 144 : rouvrir la carte du téléphone (Explorer fermé pendant un guidage). */
  trajet_ouvrir: { capacite: "telecommande", arguments: empty, resultat: nothing },
  // Croquis 152 : l'ordre des étapes choisi sur l'autoradio (`ordre` : les rangs actuels dans le nouvel ordre), ou `auto` pour l'ordre au moins de chemin. `n` : le nombre d'étapes que l'autoradio voyait.
  trajet_etapes: {
    capacite: "telecommande",
    arguments: z.union([
      z.object({ n: z.number().int().min(0).max(3), ordre: z.array(z.number().int().min(0).max(2)).max(3) }).strict()
        .refine((a) => a.ordre.every((i) => i < a.n) && new Set(a.ordre).size === a.ordre.length),
      z.object({ n: z.number().int().min(0).max(3), auto: z.literal(true) }).strict(),
    ]),
    resultat: nothing,
  },
  /** Croquis 247 : passer par l'autre route, autour de l'alerte `id` que la trame a donnée. Le téléphone calcule. */
  // `garder` : « Continuer », la route reste malgré cette alerte.
  trajet_contourner: { capacite: "telecommande", arguments: z.object({ id: z.string().regex(/^[a-z0-9]{1,24}$/), garder: z.literal(true).optional() }).strict(), resultat: nothing },
  // Les messages lus par l'autoradio (site/phone-messages.ts) : y répondre par la réponse rapide du téléphone,
  // ou les marquer lus. Le téléphone retrouve la notification par l'id ; `introuvable`, `pas_de_reponse`, `refuse`.
  message_repondre: {
    capacite: "notifications",
    arguments: z.object({ id: idMessage, texte: z.string().max(2000).transform(texteNet).refine((v) => v.length >= 1 && v.length <= 500) }).strict(),
    resultat: nothing,
  },
  message_lu: { capacite: "notifications", arguments: z.object({ id: idMessage }).strict(), resultat: nothing },
  // « Retrouver mon téléphone » (site/app-bureau.ts) : une position fraîche (GPS puis réseau), sinon la dernière
  // connue avec `fraiche: false`. Jamais offerte au modèle ni à la télécommande : le site seul la demande, pour
  // le propriétaire du téléphone. Les coordonnées manquent quand le téléphone n'en a aucune.
  position: {
    capacite: null,
    arguments: empty,
    resultat: z.object({
      lat: z.number().finite().min(-90).max(90).optional(),
      lon: z.number().finite().min(-180).max(180).optional(),
      accuracy: z.number().finite().min(0).max(100_000).optional(),
      at: z.number().finite().min(0).optional(),
      fraiche: z.boolean(),
    }),
  },
  etat: {
    capacite: null,
    arguments: empty,
    resultat: z.object({
      batterie: percent.optional(),
      en_charge: z.boolean().optional(),
      reseau: z.enum(["wifi", "mobile", "aucun"]).optional(),
      mode_son: modeSon.optional(),
      capacites: z.array(text(30)).max(30),
    }),
  },
} satisfies Record<string, { capacite: Capacite | null; arguments: z.ZodType; resultat: z.ZodType }>;

export type ActionName = keyof typeof ACTIONS_;
export const ACTIONS: { readonly [K in ActionName]: (typeof ACTIONS_)[K] } = ACTIONS_;
export const ACTION_NAMES = Object.keys(ACTIONS_) as ActionName[];

/** What the head unit may ask the owner's phone (POST /site/app/telecommande). */
export const REMOTE_ACTIONS = [
  "contacts_chercher", "appeler", "appel_repondre", "appel_raccrocher", "appel_en_cours", "medias", "medias_etat", "appels_journal",
  "trajet_aller", "trajet_etape", "trajet_choisir", "trajet_arreter", "trajet_carte", "trajet_ouvrir", "trajet_etapes", "trajet_contourner", "message_repondre", "message_lu",
] as const satisfies readonly ActionName[];
/** Celles qui disent où va la personne : seulement au téléphone du MÊME propriétaire que l'autoradio. */
export const TRAJET_ACTIONS = ["trajet_aller", "trajet_etape", "trajet_choisir", "trajet_arreter", "trajet_carte", "trajet_ouvrir", "trajet_etapes", "trajet_contourner"] as const satisfies readonly ActionName[];
/** Les messages de la personne (y répondre, les marquer lus) : de même, au téléphone du MÊME propriétaire seulement. */
export const MESSAGE_ACTIONS = ["message_repondre", "message_lu"] as const satisfies readonly ActionName[];
/** Tout ce qui ne va qu'au téléphone du même propriétaire que l'autoradio. */
export const PROPRIETAIRE_ACTIONS: readonly ActionName[] = [...TRAJET_ACTIONS, ...MESSAGE_ACTIONS];

export function isAction(name: string): name is ActionName {
  return Object.hasOwn(ACTIONS_, name);
}
