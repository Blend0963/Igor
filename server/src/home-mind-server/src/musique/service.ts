/**
 * « C'est quoi cette chanson ? » : le travail commun aux deux portes du cœur.
 *
 *   POST /site/app/igor/musique   (appareils signés, site/app-musique.ts)  clé de quota `device:<id>`
 *   POST /api/musique             (Home Assistant, api/musique-route.ts)  clé de quota `ha:<user>`
 *
 * Le corps (zod strict : toute clé inconnue, tout `null` refusé) :
 *   { v: 1, format: "m4a" | "wav", audio: <base64 strict> }
 * l'audio décodé de 8 000 à 600 000 octets, ses octets magiques vérifiés (`ftyp` aux octets 4–7
 * pour m4a, `RIFF…WAVE` pour wav), sans aucun transcodage.
 *
 * Les réponses sont fermées et portent toutes une phrase prête à dire (musique/phrase.ts) :
 *   200 {ok: true, phrase, deezer?} | 200 inconnue | 400 invalide | 429 limite | 502 indisponible | 503 non_reglee
 * (403 refuse : dit par la porte.)
 *
 * L'ordre : le corps d'abord (400), puis le réglage (503, aucun appel), puis la demande en vol
 * (une par clé), puis les quotas — par clé 3 par minute et 30 par jour (PhraseQuota), par maison
 * `ACRCLOUD_DAILY_MAX` par 24 h (le réglage `musique_par_jour`, 50 par défaut, relu à chaque
 * appel) — et seulement alors ACRCloud. Rien n'est compté pour un corps refusé.
 *
 * Seul ce qui est trouvé, pour la personne donnée par la porte (`pour`), est rangé dans le carnet des
 * musiques reconnues (`ranger`, musique/reconnues.ts) : titre, artistes, album, durée, Deezer, l'appareil ;
 * la réponse gagne alors `reconnue: {id}`. Jamais l'audio, la position ni la question. Rien d'autre n'est
 * gardé (ni fichier, ni fil, ni mémoire). Le journal dit seulement
 * `[musique] <qui> : reconnue|inconnue|invalide|limite|indisponible|non réglée, <ms> ms` :
 * jamais un titre, un artiste, l'audio ni une clé.
 */
import { z } from "zod";
import { PhraseQuota } from "../llm/phrase.js";
import { estReglee, identifier, type ResultatAcr } from "./acrcloud.js";
import { albumNet, artistesNet, PHRASES_ERREUR, phraseMusique, titreNet, type ErreurMusique } from "./phrase.js";
import type { AppareilMusique, RangerReconnue } from "./reconnues.js";

export const AUDIO_MIN = 8_000;
export const AUDIO_MAX = 600_000;
/** 600 000 octets font 800 000 caractères de base64. */
const BASE64_MAX = Math.ceil(AUDIO_MAX / 3) * 4;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

export const MUSIQUES_PAR_MINUTE = 3;
export const MUSIQUES_PAR_JOUR = 30;
export const MAISON_PAR_JOUR = 50;
const JOUR = 86_400_000;

export type ReponseMusique = { ok: true; phrase: string; deezer?: string; reconnue?: { id: string } } | { ok: false; erreur: ErreurMusique; phrase: string };

/** Pour qui ranger une musique trouvée : la personne du tour et l'appareil qui a écouté. */
export interface PourQui { personne: string; appareil: AppareilMusique }

const corpsSchema = z.object({
  v: z.literal(1),
  format: z.enum(["m4a", "wav"]),
  audio: z.string().min(1).max(BASE64_MAX).regex(BASE64),
}).strict();

/** Le corps lu : le format et l'audio décodé, ou undefined s'il sort du contrat. */
export function lireCorps(corps: unknown): { format: "m4a" | "wav"; audio: Buffer } | undefined {
  const lu = corpsSchema.safeParse(corps);
  if (!lu.success) return undefined;
  const audio = Buffer.from(lu.data.audio, "base64");
  if (audio.length < AUDIO_MIN || audio.length > AUDIO_MAX) return undefined;
  const magique = lu.data.format === "m4a"
    ? audio.toString("latin1", 4, 8) === "ftyp"
    : audio.toString("latin1", 0, 4) === "RIFF" && audio.toString("latin1", 8, 12) === "WAVE";
  return magique ? { format: lu.data.format, audio } : undefined;
}

export const erreurMusique = (erreur: ErreurMusique): ReponseMusique => ({ ok: false, erreur, phrase: PHRASES_ERREUR[erreur] });

