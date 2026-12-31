/**
 * Le côté « lecteur » du protocole Slimproto (celui de Squeezelite), que Music Assistant sait déjà piloter
 * (conception du 29 décembre 2026, § 2). Le cœur se présente comme un Squeezelite et ne lit rien lui-même : il
 * traduit les ordres pour l'autoradio et rend compte de ce que l'autoradio dit jouer.
 *
 *   lecteur → serveur   nom (4) | longueur u32 | données      HELO, STAT, RESP, SETD, BYE!
 *   serveur → lecteur   longueur u16 (nom compris) | nom (4) | données      strm, audg, setd, cont, codc…
 *
 * Essayé contre la vraie bibliothèque serveur de Music Assistant (aioslimproto 3.7.2), hors du dépôt.
 */
import { connect, type Socket } from "node:net";

export const PORT_SLIM = 3483;
const TRAME_MAX = 65_535 + 2;
/** Music Assistant parle au moins toutes les cinq secondes : au-delà, la ligne est morte. */
const SILENCE_MS = 45_000;
const ADIEU_MS = 2_000;

export type OrdreSlim =
  /** Un morceau à prendre chez le serveur ; [auto] : il part seul dès qu'il est prêt. */
  | { t: "morceau"; port: number; requete: string; auto: boolean; brut: boolean }
  /** [a] : l'heure de départ, sur l'horloge annoncée à Music Assistant (« Écouter ensemble »). */
  | { t: "pause" } | { t: "lecture"; a?: number } | { t: "stop" } | { t: "vide" }
  | { t: "volume"; v: number };

export type Etat = "STMc" | "STMd" | "STMf" | "STMl" | "STMn" | "STMp" | "STMr" | "STMs" | "STMt" | "STMu";

export interface Mesure { octets: number; ms: number }

/**
 * Le curseur de Music Assistant (0 à 1) d'après le gain reçu, qui couvre 50 décibels. Rendu tel quel à l'autoradio : son bouton
 * fait le reste, et les 20 % d'origine d'une enceinte neuve resteraient sinon inaudibles en voiture.
 */
export const volumeDe = (gain: number): number => (gain <= 0 ? 0 : Math.min(1, Math.max(0, Math.round(100 + 40 * Math.log10(gain)) / 100)));

/** Les ordres d'une trame du serveur ; undefined : rien pour l'autoradio. */
export function lireOrdre(nom: string, d: Buffer): OrdreSlim | { t: "battement"; horodatage: number } | { t: "nom" } | { t: "ecran" } | undefined {
  if (nom === "audg") return d.length >= 14 ? { t: "volume", v: volumeDe(d.readUInt32BE(10) / 65_536) } : undefined;
  if (nom === "setd") return d.length !== 1 ? undefined : d[0] === 0 ? { t: "nom" } : d[0] === 0xfe ? { t: "ecran" } : undefined;
  if (nom !== "strm" || d.length < 24) return undefined;
  switch (String.fromCharCode(d[0])) {
    case "t": return { t: "battement", horodatage: d.readUInt32BE(14) };
    // Une pause d'une durée donnée est l'ancienne façon de caler un groupe : ici, le départ a son heure.
    case "p": return d.readUInt32BE(14) ? undefined : { t: "pause" };
    case "u": return d.readUInt32BE(14) ? { t: "lecture", a: d.readUInt32BE(14) } : { t: "lecture" };
    case "q": return { t: "stop" };
    case "f": return { t: "vide" };
    case "s": return { t: "morceau", port: d.readUInt16BE(18), requete: d.subarray(24).toString("latin1"), auto: d[1] === 0x31 || d[1] === 0x33, brut: d[2] === 0x70 };
    default: return undefined;
  }
}

/** Le chemin demandé (`GET /flow/… HTTP/1.0`) ; undefined si ce n'est pas un simple GET. */
export function cheminDe(requete: string): string | undefined {
  const m = /^GET (\/[\x21-\x7e]{0,2000}) HTTP\/1\.[01]\r\n/.exec(requete);
  return m?.[1];
}

export function trame(nom: string, d: Buffer): Buffer {
  const t = Buffer.alloc(8);
  t.write(nom, 0, 4, "latin1");
  t.writeUInt32BE(d.length, 4);
  return Buffer.concat([t, d]);
}

