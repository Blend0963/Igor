/**
 * Ce que la voiture demande au site en dehors des routes (site/app-voiture.ts) :
 *
 *  - `parseVoitureReglages` : `voiture.json`, le fichier de la maison (jamais dans ce dépôt) qui
 *    nomme les entités du carnet, la table « geste → bouton », le bouton d'effacement, l'entité du
 *    kilométrage à recaler (`recaler_km`) et, s'il est donné, le véhicule (son nom, ses chiffres
 *    d'usine). Les gestes et l'effacement n'acceptent que des `input_button.*`, le recalage qu'un
 *    `input_number.*` : le site n'appuie ni ne règle rien d'autre.
 *  - `lecteurReglages` : ce fichier relu quand il change ; illisible, il vaut « non réglé ».
 *  - `relaisWebhook` : le relais vers le webhook de Home Assistant. Son identifiant est un secret :
 *    il n'est rendu nulle part, ni dans une erreur, ni dans le journal.
 *  - `FileVue` : les identifiants de la file déjà traités (2 000 au plus, 30 jours), pour ne
 *    jamais relayer deux fois. Rien d'autre n'est gardé : ni mesure, ni trajet, ni position.
 */
import { SCRIPT_PLEIN } from "./voiture-plein.js";
import { chmodSync, existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { z } from "zod";
import type { VoitureReglages } from "./app-voiture.js";

const BOUTON = /^input_button\.[a-z0-9_]{1,80}$/;
/** L'entité du kilométrage que l'autoradio peut recaler : un `input_number.*`, rien d'autre. */
export const KILOMETRAGE = /^input_number\.[a-z0-9_]{1,80}$/;
/** Une entité lue par le carnet, ou l'un de ses attributs : `sensor.nom` ou `sensor.nom#attribut`. */
export const REFERENCE = /^[a-z][a-z0-9_]{0,40}\.[a-z0-9_]{1,80}(#[a-z0-9_]{1,40})?$/;

const bouton = z.string().regex(BOUTON);
const reference = z.string().regex(REFERENCE);
const CONTROLE = /[\u0000-\u001F\u007F-\u009F]/;
const entier = (min: number, max: number) => z.number().int().min(min).max(max);
/** Le véhicule : son nom et ses chiffres d'usine, rendus tels quels par le carnet. */
const vehicule = z.object({
  nom: z.string().min(1).refine((n) => Array.from(n).length <= 60 && !CONTROLE.test(n)).optional(),
  chevaux: entier(1, 2000).optional(),
  regime_puissance: entier(100, 20000).optional(),
  couple_nm: entier(1, 5000).optional(),
  regime_couple: entier(100, 20000).optional(),
}).strict();
const reglagesSchema = z.object({
  v: z.literal(1),
  effacer_bouton: bouton.optional(),
  recaler_km: z.string().regex(KILOMETRAGE).optional(),
  plein_script: z.string().regex(SCRIPT_PLEIN).optional(),
  gestes: z.object({
    plein: bouton.optional(), vidange: bouton.optional(), "filtre-gasoil": bouton.optional(), "filtre-air": bouton.optional(),
    distribution: bouton.optional(), controle: bouton.optional(), reprendre: bouton.optional(),
  }).strict().default({}),
  carnet: z.object({
    km: reference.optional(),
    echeances: z.array(z.object({
      nom: z.string().min(1).max(40).refine((n) => !/[\u0000-\u001F\u007F-\u009F]/.test(n)),
      reste_km: reference.nullable().default(null),
      reste_jours: reference.nullable().default(null),
    }).strict()).max(12).default([]),
    carburant_mois: reference.optional(),
    pleins: reference.optional(),
    litres_depuis_plein: reference.optional(),
    correction_conso: reference.optional(),
    dernier_trajet: reference.optional(),
  }).strict().optional(),
  vehicule: vehicule.optional(),
}).strict();

/** `voiture.json` vérifié ; lève une erreur (sans rien citer du fichier) s'il n'a pas la forme attendue. */
export function parseVoitureReglages(json: unknown): VoitureReglages {
  const parsed = reglagesSchema.safeParse(json);
  if (!parsed.success) throw new Error("voiture.json : forme refusée");
  const { gestes, ...rest } = parsed.data;
  // Les gestes absents ne restent pas en `undefined` : la table ne porte que ce qui est réglé.
  return { ...rest, gestes: Object.fromEntries(Object.entries(gestes).filter(([, b]) => b !== undefined)) };
}

/**
 * `voiture.json` relu quand il change (date et taille). Absent ou illisible : undefined, dit une
 * fois dans le journal, sans rien du contenu.
 */
export function lecteurReglages(file: string, log: (line: string) => void): () => VoitureReglages | undefined {
  let stamp = "";
  let last: VoitureReglages | undefined;
  return () => {
    let now: string;
    try {
      const s = statSync(file);
      now = `${s.mtimeMs}:${s.size}`;
    } catch {
      if (stamp !== "absent") log("[voiture] voiture.json absent : le carnet et les gestes ne sont pas réglés");
      stamp = "absent";
      last = undefined;
      return undefined;
    }
    if (now === stamp) return last;
    stamp = now;
    try {
      last = parseVoitureReglages(JSON.parse(readFileSync(file, "utf8")));
      log("[voiture] voiture.json lu");
    } catch {
      last = undefined;
      log("[voiture] voiture.json illisible ou de forme refusée : le carnet et les gestes ne sont pas réglés");
    }
    return last;
  };
}

/** La forme d'un identifiant de webhook de Home Assistant (jamais sa valeur). */
export const WEBHOOK_ID = /^[A-Za-z0-9_-]{8,128}$/;
export const RELAIS_DELAI_MS = 3000;

/**
 * Le relais vers `haUrl/api/webhook/<id>` : true si Home Assistant a répondu 2xx en 3 s, false
 * sinon. Ne lève jamais, ne journalise rien : ni l'adresse ni l'identifiant ne sortent d'ici.
 */
export function relaisWebhook(haUrl: string, id: string, fetchImpl: typeof fetch = fetch, delaiMs = RELAIS_DELAI_MS, raison?: (r: string) => void): (body: unknown) => Promise<boolean> {
  if (!WEBHOOK_ID.test(id)) return async () => false;
  const url = `${haUrl.replace(/\/+$/, "")}/api/webhook/${id}`;
  // La raison d'un échec, pour le journal : un statut, « injoignable » ou « délai dépassé ». Jamais l'adresse ni l'erreur
  // elle-même (elle peut citer l'adresse, donc l'identifiant du webhook).
  const dit = (r: string) => { try { raison?.(r); } catch { /* le journal n'empêche rien */ } };
  return async (body) => {
    const signal = AbortSignal.timeout(delaiMs);
    try {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        redirect: "manual",
        signal,
      });
      // La réponse n'est pas lue : on la referme pour ne pas garder la connexion.
      await res.body?.cancel().catch(() => {});
      if (!res.ok) dit(`HTTP ${res.status}`);
      return res.ok;
    } catch {
      dit(signal.aborted ? "délai dépassé" : "injoignable");
      return false;
    }
  };
}

