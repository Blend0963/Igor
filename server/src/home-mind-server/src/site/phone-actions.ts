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
export const ERREURS = ["hors_ligne", "delai", "refuse", "introuvable", "invalide", "limite", "echec"] as const;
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
const nothing = z.object({});

/** What a phone answers about a number it knows (never checked as a number: « Inconnu » happens). */
const numeroLu = text(40);

const ACTIONS_ = {
  contacts_chercher: {
    capacite: "contacts",
    arguments: z.object({ requete: said(60) }).strict(),
    resultat: z.object({ contacts: z.array(z.object({ nom: text(100), numeros: z.array(z.object({ numero: numeroLu, type: text(30) })).max(10) })).max(10) }),
  },
  appeler: { capacite: "appels", arguments: z.object({ numero }).strict(), resultat: nothing },
  appel_repondre: { capacite: "appels", arguments: empty, resultat: nothing },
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
export const REMOTE_ACTIONS = ["contacts_chercher", "appeler", "appel_repondre", "appel_raccrocher", "appel_en_cours", "medias", "medias_etat", "appels_journal"] as const satisfies readonly ActionName[];

export function isAction(name: string): name is ActionName {
  return Object.hasOwn(ACTIONS_, name);
}
