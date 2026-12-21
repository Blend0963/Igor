/**
 * Les échanges du mode dégradé (conception `architecture/2026-12-11-mode-degrade-mistral.md` dans
 * l'atelier) : quand le site était injoignable, le téléphone ou l'autoradio a parlé directement à
 * Mistral (avec la clé de site/cle-degradee.ts) et a gardé ses échanges dans une file (200 au plus).
 * Au retour du site, il les verse ici, dans la mémoire commune de son propriétaire (`mado-user:<propriétaire>`, C7,
 * conception « mémoire commune » du 21 décembre 2026), pour que l'historique soit complet.
 *
 * Porte des applications (appareil signé et actif, site/app-router.ts), contrat figé :
 *   POST /site/app/degrade/echanges
 *     { v: 1, echanges: [ { id: uuid, a: ms, question: 1..4000, reponse: 0..8000 } ] (1 à 20) }
 *     → 200 { ok: true, ranges: n, deja: m, refuses: k }
 *   Zod strict (toute autre clé, tout null : 400 `bad request`). `a` : entier, l'heure de la question
 *   (ms depuis 1970). Les textes sont nettoyés comme ailleurs (`cleanText` : contrôles, invisibles et
 *   marques bidi retirés, retours à la ligne gardés) ; leurs bornes sont lues AVANT nettoyage ; une
 *   question vide une fois nettoyée : 400 ; une réponse vide est rangée « (sans réponse) ».
 *   Corps de 64 Ko au plus (`ECHANGES_MAX_BODY`, limite propre lue avant la limite commune de 16 Ko) :
 *   413 `too large` au-delà. L'application découpe donc sa file par taille autant que par nombre (un
 *   échange seul, 12 000 caractères, tient toujours).
 *   Droit : rôle `phone: "tout"` (le téléphone) ou `vehicle` (l'autoradio), jamais un rôle à `views`
 *   (même règle que GET /cle-degradee, `roleRecoitCle`), ET un appareil dont `owner` est renseigné :
 *   403 `not allowed` sinon (journalisé). Puis la forme (400), puis le quota : 10 envois par minute et
 *   30 par jour par appareil (429 `too many`) ; une forme fausse ne compte pas.
 *
 * Chaque élément, dans l'ordre de `a` :
 *   - `deja` : son `id` (sans casse) a déjà été rangé pour CET appareil (renvoi, ou doublon dans l'envoi) ;
 *   - `refuses` : son heure est à plus de 5 min dans le futur ou de plus de 30 jours : il n'est pas rangé,
 *     ni retenu (un renvoi est refusé de même) ;
 *   - `ranges` : la question (rôle `user`) puis la réponse (rôle `assistant`), toutes deux datées de `a`,
 *     dans la conversation commune `mado-user:<propriétaire de l'appareil qui envoie>` (jamais celle d'un autre), sous
 *     le nom de ce propriétaire, comme les tours du téléphone et de l'autoradio sur /igor/ask ; la réponse porte la puce
 *     `{kind: "degrade", label: "Mode dégradé"}` (table `message_actions`, comme les puces d'un tour), et son texte
 *     commence par « (Mode dégradé, sans la maison) » (`ENTETE_DEGRADE`), pour que le modèle, qui relit le fil,
 *     ne la prenne pas pour une réponse ordinaire d'Igor.
 *   Un 200 dit que chaque élément est traité pour de bon : l'application peut les retirer tous de sa file.
 *   Les messages s'ajoutent à la suite de la conversation (elle garde l'ordre d'arrivée), chacun à son heure ;
 *   la conversation commune n'a pas de plafond.
 *
 * Les envois d'un même appareil sont traités l'un après l'autre (un verrou par appareil) : deux envois
 * simultanés du même échange ne le rangent jamais deux fois.
 * Idempotence : les identifiants rangés sont retenus par appareil (2 000 derniers, 200 appareils au plus,
 * le moins récent oublié), dans `echanges-degrades.json` (mode 600, `.tmp` puis renommage) à côté des
 * données du cœur : un renvoi après un redémarrage reste `deja`.
 *
 * Ce qui n'arrive jamais : aucun appel au modèle, aucune extraction de souvenir, aucune mémoire longue,
 * rien vers Home Assistant ; jamais dans les données d'entraînement du modèle local (elles viennent du
 * journal des tours, pas des conversations). Relus comme historique de la conversation commune, ils gardent
 * leur entête « (Mode dégradé, sans la maison) ». Le journal dit « n échanges du mode dégradé rangés (rôle) »
 * et les refus, jamais un texte.
 */
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { Request, Response, Router } from "express";
import { z } from "zod";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import type { IConversationStore } from "../memory/types.js";
import { cleanText } from "./device-messages.js";
import { roleRecoitCle } from "./cle-degradee.js";
import { PhraseQuota } from "../llm/phrase.js";

