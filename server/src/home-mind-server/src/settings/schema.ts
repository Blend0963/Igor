/**
 * Les réglages du cœur d'Igor (contrat K2) : la liste fermée, avec pour chacun sa
 * famille, son titre et son aide (en français, pour la page et l'application), son
 * type, sa valeur par défaut, s'il faut redémarrer pour qu'il prenne effet, et la
 * variable d'environnement qu'il pose (settings/apply.ts) avant la lecture de config.ts.
 *
 * Chaque valeur est vérifiée ici (zod) AVANT d'être écrite : une valeur qui ferait
 * refuser la configuration au démarrage (config.ts sort du processus) est refusée à
 * l'enregistrement. Les secrets ont leur propre liste (SECRETS) : jamais une valeur
 * ordinaire, jamais relus vers l'extérieur.
 */
import { z } from "zod";
import { HOTE_ACR } from "../musique/acrcloud.js";
import { adresseSonValide, JETON_SON } from "../son/client.js";
import { adressePortainerValide, CLE_PORTAINER } from "../site/maj-conteneurs.js";
import { FLUX_PAR_DEFAUT, lireReglageFlux } from "../sources/actualites.js";

export type TypeReglage = "texte" | "long" | "choix" | "nombre" | "interrupteur" | "heure" | "liste";

export interface DefReglage {
  cle: string;
  famille: string;
  titre: string;
  aide: string;
  type: TypeReglage;
  choix?: readonly string[];
  defaut: unknown;
  /** Vrai : lu au démarrage (config.ts) ; faux : lu à chaud (process.env à chaque appel, ou le magasin). */
  redemarrage: boolean;
  /** La variable posée ; absente pour un réglage lu dans le magasin lui-même (proprietaire…). */
  env?: string;
  /** Interrupteur : les mots écrits dans la variable (défaut "true" / "false"). */
  mots?: readonly [string, string];
  valider: z.ZodType<unknown>;
}

export interface DefSecret {
  cle: string;
  titre: string;
  aide: string;
  /** La variable posée au démarrage ; absente pour un secret lu à chaud dans le magasin (aucun redémarrage). */
  env?: string;
  /** La forme exigée de la valeur (après le retrait des espaces aux bords), et ce qu'on dit si elle n'y est pas. */
  motif?: { re: RegExp; aide: string };
}

const HEURE = /^([01]?\d|2[0-3]):[0-5]\d$/;
const PERSONNE = /^[A-Za-z0-9._@-]{1,64}$/;
const MODELE = /^[A-Za-z0-9._:/@-]{1,100}$/;
const MOTIF_ENTITE = /^[a-z0-9_]+\.[a-z0-9_*]+$|^[a-z0-9_*]+\.\*$/;

const fuseauConnu = (tz: string): boolean => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(tz);
  } catch {
    return false;
  }
};
const texte = (max: number) => z.string().max(max, `au plus ${max} caractères`).refine((v) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v), "caractères de contrôle refusés");
const ligne = (max: number, motif: RegExp, quoi: string) => z.string().max(max).regex(motif, quoi);
const entier = (min: number, max: number) => z.number().int("un nombre entier").min(min, `au moins ${min}`).max(max, `au plus ${max}`);
const choix = (valeurs: readonly string[]) => z.enum(valeurs as [string, ...string[]], { message: `un de : ${valeurs.join(", ")}` });
const liste = (motif: RegExp, quoi: string, max = 200) => z.array(z.string().max(200).regex(motif, quoi)).max(max, `au plus ${max} éléments`);
const adresse = z.string().max(300).url("une adresse comme http://192.0.2.20:8180/v1").refine((v) => /^https?:\/\//i.test(v), "http:// ou https:// seulement");
const tarifs = z.string().max(8000).refine((v) => {
  try {
    const o = JSON.parse(v) as unknown;
    return !!o && typeof o === "object" && !Array.isArray(o)
      && Object.entries(o as Record<string, unknown>).every(([k, p]) => MODELE.test(k) && Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0));
  } catch {
    return false;
  }
}, "du JSON : {\"modèle\": [entrée, sortie]} en euros par million de jetons");

const IGOR = "Igor", MODELES = "Modèles", VOIX = "Voix", MAISON = "Maison", RESUME = "Résumé du matin", COUTS = "Coûts", CODE = "Igor Code", JOURNAL = "Journal";
const MUSIQUE = "Reconnaissance musicale";
const AGENDA = "Agenda";
const DEGRADE = "Mode dégradé des appareils";
const SON = "Son de la maison";
const PORTAINER = "Mises à jour des conteneurs";
const MUR_B2 = "Musique et navigateur du mur";
const SOURCES = "Sources";
const ECOUTE = "La maison qui écoute";

