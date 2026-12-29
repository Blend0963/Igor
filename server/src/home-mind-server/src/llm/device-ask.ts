import type { ChatRequest } from "./interface.js";
import type { DemandePieces } from "../pieces/demande.js";
import type { DeviceReach } from "./device-turn.js";
import { appareilPersonnel, type Role } from "../site/roles.js";

/**
 * Le tour d'Igor demandé par un appareil signé (`POST /site/app/igor/ask`, site/app-router.ts) :
 * la requête passée au moteur, construite ici pour être essayée (llm/device-ask.test.ts).
 *
 * La consigne de l'utilisateur (« prompt système ») suit le style du tour, comme ailleurs :
 * - dite (l'assistant vocal du téléphone, l'autoradio) : la consigne commune puis celle de la voix,
 *   comme Assist parlé (api/routes.ts resolveChatStyle, mode « voice ») ;
 * - écrite : la consigne commune puis celle des fils, comme un fil (coeur.ts, site/fils.ts).
 * Sans consigne réglée, rien n'est envoyé : le moteur garde l'identité intégrée.
 */
export interface DevicePrompts {
  /** CUSTOM_PROMPT : partout. */
  commune?: string;
  /** CUSTOM_PROMPT_VOICE : les tours dits. */
  voix?: string;
  /** CUSTOM_PROMPT_THREAD : les fils, et les questions écrites d'un appareil. */
  fil?: string;
}

/** La consigne d'un tour d'appareil, ou undefined (identité intégrée). */
export function devicePersona(prompts: DevicePrompts, spoken: boolean): string | undefined {
  const parts = [prompts.commune, spoken ? prompts.voix : prompts.fil].map((p) => p?.trim()).filter((p): p is string => Boolean(p));
  return parts.length ? parts.join("\n\n") : undefined;
}

