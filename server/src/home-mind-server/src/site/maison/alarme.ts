/**
 * L'alarme (plan du lot « la maison qui écoute », C8) : quand l'entité d'alarme choisie dans les Réglages
 * (`alarme_entite` : un `alarm_control_panel` qui passe à « triggered », ou un `binary_sensor`/`input_boolean` qui
 * passe à « on ») se déclenche, le cœur :
 *  1. envoie TOUT DE SUITE la notification urgente `alarme` aux téléphones du propriétaire (chemin des messages du
 *     site, DeviceMessages.notifierMaison : `{titre, heure, photos: [], alarme: <id>}`, priorité maximale) ;
 *  2. prend 3 clichés de la caméra choisie (`alarme_camera`, `camera.<nom>`) auprès de Home Assistant
 *     (`/api/camera_proxy/<caméra>`, jeton côté serveur seulement) : au déclenchement, +5 s, +10 s ;
 *  3. après chaque cliché, renvoie la notification (même `alarme` : l'application la remplace) avec les adresses
 *     signées éphémères des photos (1 h) ; les photos sont gardées 24 h (mode 600), puis effacées.
 * Rien n'est en dur : sans entité réglée, rien ne se passe ; sans caméra, la notification part sans photo.
 */
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { LireEtat } from "../mur-types.js";

export const PHOTO_GARDEE_MS = 24 * 3_600_000;
export const ADRESSE_MS = 3_600_000;
export const DELAIS_CLICHES_MS: readonly number[] = [0, 5_000, 10_000];
const NOM = /^[a-z0-9-]{1,80}$/;
export const CAMERA = /^camera\.[a-z0-9_]{1,100}$/;
const ENTITE_ALARME = /^(alarm_control_panel|binary_sensor|input_boolean)\.[a-z0-9_]{1,100}$/;

/** Les photos de l'alarme sur le disque du cœur, servies par adresse signée (HMAC, clé gardée à côté, mode 600). */
export class PhotosSignees {
  private readonly cle: Buffer;
  private readonly now: () => number;

  constructor(private readonly o: { dossier: string; base: string; now?: () => number }) {
    this.now = o.now ?? Date.now;
    mkdirSync(o.dossier, { recursive: true, mode: 0o700 });
    const f = path.join(o.dossier, ".cle");
    let cle: Buffer | undefined;
    try { if (existsSync(f)) cle = readFileSync(f); } catch { cle = undefined; }
    if (!cle || cle.length < 32) {
      cle = randomBytes(32);
      writeFileSync(f, cle, { mode: 0o600 });
    }
    this.cle = cle;
  }

  private signature(nom: string, e: number): string {
    return createHmac("sha256", this.cle).update(`${nom}.${e}`).digest("hex");
  }

  /** Garde une photo ; rend son nom. */
  garder(alarme: string, n: number, image: Buffer): string {
    const nom = `${alarme}-${n}`.toLowerCase().replace(/[^a-z0-9-]/g, "");
    const f = path.join(this.o.dossier, `${nom}.jpg`);
    writeFileSync(f, image, { mode: 0o600 });
    chmodSync(f, 0o600);
    return nom;
  }

  /** L'adresse signée, valable ADRESSE_MS. */
  adresse(nom: string): string {
    const e = this.now() + ADRESSE_MS;
    return `${this.o.base}/site/app/alarme-photo/${nom}?e=${e}&s=${this.signature(nom, e)}`;
  }

  /** La photo si l'adresse est juste, pas périmée, et la photo a moins de 24 h ; sinon undefined. */
  lire(nom: string, e: string, s: string): Buffer | undefined {
    if (!NOM.test(nom) || !/^\d{1,15}$/.test(e) || !/^[0-9a-f]{64}$/.test(s)) return undefined;
    const fin = Number(e);
    if (fin < this.now() || fin > this.now() + ADRESSE_MS) return undefined;
    const attendu = Buffer.from(this.signature(nom, fin), "hex");
    if (!timingSafeEqual(attendu, Buffer.from(s, "hex"))) return undefined;
    const f = path.join(this.o.dossier, `${nom}.jpg`);
    try {
      if (Date.now() - statSync(f).mtimeMs > PHOTO_GARDEE_MS) return undefined;
      return readFileSync(f);
    } catch {
      return undefined;
    }
  }

  /** Efface les photos de plus de 24 h ; rend leur nombre. */
  purger(): number {
    let n = 0;
    for (const f of readdirSync(this.o.dossier)) {
      if (!f.endsWith(".jpg")) continue;
      const p = path.join(this.o.dossier, f);
      try {
        if (Date.now() - statSync(p).mtimeMs > PHOTO_GARDEE_MS) { rmSync(p, { force: true }); n++; }
      } catch { /* déjà partie */ }
    }
    return n;
  }
}

