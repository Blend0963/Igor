/**
 * Les mises à jour de Home Assistant, vues du site (lot S2 du morceau 7).
 *
 * Lecture : les entités `update.*` telles que Home Assistant les donne, bornées et nettoyées
 * (texte brut, liens `https` seulement). Installation : `update.install`, et rien d'autre, sur
 * des entités `update.*` RÉELLEMENT listées et installables au moment du geste, jamais sur un
 * identifiant pris tel quel dans la requête. La confirmation est en deux temps : `preparer`
 * rend les lignes dans l'ordre d'installation et un jeton à usage unique (2 min, lié à
 * l'appareil et aux couples entité + version nouvelle) ; `installer` relit Home Assistant et
 * refuse toute ligne dont la version proposée a changé depuis.
 *
 * Un seul autre chemin vers `update.install`, pour les conteneurs : la page Homelab (site/homelab/maj.ts). /service et les tours d'Igor le refusent.
 */
import type { HaGate, SiteState } from "./router.js";
import type { HaAsk } from "./ha-ws.js";
import { cleanText } from "./device-messages.js";
import { Jetons, JETON_MS, Quota, refus, type Refus } from "./maj-igor.js";

export type MajGenre = "coeur" | "systeme" | "superviseur" | "module" | "integration" | "appareil" | "autre";
/** Une ligne de GET /maj/maison. */
export interface Ligne {
  id: string; nom: string; genre: MajGenre; installee: string | null; nouvelle: string | null;
  en_cours: boolean; progression: number | null; resume: string | null; lien: string | null;
  installable: boolean; sauvegarde: boolean; redemarre: boolean; notes: boolean; ignoree: boolean;
}
export interface PretMaison {
  ok: true; jeton: string; expire_dans_s: number;
  lignes: Array<Pick<Ligne, "id" | "nom" | "installee" | "nouvelle" | "sauvegarde" | "redemarre">>;
  refusees: Array<{ id: string; raison: "inconnue" | "à jour" | "en cours" | "non installable" }>;
}
export interface LanceMaison { ok: true; lancees: string[]; refusees: Array<{ id: string; raison: "version changée" | "en cours" | "à jour" }> }

export interface MajMaison {
  liste(): Promise<Ligne[]>;
  /** Les lignes et le nombre d'entités `update.*` qui n'ont rien à installer. */
  vue(): Promise<{ lignes: Ligne[]; a_jour: number }>;
  /** Les notes de version ; undefined : entité inconnue. Rejette quand Home Assistant ne répond pas. */
  notes(id: string): Promise<string | undefined>;
  preparer(deviceId: string, ids: string[]): Promise<PretMaison | Refus>;
  installer(deviceId: string, jeton: string, sauvegarde: boolean): Promise<LanceMaison | Refus>;
}

export const UPDATE_ID = /^update\.[a-z0-9_]{1,200}$/;
export const NOTES_MAX = 20_000;
const LISTE_MAX = 200;
const IDS_MAX = 30;
const ENTRE_DEUX_MS = 2000;
/** Les drapeaux de `supported_features` d'une entité `update` (Home Assistant). */
const INSTALL = 1, BACKUP = 8, RELEASE_NOTES = 16;
const HEURE = 3_600_000;

/** L'ordre de l'écran : cœur, système, superviseur, modules, intégrations, autres. */
const RANG_ECRAN: Record<MajGenre, number> = { coeur: 0, systeme: 1, superviseur: 2, module: 3, integration: 4, appareil: 5, autre: 5 };
/** L'ordre d'installation : ce qui redémarre la maison en dernier. */
const RANG_INSTALL: Record<MajGenre, number> = { integration: 0, module: 0, appareil: 0, autre: 0, superviseur: 1, systeme: 2, coeur: 3 };

function lienHttps(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2000 || /[\s\u0000-\u001F\u007F-\u009F]/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !!url.hostname && !url.username && !url.password ? value : null;
  } catch {
    return null;
  }
}

const texte = (value: unknown, max: number): string | null => {
  if (typeof value !== "string" && typeof value !== "number") return null;
  return cleanText(String(value), max, false) || null;
};