export const ECHANGES_MAX_BODY = 64 * 1024;
export const ECHANGES_PAR_ENVOI = 20;
export const QUESTION_MAX = 4000;
export const REPONSE_MAX = 8000;
export const ENVOIS_PAR_MINUTE = 10;
export const ENVOIS_PAR_JOUR = 30;
export const AVANCE_MAX_MS = 5 * 60_000;
export const AGE_MAX_MS = 30 * 86_400_000;
export const IDS_PAR_APPAREIL = 2000;
export const APPAREILS_MAX = 200;
/** La marque d'une réponse du mode dégradé : une puce, comme celles d'un tour (jamais une action faite). */
export const PUCE_DEGRADE = { kind: "degrade", label: "Mode dégradé" } as const;
export const SANS_REPONSE = "(sans réponse)";
/**
 * En tête de chaque réponse rangée : le modèle relit le fil, et ne doit pas prendre une réponse de Mistral seul
 * (sans la maison, sans mémoire ni outils) pour une réponse ordinaire d'Igor. La puce reste.
 */
export const ENTETE_DEGRADE = "(Mode dégradé, sans la maison)";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const corps = z.object({
  v: z.literal(1),
  echanges: z.array(z.object({
    id: z.string().regex(UUID),
    a: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    question: z.string().min(1).max(QUESTION_MAX),
    reponse: z.string().max(REPONSE_MAX),
  }).strict()).min(1).max(ECHANGES_PAR_ENVOI),
}).strict();

/** Les identifiants déjà rangés, par appareil : bornés, et gardés sur disque quand un fichier est donné. */
export class IdsRanges {
  /** Par appareil, du moins récent au plus récent (l'ordre d'insertion de la Map). */
  private readonly parAppareil = new Map<string, string[]>();

  constructor(private readonly fichier?: string, private readonly parAppareilMax = IDS_PAR_APPAREIL, private readonly appareilsMax = APPAREILS_MAX) {
    if (!fichier || !existsSync(fichier)) return;
    try {
      const lu = JSON.parse(readFileSync(fichier, "utf8")) as unknown;
      if (!lu || typeof lu !== "object" || Array.isArray(lu)) return;
      for (const [appareil, ids] of Object.entries(lu as Record<string, unknown>)) {
        if (!Array.isArray(ids)) continue;
        this.parAppareil.set(appareil, ids.filter((x): x is string => typeof x === "string").slice(-this.parAppareilMax));
      }
    } catch {
      // Illisible : on repart de rien (au pire, un renvoi est rangé deux fois).
    }
  }

  connu(appareil: string, id: string): boolean {
    return this.parAppareil.get(appareil)?.includes(id.toLowerCase()) ?? false;
  }

  noter(appareil: string, id: string): void {
    const ids = this.parAppareil.get(appareil) ?? [];
    this.parAppareil.delete(appareil);
    ids.push(id.toLowerCase());
    if (ids.length > this.parAppareilMax) ids.splice(0, ids.length - this.parAppareilMax);
    this.parAppareil.set(appareil, ids);
    while (this.parAppareil.size > this.appareilsMax) this.parAppareil.delete(this.parAppareil.keys().next().value as string);
  }