export interface AlarmeOptions {
  /** Les réglages du cœur : `alarme_entite`, `alarme_camera`. */
  reglage: (cle: string) => unknown;
  readState: LireEtat;
  /** Un cliché de la caméra (Home Assistant, /api/camera_proxy/<caméra>, jeton côté serveur). */
  cliche: (camera: string) => Promise<Buffer>;
  photos: PhotosSignees;
  notifier: (type: "alarme", titre: string, texte: string, extra: Record<string, unknown>) => void;
  fuseau?: () => string;
  delais?: readonly number[];
  log?: (l: string) => void;
}

const declenchee = (entite: string, etat: string | undefined): boolean =>
  entite.startsWith("alarm_control_panel.") ? etat === "triggered" : etat === "on";

export class AlarmeMaison {
  private avant = false;
  private minuteries = new Set<ReturnType<typeof setTimeout>>();
  private surveillance?: ReturnType<typeof setInterval>;
  private derniere?: { id: string; photos: string[] };
  private readonly log: (l: string) => void;

  constructor(private readonly o: AlarmeOptions) {
    this.log = o.log ?? (() => {});
  }

  /** Lit l'entité d'alarme ; au passage à « déclenchée », une seule alarme. */
  verifier(): void {
    const entite = this.o.reglage("alarme_entite");
    if (typeof entite !== "string" || !ENTITE_ALARME.test(entite)) { this.avant = false; return; }
    let etat: string | undefined;
    try { etat = this.o.readState(entite)?.state; } catch { etat = undefined; }
    const maintenant = declenchee(entite, etat);
    if (maintenant && !this.avant) this.declencher();
    this.avant = maintenant;
  }

  /** Les adresses fraîches des photos de la dernière alarme (l'application les redemande). */
  photosDeLaDerniere(): { alarme: string; photos: string[] } | undefined {
    return this.derniere ? { alarme: this.derniere.id, photos: this.derniere.photos.map((n) => this.o.photos.adresse(n)) } : undefined;
  }

  declencher(): void {
    const id = randomUUID();
    const debut = Date.now();
    let heure: string;
    try {
      heure = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: this.o.fuseau?.() || "Europe/Paris" }).format(new Date(debut));
    } catch {
      heure = new Date(debut).toISOString().slice(11, 16);
    }
    const noms: string[] = [];
    this.derniere = { id, photos: noms };
    const envoyer = (): void => {
      try {
        this.o.notifier("alarme", "Alarme", `L'alarme s'est déclenchée à ${heure}.`, { titre: "Alarme", heure, alarme: id, photos: noms.map((n) => this.o.photos.adresse(n)) });
      } catch { this.log("[alarme] notification en échec"); }
    };
    this.log("[alarme] déclenchée : notification au téléphone");
    envoyer();
    const camera = this.o.reglage("alarme_camera");
    if (typeof camera !== "string" || !CAMERA.test(camera)) return;
    (this.o.delais ?? DELAIS_CLICHES_MS).forEach((ms, i) => {
      const m = setTimeout(() => {
        this.minuteries.delete(m);
        this.o.cliche(camera).then((image) => {
          if (!image.length) throw new Error("image vide");
          noms.push(this.o.photos.garder(id, i + 1, image));
          envoyer();
        }).catch((e: unknown) => this.log(`[alarme] cliché ${i + 1} en échec : ${e instanceof Error ? e.message : "erreur"}`));
      }, ms);
      this.minuteries.add(m);
    });
  }

  demarrer(pasMs = 1_000): void {
    if (this.surveillance) return;
    let tours = 0;
    this.surveillance = setInterval(() => {
      this.verifier();
      if (++tours % 3600 === 0) this.o.photos.purger();
    }, pasMs);
    this.surveillance.unref?.();
    this.o.photos.purger();
  }

  arreter(): void {
    if (this.surveillance) clearInterval(this.surveillance);
    this.surveillance = undefined;
    for (const m of this.minuteries) clearTimeout(m);
    this.minuteries.clear();
  }
}

/** Le cliché auprès de Home Assistant : le jeton ne sort jamais du cœur. */
export function clicheHa(haUrl: string, jeton: string, delaiMs = 8_000): (camera: string) => Promise<Buffer> {
  return async (camera) => {
    if (!CAMERA.test(camera)) throw new Error("caméra mal nommée");
    const r = await fetch(`${haUrl.replace(/\/+$/, "")}/api/camera_proxy/${camera}`, { headers: { Authorization: `Bearer ${jeton}` }, signal: AbortSignal.timeout(delaiMs) });
    if (!r.ok) throw new Error(`Home Assistant a répondu ${r.status}`);
    const image = Buffer.from(await r.arrayBuffer());
    if (image.length > 8 * 1024 * 1024) throw new Error("image trop grande");
    return image;
  };
}
