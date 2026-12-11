/**
 * La dictée en direct (demande 13, conception du 11 décembre 2026 dans l'atelier) : l'appareil enregistre en PCM
 * 16 kHz et nous pousse des morceaux d'environ 400 ms ; nous les relayons à la transcription en temps réel de
 * Mistral (Voxtral Realtime, WebSocket) et rendons, à chaque morceau, le texte entendu jusqu'ici. La clé ne quitte
 * jamais le serveur ; rien n'est gardé (ni audio, ni texte) ; le journal ne dit que des durées et des longueurs.
 *
 * Protocole lu dans les SDK officiels de Mistral (`mistralai` 3.11, `@mistralai/mistralai` 4.1), sans essai contre le
 * vrai serveur : `wss://…/v1/audio/transcriptions/realtime?model=…`, `Authorization: Bearer` ; le client envoie
 * `session.update`, `input_audio.append {audio: base64}`, `input_audio.flush`, `input_audio.end` ; le serveur répond
 * `session.created`, `transcription.text.delta {text}`, `transcription.segment {text}`, `transcription.done {text,
 * usage}`, `error {error}`.
 *
 * Une session par appareil (une nouvelle ferme l'ancienne) ; fermée après 10 s sans morceau ou 3 min au total ;
 * 20 sessions par heure et par appareil.
 */
import { randomUUID } from "node:crypto";
import { WebSocket } from "undici";

export type CodeDirect = "introuvable" | "ordre" | "invalide" | "trop" | "limite" | "indisponible";

export class ErreurDirecte extends Error {
  constructor(readonly code: CodeDirect) { super(code); }
}

export interface RappelsPrise {
  message(texte: string): void;
  fermee(): void;
}

export interface PriseTempsReel {
  /** Faux quand la prise n'est plus ouverte : le message n'est pas parti. */
  envoie(message: string): boolean;
  ferme(): void;
}

/** Ouvre la connexion au service en temps réel (WebSocket ; un faux dans les essais). */
export type OuvrePrise = (url: string, entetes: Record<string, string>, rappels: RappelsPrise) => PriseTempsReel;

export interface OptionsDirectes {
  cle: string;
  modele: string;
  /** L'adresse de l'API (`https://api.mistral.ai/v1`) : devient `wss://…/audio/transcriptions/realtime`. */
  base: string;
  ouvre?: OuvrePrise;
  now?: () => number;
  log?: (ligne: string) => void;
  /** La dépense d'une session finie (page « Coûts »). */
  depense?: (d: { modele: string; secondes?: number }) => void;
  delaiOuvertureMs?: number;
  delaiFinMs?: number;
  /** Faux dans les essais : pas de minuterie de fond. */
  balayage?: boolean;
}

/** 16 kHz, 16 bits, mono. */
const OCTETS_PAR_SECONDE = 32_000;
export const MORCEAU_MAX = 65_536;
export const AUDIO_MAX_S = 180;
export const SILENCE_MAX_MS = 10_000;
export const DUREE_MAX_MS = AUDIO_MAX_S * 1000 + 10_000;
export const SESSIONS_PAR_HEURE = 20;

interface Session {
  id: string;
  appareil: string;
  prise: PriseTempsReel;
  attendu: number;
  octets: number;
  debut: number;
  dernier: number;
  deltas: string;
  segments: string;
  fini?: { texte: string; secondes?: number };
  enErreur: boolean;
  ferme: boolean;
  quandFini?: () => void;
  quandCree?: (ok: boolean) => void;
  cree: boolean;
  /** La taille du dernier morceau accepté (pour reconnaître un morceau rejoué). */
  derniereTaille: number;
  /** La fin en cours : une seule par session, rendue à tous les appels. */
  enFin?: Promise<{ texte: string }>;
  depensee: boolean;
}

export class DicteesDirectes {
  private sessions = new Map<string, Session>();
  private ouvertures = new Map<string, number[]>();
  private readonly ouvrePrise: OuvrePrise;
  private readonly now: () => number;
  private readonly log: (l: string) => void;
  private readonly url: string;

  constructor(private readonly o: OptionsDirectes) {
    this.ouvrePrise = o.ouvre ?? ouvreWebSocket;
    this.now = o.now ?? Date.now;
    this.log = o.log ?? ((l) => console.log(l));
    const base = o.base.replace(/\/+$/, "").replace(/^https:/, "wss:").replace(/^http:/, "ws:");
    this.url = `${base}/audio/transcriptions/realtime?model=${encodeURIComponent(o.modele)}`;
    if (o.balayage ?? true) setInterval(() => this.balaye(), 2_000).unref();
  }