/** Le genre, d'après ce que Home Assistant nomme lui-même (aucun nom propre à une maison). */
function genreDe(s: SiteState): MajGenre {
  if (s.entity_id === "update.home_assistant_core_update") return "coeur";
  if (s.entity_id === "update.home_assistant_operating_system_update") return "systeme";
  if (s.entity_id === "update.home_assistant_supervisor_update") return "superviseur";
  const image = typeof s.attributes.entity_picture === "string" ? s.attributes.entity_picture : "";
  if (image.startsWith("/api/hassio/addons/")) return "module";
  if (s.attributes.device_class === "firmware") return "appareil";
  if (image.startsWith("https://brands.home-assistant.io/")) return "integration";
  return "autre";
}

interface Lue extends Ligne { etat: string }

/** Une entité `update.*` lue ; undefined quand ce n'en est pas une. */
function lis(s: SiteState): Lue | undefined {
  if (!s || typeof s.entity_id !== "string" || !UPDATE_ID.test(s.entity_id)) return undefined;
  const a = s.attributes && typeof s.attributes === "object" ? s.attributes : {};
  const traits = typeof a.supported_features === "number" && Number.isInteger(a.supported_features) ? a.supported_features : 0;
  const pourcent = typeof a.update_percentage === "number" ? a.update_percentage : typeof a.in_progress === "number" ? a.in_progress : null;
  const enCours = a.in_progress === true || typeof a.in_progress === "number";
  const genre = genreDe({ ...s, attributes: a });
  const installee = texte(a.installed_version, 60), nouvelle = texte(a.latest_version, 60);
  return {
    etat: s.state,
    id: s.entity_id,
    nom: texte(a.title, 120) ?? texte(a.friendly_name, 120) ?? s.entity_id,
    genre,
    installee,
    nouvelle,
    en_cours: enCours,
    progression: enCours && pourcent !== null && Number.isFinite(pourcent) ? Math.max(0, Math.min(100, Math.round(pourcent))) : null,
    resume: typeof a.release_summary === "string" ? cleanText(a.release_summary, 500, false) || null : null,
    lien: lienHttps(a.release_url),
    installable: s.state === "on" && !enCours && nouvelle !== null && (traits & INSTALL) !== 0,
    sauvegarde: (traits & BACKUP) !== 0,
    redemarre: genre === "coeur" || genre === "systeme",
    notes: (traits & RELEASE_NOTES) !== 0,
    ignoree: nouvelle !== null && texte(a.skipped_version, 60) === nouvelle,
  };
}

const ligneDe = ({ etat: _etat, ...ligne }: Lue): Ligne => ligne;

export interface MajMaisonOptions {
  ha: Pick<HaGate, "states" | "call">;
  /** Le WebSocket de Home Assistant, pour les notes de version. */
  ask?: HaAsk;
  now?: () => number;
  /** L'attente entre deux installations (les essais la raccourcissent). */
  pause?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
}