export const REGLAGES: readonly DefReglage[] = [
  // Igor
  { cle: "proprietaire", famille: IGOR, titre: "Propriétaire", aide: "Le nom d'utilisateur du portier à qui Igor appartient : sa mémoire est celle d'Igor, et lui seul ouvre ces réglages.", type: "texte", defaut: "", redemarrage: false, valider: ligne(64, PERSONNE, "lettres, chiffres, . _ @ -") },
  { cle: "ha_personnes", famille: IGOR, titre: "Personnes de Home Assistant", aide: "Une ligne par personne : « identifiant Home Assistant=utilisateur du portier ». Attention : un utilisateur de Home Assistant absent de cette liste est rangé chez le propriétaire (il parle avec sa mémoire et sa conversation d'Assist).", type: "liste", defaut: [], redemarrage: false, valider: liste(/^[A-Za-z0-9._@-]{1,64}=[A-Za-z0-9._@-]{1,64}$/, "identifiant=utilisateur", 50) },
  { cle: "prompt", famille: IGOR, titre: "Consigne commune", aide: "Ajoutée à toutes les façons de parler à Igor. Vide : le texte d'origine.", type: "long", defaut: "", redemarrage: true, env: "CUSTOM_PROMPT", valider: texte(8000) },
  { cle: "prompt_voix", famille: IGOR, titre: "Consigne de la voix", aide: "À l'oral : court, sans mise en forme.", type: "long", defaut: "", redemarrage: true, env: "CUSTOM_PROMPT_VOICE", valider: texte(8000) },
  { cle: "prompt_fil", famille: IGOR, titre: "Consigne des fils", aide: "Dans un fil : mise en forme, tableaux, documents, images.", type: "long", defaut: "", redemarrage: true, env: "CUSTOM_PROMPT_THREAD", valider: texte(8000) },
  { cle: "prompt_code", famille: IGOR, titre: "Consigne d'Igor Code", aide: "Avec la Sandbox : lit, écrit, exécute, essaie, rend compte.", type: "long", defaut: "", redemarrage: true, env: "CUSTOM_PROMPT_CODE", valider: texte(8000) },
  { cle: "memoire_apprentissage", famille: IGOR, titre: "Ce qu'Igor retient", aide: "« explicit » : seulement ce que vous lui demandez de retenir ; « auto » : aussi ce qu'il comprend en parlant.", type: "choix", choix: ["explicit", "auto"], defaut: "explicit", redemarrage: false, env: "MEMORY_LEARNING", valider: choix(["explicit", "auto"]) },
  { cle: "memoire_fil", famille: IGOR, titre: "Mémoire des anciens fils", aide: "off : aucune ; shared : partagée ; isolated : propre à chaque fil.", type: "choix", choix: ["off", "shared", "isolated"], defaut: "off", redemarrage: true, env: "THREAD_MEMORY", valider: choix(["off", "shared", "isolated"]) },
  { cle: "modele_extraction", famille: IGOR, titre: "Modèle de la mémoire", aide: "Le modèle qui relit les conversations pour la mémoire. Vide : le modèle principal.", type: "texte", defaut: "", redemarrage: true, env: "EXTRACTION_MODEL", valider: ligne(100, MODELE, "un nom de modèle") },
  { cle: "filtre_extraction", famille: IGOR, titre: "Ne relire que ce qui apprend quelque chose", aide: "Saute la relecture d'un ordre ou d'une question simple.", type: "interrupteur", defaut: true, redemarrage: false, env: "EXTRACTION_GATE", mots: ["on", "off"], valider: z.boolean() },
  // Modèles
  { cle: "fournisseur", famille: MODELES, titre: "Fournisseur", aide: "Qui fait tourner le modèle principal. Mistral et OpenAI demandent leur clé (plus bas).", type: "choix", choix: ["mistral", "openai", "anthropic", "ollama"], defaut: "anthropic", redemarrage: true, env: "LLM_PROVIDER", valider: choix(["mistral", "openai", "anthropic", "ollama"]) },
  { cle: "modele", famille: MODELES, titre: "Modèle principal", aide: "Par exemple mistral-medium-latest.", type: "texte", defaut: "", redemarrage: true, env: "LLM_MODEL", valider: ligne(100, MODELE, "un nom de modèle") },
  { cle: "modele_rapide", famille: MODELES, titre: "Modèle rapide", aide: "Pour les ordres simples. Vide : tout sur le modèle principal.", type: "texte", defaut: "", redemarrage: true, env: "FAST_MODEL", valider: ligne(100, MODELE, "un nom de modèle") },
  { cle: "modele_fil", famille: MODELES, titre: "Modèle des fils", aide: "Le modèle d'un fil qui n'en a pas choisi, par exemple mistral-5-flash. Vide : le modèle principal.", type: "texte", defaut: "", redemarrage: false, env: "THREAD_MODEL", valider: ligne(100, MODELE, "un nom de modèle") },
  { cle: "modele_code", famille: MODELES, titre: "Modèle d'Igor Code", aide: "Le modèle d'un fil Igor Code qui n'en a pas choisi. Vide : le modèle principal.", type: "texte", defaut: "", redemarrage: false, env: "CODE_MODEL", valider: ligne(100, MODELE, "un nom de modèle") },
  { cle: "effort", famille: MODELES, titre: "Réflexion (voix et Assist)", aide: "Vide : le modèle décide.", type: "choix", choix: ["none", "minimal", "low", "medium", "high"], defaut: "", redemarrage: true, env: "REASONING_EFFORT", valider: choix(["none", "minimal", "low", "medium", "high"]) },
  { cle: "effort_fil", famille: MODELES, titre: "Réflexion dans les fils", aide: "", type: "choix", choix: ["none", "low", "medium", "high"], defaut: "high", redemarrage: true, env: "THREAD_REASONING", valider: choix(["none", "low", "medium", "high"]) },
  { cle: "jetons_max", famille: MODELES, titre: "Longueur maximale d'une réponse", aide: "En jetons, de 256 à 32768. Vide : Igor choisit.", type: "nombre", defaut: "", redemarrage: true, env: "MAX_OUTPUT_TOKENS", valider: entier(256, 32768) },
  { cle: "assist", famille: MODELES, titre: "Style d'Assist", aide: "auto : la voix pour les satellites ; voice ou text : toujours ce style.", type: "choix", choix: ["auto", "voice", "text"], defaut: "auto", redemarrage: true, env: "ASSIST_MODE", valider: choix(["auto", "voice", "text"]) },
  { cle: "sobre", famille: MODELES, titre: "Mode sobre", aide: "Saute les étapes qui ne valent pas leur temps.", type: "interrupteur", defaut: true, redemarrage: false, env: "LEAN_MODE", valider: z.boolean() },
  { cle: "local_url", famille: MODELES, titre: "Modèle local : adresse", aide: "Le serveur llama.cpp de la maison. Vide : pas de modèle local.", type: "texte", defaut: "", redemarrage: true, env: "LOCAL_LLM_URL", valider: adresse },
  // Modèles d'IA (lot 2) : qui fait quoi, en local ou en ligne (llm/ia-roles.ts), lus à chaud.
  { cle: "ia_mode", famille: MODELES, titre: "Modèles d'IA : tout en local, sur mesure ou tout en ligne", aide: "local : tout ce qui peut l'être tourne dans la maison ; en_ligne : tout chez Mistral ; sur_mesure : rôle par rôle (ci-dessous).", type: "choix", choix: ["local", "sur_mesure", "en_ligne"], defaut: "sur_mesure", redemarrage: false, env: "IA_MODE", valider: choix(["local", "sur_mesure", "en_ligne"]) },
  { cle: "ia_role_voix", famille: MODELES, titre: "La voix", aide: "Tout ce qui est dit à voix haute (oreille, mur, téléphone, autoradio). local : la parole de la maison (adresse plus bas) ; en_ligne : Mistral.", type: "choix", choix: ["local", "en_ligne"], defaut: "local", redemarrage: false, env: "IA_ROLE_VOIX", valider: choix(["local", "en_ligne"]) },
  { cle: "ia_role_fils", famille: MODELES, titre: "Les fils écrits", aide: "en_ligne : Mistral Large ; local : la parole de la maison.", type: "choix", choix: ["local", "en_ligne"], defaut: "en_ligne", redemarrage: false, env: "IA_ROLE_FILS", valider: choix(["local", "en_ligne"]) },
  { cle: "ia_role_code", famille: MODELES, titre: "Igor Code", aide: "En ligne seulement pour l'instant (Mistral Large).", type: "choix", choix: ["en_ligne"], defaut: "en_ligne", redemarrage: false, env: "IA_ROLE_CODE", valider: choix(["en_ligne"]) },
  { cle: "ia_role_recherche", famille: MODELES, titre: "La recherche sur internet", aide: "local : SearXNG de la maison d'abord ; en_ligne : la recherche de Mistral.", type: "choix", choix: ["local", "en_ligne"], defaut: "local", redemarrage: false, env: "IA_ROLE_RECHERCHE", valider: choix(["local", "en_ligne"]) },
  { cle: "parole_url", famille: MODELES, titre: "La parole : adresse", aide: "Le serveur de la parole locale (igor-parole, compatible OpenAI), par exemple http://<machine IA>:8182. Même clé que le modèle local. Vide : la voix reste en ligne.", type: "texte", defaut: "", redemarrage: false, env: "LOCAL_SPEECH_URL", valider: adresse.or(z.literal("")) },
  { cle: "parole_entrainee", famille: MODELES, titre: "La parole : modèle entraîné", aide: "À allumer seulement quand igor-parole sert le modèle entraîné sur le jeu d'Igor (train/parole-dataset.ts) : il reçoit alors une consigne courte et les outils raccourcis, comme à l'entraînement. Éteint : la consigne complète, comme avant.", type: "interrupteur", defaut: false, redemarrage: false, env: "PAROLE_ENTRAINEE", valider: z.boolean() },
  { cle: "whisper_url", famille: MODELES, titre: "La transcription : adresse", aide: "Le Whisper de la maison (whisper.cpp sur la machine IA), par exemple http://<machine IA>:8178 (le chemin /inference est ajouté), ou l'adresse complète d'un serveur compatible OpenAI. Réglée, toute la transcription (téléphone, autoradio, mur) passe par lui ; le fournisseur de la rubrique Voix ne sert qu'en secours. Vide : comme avant.", type: "texte", defaut: "", redemarrage: false, env: "LOCAL_STT_URL", valider: adresse.or(z.literal("")) },
  { cle: "piper_url", famille: MODELES, titre: "La synthèse vocale : adresse", aide: "Le Piper de la maison (igor-voix sur la machine IA), par exemple http://<machine IA>:8185. Réglée, toute la voix d'Igor (oreille, mur, téléphone, autoradio) passe par lui ; le fournisseur de la rubrique Voix ne parle qu'en secours. Vide : seulement le fournisseur.", type: "texte", defaut: "", redemarrage: true, env: "LOCAL_TTS_URL", valider: adresse.or(z.literal("")) },
  { cle: "piper_voix", famille: MODELES, titre: "La synthèse vocale : voix de Piper", aide: "Le nom de la voix posée sur la machine IA. Vide : fr_FR-igor-medium, la voix d'Igor.", type: "texte", defaut: "", redemarrage: false, env: "LOCAL_TTS_VOICE", valider: ligne(100, /^[A-Za-z0-9._-]{0,100}$/, "lettres, chiffres, point, tiret") },
  { cle: "pilote_url", famille: MODELES, titre: "Pilote de la machine des modèles : adresse", aide: "igor-pilote sur vm-ia, par exemple http://192.168.1.40:8190 : l'état des briques et leurs interrupteurs. Même clé que le modèle local. http:// seulement vers une adresse privée. Vide : pas de pilote.", type: "texte", defaut: "", redemarrage: false, env: "IGOR_PILOTE_URL", valider: z.string().max(300).refine((v) => v === "" || adresseSonValide(v), "http://<adresse privée>:<port> ou https://<adresse privée ou nom local>, sans identifiant ni requête") },
  // Voix
  { cle: "stt", famille: VOIX, titre: "Transcription en secours", aide: "Seulement quand le Whisper de la maison ne répond pas (ou n'est pas réglé). none : pas de secours.", type: "choix", choix: ["mistral", "openai", "none"], defaut: "none", redemarrage: true, env: "STT_PROVIDER", valider: choix(["mistral", "openai", "none"]) },
  { cle: "tts", famille: VOIX, titre: "Synthèse vocale en secours", aide: "Seulement quand le Piper de la maison ne répond pas (ou n'est pas réglé). none : pas de secours.", type: "choix", choix: ["mistral", "openai", "none"], defaut: "none", redemarrage: true, env: "TTS_PROVIDER", valider: choix(["mistral", "openai", "none"]) },
  { cle: "voix", famille: VOIX, titre: "Voix du secours", aide: "Le nom de la voix chez le fournisseur de secours (Mistral : l'identifiant de la voix). La voix de la maison se règle à « La synthèse vocale : voix de Piper ».", type: "texte", defaut: "alloy", redemarrage: true, env: "TTS_VOICE", valider: ligne(100, /^[\p{L}\p{N} ._:-]{1,100}$/u, "lettres, chiffres, espaces, . _ : -") },
  { cle: "couper_parole", famille: VOIX, titre: "Couper la parole à Igor", aide: "Allumé : pendant qu'Igor parle par l'oreille de la maison (route directe), il se met en pause dès que vous parlez. « Tais-toi » le fait taire, une nouvelle demande remplace sa réponse, une phrase qui n'est pas pour lui le laisse reprendre. Demande un micro dont l'annulation d'écho est active.", type: "interrupteur", defaut: false, redemarrage: false, env: "IGOR_COUPER_PAROLE", valider: z.boolean() },
  // Maison
  { cle: "adresse_maison", famille: MAISON, titre: "Adresse de la maison", aide: "Le point de départ des trajets, des distances et des horaires qu'on demande à Igor. Elle est donnée aux deux modèles (le modèle local et Mistral en ligne). Vide : la rue et la ville de l'épingle de la maison, trouvées par la carte.", type: "texte", defaut: "", redemarrage: false, env: "HOME_ADDRESS", valider: ligne(160, /^[^\u0000-\u001f\u007f<>]*$/, "une adresse sur une ligne") },
  { cle: "veille", famille: MAISON, titre: "Veille de la maison", aide: "off ; on : les entités qu'Igor voit ; all : toute la maison.", type: "choix", choix: ["off", "on", "all"], defaut: "off", redemarrage: true, env: "HOUSE_WATCH", valider: choix(["off", "on", "all"]) },
  { cle: "veille_calme", famille: MAISON, titre: "Heures calmes", aide: "HH:MM-HH:MM : seules les alarmes passent.", type: "texte", defaut: "22:00-07:00", redemarrage: true, env: "WATCH_QUIET_HOURS", valider: ligne(20, /^([01]?\d|2[0-3]):[0-5]\d\s*-\s*([01]?\d|2[0-3]):[0-5]\d$/, "HH:MM-HH:MM") },
  { cle: "veille_max", famille: MAISON, titre: "Alertes par jour", aide: "De 1 à 50, hors alarmes.", type: "nombre", defaut: 5, redemarrage: true, env: "WATCH_MAX_PER_DAY", valider: entier(1, 50) },
  { cle: "veille_vivante", famille: MAISON, titre: "« Quelque chose à dire ? » chaque jour à", aide: "Vide : jamais.", type: "heure", defaut: "", redemarrage: true, env: "WATCH_LIVELY_TIME", valider: ligne(5, HEURE, "HH:MM") },
  { cle: "veille_entites", famille: MAISON, titre: "Ne veiller que sur", aide: "Une entité ou un motif par ligne (sensor.*_batterie). Vide : tout.", type: "liste", defaut: [], redemarrage: true, env: "WATCH_ENTITIES", valider: liste(MOTIF_ENTITE, "domaine.nom, motifs avec *") },
  { cle: "veille_exclues", famille: MAISON, titre: "Ne jamais veiller sur", aide: "Une entité ou un motif par ligne.", type: "liste", defaut: [], redemarrage: true, env: "WATCH_EXCLUDE", valider: liste(MOTIF_ENTITE, "domaine.nom, motifs avec *") },
  { cle: "modifs_config", famille: MAISON, titre: "Modifications de la configuration", aide: "off : lecture seule ; automations ; yaml : aussi les fichiers.", type: "choix", choix: ["off", "automations", "yaml"], defaut: "automations", redemarrage: true, env: "CONFIG_EDITS", valider: choix(["off", "automations", "yaml"]) },
  { cle: "notifier", famille: MAISON, titre: "Service de notification", aide: "Par exemple mobile_app_telephone. Vide : une notification dans Home Assistant.", type: "texte", defaut: "", redemarrage: true, env: "NOTIFY_SERVICE", valider: ligne(100, /^(notify\.)?[a-z0-9_]+$/, "un service notify") },
  { cle: "contacts", famille: MAISON, titre: "Script des contacts", aide: "Vide : le premier script exposé qui parle de contacts.", type: "texte", defaut: "", redemarrage: false, env: "CONTACTS_SCRIPT", valider: ligne(100, /^(script\.)?[a-z0-9_]+$/, "un script") },
  { cle: "outils_exposes", famille: MAISON, titre: "Igor ne touche qu'aux entités exposées", aide: "Éteint : il atteint toute la maison.", type: "interrupteur", defaut: true, redemarrage: true, env: "TOOLS_FROM_EXPOSED", valider: z.boolean() },
  { cle: "plan_expose", famille: MAISON, titre: "Plan de la maison : entités exposées", aide: "", type: "interrupteur", defaut: true, redemarrage: true, env: "LAYOUT_FROM_EXPOSED", valider: z.boolean() },
  { cle: "plan_domaines", famille: MAISON, titre: "Plan de la maison : domaines", aide: "Un domaine par ligne (light, switch…), ou « all ». Sert quand la liste exposée manque.", type: "liste", defaut: [], redemarrage: true, env: "LAYOUT_DOMAINS", valider: liste(/^[a-z_]+$/, "un domaine", 60) },
  { cle: "maison_voix", famille: MAISON, titre: "Lecteur de la voix d'Igor", aide: "Le media_player qui dit les rappels « maison ».", type: "texte", defaut: "", redemarrage: false, valider: ligne(120, /^media_player\.[a-z0-9_]+$/, "media_player.nom") },
  // Résumé du matin
  { cle: "resume_heure", famille: RESUME, titre: "Heure du résumé", aide: "Vide : pas de résumé.", type: "heure", defaut: "", redemarrage: true, env: "DAILY_BRIEFING_TIME", valider: ligne(5, HEURE, "HH:MM") },
  { cle: "resume_consigne", famille: RESUME, titre: "Ce que dit le résumé", aide: "", type: "long", defaut: "", redemarrage: true, env: "DAILY_BRIEFING_PROMPT", valider: texte(4000) },
  // Coûts
  { cle: "couts_alerte", famille: COUTS, titre: "Alerte au-delà de (€ par mois)", aide: "Vide : pas d'alerte.", type: "nombre", defaut: "", redemarrage: false, valider: z.number().finite().min(0).max(100000) },
  { cle: "tarifs", famille: COUTS, titre: "Tarifs des modèles", aide: "JSON, en euros par million de jetons : {\"mistral-small\": [0.1, 0.3]}.", type: "long", defaut: "", redemarrage: false, env: "MODEL_PRICES", valider: tarifs },
  { cle: "prix_ocr", famille: COUTS, titre: "Prix de l'OCR (€ pour 1000 pages)", aide: "", type: "nombre", defaut: 4, redemarrage: false, env: "OCR_PRICE_PER_1000_PAGES", valider: z.number().finite().min(0).max(1000) },
  // Igor Code
  { cle: "sandbox_hote", famille: CODE, titre: "Sandbox : adresse", aide: "Le nom ou l'adresse de la VM Sandbox.", type: "texte", defaut: "", redemarrage: false, env: "VM_SSH_HOST", valider: ligne(253, /^[A-Za-z0-9.:-]+$/, "un nom ou une adresse") },
  { cle: "sandbox_port", famille: CODE, titre: "Sandbox : port SSH", aide: "", type: "nombre", defaut: 22, redemarrage: false, env: "VM_SSH_PORT", valider: entier(1, 65535) },
  { cle: "sandbox_utilisateur", famille: CODE, titre: "Sandbox : utilisateur", aide: "", type: "texte", defaut: "sandbox", redemarrage: false, env: "VM_SSH_USER", valider: ligne(32, /^[a-z_][a-z0-9_-]{0,31}$/, "un nom d'utilisateur Linux") },
  { cle: "sandbox_delai", famille: CODE, titre: "Sandbox : délai d'une commande (s)", aide: "De 10 à 600.", type: "nombre", defaut: 120, redemarrage: false, env: "VM_SSH_TIMEOUT_SEC", valider: entier(10, 600) },
  // Reconnaissance musicale (musique/acrcloud.ts) : l'hôte n'est pas un secret, c'est le nom public de la région.
  { cle: "musique_hote", famille: MUSIQUE, titre: "ACRCloud : hôte", aide: "L'hôte de votre projet ACRCloud, de la forme identify-<région>.acrcloud.com. La clé et le secret se saisissent plus bas. Vide : pas de reconnaissance musicale.", type: "texte", defaut: "", redemarrage: false, env: "ACRCLOUD_HOST", valider: ligne(80, HOTE_ACR, "identify-<région>.acrcloud.com (ou .cn), sans https:// ni chemin") },
  { cle: "musique_par_jour", famille: MUSIQUE, titre: "Reconnaissances par jour", aide: "Pour toute la maison, de 1 à 1000 (chaque appareil : 30 au plus).", type: "nombre", defaut: 50, redemarrage: false, env: "ACRCLOUD_DAILY_MAX", valider: entier(1, 1000) },
  // Agenda (agenda/, llm/agenda-outils.ts) : lus à chaud dans le magasin ; le mot de passe d'application est un secret (plus bas).
  { cle: "fuseau", famille: AGENDA, titre: "Fuseau de la maison", aide: "Par exemple Europe/Paris. Pour l'agenda et les rappels. Vide : celui de Home Assistant, sinon celui de la machine.", type: "texte", defaut: "", redemarrage: false, valider: z.string().max(64).refine((v) => v === "" || fuseauConnu(v), "un fuseau comme Europe/Paris") },
  { cle: "agenda_nextcloud_url", famille: AGENDA, titre: "Nextcloud : adresse", aide: "L'adresse de votre Nextcloud, en https://. Vide : seulement le calendrier local d'Igor.", type: "texte", defaut: "", redemarrage: false, valider: z.string().max(300).refine((v) => v === "" || /^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?(\/[A-Za-z0-9._~\/-]*)?$/.test(v), "https://nom.du.serveur (https seulement)") },
  { cle: "agenda_nextcloud_utilisateur", famille: AGENDA, titre: "Nextcloud : utilisateur", aide: "Le nom d'utilisateur Nextcloud. Le mot de passe d'application se saisit plus bas.", type: "texte", defaut: "", redemarrage: false, valider: ligne(100, /^[A-Za-z0-9._@+-]{0,100}$/, "lettres, chiffres, . _ @ + -") },
  { cle: "agenda_personne", famille: AGENDA, titre: "Agenda Nextcloud de", aide: "L'utilisateur du portier à qui ce compte Nextcloud appartient. Vide : le propriétaire d'Igor.", type: "texte", defaut: "", redemarrage: false, valider: ligne(64, /^[A-Za-z0-9._@-]{0,64}$/, "lettres, chiffres, . _ @ -") },
  { cle: "agenda_sync_minutes", famille: AGENDA, titre: "Synchroniser toutes les (minutes)", aide: "De 1 à 60.", type: "nombre", defaut: 5, redemarrage: false, valider: entier(1, 60) },
  // Mode dégradé des appareils (site/cle-degradee.ts) : lu à chaud dans le magasin.
  { cle: "appareils_cle_site", famille: DEGRADE, titre: "Donner aussi la clé Mistral du site aux appareils", aide: "Quand la « Clé Mistral des appareils (mode dégradé) » est vide, le téléphone et l'autoradio reçoivent la clé Mistral principale du site pour parler à Igor quand le site est injoignable. En cas de vol d'un appareil, il faudra révoquer la clé principale du site. Une clé dédiée aux appareils évite cela.", type: "interrupteur", defaut: false, redemarrage: false, valider: z.boolean() },
  // Son de la maison (son/client.ts) : l'API de la machine du son, lue à chaud (process.env à chaque appel) ; le jeton est un secret (plus bas).
  { cle: "son_url", famille: SON, titre: "Son de la maison : adresse", aide: "L'adresse de l'API du son (la machine du son), par exemple http://192.168.1.30:8790. http:// seulement vers une adresse privée (10.x, 172.16 à 172.31, 192.168.x) ; https:// vers une adresse privée ou un nom du réseau local (sans point, ou finissant par .lan, .local, .internal, .home.arpa), jamais un serveur public. Le jeton se saisit plus bas. Vide : pas de réglage du son depuis Igor.", type: "texte", defaut: "", redemarrage: false, env: "SON_URL", valider: z.string().max(300).refine((v) => v === "" || adresseSonValide(v), "http://<adresse privée>:<port> ou https://<adresse privée ou nom local>, sans identifiant ni requête") },
  // Mises à jour des conteneurs par Portainer (site/maj-conteneurs.ts, écran « Mises à jour » du mur) : lus à chaud ; la clé est un secret (plus bas).
  { cle: "portainer_url", famille: PORTAINER, titre: "Portainer : adresse", aide: "L'adresse de Portainer, par exemple http://192.168.1.40:9000. Même règle que le son : http:// seulement vers une adresse privée ; https:// vers une adresse privée ou un nom du réseau local, jamais un serveur public (la clé ne sort pas de la maison). La clé d'API se saisit plus bas. Vide : pas de mise à jour des conteneurs depuis le mur. Igor, igor-geo et Portainer ne sont jamais touchés.", type: "texte", defaut: "", redemarrage: false, env: "PORTAINER_URL", valider: z.string().max(300).refine((v) => v === "" || adressePortainerValide(v), "http://<adresse privée>:<port> ou https://<adresse privée ou nom local>, sans identifiant ni requête") },
  // Musique (musique/ma.ts) et navigateur du mur (site/lecture/pages.ts) : lus à chaud (process.env à chaque appel).
  { cle: "musique_lecteur", famille: MUR_B2, titre: "Musique : lecteur par défaut", aide: "Le lecteur de Music Assistant où Igor joue la musique, par exemple media_player.salon. Vide : le premier lecteur de Music Assistant.", type: "texte", defaut: "", redemarrage: false, env: "MUSIQUE_LECTEUR", valider: ligne(100, /^(media_player\.[a-z0-9_]{1,80})?$/, "media_player.<nom>") },
  { cle: "musique_entree", famille: MUR_B2, titre: "Musique : identifiant de Music Assistant", aide: "L'identifiant de l'intégration Music Assistant dans Home Assistant (config_entry_id : Paramètres › Appareils et services › Music Assistant, dans l'adresse de la page). Vide : Igor le trouve tout seul dans Home Assistant (l'intégration Music Assistant chargée) ; à remplir seulement s'il ne le trouve pas, ou pour en choisir un autre.", type: "texte", defaut: "", redemarrage: false, env: "MUSIQUE_ENTREE", valider: ligne(64, /^([A-Za-z0-9_-]{6,64})?$/, "lettres, chiffres, _ et -") },
  { cle: "musique_serveur", famille: MUR_B2, titre: "Musique : adresse de Music Assistant", aide: "Pour écouter sur l'autoradio, le téléphone et le PC : l'adresse de la machine de Music Assistant, par exemple 192.168.1.20. Vide : la machine de Home Assistant (l'add-on Music Assistant y est). Le fournisseur Squeezelite doit être activé dans Music Assistant.", type: "texte", defaut: "", redemarrage: false, env: "MUSIQUE_SERVEUR", valider: ligne(130, /^([A-Za-z0-9.-]{1,120}(:\d{1,5})?)?$/, "une adresse, sans http://") },
  { cle: "musique_paroles", famille: MUR_B2, titre: "Musique : paroles des titres", aide: "Igor demande les paroles à LRCLIB, un service public et sans compte. Il lui envoie le titre, l'artiste, l'album et la durée, seulement quand vous ouvrez les paroles ; rien d'autre. Éteint : pas de paroles.", type: "interrupteur", defaut: true, redemarrage: false, env: "MUSIQUE_PAROLES", mots: ["on", "off"], valider: z.boolean() },
  { cle: "mur_presence", famille: MUR_B2, titre: "Mur : présence du propriétaire", aide: "L'entité qui dit si vous êtes à la maison (person.<nom>, device_tracker.<nom>, binary_sensor.<nom> ou input_boolean.<nom>). Igor ne commande le mur depuis le téléphone, un fil ou la voix que si vous êtes à la maison ET que la clé du mur est dans son réceptacle. Vide : seule la clé de présence de la maison, quand elle est vérifiée, dit que vous êtes là.", type: "texte", defaut: "", redemarrage: false, env: "MUR_PRESENCE", valider: ligne(100, /^((person|device_tracker|binary_sensor|input_boolean)\.[a-z0-9_]{1,80})?$/, "person.<nom>, device_tracker.<nom>, binary_sensor.<nom> ou input_boolean.<nom>") },
  { cle: "mur_pages_admin", famille: MUR_B2, titre: "Mur : pages d'administration", aide: "Une ligne par page : « Nom|https://adresse ». Ouvertes dans le vrai navigateur du mur, jamais par le mode lecture. https seulement, 12 au plus.", type: "liste", defaut: [], redemarrage: false, env: "MUR_PAGES_ADMIN", valider: liste(/^[^|,\n]{1,40}\|https:\/\/[^\s,|]{3,300}$/, "Nom|https://adresse", 12) },
  // Sources d'Igor (sources/) : lues à chaud (process.env à chaque appel). Les flux sont publics ; SearXNG est dans la maison.
  { cle: "actualites_flux", famille: SOURCES, titre: "Actualités : flux", aide: "Une ligne par flux : « thème|adresse ». Les thèmes d'origine sont afp (les dépêches de l'AFP, relevées sur la page de Mediapart), general (France Info) et sport (L'Équipe) ; les titres alimentent « les infos » d'Igor et l'encart Actualités du mur. https:// seulement, vers un site public ; 10 flux au plus ; # pour un commentaire. Vide : les trois flux d'origine.", type: "long", defaut: FLUX_PAR_DEFAUT, redemarrage: false, env: "ACTUALITES_FLUX", valider: z.string().max(2000).refine((v) => { const l = lireReglageFlux(v); return l.refuses.length === 0; }, "une ligne « thème|https://adresse » par flux (thème : minuscules, chiffres, - ou _ ; 10 flux au plus ; https:// vers un site public)") },
  { cle: "recherche_url", famille: SOURCES, titre: "Recherche sur internet : adresse de SearXNG", aide: "L'adresse de SearXNG (le méta-moteur de la maison, sans compte ni clé), par exemple http://192.168.1.31:8888. http:// seulement vers une adresse privée (10.x, 172.16 à 172.31, 192.168.x) ; https:// vers une adresse privée ou un nom du réseau local, jamais un serveur public. Seuls les mots cherchés sortent, par SearXNG. Vide : Igor cherche avec Mistral si une clé est saisie.", type: "texte", defaut: "", redemarrage: false, env: "SEARXNG_URL", valider: z.string().max(300).refine((v) => v === "" || adresseSonValide(v), "http://<adresse privée>:<port> ou https://<adresse privée ou nom local>, sans identifiant ni requête") },
  { cle: "bourse_valeurs", famille: SOURCES, titre: "Bourse : valeurs suivies", aide: "Les valeurs montrées par l'onglet Bourse du mur et de l'application, et qui défilent dans le widget du téléphone, dans cet ordre ; elles se choisissent aussi par une recherche sur le mur et dans l'application. Une par ligne : un nom (« CAC 40 », « pétrole Brent », « Air Liquide ») ou un symbole de Yahoo Finance (« AI.PA », « ^GSPC »). 8 au plus. Des cours indicatifs, parfois différés, jamais un conseil.", type: "liste", defaut: ["CAC 40", "S&P 500", "bitcoin"], redemarrage: false, env: "BOURSE_VALEURS", valider: liste(/^[^,|\n]{1,40}$/, "un nom ou un symbole, 40 caractères au plus", 8) },
  { cle: "bourse_graphique", famille: SOURCES, titre: "Bourse : graphique par défaut", aide: "« courbe » ou « bougies » (ouverture, plus haut, plus bas, clôture de chaque période). On change sur le mur d'un geste ; ce réglage dit lequel s'ouvre.", type: "choix", choix: ["courbe", "bougies"], defaut: "courbe", redemarrage: false, env: "BOURSE_GRAPHIQUE", valider: choix(["courbe", "bougies"]) },
  // La maison qui écoute (site/maison/, memory/qui-parle.ts, llm/toutes-lumieres.ts) : lus à chaud dans le magasin.
  { cle: "reconnaissance_voix", famille: ECOUTE, titre: "Reconnaître votre voix à la maison", aide: "Éteint (conseillé pendant la semaine d'observation) : l'oreille mesure et journalise la note de chaque phrase, rien ne change. Allumé : votre voix reconnue parle avec votre mémoire ; une voix inconnue ou incertaine est un invité (rien de personnel, rien d'appris).", type: "interrupteur", defaut: false, redemarrage: false, valider: z.boolean() },
  { cle: "ordres_sans_nom", famille: ECOUTE, titre: "Ordres sans dire « Igor » quand vous êtes seul", aide: "Seulement avec la reconnaissance de la voix, votre voix au-dessus du seuil des ordres, hors mode invité et hors sourdine.", type: "interrupteur", defaut: false, redemarrage: false, valider: z.boolean() },
  { cle: "locuteur_seuil_haut", famille: ECOUTE, titre: "Voix reconnue à partir de", aide: "La note de ressemblance (de 0 à 1) au-dessus de laquelle votre voix est reconnue. 0,45 au départ.", type: "nombre", defaut: 0.45, redemarrage: false, valider: z.number().finite().min(0).max(1) },
  { cle: "locuteur_seuil_bas", famille: ECOUTE, titre: "Voix inconnue en dessous de", aide: "Entre les deux seuils, la voix est « incertaine » (traitée comme un invité). 0,35 au départ.", type: "nombre", defaut: 0.35, redemarrage: false, valider: z.number().finite().min(0).max(1) },
  { cle: "locuteur_seuil_ordres", famille: ECOUTE, titre: "Ordres sans le nom à partir de", aide: "Le seuil strict des ordres sans « Igor ». 0,50 au départ.", type: "nombre", defaut: 0.5, redemarrage: false, valider: z.number().finite().min(0).max(1) },
  { cle: "lumieres_exclues", famille: ECOUTE, titre: "« Toutes les lumières » : sauf", aide: "Une lumière ou un motif par ligne (light.guirlande, light.led_*). Les écrans, kiosques, tablettes et voyants sont toujours exclus.", type: "liste", defaut: [], redemarrage: false, env: "LUMIERES_EXCLUES", valider: liste(MOTIF_ENTITE, "domaine.nom, motifs avec *") },
  { cle: "alarme_entite", famille: ECOUTE, titre: "Alarme : entité", aide: "L'alarme qui, déclenchée, envoie une notification urgente au téléphone (alarm_control_panel.<nom>, ou un binary_sensor / input_boolean qui passe à « on »). Vide : rien.", type: "texte", defaut: "", redemarrage: false, valider: ligne(120, /^(alarm_control_panel|binary_sensor|input_boolean)\.[a-z0-9_]+$/, "alarm_control_panel.nom") },
  { cle: "alarme_camera", famille: ECOUTE, titre: "Alarme : caméra", aide: "La caméra dont Igor prend 3 clichés (au déclenchement, +5 s, +10 s), gardés 24 h. Vide : la notification part sans photo.", type: "texte", defaut: "", redemarrage: false, valider: ligne(120, /^camera\.[a-z0-9_]+$/, "camera.nom") },
  { cle: "alarme_armee", famille: ECOUTE, titre: "Alarme : ce qui dit si elle est armée", aide: "L'alarme que le PC montre et arme (alarm_control_panel.<nom>, ou un input_boolean allumé quand l'alarme veille). Désarmer demande toujours le code. Vide : la première centrale trouvée.", type: "texte", defaut: "", redemarrage: false, valider: ligne(120, /^(alarm_control_panel|input_boolean)\.[a-z0-9_]+$/, "input_boolean.nom") },
  { cle: "camera_position", famille: ECOUTE, titre: "Caméra : position", aide: "La liste des positions de la caméra choisie plus haut (select.<nom> ou input_select.<nom>) ; le PC en propose six au plus. Vide : la caméra ne tourne pas depuis le PC.", type: "texte", defaut: "", redemarrage: false, valider: ligne(120, /^(select|input_select)\.[a-z0-9_]+$/, "select.nom") },
  { cle: "camera_masque", famille: ECOUTE, titre: "Caméra : masque", aide: "L'interrupteur du mode privé de la caméra (switch.<nom> ou input_boolean.<nom>), allumé quand elle est masquée : le PC et les applications n'en montrent alors aucune image (les clichés pris quand l'alarme se déclenche n'en dépendent pas). Vide : pas de bouton « Masquer la caméra ».", type: "texte", defaut: "", redemarrage: false, valider: ligne(120, /^(switch|input_boolean)\.[a-z0-9_]+$/, "switch.nom") },
  { cle: "securite_detecteurs", famille: ECOUTE, titre: "Sécurité : détecteurs", aide: "Les détecteurs de l'onglet Sécurité du PC, un par ligne (binary_sensor.<nom>), 12 au plus. Vide : ceux de mouvement, d'ouverture, de fumée, de gaz et de fuite d'eau rangés dans une pièce.", type: "liste", defaut: [], redemarrage: false, valider: liste(/^binary_sensor\.[a-z0-9_]+$/, "binary_sensor.nom", 12) },
  // Journal
  { cle: "journal", famille: JOURNAL, titre: "Niveau du journal", aide: "", type: "choix", choix: ["debug", "info", "warn", "error"], defaut: "info", redemarrage: true, env: "LOG_LEVEL", valider: choix(["debug", "info", "warn", "error"]) },
];

