/**
 * La migration vers la mémoire commune (conception `architecture/2026-12-21-memoire-commune.md` de l'atelier, § 4).
 *
 * Une fois au démarrage, marquée dans `memory-merges.json` (clé `memoire-commune:<propriétaire>`) :
 *  1. les faits isolés du téléphone et de l'autoradio (`<propriétaire>@mado-thread.app-<id>`, si `memoire_fil` a un
 *     jour été `isolated`) sont COPIÉS dans le seau du propriétaire, doublons écartés par contenu normalisé ;
 *  2. les derniers échanges de leurs fils (24 h au plus, 12 messages au plus en tout) sont COPIÉS dans
 *     `mado-user:<propriétaire>`, à leur heure, dans l'ordre des heures, pour que la première réponse ne reparte pas
 *     de zéro. Ils s'ajoutent à la suite de la conversation (elle garde l'ordre d'arrivée).
 *
 * Rien n'est effacé : les sources restent en archive. Rien de l'oreille (voix non reconnue à l'époque : télé, invités) :
 * l'appelant ne donne que les appareils `phone: "tout"` et `vehicle` du propriétaire. Sans marqueur (fichier perdu),
 * une deuxième passe ne double rien : un fait déjà présent et un message de même rôle, texte et heure sont écartés.
 */
import { promises as fs } from "node:fs";
import type { IMemoryStore } from "./interface.js";
import type { IConversationStore } from "./types.js";
import { normalizeFactContent } from "./fact-resolution.js";
import { MERGE_READ_LIMIT } from "./shared-memory.js";
import { threadFactBucket } from "./memory-scope.js";

export const COPIE_MESSAGES_MAX = 12;
export const COPIE_AGE_MAX_MS = 24 * 3_600_000;

export interface AppareilCommun {
  id: string;
  porte: "telephone" | "autoradio";
}

export type ResultatMigration = { faits: number; messages: number } | { skipped: true };

async function lireMarqueur(chemin: string): Promise<Record<string, unknown>> {
  try {
    const lu: unknown = JSON.parse(await fs.readFile(chemin, "utf-8"));
    return lu && typeof lu === "object" && !Array.isArray(lu) ? (lu as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function migrerMemoireCommune(a: {
  proprietaire: string;
  appareils: AppareilCommun[];
  memory: IMemoryStore;
  conversations: IConversationStore;
  marqueur?: string;
  maintenant?: number;
}): Promise<ResultatMigration> {
  const cle = `memoire-commune:${a.proprietaire}`;
  const marque = a.marqueur ? await lireMarqueur(a.marqueur) : {};
  if (Object.prototype.hasOwnProperty.call(marque, cle)) return { skipped: true };
  const maintenant = a.maintenant ?? Date.now();

  // 1. Les faits.
  const presents = new Set((await a.memory.getFacts(a.proprietaire, MERGE_READ_LIMIT)).map((f) => normalizeFactContent(f.content)));
  const aCopier: Array<{ content: string; category: import("./types.js").FactCategory; confidence: number }> = [];
  for (const ap of a.appareils) {
    for (const f of await a.memory.getFacts(threadFactBucket(a.proprietaire, `mado-thread:app-${ap.id}`), MERGE_READ_LIMIT)) {
      const k = normalizeFactContent(f.content);
      if (!k || presents.has(k)) continue;
      presents.add(k);
      aCopier.push({ content: f.content, category: f.category, confidence: f.confidence });
    }
  }
  const faits = aCopier.length ? (await a.memory.addFacts(a.proprietaire, aCopier)).length : 0;

  // 2. Les derniers échanges.
  const commune = `mado-user:${a.proprietaire}`;
  const candidats = [];
  for (const ap of a.appareils) {
    for (const m of await a.conversations.getConversationHistory(`mado-thread:app-${ap.id}`, COPIE_MESSAGES_MAX, a.proprietaire)) {
      if (m.createdAt.getTime() >= maintenant - COPIE_AGE_MAX_MS && m.createdAt.getTime() <= maintenant) candidats.push(m);
    }
  }
  const choisis = candidats.sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime()).slice(-COPIE_MESSAGES_MAX);
  const deja = new Set(
    (await a.conversations.getConversationHistory(commune, 1000, a.proprietaire)).map((m) => `${m.role}|${m.createdAt.getTime()}|${m.content}`)
  );
  let messages = 0;
  for (const m of choisis) {
    const k = `${m.role}|${m.createdAt.getTime()}|${m.content}`;
    if (deja.has(k)) continue;
    deja.add(k);
    await a.conversations.storeMessage(commune, a.proprietaire, m.role, m.content, m.createdAt);
    messages++;
  }

  if (a.marqueur) {
    const relu = await lireMarqueur(a.marqueur);
    relu[cle] = { a: new Date(maintenant).toISOString(), faits, messages };
    await fs.writeFile(a.marqueur, JSON.stringify(relu, null, 2), { mode: 0o600 });
  }
  // Des nombres seulement : jamais un texte.
  console.log(`[memoire-commune] migration : ${faits} fait(s) et ${messages} message(s) copiés ; les sources restent`);
  return { faits, messages };
}