export function helo(mac: Buffer, nom: string): Buffer {
  const d = Buffer.alloc(36);
  // Une Squeezebox 2, qui ne lit que le MP3 : Music Assistant donne alors du MP3 d'office, bien plus léger que le FLAC
  // qu'il sert à un Squeezelite. En voiture, tout passe par le réseau mobile.
  d[0] = 4;
  mac.copy(d, 2, 0, 6);
  d.write("FR", 34, 2, "latin1");
  return trame("HELO", Buffer.concat([d, Buffer.from(`Model=squeezebox2,AccuratePlayPoints=0,ModelName=${nom.normalize("NFD").replace(/[^A-Za-z0-9 ]/g, "")},MaxSampleRate=48000,mp3`, "latin1")]));
}

export function stat(etat: Etat, m: Mesure, jiffies: number, horodatage = 0): Buffer {
  const d = Buffer.alloc(53);
  const ms = Math.max(0, Math.round(m.ms));
  d.write(etat, 0, 4, "latin1");
  d.writeUInt32BE(1 << 20, 7);                                   // la réserve annoncée
  d.writeUInt32BE(Math.floor(m.octets / 2 ** 32), 15);
  d.writeUInt32BE(m.octets % 2 ** 32, 19);
  d.writeUInt32BE(jiffies >>> 0, 25);
  d.writeUInt32BE(1 << 20, 29);
  d.writeUInt32BE(Math.floor(ms / 1000), 37);
  d.writeUInt32BE(ms % 2 ** 32, 43);
  d.writeUInt32BE(horodatage >>> 0, 47);
  return trame("STAT", d);
}

export interface LiaisonSlim {
  ordre: (o: OrdreSlim) => void;
  mesure: () => Mesure;
  /** La ligne est tombée ou n'a pas pu s'ouvrir (une seule fois). */
  tombe: (raison: string) => void;
}

export class Slim {
  private readonly prise: Socket;
  private tampon = Buffer.alloc(0);
  private finie = false;
  private readonly depart = Date.now();

  constructor(readonly hote: string, port: number, mac: Buffer, private readonly nom: string, private readonly l: LiaisonSlim) {
    this.prise = connect({ host: hote, port });
    this.prise.setNoDelay(true);
    this.prise.setTimeout(SILENCE_MS, () => this.ferme("silence"));
    this.prise.on("connect", () => this.prise.write(helo(mac, nom)));
    this.prise.on("data", (d) => this.recoit(d));
    this.prise.on("error", (e) => this.ferme((e as NodeJS.ErrnoException).code ?? "erreur"));
    this.prise.on("close", () => this.ferme("fermée"));
  }

  /** L'heure d'ici d'un instant de l'horloge annoncée. */
  heure(a: number): number { return this.depart + a; }

  dit(etat: Etat, horodatage = 0): void {
    if (!this.finie) this.prise.write(stat(etat, this.l.mesure(), Date.now() - this.depart, horodatage));
  }

  /** L'en-tête de la réponse du serveur au morceau : il répond par « codc » puis « cont », sans objet ici. */
  entete(texte: string): void {
    if (!this.finie) this.prise.write(trame("RESP", Buffer.from(texte, "latin1")));
  }

  quitte(): void {
    if (this.finie) return;
    this.finie = true;
    this.tampon = Buffer.alloc(0);
    this.prise.end(trame("BYE!", Buffer.from([0])));
    // Un serveur qui ne raccroche pas de son côté ne garde pas la ligne.
    setTimeout(() => this.prise.destroy(), ADIEU_MS).unref();
  }

  private ferme(raison: string): void {
    if (this.finie) return;
    this.finie = true;
    this.prise.destroy();
    this.l.tombe(raison);
  }

  private recoit(d: Buffer): void {
    if (this.finie) return;
    this.tampon = Buffer.concat([this.tampon, d]);
    while (!this.finie && this.tampon.length >= 6) {
      const n = this.tampon.readUInt16BE(0) + 2;
      if (n < 6 || n > TRAME_MAX) return this.ferme("trame illisible");
      if (this.tampon.length < n) return;
      const nom = this.tampon.toString("latin1", 2, 6), corps = this.tampon.subarray(6, n);
      this.tampon = this.tampon.subarray(n);
      const o = lireOrdre(nom, corps);
      if (!o) continue;
      if (o.t === "battement") this.dit("STMt", o.horodatage);
      // Pas d'afficheur : rien à lui dessiner.
      else if (o.t === "ecran") this.prise.write(trame("SETD", Buffer.from([0xfe, 0, 0, 0, 0])));
      else if (o.t === "nom") this.prise.write(trame("SETD", Buffer.concat([Buffer.from([0]), Buffer.from(this.nom, "utf8"), Buffer.from([0])])));
      else this.l.ordre(o);
    }
  }
}
