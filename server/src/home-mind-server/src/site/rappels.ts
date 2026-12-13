/**
 * La page « Rappels » (contrat K5), au-dessus du planificateur (jobs/scheduler.ts, qui reste le
 * moteur et garde `scheduled-tasks.json`) : la forme K5 d'un rappel, sa lecture depuis la page, et
 * sa livraison là où il est réglé.
 *
 * Livraison (`livraisonRappels`, posée par `Scheduler.setTaskDelivery`) :
 *  - telephone : un message d'appareil (DeviceMessages.notify, sans `extra`) à chaque téléphone de
 *    la personne (appareil actif, rôle `notify`, `owner` = la personne) ; un rappel commun va aux
 *    téléphones de chacun (ceux qui ont un propriétaire) ;
 *  - autoradio : l'événement `igor` de sorte « maison » vers l'autoradio de la personne ;
 *  - maison : la voix d'Igor sur le lecteur réglé (`maison_voix`) par `tts.speak`, et le mur par une
 *    notification de Home Assistant.
 * Si rien n'a pu partir (aucun appareil, maison non réglée), le canal de secours (`repli` : la
 * notification habituelle de Home Assistant) le dit quand même : un rappel n'est jamais perdu.
 * Ce canal et « maison » sont ceux du propriétaire (son téléphone, la voix et le mur de toute la
 * maison) : seulement pour un rappel dont l'auteur est le propriétaire (`estDuProprietaire`) ;
 * celui d'une autre personne n'y va jamais, même réglé « maison » par un autre chemin.
 * Le journal ne porte jamais le texte d'un rappel.
 *
 * Un rappel peut porter une note (`note`, site/rappels-note.ts) : relue pour chaque destinataire,
 * elle ajoute une ligne sans contenu de liste et la destination `ouvre` (`note/<id>`) ; « maison » et
 * le canal de secours n'ont pas cette ligne, sauf pour une liste commune (son compte). Les alertes de
 * l'agenda (agenda/alertes.ts) passent par ce même chemin (`livrerAlerteAgenda`).
 */
import { direAnnonce } from "./annonces-maison.js";
import { z } from "zod";
import { localParts, WHERE_RING, type Schedule, type ScheduledTask, type Scheduler, type WhereRing } from "../jobs/scheduler.js";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import type { DeviceMessages } from "./device-messages.js";
import type { IgorAutoradio } from "./igor-autoradio.js";
import type { HaGate } from "./router.js";
import type { SorteIgor } from "./igor-autoradio.js";
import { avecNote, noteDe, NOTE_ADRESSE, type NotesLecture } from "./rappels-note.js";

export const TEXTE_RAPPEL_MAX = 2000;
const ENTITE = /^[a-z_]+\.[a-z0-9_]+$/;

export interface RappelsDeps {
  scheduler: Scheduler;
  /** Le réglage `proprietaire` (K2, lot R) : lui seul crée des rappels communs et des tâches. */
  proprietaire: () => string | undefined;
  appareils: { list(): Device[] };
  roles: readonly Role[];
  messages?: Pick<DeviceMessages, "notify">;
  autoradio?: Pick<IgorAutoradio, "pousser">;
  ha?: Pick<HaGate, "call">;
  /** Le réglage `maison_voix` (K2) : le lecteur (`media_player.*`) où Igor dit les rappels « maison ». */
  maisonVoix?: () => string | undefined;
  /** L'entité de synthèse de la voix d'Igor dans Home Assistant (`tts.*`), donnée par l'assemblage. */
  ttsEntite?: () => string | undefined;
  /** Le canal de secours quand rien n'a pu partir (la notification habituelle). */
  repli?: (titre: string, texte: string) => Promise<void>;
  /** Le magasin des notes (notes/store.ts) : pour les rappels qui portent une note. */
  notes?: () => NotesLecture | undefined;
  log: (line: string) => void;
}

export type Repete = { tous: "jour" | "semaine" | "mois"; jours?: number[] };