export const SECRETS: readonly DefSecret[] = [
  { cle: "mistral", titre: "Mistral", aide: "Recherche web, voix, transcription, OCR ; et le modèle si le fournisseur est Mistral.", env: "MISTRAL_API_KEY" },
  { cle: "cle_modele", titre: "Clé du modèle", aide: "La clé du fournisseur du modèle principal (OpenAI ou compatible).", env: "OPENAI_API_KEY" },
  { cle: "local_cle", titre: "Modèle local", aide: "Si le serveur du modèle local en demande une.", env: "LOCAL_LLM_KEY" },
  { cle: "acrcloud_cle", titre: "ACRCloud : clé", aide: "La clé d'accès (access key) du projet ACRCloud, pour « c'est quoi cette chanson ? ».", env: "ACRCLOUD_ACCESS_KEY" },
  { cle: "acrcloud_secret", titre: "ACRCloud : secret", aide: "Le secret d'accès (access secret) du même projet.", env: "ACRCLOUD_ACCESS_SECRET" },
  { cle: "agenda_nextcloud_mdp", titre: "Nextcloud : mot de passe d'application (agenda)", aide: "Créé dans Nextcloud (Paramètres personnels › Sécurité), réservé à Igor. Il reste sur le serveur.", env: "AGENDA_NEXTCLOUD_PASSWORD" },
  // Distribuée aux appareils qui y ont droit (site/cle-degradee.ts) ; jamais dans l'environnement du processus.
  {
    cle: "mistral_appareils", titre: "Mistral des appareils (mode dégradé)",
    aide: "Clé Mistral des appareils : le site la donne à votre téléphone et à votre autoradio (jamais à la tablette ni au mur), qui la gardent chiffrée et s'en servent seulement quand le site est injoignable. Vide : rien n'est donné (sauf si « Donner aussi la clé Mistral du site aux appareils » est activé). Conseillé : une clé à part, avec un plafond de dépense, que vous pouvez révoquer sans toucher à celle du site. Prend effet tout de suite, sans redémarrage.",
    motif: { re: /^[\x21-\x7e]{16,128}$/, aide: "de 16 à 128 caractères imprimables, sans espace" },
  },
  { cle: "portainer_cle", titre: "Portainer : clé d'API", aide: "Une clé d'accès créée dans Portainer (Mon compte › Clés d'accès), pour lire les conteneurs et les recréer. Elle reste sur le serveur, prend effet tout de suite et n'est jamais renvoyée.", env: "PORTAINER_API_KEY", motif: { re: CLE_PORTAINER, aide: "de 16 à 256 caractères imprimables, sans espace" } },
  { cle: "son_jeton", titre: "Son de la maison : jeton", aide: "Le jeton de l'API du son (la machine du son), posé par le déploiement. Il reste sur le serveur.", env: "SON_API_TOKEN", motif: { re: JETON_SON, aide: "de 32 à 128 caractères imprimables, sans espace" } },
];