  async ouvre(appareil: string): Promise<{ id: string }> {
    this.balaye();
    const t = this.now();
    const recentes = (this.ouvertures.get(appareil) ?? []).filter((x) => t - x < 3_600_000);
    if (recentes.length >= SESSIONS_PAR_HEURE) throw new ErreurDirecte("limite");
    recentes.push(t);
    this.ouvertures.set(appareil, recentes);
    for (const s of this.sessions.values()) if (s.appareil === appareil) this.clot(s);

    const id = randomUUID();
    let s!: Session;
    const cree = new Promise<boolean>((resolve) => {
      let prise: PriseTempsReel;
      try {
        prise = this.ouvrePrise(this.url, { Authorization: `Bearer ${this.o.cle}` }, {
          message: (texte) => this.recoit(s, texte),
          fermee: () => { s.ferme = true; s.quandCree?.(false); s.quandFini?.(); },
        });
      } catch {
        resolve(false);
        return;
      }
      s = { id, appareil, prise, attendu: 0, octets: 0, debut: t, dernier: t, deltas: "", segments: "", enErreur: false, ferme: false, cree: false, quandCree: resolve, derniereTaille: 0, depensee: false };
    });
    if (!s) throw new ErreurDirecte("indisponible");
    this.sessions.set(id, s);
    const ok = await Promise.race([cree, attendre(this.o.delaiOuvertureMs ?? 5_000).then(() => false)]);
    s.quandCree = undefined;
    if (!ok || s.enErreur) {
      this.clot(s);
      this.log("[stt direct] ouverture refusée ou sans réponse");
      throw new ErreurDirecte("indisponible");
    }
    s.prise.envoie(JSON.stringify({ type: "session.update", session: { audio_format: { encoding: "pcm_s16le", sample_rate: 16_000 }, language: "fr" } }));
    return { id };
  }

  async morceau(appareil: string, id: string, n: number, pcm: Buffer): Promise<{ texte: string; sur: string }> {
    const s = this.session(appareil, id);
    if (s.enErreur || s.ferme) { this.clot(s); throw new ErreurDirecte("indisponible"); }
    if (s.enFin) throw new ErreurDirecte("ordre");
    // Un morceau rejoué (sa réponse s'est perdue en route) : accepté sans être renvoyé.
    if (n === s.attendu - 1 && pcm.length === s.derniereTaille) return { texte: s.deltas.trim(), sur: s.segments.trim() };
    if (n !== s.attendu) throw new ErreurDirecte("ordre");
    if (pcm.length === 0 || pcm.length % 2 !== 0 || pcm.length > MORCEAU_MAX) throw new ErreurDirecte("invalide");
    // Au-delà de 3 min : ce morceau est refusé, la session reste pour que la fin rende le texte déjà entendu.
    if (s.octets + pcm.length > AUDIO_MAX_S * OCTETS_PAR_SECONDE) throw new ErreurDirecte("trop");
    if (!s.prise.envoie(JSON.stringify({ type: "input_audio.append", audio: pcm.toString("base64") }))) {
      this.clot(s);
      throw new ErreurDirecte("indisponible");
    }
    s.derniereTaille = pcm.length;
    s.attendu++;
    s.octets += pcm.length;
    s.dernier = this.now();
    return { texte: s.deltas.trim(), sur: s.segments.trim() };
  }

  async fin(appareil: string, id: string): Promise<{ texte: string }> {
    const s = this.session(appareil, id);
    // Une seule fin par session : un second appel (l'application qui relance après une coupure) attend la même.
    s.enFin ??= this.termine(s);
    return s.enFin;
  }

  private async termine(s: Session): Promise<{ texte: string }> {
    const debut = Date.now();
    if (!s.enErreur && !s.ferme && !s.fini) {
      const fini = new Promise<void>((resolve) => { s.quandFini = resolve; });
      s.prise.envoie(JSON.stringify({ type: "input_audio.flush" }));
      s.prise.envoie(JSON.stringify({ type: "input_audio.end" }));
      await Promise.race([fini, attendre(this.o.delaiFinMs ?? 8_000)]);
    }
    const enErreur = s.enErreur && !s.fini;
    const texte = (s.fini?.texte ?? s.deltas).trim();
    this.clot(s);
    if (enErreur && !texte) throw new ErreurDirecte("indisponible");
    this.log(`[stt direct] ${(s.octets / OCTETS_PAR_SECONDE).toFixed(1)} s d'audio → ${texte.length} caractères, fin en ${((Date.now() - debut) / 1000).toFixed(1)} s`);
    return { texte };
  }

