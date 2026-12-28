/**
 * La voix du PC (contrat « fichiers, maison, voix » du PC d'Igor) : la transcription d'un enregistrement, et rien
 * d'autre. La question part ensuite par le « parler » existant. Sur la porte des appareils, derrière le refus de
 * `appBureauRoutes` (rôle `bureau` exigé, 403 sinon) :
 *
 *   POST /bureau/voix   corps binaire, `content-type: audio/wav` (PCM 16 bits, mono, 16 kHz), 2 Mo au plus
 *                       → { texte } (500 caractères au plus, nettoyé ; vide si rien n'a été compris)
 *
 * Les règles :
 *  - la taille est bornée avant la lecture du corps (`VOIX_MAX_OCTETS`, posée par `app-router.ts` : 413 au-delà) ;
 *  - seul un rôle qui parle à Igor (`talk`) et dont quelqu'un répond transcrit (403 sinon), comme `/igor/stt` ;
 *  - sans service de transcription réglé : 503 ; en panne : 503, sans détail ;
 *  - le type est `audio/wav` et rien d'autre, et l'en-tête est validé (`wavValide`) avant tout envoi (400 sinon) ;
 *  - 20 par minute et par PC (429) ; seul un enregistrement valable compte ;
 *  - rien n'est gardé : ni fichier, ni mémoire ; le journal dit le geste et la taille, jamais le texte.
 */
import type { Request, Response, Router } from "express";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import { cleanText } from "./device-messages.js";
import type { Bureau } from "./app-bureau.js";

/** 2 Mo : environ 60 s en PCM 16 bits mono 16 kHz. */
export const VOIX_MAX_OCTETS = 2 * 1024 * 1024;
export const VOIX_PAR_MINUTE = 20;
/** Un vrai plafond à l'heure (deux par minute en moyenne) : la transcription peut être payante, une clé peut être volée. */
export const VOIX_PAR_HEURE = 120;
export const VOIX_TEXTE_MAX = 500;
/** Au-delà, la transcription est tenue pour en panne (le service a déjà ses propres délais). */
export const VOIX_DELAI_MS = 45_000;
const PANNE = { error: "unavailable" };

/**
 * Vrai pour un WAV PCM 16 bits mono 16 kHz dont l'en-tête dit vrai : « RIFF », « WAVE », un morceau « fmt »
 * (format 1, 1 canal, 16 000 Hz, 16 bits, 32 000 octets par seconde, blocs de 2), puis un morceau « data » non
 * vide, pair, et tout entier dans le corps reçu.
 */
export function wavValide(b: Buffer): boolean {
  if (b.length < 46 || b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WAVE") return false;
  let fmt = false;
  let offset = 12;
  for (let n = 0; n < 16 && offset + 8 <= b.length; n++) {
    const id = b.toString("latin1", offset, offset + 4);
    const taille = b.readUInt32LE(offset + 4);
    const debut = offset + 8;
    if (id === "fmt ") {
      if (fmt || taille < 16 || debut + 16 > b.length) return false;
      if (b.readUInt16LE(debut) !== 1 || b.readUInt16LE(debut + 2) !== 1 || b.readUInt32LE(debut + 4) !== 16_000) return false;
      if (b.readUInt32LE(debut + 8) !== 32_000 || b.readUInt16LE(debut + 12) !== 2 || b.readUInt16LE(debut + 14) !== 16) return false;
      fmt = true;
    } else if (id === "data") {
      return fmt && taille > 0 && taille % 2 === 0 && debut + taille <= b.length;
    }
    offset = debut + taille + (taille % 2);
  }
  return false;
}

export interface AppBureauVoixOptions {
  bureau?: Bureau;
  /** Les mots d'un enregistrement (la transcription du site, celle de `/igor/stt`) ; absente : 503. */
  transcribe?: (audio: Buffer, mime: string) => Promise<string>;
  /** Le corps, en octets, déjà lu dans la limite posée par `app-router.ts`. */
  bytesOf: (req: Request) => Buffer;
  log: (line: string) => void;
  delaiMs?: number;
}

/** À brancher après `appBureauRoutes` : c'est lui qui refuse (403) tout rôle sans `bureau`. */
export function appBureauVoixRoutes(router: Router, options: AppBureauVoixOptions): void {
  const bureau = options.bureau;
  if (!bureau) return;
  router.post("/bureau/voix", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const { device, role } = req as Request & { device: Device; role: Role };
    if (!role.talk || !device.owner) {
      options.log(`[app] ${device.id} (${role.name}): REFUSÉ, voix (rôle sans « talk », ou appareil dont personne ne répond)`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    if (!options.transcribe) { res.status(503).json(PANNE); return; }
    const mime = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    const audio = options.bytesOf(req);
    if (mime !== "audio/wav" || audio.length > VOIX_MAX_OCTETS || !wavValide(audio)) {
      // La raison, au journal et dans la réponse : le type annoncé ou la forme du son (jamais son contenu).
      const raison = mime !== "audio/wav" ? "type" : "format";
      options.log(`[app] ${device.id} (${role.name}): voix REFUSÉE (${raison}), ${audio.length} octets`);
      res.status(400).json({ error: "bad request", raison });
      return;
    }
    if (!bureau.permis("voix", device.id, VOIX_PAR_MINUTE, VOIX_PAR_HEURE)) { res.status(429).json({ error: "too many requests" }); return; }
    let minuterie: ReturnType<typeof setTimeout> | undefined;
    try {
      const tard = new Promise<never>((_, rejette) => { minuterie = setTimeout(() => rejette(new Error("délai")), options.delaiMs ?? VOIX_DELAI_MS); });
      const brut = await Promise.race([options.transcribe(audio, "audio/wav"), tard]);
      const texte = typeof brut === "string" ? Array.from(cleanText(brut.slice(0, 8 * VOIX_TEXTE_MAX), VOIX_TEXTE_MAX + 1, false).replace(/\s+/g, " ")).slice(0, VOIX_TEXTE_MAX).join("").trim() : "";
      options.log(`[app] ${device.id} (${role.name}): voix, ${audio.length} octets transcrits`);
      res.json({ texte });
    } catch {
      options.log(`[app] ${device.id} (${role.name}): voix, transcription indisponible`);
      res.status(503).json(PANNE);
    } finally {
      if (minuterie) clearTimeout(minuterie);
    }
  });
}