/** La clé SSH de la Sandbox, fabriquée sur la VM par le script de l'atelier ; jamais réglée par une route. */
export const CLE_SANDBOX = "sandbox_ed25519";

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const PAR_CLE: ReadonlyMap<string, DefReglage> = new Map(REGLAGES.map((r) => [r.cle, r]));
const SECRET_PAR_CLE: ReadonlyMap<string, DefSecret> = new Map(SECRETS.map((s) => [s.cle, s]));

export const reglage = (cle: string): DefReglage | undefined => PAR_CLE.get(cle);
export const secret = (cle: string): DefSecret | undefined => SECRET_PAR_CLE.get(cle);

export type Verdict = { ok: true; valeur: unknown } | { ok: false; raison: string };

/**
 * Les réglages retirés : un ancien `reglages.json` qui en porte un est lu sans erreur ni ligne de
 * journal, et la valeur est oubliée (`widget_sources` : depuis 0.81.0, le widget vivant regarde de
 * lui-même, site/moments/sources.ts).
 */
// 0.97.0 : le modèle local des ordres (les « mains ») n'est plus en service : la parole mène seule les tours parlés.
export const RETIRES: ReadonlySet<string> = new Set(["widget_sources", "modele_voix", "local_reponse", "local_entraine", "local_journal"]);