/** L'événement de Home Assistant par lequel passent les mesures quand aucun webhook n'est réglé. */
export const EVENEMENT_VOITURE = "igor_voiture";

/**
 * Le relais sans webhook : l'événement `igor_voiture` créé par l'API de Home Assistant
 * (`POST haUrl/api/events/igor_voiture`), avec le jeton du cœur (un administrateur : seul un
 * administrateur peut créer un événement). Le corps est le même que pour le webhook ; dans
 * Home Assistant, `trigger.event.data` remplace `trigger.json`. true si Home Assistant a répondu
 * 2xx en 3 s. Ne lève jamais, ne journalise rien : ni l'adresse ni le jeton ne sortent d'ici.
 */
export function relaisEvenement(haUrl: string, jeton: string, fetchImpl: typeof fetch = fetch, delaiMs = RELAIS_DELAI_MS, raison?: (r: string) => void): (body: unknown) => Promise<boolean> {
  if (!jeton) return async () => false;
  const url = `${haUrl.replace(/\/+$/, "")}/api/events/${EVENEMENT_VOITURE}`;
  const dit = (r: string) => { try { raison?.(r); } catch { /* le journal n'empêche rien */ } };
  return async (body) => {
    const signal = AbortSignal.timeout(delaiMs);
    try {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${jeton}` },
        body: JSON.stringify(body),
        redirect: "manual",
        signal,
      });
      await res.body?.cancel().catch(() => {});
      if (!res.ok) dit(`HTTP ${res.status}`);
      return res.ok;
    } catch {
      dit(signal.aborted ? "délai dépassé" : "injoignable");
      return false;
    }
  };
}

export const FILE_VUE_MAX = 2000;
export const FILE_VUE_JOURS = 30;
const ID = /^[0-9a-f]{32}$/;

/** Les identifiants de la file déjà traités : 2 000 au plus, 30 jours, dans un fichier en mode 600. */
export class FileVue {
  private ids = new Map<string, number>();

  constructor(private readonly file?: string, private readonly now: () => number = Date.now, private readonly log: (line: string) => void = () => {}) {
    if (!file || !existsSync(file)) return;
    try {
      const stored = JSON.parse(readFileSync(file, "utf8")) as { ids?: unknown };
      if (Array.isArray(stored.ids)) {
        for (const entry of stored.ids.slice(-FILE_VUE_MAX)) {
          if (Array.isArray(entry) && typeof entry[0] === "string" && ID.test(entry[0]) && Number.isFinite(entry[1])) this.ids.set(entry[0], entry[1] as number);
        }
      }
    } catch {
      // Perdre la liste ne donne aucun droit : au pire un élément est relayé une seconde fois.
      this.log("[voiture] voiture-file.json illisible : la liste repart vide");
    }
  }

  private sweep(): void {
    const limit = this.now() - FILE_VUE_JOURS * 86_400_000;
    for (const [id, at] of this.ids) if (at < limit) this.ids.delete(id);
    while (this.ids.size > FILE_VUE_MAX) this.ids.delete(this.ids.keys().next().value!);
  }

  /** Cet identifiant a-t-il déjà été traité ? */
  vu(id: string): boolean {
    this.sweep();
    return this.ids.has(id);
  }

  /** Note un identifiant traité (après la réponse de Home Assistant, jamais avant). */
  note(id: string): void {
    if (!ID.test(id)) return;
    this.ids.delete(id);
    this.ids.set(id, this.now());
    this.sweep();
    if (!this.file) return;
    try {
      const tmp = `${this.file}.tmp`;
      rmSync(tmp, { force: true });
      writeFileSync(tmp, JSON.stringify({ v: 1, ids: [...this.ids] }), { mode: 0o600 });
      renameSync(tmp, this.file);
      chmodSync(this.file, 0o600);
    } catch {
      this.log("[voiture] voiture-file.json non écrit");
    }
  }
}