export interface RappelK5 {
  id: string;
  texte: string;
  /** La prochaine fois (ms) ; pour un passé, quand il a sonné ; pour « quand un état change », l'heure limite. */
  quand: number;
  repete?: Repete;
  ou: WhereRing[];
  etat: "actif" | "suspendu" | "passe";
  passeA?: number;
  commun: boolean;
  /** En plus du contrat : rappel (un texte, gratuit) ou tâche (Igor agit, une requête). */
  sorte: "rappel" | "tache";
  /** Le résumé du matin : réglé dans « Réglages d'Igor », seulement montré ici. */
  resume?: true;
  /** « Quand un état change » (créé en le disant à Igor). */
  condition?: { entite: string; op: string; valeur: string; pendantMin: number };
  suspenduJusqua?: number;
  derniereFois?: number;
  derniereErreur?: string;
  /** À la personne qui demande (sinon un commun du propriétaire). */
  aMoi: boolean;
  /** La note attachée (son identifiant), quand la personne peut la lire. */
  note?: string;
}

const ms = (iso: string | undefined): number | undefined => {
  const t = iso ? new Date(iso).getTime() : NaN;
  return Number.isFinite(t) ? t : undefined;
};

/** Un rappel du planificateur, au format K5, vu par `personne`. */
export function versRappel(t: ScheduledTask, personne: string, noteVisible: (id: string) => boolean = () => t.userId === personne): RappelK5 {
  const passeA = ms(t.doneAt);
  const s = t.schedule;
  const repete: Repete | undefined =
    s.type === "daily" ? { tous: "jour" } : s.type === "weekly" ? { tous: "semaine", jours: s.days.map((d) => (d === 0 ? 7 : d)).sort() } : s.type === "monthly" ? { tous: "mois" } : undefined;
  return {
    id: t.id,
    texte: t.text,
    quand: passeA !== undefined ? ms(t.lastRunAt) ?? passeA : ms(t.nextRunAt) ?? 0,
    ...(repete ? { repete } : {}),
    ou: t.where?.length ? [...t.where] : ["telephone"],
    etat: passeA !== undefined ? "passe" : t.paused ? "suspendu" : "actif",
    ...(passeA !== undefined ? { passeA } : {}),
    commun: !!t.shared,
    sorte: t.kind === "task" ? "tache" : "rappel",
    ...(t.builtin ? { resume: true as const } : {}),
    ...(s.type === "when" ? { condition: { entite: s.entityId, op: s.op, valeur: s.value, pendantMin: s.forMinutes } } : {}),
    ...(t.pausedUntil && ms(t.pausedUntil) !== undefined ? { suspenduJusqua: ms(t.pausedUntil)! } : {}),
    ...(ms(t.lastRunAt) !== undefined ? { derniereFois: ms(t.lastRunAt)! } : {}),
    ...(t.lastError ? { derniereErreur: t.lastError.slice(0, 300) } : {}),
    aMoi: t.userId === personne,
    ...(t.note && noteVisible(t.note) ? { note: t.note } : {}),
  };
}

const texteRappel = z
  .string()
  .transform((v) => v.replace(/[\u0000-\u0008\u000B-\u001F\u007F]+/g, " ").trim())
  .refine((v) => v.length > 0 && v.length <= TEXTE_RAPPEL_MAX, "texte de 1 à 2000 caractères");
const repeteSchema = z.object({ tous: z.enum(["jour", "semaine", "mois"]), jours: z.array(z.number().int().min(1).max(7)).min(1).max(7).optional() }).strict();
const ouSchema = z.array(z.enum(WHERE_RING)).min(1).max(3).transform((l) => [...new Set(l)]);
const quandSchema = z.number().finite().int().positive();

export const creationSchema = z
  .object({
    texte: texteRappel,
    quand: quandSchema,
    repete: repeteSchema.optional(),
    ou: ouSchema.optional(),
    commun: z.boolean().optional(),
    sorte: z.enum(["rappel", "tache"]).optional(),
    note: z.string().regex(NOTE_ADRESSE).optional(),
  })
  .strict();