  annule(appareil: string, id: string): void {
    const s = this.sessions.get(id);
    if (s && s.appareil === appareil) this.clot(s);
  }

  /** Ferme les sessions muettes depuis 10 s ou ouvertes depuis plus de 3 min ; jamais une fin en cours (son délai la borne). */
  balaye(): void {
    const t = this.now();
    for (const s of this.sessions.values()) {
      if (s.enFin) continue;
      if (t - s.dernier > SILENCE_MAX_MS || t - s.debut > DUREE_MAX_MS) this.clot(s);
    }
  }

  private session(appareil: string, id: string): Session {
    this.balaye();
    const s = this.sessions.get(id);
    if (!s || s.appareil !== appareil) throw new ErreurDirecte("introuvable");
    return s;
  }

  private recoit(s: Session | undefined, texte: string): void {
    if (!s) return;
    let e: { type?: unknown; text?: unknown; usage?: { prompt_audio_seconds?: unknown } };
    try { e = JSON.parse(texte); } catch { return; }
    if (!e || typeof e !== "object") return;
    switch (e.type) {
      case "session.created":
        s.cree = true;
        s.quandCree?.(true);
        break;
      case "transcription.text.delta":
        if (typeof e.text === "string") s.deltas = (s.deltas + e.text).slice(-20_000);
        break;
      case "transcription.segment":
        if (typeof e.text === "string") s.segments = (s.segments + (s.segments && !/^\s/.test(e.text) ? " " : "") + e.text).slice(-20_000);
        break;
      case "transcription.done": {
        const sec = e.usage?.prompt_audio_seconds;
        s.fini = { texte: typeof e.text === "string" ? e.text : s.deltas, ...(typeof sec === "number" && Number.isFinite(sec) ? { secondes: sec } : {}) };
        s.quandFini?.();
        break;
      }
      case "error":
        // Le message d'erreur du service n'est pas journalisé : il pourrait reprendre le texte dicté.
        s.enErreur = true;
        this.log("[stt direct] erreur du service en temps réel");
        s.quandCree?.(false);
        s.quandFini?.();
        break;
    }
  }

  private clot(s: Session): void {
    this.sessions.delete(s.id);
    // L'audio envoyé est facturé, que la session finisse, soit annulée ou balayée : noté une fois.
    if (!s.depensee && s.octets > 0) {
      s.depensee = true;
      const secondes = s.fini?.secondes ?? s.octets / OCTETS_PAR_SECONDE;
      this.o.depense?.({ modele: this.o.modele, ...(secondes > 0 ? { secondes } : {}) });
    }
    s.quandCree?.(false);
    s.quandFini?.();
    try { s.prise.ferme(); } catch { /* déjà fermée */ }
  }
}

function attendre(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms).unref?.());
}

/** La vraie prise : le WebSocket d'undici, qui accepte l'en-tête d'autorisation (pas celui du navigateur). */
const ouvreWebSocket: OuvrePrise = (url, entetes, rappels) => {
  const ws = new WebSocket(url, { headers: entetes });
  // Une trame binaire arrive en ArrayBuffer (par défaut un Blob, que Buffer.from refuse).
  ws.binaryType = "arraybuffer";
  // Une exception dans un écouteur partirait en uncaughtException et ferait tomber le cœur : tout est rattrapé.
  ws.addEventListener("message", (ev: { data: unknown }) => {
    try {
      const d = ev.data;
      if (typeof d === "string") rappels.message(d);
      else if (d instanceof ArrayBuffer) rappels.message(Buffer.from(d).toString("utf8"));
    } catch { /* trame ignorée */ }
  });
  ws.addEventListener("close", () => { try { rappels.fermee(); } catch { /* rien */ } });
  ws.addEventListener("error", () => { try { rappels.fermee(); } catch { /* rien */ } });
  return {
    envoie: (m) => {
      if (ws.readyState !== 1) return false;
      try { ws.send(m); return true; } catch { return false; }
    },
    ferme: () => { try { ws.close(1000); } catch { /* déjà fermée */ } },
  };
};
