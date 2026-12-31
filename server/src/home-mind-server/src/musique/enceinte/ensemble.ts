/**
 * « Écouter ensemble » : quand deux enceintes jouent la même musique, Music Assistant leur envoie du son brut, sans fin, avec
 * une heure de départ (essayé contre son vrai serveur, le 31 décembre 2026). L'appareil, lui, ne lit que du MP3 et ne sait pas
 * partir à la milliseconde. Le cœur tient donc la mesure à sa place : il répond à Music Assistant comme une enceinte exacte,
 * envoie d'abord du silence à l'appareil, puis pose la musique là où elle s'entendra à l'heure, d'après ce que l'appareil dit jouer.
 */
import { Mp3Encoder } from "@breezystack/lamejs";

const KBPS = 192;
/** Du silence d'avance : de quoi faire partir le lecteur d'un appareil avant la musique. */
const AVANCE_MS = 1_200;
/** Le retard de l'encodeur (1 105 échantillons), et le trajet habituel d'un « où j'en suis ». */
const ENCODEUR_MS = 25;
const TRAJET_MS = 40;
/** L'écart qui se corrige, et celui qui ne se rattrape plus. */
const ECART_MS = 40;
const PERDU_MS = 5_000;
const FONDU_IMAGES = 256;
const MESURES = 4;
/** Ce que l'appareil peut dire jouer au-delà de ce qui lui a été donné ; plus loin, il se trompe. */
const MARGE_MS = 2_000;
/** Le plus long silence posé d'un coup. */
const SILENCE_MS = 30_000;
/** Le son gardé avant d'être converti ; au-delà, Music Assistant attend. */
const PLEIN_MS = 10_000;
/** Le son converti d'une traite (environ un dixième de seconde de calcul), avant de laisser passer le reste d'Igor. */
const TRANCHE_MS = 2_000;

export interface FormatBrut { images: number; bits: 16 | 24; voies: 1 | 2 }

/** `audio/pcm;rate=44100;bitrate=16;channels=2` ; undefined : autre chose, ou un format que le MP3 ne porte pas. */
export function formatBrut(type: string): FormatBrut | undefined {
  if (!/^audio\/pcm\b/i.test(type)) return undefined;
  const n = (k: string) => Number(new RegExp(`;\\s*${k}=(\\d+)`, "i").exec(type)?.[1]);
  const images = n("rate"), bits = n("bitrate"), voies = n("channels");
  return [32_000, 44_100, 48_000].includes(images) && (bits === 16 || bits === 24) && (voies === 1 || voies === 2) ? { images, bits, voies } : undefined;
}

export class Ensemble {
  /** Le son brut reçu, en octets. */
  recus = 0;
  private f?: FormatBrut;
  private mp3?: Mp3Encoder;
  /** L'heure où s'entend l'image 0 de Music Assistant. */
  private depart?: number;
  /** Ce qui attend l'heure du départ. */
  private attente: Buffer[] = [];
  private reste = Buffer.alloc(0);
  /** Les images données à l'appareil, et parmi elles la place de l'image 0 de Music Assistant. */
  private ecrites = 0;
  private place = 0;
  /** Les images de Music Assistant encore à passer. */
  private aPasser = 0;
  /** L'heure où l'appareil a fait entendre son image 0, d'après ses derniers mots. */
  private debuts: number[] = [];
  /** La musique revient après une coupe ou un silence. */
  private reprend = false;
  private fini = false;
  private battement?: ReturnType<typeof setInterval>;
  /** Ce qui reste à convertir, dans l'ordre ; un silence n'est que sa longueur. */
  private file: { n: number; g?: Int16Array; d?: Int16Array }[] = [];
  private enFile = 0;
  private octetsAttente = 0;
  private suite?: ReturnType<typeof setImmediate>;
  /** Il y a de nouveau de la place ([plein] n'est plus vrai). */
  libre?: () => void;

  constructor(private readonly sort: (mp3: Buffer) => void, private readonly now: () => number = Date.now) {}

  /** Assez de son en réserve : la source doit attendre. */
  get plein(): boolean {
    const f = this.f;
    return !!f && !this.fini && this.octetsAttente / (f.voies * (f.bits / 8)) + this.enFile > this.images(PLEIN_MS);
  }

  /** Le son commence : [type] est celui de Music Assistant. Faux : pas du son brut lisible. */
  ouvre(type: string): boolean {
    this.f = formatBrut(type);
    if (!this.f) return false;
    this.mp3 = new Mp3Encoder(this.f.voies, this.f.images, KBPS);
    this.silence(this.images(AVANCE_MS));
    this.battement = setInterval(() => this.patiente(), 100);
    this.battement.unref?.();
    return true;
  }

  recoit(d: Buffer): void {
    if (!this.f || this.fini) return;
    this.recus += d.length;
    if (this.depart === undefined) { this.attente.push(d); this.octetsAttente += d.length; }
    else this.passe(d);
  }

  /** L'heure du départ, donnée par Music Assistant. */
  part(a: number): void {
    if (!this.f || this.depart !== undefined || this.fini) return;
    this.depart = a;
    clearInterval(this.battement);
    // L'appareil n'a encore rien dit : on suppose qu'il part tout de suite, ses mots corrigeront.
    this.cale(this.debut ?? this.now() + AVANCE_MS / 4, true);
    this.octetsAttente = 0;
    // Tout ce qui attendait passe par tranches, pas d'un bloc.
    if (this.attente.length) this.suite ??= setImmediate(() => this.convertit(this.images(TRANCHE_MS)));
    for (const d of this.attente.splice(0)) this.passe(d);
  }

