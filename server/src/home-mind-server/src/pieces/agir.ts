/**
 * Ce qu'un bouton ⚡ peut faire, et comment c'est vérifié (conception de la toile, § 3.4) : une liste fermée
 * d'« exécutants » par outil. Chacun dit si l'action est permise avec les droits de l'écran (vérifié à la
 * proposition ET au toucher), puis l'exécute. Construits ici : `call_service`, `regler_son`, `annuler`.
 *
 * Ajouter une action (autres équipes, la musique…) : `enregistrerActionPiece("jouer_musique", {permis, executer})`
 * au démarrage ; l'outil devient alors acceptable dans `proposer` et par `POST /pieces/agir`.
 */
import { executerReglerSon } from "../llm/son-outil.js";
import { enregistrerOutilAction } from "./compositeur.js";
import type { EtatAvant } from "./actions.js";
import { ENTITE } from "./schema.js";

/** Les droits de l'écran, recalculés à chaque toucher (le rôle effectif, selon la clé pour le mur). */
export interface DroitsAction {
  /** `canCall` du rôle (ou la portée de l'appareil) pour ce service sur ces entités. */
  peutAppeler: (service: string, entites: readonly string[]) => boolean;
  /** Le rôle peut régler le son de la maison. */
  son: boolean;
}

export interface DepsAction {
  /** Appelle un service de Home Assistant (la passerelle du site). */
  appeler: (domain: string, service: string, entites: string[], data: Record<string, unknown>) => Promise<unknown>;
}

export interface ResultatAction {
  ok: boolean;
  /** Une phrase courte pour l'écran (« Son de la maison à 40 %. »), facultative. */
  message?: string;
  /** Les entités à relire après l'action. */
  entites?: string[];
}

export interface ExecutantAction {
  permis: (args: Record<string, unknown>, droits: DroitsAction) => boolean;
  executer: (args: Record<string, unknown>, deps: DepsAction) => Promise<ResultatAction>;
  /** Le service et les entités, pour la règle des actions lourdes ; undefined : jamais lourde. */
  cible?: (args: Record<string, unknown>) => { service: string; entites: string[] } | undefined;
}

const EXECUTANTS = new Map<string, ExecutantAction>();

export function enregistrerActionPiece(nom: string, e: ExecutantAction): void {
  EXECUTANTS.set(nom, e);
  enregistrerOutilAction(nom);
}

/** Les clés de `data` qui viseraient autre chose que les entités nommées : refusées. */
const VISEES = ["entity_id", "target", "area_id", "device_id", "label_id", "floor_id"];
const SERVICE = /^[a-z_]+\.[a-z0-9_]+$/;
/** Ce qu'aucun bouton ne lance jamais, quel que soit le rôle. */
const JAMAIS = /^(update\.|hassio\.|homeassistant\.(stop|restart|reload_all|reload_core_config|set_location)$|shell_command\.|python_script\.|pyscript\.|recorder\.|backup\.|system_log\.|logger\.|rest_command\.|command_line\.)/;

/** Un appel de service bien formé, ou undefined : `{domain, service, entity_id: [ids], data?}`. */
export function lireAppel(args: Record<string, unknown>): { service: string; entites: string[]; data: Record<string, unknown> } | undefined {
  const domain = String(args.domain ?? "").trim().toLowerCase();
  const service = String(args.service ?? "").trim().toLowerCase();
  const brut = args.entity_id;
  const entites = (Array.isArray(brut) ? brut : typeof brut === "string" ? brut.split(",") : []).map((e) => String(e).trim().toLowerCase()).filter(Boolean);
  const data = args.data === undefined || args.data === null ? {} : args.data;
  if (!SERVICE.test(`${domain}.${service}`) || JAMAIS.test(`${domain}.${service}`)) return undefined;
  if (!entites.length || entites.length > 20 || !entites.every((e) => ENTITE.test(e)) || entites.some((e) => e.startsWith("update."))) return undefined;
  if (typeof data !== "object" || Array.isArray(data) || VISEES.some((k) => k in (data as object))) return undefined;
  if (JSON.stringify(data).length > 2000) return undefined;
  return { service: `${domain}.${service}`, entites, data: data as Record<string, unknown> };
}

/** Le service qui remet un état d'avant (on/off, ouvert/fermé). */
export function serviceQuiRemet(e: EtatAvant): string | undefined {
  const d = e.entite.slice(0, e.entite.indexOf("."));
  if (e.etat === "on" || e.etat === "off") return ["light", "switch", "fan", "input_boolean", "media_player", "climate", "humidifier"].includes(d) ? `${d}.turn_${e.etat}` : undefined;
  if (d === "cover" && (e.etat === "open" || e.etat === "closed")) return e.etat === "open" ? "cover.open_cover" : "cover.close_cover";
  return undefined;
}

function lireEtats(args: Record<string, unknown>): EtatAvant[] | undefined {
  const l = Array.isArray(args.etats) ? args.etats : [];
  const out: EtatAvant[] = [];
  for (const x of l.slice(0, 20)) {
    const o = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    if (typeof o.entite !== "string" || !ENTITE.test(o.entite) || typeof o.etat !== "string") return undefined;
    const e = { entite: o.entite, etat: o.etat };
    if (!serviceQuiRemet(e)) return undefined;
    out.push(e);
  }
  return out.length ? out : undefined;
}

enregistrerActionPiece("call_service", {
  permis: (args, droits) => {
    const a = lireAppel(args);
    return !!a && droits.peutAppeler(a.service, a.entites);
  },
  executer: async (args, deps) => {
    const a = lireAppel(args)!;
    const [d, s] = a.service.split(".");
    await deps.appeler(d, s, a.entites, a.data);
    return { ok: true, entites: a.entites };
  },
  cible: (args) => {
    const a = lireAppel(args);
    return a ? { service: a.service, entites: a.entites } : undefined;
  },
});

enregistrerActionPiece("regler_son", {
  permis: (_args, droits) => droits.son,
  executer: async (args) => {
    const out = await executerReglerSon(args);
    return "error" in out ? { ok: false, message: "Le son de la maison ne répond pas." } : { ok: true, message: out.message };
  },
});

enregistrerActionPiece("annuler", {
  permis: (args, droits) => {
    const etats = lireEtats(args);
    return !!etats && etats.every((e) => droits.peutAppeler(serviceQuiRemet(e)!, [e.entite]));
  },
  executer: async (args, deps) => {
    const etats = lireEtats(args)!;
    let ok = true;
    for (const e of etats) {
      const [d, s] = serviceQuiRemet(e)!.split(".");
      try { await deps.appeler(d, s, [e.entite], {}); } catch { ok = false; }
    }
    return { ok, entites: etats.map((e) => e.entite) };
  },
});

/** L'action est-elle permise avec ces droits ? (un outil inconnu ne l'est jamais) */
export function actionPermise(outil: string, args: Record<string, unknown>, droits: DroitsAction): boolean {
  const e = EXECUTANTS.get(outil);
  if (!e) return false;
  try { return e.permis(args, droits); } catch { return false; }
}

export function cibleDeLAction(outil: string, args: Record<string, unknown>): { service: string; entites: string[] } | undefined {
  return EXECUTANTS.get(outil)?.cible?.(args);
}

export async function executerAction(outil: string, args: Record<string, unknown>, deps: DepsAction): Promise<ResultatAction> {
  const e = EXECUTANTS.get(outil);
  if (!e) return { ok: false };
  return e.executer(args, deps);
}