export const modificationSchema = z
  .object({
    texte: texteRappel.optional(),
    quand: quandSchema.optional(),
    repete: repeteSchema.nullable().optional(),
    ou: ouSchema.optional(),
    commun: z.boolean().optional(),
    etat: z.enum(["actif", "suspendu"]).optional(),
    /** Suspendu jusqu'à (ms) ; null : sans date. */
    suspenduJusqua: z.number().finite().int().positive().nullable().optional(),
    /** La note attachée ; null : détachée. */
    note: z.string().regex(NOTE_ADRESSE).nullable().optional(),
  })
  .strict();

const hhmm = (p: { h: number; mi: number }) => `${String(p.h).padStart(2, "0")}:${String(p.mi).padStart(2, "0")}`;

/** La programmation du planificateur à partir de `quand` (ms) et de `repete`, à l'heure de la maison. */
export function programmation(quand: number, repete: Repete | undefined | null, tz: string): Schedule {
  if (!repete) return { type: "once", at: new Date(quand).toISOString() };
  const p = localParts(new Date(quand), tz);
  if (repete.tous === "jour") return { type: "daily", time: hhmm(p) };
  if (repete.tous === "mois") return { type: "monthly", day: p.d, time: hhmm(p) };
  const jours = repete.jours?.length ? repete.jours : [p.wd === 0 ? 7 : p.wd];
  return { type: "weekly", days: [...new Set(jours.map((j) => (j === 7 ? 0 : j)))].sort(), time: hhmm(p) };
}

/** Les rappels de la personne et les communs, au format K5 (passés de 30 jours compris). */
export function lister(deps: RappelsDeps, personne: string): RappelK5[] {
  const store = deps.notes?.();
  const visible = (id: string) => !!store && avecNote(store, personne, id, "").ouvre !== undefined;
  return deps.scheduler.allFor(personne).map((t) => versRappel(t, personne, visible));
}

/** Un rappel que `personne` peut changer : le sien ; un commun seulement par son auteur. Sinon undefined (404). */
export function aSoi(deps: RappelsDeps, personne: string, id: string): ScheduledTask | undefined {
  const t = deps.scheduler.get(id);
  return t && t.userId === personne ? t : undefined;
}

/** Les téléphones d'une personne (ou de chacun, pour un rappel commun) : actifs, rôle `notify`, avec un propriétaire. */
function telephones(deps: RappelsDeps, task: ScheduledTask): Device[] {
  const notifient = new Set(deps.roles.filter((r) => r.device && r.notify).map((r) => r.name));
  return deps.appareils.list().filter((d) => d.state === "active" && notifient.has(d.role) && !!d.owner && (task.shared || d.owner === task.userId));
}

/** Le rappel est-il du propriétaire d'Igor ? (sans propriétaire réglé : non) */
export function estDuProprietaire(deps: Pick<RappelsDeps, "proprietaire">, task: Pick<ScheduledTask, "userId">): boolean {
  const proprio = deps.proprietaire()?.trim();
  return !!proprio && task.userId === proprio;
}

/** Le message de refus de « maison » pour une autre personne que le propriétaire. */
export const MAISON_RESERVEE = "« Maison » est réservé au propriétaire d'Igor";