  /** L'appareil dit jouer [ms] de ce morceau. Faux : trop loin pour être rattrapé, tout est à recommencer. */
  entend(ms: number): boolean {
    if (!this.f || this.fini) return true;
    if (ms > (this.ecrites / this.f.images) * 1000 + MARGE_MS) return true;
    this.debuts.push(this.now() - ms - TRAJET_MS + ENCODEUR_MS);
    if (this.debuts.length > MESURES) this.debuts.shift();
    if (this.depart === undefined) return true;
    const ecart = Math.abs(this.ecart(this.debut!));
    // Un seul mot en retard peut venir du réseau : le plus précoce de plusieurs dit vrai.
    if (ecart > this.images(PERDU_MS)) return this.debuts.length < 2;
    if (ecart > this.images(ECART_MS) && this.debuts.length >= (ecart > this.images(3 * ECART_MS) ? 2 : 4)) this.cale(this.debut!, false);
    return true;
  }

  /** Ce que Music Assistant doit croire : une enceinte exacte, jamais en avance sur ce qu'elle a reçu. */
  get ms(): number {
    if (!this.f || this.depart === undefined) return 0;
    const recues = (this.recus / (this.f.voies * (this.f.bits / 8)) / this.f.images) * 1000;
    return Math.max(0, Math.min(this.now() - this.depart, recues));
  }

  /** La fin du son : ce qui reste est converti, puis rendu. [jette] : plus personne n'écoute. */
  ferme(jette = false): Buffer {
    if (this.fini) return Buffer.alloc(0);
    clearInterval(this.battement);
    clearImmediate(this.suite);
    if (!jette) this.convertit(Infinity);
    this.fini = true;
    this.attente = [];
    this.file = [];
    if (jette) return Buffer.alloc(0);
    return this.mp3 ? Buffer.from(this.mp3.flush()) : Buffer.alloc(0);
  }

  private get debut(): number | undefined { return this.debuts.length ? Math.min(...this.debuts) : undefined; }
  private images(ms: number): number { return Math.round((ms * (this.f?.images ?? 0)) / 1000); }
  /** De combien la musique est posée trop tôt (positif) ou trop tard (négatif), en images. */
  private ecart(debut: number): number { return this.images(this.depart! - debut) - this.place; }

  private cale(debut: number, premiere: boolean): void {
    // Au départ, l'image 0 se poserait à la suite du silence déjà donné.
    if (premiere) this.place = this.ecrites;
    const e = Math.min(this.ecart(debut), this.images(SILENCE_MS));
    if (e > 0) this.silence(e);
    else this.aPasser += -e;
    this.place += e;
    this.reprend = true;
  }

  /** Avant le départ : assez de silence pour que l'appareil ne s'arrête pas. */
  private patiente(): void {
    const d = this.debut;
    if (d === undefined) return;
    const manque = this.images(this.now() - d + AVANCE_MS) - this.ecrites;
    if (manque > 0) this.silence(Math.min(manque, this.images(SILENCE_MS)));
  }

  private silence(images: number): void { this.encode({ n: images }); }

  private passe(d: Buffer): void {
    const f = this.f!, o = f.bits / 8, pas = o * f.voies;
    const t = this.reste.length ? Buffer.concat([this.reste, d]) : d;
    const toutes = Math.floor(t.length / pas), saut = Math.min(this.aPasser, toutes), n = toutes - saut;
    this.reste = Buffer.from(t.subarray(toutes * pas));
    this.aPasser -= saut;
    if (!n) return;
    const g = new Int16Array(n), dr = f.voies === 2 ? new Int16Array(n) : undefined;
    // Des 24 bits, les 16 premiers : le MP3 n'en garde pas plus.
    for (let i = 0, p = saut * pas + o - 2; i < n; i++, p += pas) { g[i] = t.readInt16LE(p); if (dr) dr[i] = t.readInt16LE(p + o); }
    // Après une correction, la musique revient en douceur.
    if (this.reprend) for (const v of dr ? [g, dr] : [g]) for (let i = 0; i < Math.min(FONDU_IMAGES, n); i++) v[i] = (v[i] * i) / FONDU_IMAGES;
    this.reprend = false;
    this.encode({ n, g, d: dr });
  }

  private encode(x: { n: number; g?: Int16Array; d?: Int16Array }): void {
    this.ecrites += x.n;
    this.enFile += x.n;
    this.file.push(x);
    if (!this.suite) this.convertit(this.images(TRANCHE_MS));
  }

  /** Convertit au plus [images], puis reprend dès que le cœur a fait le reste. */
  private convertit(images: number): void {
    this.suite = undefined;
    const etait = this.plein, rien = new Int16Array(1152);
    for (let faites = 0; this.file.length && faites < images; ) {
      const x = this.file[0], n = Math.min(1152, x.n);
      const b = this.mp3!.encodeBuffer((x.g ?? rien).subarray(0, n), this.f!.voies === 2 ? (x.g ? x.d! : rien).subarray(0, n) : undefined);
      if (x.n > n) { x.n -= n; x.g = x.g?.subarray(n); x.d = x.d?.subarray(n); } else this.file.shift();
      faites += n;
      this.enFile -= n;
      if (b.length) this.sort(Buffer.from(b));
    }
    if (this.file.length) this.suite = setImmediate(() => this.convertit(images));
    if (etait && !this.plein) this.libre?.();
  }
}