export function deviceAskRequest(a: {
  owner: string;
  deviceId: string;
  text: string;
  prompts: DevicePrompts;
  reach?: DeviceReach;
  images?: string[];
  spoken?: boolean;
  sante?: boolean;
  /** Le rôle EFFECTIF de l'appareil (selon la clé) a `son` : il peut régler le son de la maison (llm/son-outil.ts). */
  son?: boolean;
  /** Un écran qui dessine des pièces (le mur, l'application) : les outils de pièces du tour (llm/pieces-outils.ts). */
  pieces?: DemandePieces;
  signal?: AbortSignal;
  /** L7 : les derniers échanges dits à la maison (llm/contexte-oral.ts), pour la voix du téléphone personnel. */
  contexteOral?: string;
  /** Un autoradio (`vehicle`) ou le téléphone de la personne (`phone: "tout"`) : les outils de la voiture (llm/voiture-outils.ts). */
  voiture?: boolean;
  /** L'appareil de l'oreille (rôle `oreille`) : le mode discussion (llm/discussion-outil.ts). */
  discussion?: boolean;
  /**
   * Un tour d'invité (site/maison/ : mode invité, ou voix non reconnue à la maison) : outils sûrs seulement, aucun fait,
   * aucune donnée personnelle, dans sa conversation scellée (`conversationId`, memory/memory-scope.ts INVITE_PREFIX).
   */
  invite?: boolean;
  conversationId?: string;
  /** C7 : un tour dit du propriétaire : la conversation commune `mado-user:<propriétaire>`, et il apprend. */
  commune?: boolean;
  /** C7 : la porte du tour (la voix de la maison, le téléphone, l'autoradio, le PC administrateur) : l'origine des faits appris. */
  porte?: "voix" | "telephone" | "autoradio" | "pc";
}): ChatRequest {
  const spoken = a.spoken === true;
  // Un invité n'a rien de personnel : ni santé, ni notes, ni le mur d'ailleurs, ni la voiture, ni le contexte oral.
  if (a.invite) a = { ...a, sante: false, voiture: false, contexteOral: undefined };
  const persona = devicePersona(a.prompts, spoken);
  return {
    // Les images jointes (site/app-ask-image.ts : 4 au plus, 8 Mo, jpeg, png, webp).
    ...(a.images?.length ? { images: a.images } : {}),
    // Un invité : sa session scellée ; un tour du propriétaire (C7) : la conversation commune ; sinon le fil de l'appareil.
    message: a.text, userId: a.owner, conversationId: a.invite && a.conversationId ? a.conversationId : a.commune ? `mado-user:${a.owner}` : `mado-thread:app-${a.deviceId}`, isVoice: spoken, ...(spoken ? { spoken: true } : {}), language: "fr",
    ...(persona ? { customPrompt: persona } : {}),
    // Dit : le réglage « Réflexion (voix et Assist) » s'applique, comme pour la voix de la maison.
    ...(spoken ? {} : { reasoning: "low" as const }),
    ...(a.signal ? { signal: a.signal } : {}),
    // Les outils du téléphone visent l'appareil qui demande quand c'est un téléphone d'Igor (llm/phone-tools.ts).
    deviceId: a.deviceId,
    // L'appareil peut écouter la musique autour de lui : l'IA comprend « écoute cette musique »
    // et le lui demande par une puce `musique` (llm/musique-outil.ts).
    ecouteMusique: true,
    // Le téléphone de son propriétaire (`phone: "tout"`) : Igor peut lire le carnet de sa montre
    // (llm/sante-outils.ts). Jamais le mur, la tablette ni l'autoradio.
    // Ses notes, pareil : selon l'accès donné à Igor note par note (llm/notes-outils.ts).
    ...(a.sante && !a.reach ? { santePour: a.owner, notesPour: a.owner } : {}),
    ...(a.reach ? { fromDevice: a.reach } : {}),
    ...(a.son === true ? { son: true } : {}),
    ...(a.pieces ? { pieces: a.pieces } : {}),
    // L7 : le téléphone personnel (`phone: "tout"`) peut commander le mur (llm/mur-outils.ts) ; les conditions
    // (le propriétaire, chez lui, la clé du mur en place) sont relues à l'exécution.
    ...(a.sante ? { murDistant: true } : {}),
    ...(a.contexteOral ? { situation: a.contexteOral } : {}),
    ...(a.voiture ? { voiturePour: a.owner } : {}),
    ...(a.discussion ? { discussion: true } : {}),
    ...(a.invite ? { invite: true } : {}),
    ...(a.commune && !a.invite ? { memoireCommune: true } : {}),
    ...(a.porte ? { porte: a.porte } : {}),
    // Un PC : l'alarme qui n'est qu'un interrupteur ne s'y éteint pas sans son code (llm/tool-handler.ts).
    ...(a.porte === "pc" ? { depuisPc: true } : {}),
  };
}

/**
 * Ce que le rôle de l'appareil donne à son tour « parler » (index.ts, `askFromDevice`) : les outils de la voiture (un
 * autoradio, ou l'appareil personnel de la personne : son téléphone, son PC administrateur), le mode discussion de
 * l'oreille, la porte des faits appris, et le nom sous lequel le tour est compté sur la page Coûts.
 */
export function tourDuRole(role: Pick<Role, "device" | "admin" | "phone" | "bureau" | "vehicle" | "oreille"> | undefined): {
  demande: { voiture: boolean; discussion: boolean; porte?: "voix" | "telephone" | "autoradio" | "pc" };
  couts: "telephone" | "autoradio" | "pc";
} {
  const pc = !!role && role.bureau && appareilPersonnel(role);
  const porte = role?.oreille === true ? "voix" as const : role?.vehicle === true ? "autoradio" as const : pc ? "pc" as const : role?.phone === "tout" ? "telephone" as const : undefined;
  return {
    demande: { voiture: role?.vehicle === true || appareilPersonnel(role), discussion: role?.oreille === true, ...(porte ? { porte } : {}) },
    couts: role?.vehicle ? "autoradio" : pc ? "pc" : "telephone",
  };
}