  enregistrer(): void {
    if (!this.fichier) return;
    const tmp = `${this.fichier}.tmp`;
    writeFileSync(tmp, JSON.stringify(Object.fromEntries(this.parAppareil)), { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, this.fichier);
  }
}

export interface EchangesDegradesDeps {
  conversations: IConversationStore;
  ids: IdsRanges;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
  log: (line: string) => void;
  now?: () => number;
}

type Signed = Request & { device?: Device; role?: Role };

/** Monte la route sur la porte des applications (après la signature ; corps lu par app-router.ts). */
export function mountEchangesDegrades(router: Router, deps: EchangesDegradesDeps): void {
  const now = deps.now ?? Date.now;
  const quota = new PhraseQuota(now, ENVOIS_PAR_MINUTE, ENVOIS_PAR_JOUR);
  const verrous = new Map<string, Promise<void>>();

  router.post("/degrade/echanges", async (req: Signed, res: Response) => {
    const d = req.device!, role = req.role!;
    if (!roleRecoitCle(role) || !d.owner) {
      deps.log(`[app] ${d.id} (${role.name}): REFUSED les échanges du mode dégradé`);
      return void res.status(403).json({ error: "not allowed" });
    }
    const lu = corps.safeParse(deps.bodyOf(req));
    if (!lu.success) return void res.status(400).json({ error: "bad request" });
    const echanges = lu.data.echanges.map((e) => ({ ...e, question: cleanText(e.question, QUESTION_MAX, true), reponse: cleanText(e.reponse, REPONSE_MAX, true) }));
    if (echanges.some((e) => !e.question)) return void res.status(400).json({ error: "bad request" });
    if (!quota.take(d.id)) return void res.status(429).json({ error: "too many" });

    // Un envoi à la fois par appareil : le suivant attend que celui-ci ait noté ses identifiants.
    const avant = verrous.get(d.id) ?? Promise.resolve();
    let liberer!: () => void;
    const tour = new Promise<void>((r) => { liberer = r; });
    const chaine = avant.then(() => tour);
    verrous.set(d.id, chaine);
    await avant;
    try {
      await verser(req, res, d as Device & { owner: string }, role, echanges);
    } finally {
      liberer();
      if (verrous.get(d.id) === chaine) verrous.delete(d.id);
    }
  });

  const verser = async (_req: Signed, res: Response, d: Device & { owner: string }, role: Role, echanges: Array<{ id: string; a: number; question: string; reponse: string }>) => {
    const t = now();
    // C7 (conception « mémoire commune ») : la conversation commune du propriétaire de l'appareil.
    const fil = `mado-user:${d.owner}`;
    let ranges = 0, deja = 0, refuses = 0;
    try {
      for (const e of [...echanges].sort((x, y) => x.a - y.a)) {
        if (deps.ids.connu(d.id, e.id)) { deja++; continue; }
        if (e.a > t + AVANCE_MAX_MS || e.a < t - AGE_MAX_MS) { refuses++; continue; }
        const quand = new Date(e.a);
        await deps.conversations.storeMessage(fil, d.owner, "user", e.question, quand);
        const rep = await deps.conversations.storeMessage(fil, d.owner, "assistant", `${ENTETE_DEGRADE} ${e.reponse || SANS_REPONSE}`, quand);
        await deps.conversations.setMessageActions?.(rep, [{ ...PUCE_DEGRADE }]);
        deps.ids.noter(d.id, e.id);
        ranges++;
      }
    } catch (error) {
      deps.log(`[app] ${d.id} (${role.name}): échanges du mode dégradé non rangés (${error instanceof Error ? error.name : "?"})`);
      if (ranges) try { deps.ids.enregistrer(); } catch { /* le prochain envoi réessaie */ }
      return void res.status(500).json({ error: "erreur du serveur" });
    }
    if (ranges) {
      try {
        deps.ids.enregistrer();
      } catch {
        deps.log("[app] mémoire des échanges du mode dégradé non écrite");
      }
    }
    // Des nombres et le rôle seulement : jamais un texte.
    deps.log(`[app] ${d.id}: ${ranges} échanges du mode dégradé rangés (${role.name})${deja ? `, ${deja} déjà là` : ""}${refuses ? `, ${refuses} refusé(s) pour leur heure` : ""}`);
    res.json({ ok: true, ranges, deja, refuses });
  };
}