const STATUT_HTTP: Readonly<Record<ErreurMusique, number>> = { inconnue: 200, invalide: 400, refuse: 403, limite: 429, indisponible: 502, non_reglee: 503 };
const MOT_JOURNAL: Readonly<Record<ErreurMusique, string>> = { inconnue: "inconnue", invalide: "invalide", refuse: "refusée", limite: "limite", indisponible: "indisponible", non_reglee: "non réglée" };

export interface OptionsMusique {
  /** Les variables, relues à chaque appel (process.env par défaut). */
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  maintenant?: () => number;
  log?: (line: string) => void;
  /** Le délai d'ACRCloud (8 s par défaut). */
  delaiMs?: number;
  /** Le rangement dans le carnet des musiques reconnues (branché par le cœur) ; sans lui, rien n'est gardé. */
  ranger?: RangerReconnue;
}

export class Musique {
  private readonly env: Record<string, string | undefined>;
  private readonly maintenant: () => number;
  private readonly log: (line: string) => void;
  private readonly quota: PhraseQuota;
  private readonly enVol = new Set<string>();
  private maison: number[] = [];

  constructor(private readonly o: OptionsMusique = {}) {
    this.env = o.env ?? process.env;
    this.maintenant = o.maintenant ?? (() => Date.now());
    this.log = o.log ?? ((l) => console.log(l));
    this.quota = new PhraseQuota(this.maintenant, MUSIQUES_PAR_MINUTE, MUSIQUES_PAR_JOUR);
  }

  /** Le plafond de la maison, relu à chaque appel : un entier de 1 à 1000, sinon 50. */
  private plafond(): number {
    const n = Number((this.env.ACRCLOUD_DAILY_MAX ?? "").trim());
    return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : MAISON_PAR_JOUR;
  }

  /**
   * `cle` : la clé du quota (`device:<id>`, `ha:<user>`) ; `qui` : ce que dit le journal
   * (« <id> (<rôle>) », « home assistant (<user>) »), jamais plus.
   */
  async identifie(cle: string, corps: unknown, qui: string = cle, pour?: PourQui): Promise<{ status: number; body: ReponseMusique }> {
    const debut = this.maintenant();
    const fin = (r: ReponseMusique, mot: string) => {
      this.log(`[musique] ${qui} : ${mot}, ${Math.max(0, this.maintenant() - debut)} ms`);
      return { status: r.ok ? 200 : STATUT_HTTP[r.erreur], body: r };
    };
    const erreur = (e: ErreurMusique) => fin(erreurMusique(e), MOT_JOURNAL[e]);

    const lu = lireCorps(corps);
    if (!lu) return erreur("invalide");
    if (!estReglee(this.env)) return erreur("non_reglee");
    if (this.enVol.has(cle)) return erreur("limite");
    const t = this.maintenant();
    this.maison = this.maison.filter((a) => t - a < JOUR);
    if (this.maison.length >= this.plafond()) return erreur("limite");
    if (!this.quota.take(cle)) return erreur("limite");
    this.maison.push(t);

    this.enVol.add(cle);
    let r: ResultatAcr;
    try {
      r = await identifier(lu.audio, lu.format, { env: this.env, fetch: this.o.fetch, maintenant: this.maintenant, delaiMs: this.o.delaiMs, log: this.log });
    } finally {
      this.enVol.delete(cle);
    }
    if (r.statut === "trouvee") {
      const phrase = phraseMusique(r.titre, r.artistes);
      if (!phrase) return erreur("inconnue");
      // Le numéro Deezer (« Ouvrir dans Deezer » sur l'appareil) suit la phrase, jamais le journal.
      const reponse: ReponseMusique = r.deezer ? { ok: true, phrase, deezer: r.deezer } : { ok: true, phrase };
      const rangee = pour ? this.rangerTrouvee(pour, r) : undefined;
      return fin(rangee ? { ...reponse, reconnue: rangee } : reponse, "reconnue");
    }
    return erreur(r.statut);
  }

  /** Range la musique trouvée pour `pour` ; une erreur n'empêche jamais la réponse (le journal ne dit ni titre ni artiste). */
  private rangerTrouvee(pour: PourQui, r: Extract<ResultatAcr, { statut: "trouvee" }>): { id: string } | undefined {
    if (!this.o.ranger || !pour.personne) return undefined;
    try {
      return this.o.ranger(pour.personne, {
        titre: titreNet(r.titre), artiste: artistesNet(r.artistes), album: albumNet(r.album),
        dureeS: r.dureeS ?? null, deezer: r.deezer ?? null,
      }, pour.appareil);
    } catch {
      this.log("[musique] rangement dans les reconnues impossible");
      return undefined;
    }
  }
}
