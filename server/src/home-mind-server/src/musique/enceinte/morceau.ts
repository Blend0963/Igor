/**
 * Un morceau que Music Assistant sert à l'enceinte, gardé en mémoire le temps de le jouer : la voiture perd le réseau
 * et reprend à l'octet près, ce que le flux de Music Assistant ne permet pas. Une radio n'a pas de fin : ce qui est
 * loin derrière l'autoradio est oublié, et la lecture chez le serveur attend quand la réserve est pleine.
 */
import { get, type ClientRequest, type IncomingMessage } from "node:http";
import type { Ensemble } from "./ensemble.js";

/** D'avance sur l'autoradio, au plus. */
export const RESERVE_OCTETS = 48 * 1024 * 1024;
/** De même en groupe, en MP3 à 192 kbit/s : une minute et demie. */
const RESERVE_GROUPE = 2 * 1024 * 1024;
/** Gardé derrière lui, pour une reprise. */
const DERRIERE_OCTETS = 4 * 1024 * 1024;
/** Pour commencer à répondre ; ensuite, une radio peut rester calme. */
const REPONSE_MS = 20_000;

export class Morceau {
  type = "application/octet-stream";
  private blocs: Buffer[] = [];
  /** L'octet du premier bloc gardé. */
  private base = 0;
  total = 0;
  fini = false;
  echec = false;
  private lu = 0;
  private reponse?: IncomingMessage;
  private readonly demande: ClientRequest;
  private attentes = new Set<() => void>();

  /** [ensemble] : le son arrive brut et ressort en MP3, tenu à l'heure du groupe. */
  constructor(readonly id: string, hote: string, port: number, chemin: string, readonly auto: boolean, private readonly entete: (texte: string) => void, private reserve = RESERVE_OCTETS, readonly ensemble?: { avec: Ensemble; recu: () => void }) {
    this.demande = get({ host: hote, port, path: chemin, headers: { "user-agent": "Igor", accept: "*/*" } }, (r) => {
      clearTimeout(muet);
      this.reponse = r;
      const brut = [`HTTP/1.0 ${r.statusCode} ${r.statusMessage ?? ""}`];
      for (let i = 0; i + 1 < r.rawHeaders.length; i += 2) brut.push(`${r.rawHeaders[i]}: ${r.rawHeaders[i + 1]}`);
      this.entete(`${brut.join("\r\n").slice(0, 8000)}\r\n\r\n`);
      // Une redirection : la bibliothèque du serveur redonne aussitôt un ordre avec la bonne adresse.
      if (r.statusCode !== 200 && r.statusCode !== 206) { r.resume(); return this.termine(true); }
      const t = String(r.headers["content-type"] ?? "");
      if (ensemble) {
        if (!ensemble.avec.ouvre(t)) { r.resume(); return this.termine(true); }
        this.type = "audio/mpeg";
        this.reserve = Math.min(this.reserve, RESERVE_GROUPE);
        ensemble.avec.libre = () => this.regle();
        r.on("data", (d: Buffer) => { ensemble.avec.recoit(d); this.regle(); ensemble.recu(); });
        r.on("end", () => { this.recoit(ensemble.avec.ferme()); this.termine(!r.complete); });
        r.on("error", () => this.termine(true));
        return;
      }
      if (/^audio\/[a-z0-9.+-]{1,40}/i.test(t)) this.type = /^audio\/[a-z0-9.+-]{1,40}/i.exec(t)![0];
      r.on("data", (d: Buffer) => this.recoit(d));
      r.on("end", () => this.termine(!r.complete));
      r.on("error", () => this.termine(true));
    });
    const muet = setTimeout(() => this.demande.destroy(new Error("muet")), REPONSE_MS);
    muet.unref();
    this.demande.on("error", () => { clearTimeout(muet); this.termine(true); });
    this.demande.on("close", () => clearTimeout(muet));
  }

  /** Ce qui est gardé depuis [octet] ; undefined : oublié ou jamais atteint par ce morceau. */
  depuis(octet: number): Buffer | undefined {
    if (octet < this.base || octet > this.total) return undefined;
    let debut = this.base;
    for (const b of this.blocs) {
      if (octet < debut + b.length) return b.subarray(octet - debut);
      debut += b.length;
    }
    return Buffer.alloc(0);
  }

  /** L'autoradio a tout reçu jusqu'à [octet]. */
  avance(octet: number): void {
    this.lu = Math.max(this.lu, octet);
    this.regle();
    // Un morceau ordinaire reste entier (l'autoradio peut le relire du début) ; seul un très long flux est rogné.
    while (this.total - this.base > this.reserve && this.blocs.length > 1 && this.base + this.blocs[0].length < this.lu - DERRIERE_OCTETS) this.base += this.blocs.shift()!.length;
  }

  /** Attend du nouveau (des octets, ou la fin) ; [signal] rend la main aussi. */
  attend(signal: AbortSignal): Promise<void> {
    return new Promise((r) => {
      const fait = () => { this.attentes.delete(fait); signal.removeEventListener("abort", fait); r(); };
      if (this.fini || signal.aborted) return r();
      this.attentes.add(fait);
      signal.addEventListener("abort", fait);
    });
  }

  /** Du MP3 préparé ici. */
  ajoute(d: Buffer): void { this.recoit(d); }

  libere(): void {
    this.demande.destroy();
    this.termine(true);
    this.blocs = [];
    this.base = this.total;
  }

  private recoit(d: Buffer): void {
    if (this.fini) return;
    this.blocs.push(d);
    this.total += d.length;
    this.regle();
    this.reveille();
  }

  /** La source attend quand la réserve est pleine, et reprend dès qu'il y a de la place. */
  private regle(): void {
    if (!this.reponse || this.fini) return;
    const plein = this.total - this.lu >= this.reserve || this.ensemble?.avec.plein === true;
    if (plein) this.reponse.pause();
    else if (this.reponse.isPaused()) this.reponse.resume();
  }

  private termine(echec: boolean): void {
    if (this.fini) return;
    this.fini = true;
    this.echec = echec;
    this.ensemble?.avec.ferme(true);
    this.reveille();
  }

  private reveille(): void {
    for (const f of [...this.attentes]) f();
  }
}