export function createMajMaison(o: MajMaisonOptions): MajMaison {
  const now = o.now ?? (() => Date.now());
  const pause = o.pause ?? ((ms: number) => new Promise<void>((r) => { setTimeout(r, ms).unref?.(); }));
  const log = o.log ?? (() => {});
  const jetons = new Jetons<Array<{ id: string; nouvelle: string }>>(now);
  const preparations = new Quota(20, HEURE);
  const essais = new Quota(20, HEURE);
  const parHeure = new Quota(6, HEURE);
  const parJour = new Quota(20, 24 * HEURE);

  /** Toutes les entités `update.*`, par identifiant. */
  const toutes = async (): Promise<Map<string, Lue>> => {
    const lues = new Map<string, Lue>();
    for (const s of await o.ha.states()) {
      const l = lis(s);
      if (l) lues.set(l.id, l);
    }
    return lues;
  };

  const vue = async (): Promise<{ lignes: Ligne[]; a_jour: number }> => {
    const lues = [...(await toutes()).values()];
    const montrees = lues.filter((l) => l.etat === "on" || l.en_cours);
    const rang = (l: Lue) => (l.en_cours ? -1 : RANG_ECRAN[l.genre]);
    montrees.sort((a, b) => rang(a) - rang(b) || a.nom.localeCompare(b.nom, "fr") || a.id.localeCompare(b.id));
    return { lignes: montrees.slice(0, LISTE_MAX).map(ligneDe), a_jour: lues.filter((l) => l.etat === "off" && !l.en_cours).length };
  };

  /** Lance les installations l'une après l'autre, sans attendre leur fin : une installation dure. */
  const lance = async (lignes: Array<{ id: string; backup: boolean }>): Promise<void> => {
    for (const [i, l] of lignes.entries()) {
      if (i > 0) await pause(ENTRE_DEUX_MS);
      // Le service est fixe ; l'entité vient de la liste de Home Assistant, revérifiée juste avant.
      void o.ha.call("update", "install", [l.id], l.backup ? { backup: true } : {}).catch(() => log(`[maj] ${l.id}: Home Assistant a refusé ou n'a pas fini de répondre à l'installation`));
    }
  };

  return {
    async liste() {
      return (await vue()).lignes;
    },
    vue,

    async notes(id) {
      if (typeof id !== "string" || !UPDATE_ID.test(id)) return undefined;
      const l = (await toutes()).get(id);
      if (!l) return undefined;
      if (!l.notes) return "";
      if (!o.ask) throw new Error("no websocket");
      const [recu] = await o.ask([{ type: "update/release_notes", entity_id: id }]);
      return typeof recu === "string" ? cleanText(recu, NOTES_MAX, true) : "";
    },

    async preparer(deviceId, ids) {
      const bien = Array.isArray(ids) && ids.length >= 1 && ids.length <= IDS_MAX && ids.every((id) => typeof id === "string" && UPDATE_ID.test(id)) && new Set(ids).size === ids.length;
      if (!bien) return refus(400, "requête refusée");
      if (!preparations.prend(deviceId, now())) return refus(429, "too soon");
      let lues: Map<string, Lue>;
      try {
        lues = await toutes();
      } catch {
        return refus(502, "maison injoignable");
      }
      const retenues: Lue[] = [];
      const refusees: PretMaison["refusees"] = [];
      for (const id of ids) {
        const l = lues.get(id);
        if (!l) refusees.push({ id, raison: "inconnue" });
        else if (l.en_cours) refusees.push({ id, raison: "en cours" });
        else if (l.etat !== "on" || l.nouvelle === null) refusees.push({ id, raison: "à jour" });
        else if (!l.installable) refusees.push({ id, raison: "non installable" });
        else retenues.push(l);
      }
      if (!retenues.length) return refus(409, "rien à installer");
      // Le tri est stable : à rang égal, l'ordre demandé.
      retenues.sort((a, b) => RANG_INSTALL[a.genre] - RANG_INSTALL[b.genre]);
      const jeton = jetons.pose(deviceId, retenues.map((l) => ({ id: l.id, nouvelle: l.nouvelle! })));
      return {
        ok: true, jeton, expire_dans_s: JETON_MS / 1000,
        lignes: retenues.map((l) => ({ id: l.id, nom: l.nom, installee: l.installee, nouvelle: l.nouvelle, sauvegarde: l.sauvegarde, redemarre: l.redemarre })),
        refusees,
      };
    },

    async installer(deviceId, jeton, sauvegarde) {
      if (!essais.prend(deviceId, now())) return refus(429, "too soon");
      const confirmees = jetons.prend(deviceId, jeton);
      if (!confirmees) return refus(403, "jeton refusé");
      const t = now();
      // Compté avant d'attendre Home Assistant : deux demandes en même temps ne passent pas à la place d'une.
      if (!parHeure.prend("tous", t)) return refus(429, "too soon");
      if (!parJour.prend("tous", t)) {
        parHeure.rend("tous", t);
        return refus(429, "too soon");
      }
      /** Rien n'a été lancé : le passage est rendu. */
      const rends = () => { parHeure.rend("tous", t); parJour.rend("tous", t); };
      let lues: Map<string, Lue>;
      try {
        lues = await toutes();
      } catch {
        rends();
        return refus(502, "maison injoignable");
      }
      const aLancer: Array<{ id: string; backup: boolean }> = [];
      const refusees: LanceMaison["refusees"] = [];
      for (const c of confirmees) {
        const l = lues.get(c.id);
        // Disparue, ou une autre version que celle que l'écran a montrée : jamais installée.
        if (!l || !UPDATE_ID.test(c.id)) refusees.push({ id: c.id, raison: "version changée" });
        else if (l.en_cours) refusees.push({ id: c.id, raison: "en cours" });
        else if (l.etat !== "on" || l.nouvelle === null) refusees.push({ id: c.id, raison: "à jour" });
        else if (l.nouvelle !== c.nouvelle || !l.installable) refusees.push({ id: c.id, raison: "version changée" });
        else aLancer.push({ id: l.id, backup: sauvegarde === true && l.sauvegarde });
      }
      if (aLancer.length) void lance(aLancer);
      else rends();
      return { ok: true, lancees: aLancer.map((l) => l.id), refusees };
    },
  };
}