/**
 * Vérifie une valeur. `null`, "" et [] veulent dire « revenir au défaut » : `valeur` undefined.
 */
export function verifierValeur(cle: string, valeur: unknown): Verdict {
  const def = PAR_CLE.get(cle);
  if (!def) return { ok: false, raison: SECRET_PAR_CLE.has(cle) ? "un secret se règle à part (Remplacer / Effacer)" : "réglage inconnu" };
  if (valeur === null || valeur === "" || (Array.isArray(valeur) && valeur.length === 0)) return { ok: true, valeur: undefined };
  const got = def.valider.safeParse(typeof valeur === "string" && def.type !== "long" ? valeur.trim() : valeur);
  if (!got.success) return { ok: false, raison: got.error.issues[0]?.message ?? "valeur refusée" };
  return { ok: true, valeur: got.data };
}

/** La valeur telle qu'elle part dans la variable d'environnement. */
export function versEnv(def: DefReglage, valeur: unknown): string {
  if (def.type === "interrupteur") return valeur ? (def.mots?.[0] ?? "true") : (def.mots?.[1] ?? "false");
  if (def.type === "liste") return (valeur as string[]).join(",");
  return String(valeur);
}

/** Le schéma pour la page et l'application : sans variable ni validateur. */
export function schemaPublic(): Array<{ cle: string; famille: string; titre: string; aide: string; type: TypeReglage; choix?: string[]; defaut: unknown; redemarrage: boolean }> {
  return REGLAGES.map((r) => ({
    cle: r.cle, famille: r.famille, titre: r.titre, aide: r.aide, type: r.type,
    ...(r.choix ? { choix: [...r.choix] } : {}),
    defaut: r.defaut, redemarrage: r.redemarrage,
  }));
}

/** Les secrets pour la page : nom, titre, aide (jamais une valeur). */
export function secretsPublics(): Array<{ cle: string; titre: string; aide: string; aChaud?: true }> {
  // `aChaud` : un secret sans variable, lu à chaud (la page ne parle pas de redémarrage pour lui).
  return SECRETS.map((s) => ({ cle: s.cle, titre: s.titre, aide: s.aide, ...(s.env ? {} : { aChaud: true as const }) }));
}

export { own };