/** La livraison d'un rappel là où il est réglé (voir l'en-tête). Rend ce qui est parti. */
export function livraisonRappels(deps: RappelsDeps) {
  return async (
    task: ScheduledTask, titre: string, texte: string,
    o: { sorte?: SorteIgor; ouvre?: string; sansRepli?: boolean } = {},
  ): Promise<{ telephone: number; autoradio: number; maison: boolean }> => {
    const duProprio = estDuProprietaire(deps, task);
    const notes = task.note ? deps.notes?.() : undefined;
    /** Le texte et la destination pour une personne (la note relue avec ses droits). */
    const pour = (personne: string | undefined) => (task.note && personne ? avecNote(notes, personne, task.note, texte) : { texte, ...(o.ouvre ? { ouvre: o.ouvre } : {}) });
    const deLAuteur = pour(task.userId);
    // « maison » (la voix et le mur, entendus et vus de tous) et le canal de secours : le texte seul ;
    // la ligne de la note seulement pour une liste commune (son compte d'articles, rien d'autre).
    const noteAuteur = task.note ? noteDe(notes, task.userId, task.note) : undefined;
    const pourTous = noteAuteur && noteAuteur.commune && noteAuteur.sorte === "liste" && !noteAuteur.local ? deLAuteur.texte : texte;
    // « maison » (la voix et le mur de toute la maison) : seulement pour un rappel du propriétaire.
    const ou = (task.where?.length ? task.where : (["telephone"] as WhereRing[])).filter((o) => o !== "maison" || duProprio);
    const fait = { telephone: 0, autoradio: 0, maison: false };
    if (ou.includes("telephone") && deps.messages) {
      for (const d of telephones(deps, task)) {
        try {
          const p = pour(d.owner);
          if (p.ouvre ? deps.messages.notify(d.id, titre, p.texte, undefined, p.ouvre) : deps.messages.notify(d.id, titre, p.texte)) fait.telephone += 1;
        } catch {
          deps.log("[rappels] un téléphone n'a pas pu recevoir un rappel");
        }
      }
    }
    if (ou.includes("autoradio") && deps.autoradio) {
      try {
        fait.autoradio = deps.autoradio.pousser(task.userId, { sorte: o.sorte ?? "maison", titre, texte: deLAuteur.texte });
      } catch {
        deps.log("[rappels] l'autoradio n'a pas pu recevoir un rappel");
      }
    }
    if (ou.includes("maison") && deps.ha) {
      const lecteur = deps.maisonVoix?.();
      const tts = deps.ttsEntite?.();
      if (lecteur && ENTITE.test(lecteur) && tts && ENTITE.test(tts)) {
        try {
          // B2 : retenue pendant le Bureau (site/bureau.ts), musique baissée pendant qu'elle est dite.
          await direAnnonce(o.sorte ?? "maison", pourTous, () => deps.ha!.call("tts", "speak", [tts], { media_player_entity_id: lecteur, message: pourTous }));
          fait.maison = true;
        } catch {
          deps.log("[rappels] la voix d'Igor n'a pas pu dire un rappel dans la maison");
        }
      }
      try {
        // Le mur montre les notifications de Home Assistant.
        await deps.ha.call("persistent_notification", "create", [], { title: titre, message: pourTous });
        fait.maison = true;
      } catch {
        deps.log("[rappels] le mur n'a pas pu recevoir un rappel");
      }
    }
    // Un appareil dont le flux est fermé reçoit le message à sa réouverture : `notify` le compte quand même.
    // Rien n'est parti du tout : le canal de secours, pour qu'aucun rappel ne se perde.
    // Le canal de secours est la notification du propriétaire : jamais pour le rappel d'une autre personne.
    if (!fait.telephone && !fait.maison && !fait.autoradio && deps.repli && duProprio && !o.sansRepli) await deps.repli(titre, pourTous);
    deps.log(`[rappels] ${task.id} : téléphones ${fait.telephone}, autoradio ${fait.autoradio}, maison ${fait.maison ? "oui" : "non"}`);
    return fait;
  };
}

/**
 * Une alerte de l'agenda (agenda/alertes.ts), par le chemin des rappels : les téléphones de la personne
 * (avec `ouvre`) et son autoradio (sorte « conseil ») ; ni « maison », ni le canal de secours. Vrai
 * quand la livraison a eu lieu (même sans appareil : rien à réessayer).
 */
export async function livrerAlerteAgenda(deps: RappelsDeps, personne: string, alerte: { titre: string; texte: string; ouvre?: string }): Promise<boolean> {
  const tache: ScheduledTask = {
    id: "agenda", userId: personne, kind: "reminder", text: alerte.texte, schedule: { type: "once", at: "" }, nextRunAt: "", createdAt: "",
    where: ["telephone", "autoradio"],
  };
  await livraisonRappels({ ...deps, log: () => undefined })(tache, alerte.titre, alerte.texte, { sorte: "conseil", ...(alerte.ouvre ? { ouvre: alerte.ouvre } : {}), sansRepli: true });
  return true;
}
