/**
 * Les photos d'une sortie (carte Sport, croquis 95 ; conception « finir la montre » du 11 décembre 2026,
 * §3, contrat figé). Le téléphone les choisit avec la personne, les réduit et les envoie sans métadonnée ;
 * le site retire LUI-MÊME tous les segments APPn (EXIF, XMP, ICC…) et les commentaires avant de les garder
 * (`jpegSansMeta`), dans la table `photos` du carnet de la personne (montre-carnet.ts), comptées dans son
 * plafond, effacées avec la séance et par « tout effacer ».
 *
 *   PUT    /montre/seance/:id/photo/:pid?t=<ms>&lat=&lon=   (téléphone seulement ; image/jpeg commençant par
 *          FF D8 FF, PHOTO_MAX_OCTETS = 3 Mo au plus, 413 au-delà, lu par la porte du routeur)
 *          → {ok} | {ok, deja} ; 400 « requête refusée » (pid hors ^[a-z0-9_-]{1,40}$, t, lat/lon faux ou seuls,
 *          JPEG mal formé) ; 404 « séance inconnue » ; 409 « trop de photos » (PHOTOS_PAR_SEANCE = 50) ;
 *          429 « too soon » (PHOTOS_PAR_MINUTE par appareil) ; 507 « carnet plein »
 *   GET    /montre/seance/:id/photos       (deux portes) → {photos: [{id, t | null, lat | null, lon | null, octets}]}
 *   GET    /montre/seance/:id/photo/:pid   (deux portes) → image/jpeg, Cache-Control: private, no-store
 *   DELETE /montre/seance/:id/photo/:pid   (deux portes ; X-Igor-Site au navigateur) → {ok}
 *
 * La position est gardée à 5 décimales. Les photos suivent la règle de la santé : ni Home Assistant, ni
 * mur, ni tablette, ni autoradio, ni mémoire longue. Le journal dit « photo reçue », « photo retirée » ou
 * un refus : jamais une position, une heure de prise, une taille ni l'identifiant de la photo.
 */
import type { Request, Response, Router } from "express";
import type { CarnetMontre } from "./montre-carnet.js";
import { ID_SEANCE } from "./montre-contrat.js";

/** La plus grosse photo reçue (la porte du routeur rend 413 au-delà). */
export const PHOTO_MAX_OCTETS = 3 * 1024 * 1024;
export const PHOTOS_PAR_SEANCE = 50;
/** Les envois de photos d'un appareil, par minute (une sortie en a rarement plus de 20). */
export const PHOTOS_PAR_MINUTE = 20;
export const ID_PHOTO = /^[a-z0-9_-]{1,40}$/;
/** L'adresse d'une photo, pour que le routeur lise son corps brut avec sa propre limite. */
export const CHEMIN_PHOTO = /^\/montre\/seance\/[a-z0-9_-]{1,80}\/photo\/[a-z0-9_-]{1,40}$/;
/** Plus de segments que cela : ce n'est pas une photo de téléphone, refusée (le travail reste borné). */
const SEGMENTS_MAX = 2_000;
const T_MS = /^\d{1,14}$/;
const DEGRES = /^-?\d{1,3}(\.\d{1,15})?$/;

/**
 * Le JPEG relu segment par segment, sans ses APPn (FF E0 à FF EF) ni ses commentaires (FF FE) ; undefined
 * s'il est mal formé : pas de SOI, un marqueur attendu absent, une longueur fausse ou hors du fichier,
 * un second SOI, pas d'image (SOF puis SOS) avant la fin, pas de EOI, trop de segments. Ce qui suit
 * le EOI n'est pas gardé. Aucun décodage : seulement la structure.
 */
export function jpegSansMeta(b: Buffer): Buffer | undefined {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return undefined;
  const garde: Buffer[] = [b.subarray(0, 2)];
  let i = 2, segments = 0, sof = false, sos = false;
  while (i < b.length) {
    if (++segments > SEGMENTS_MAX) return undefined;
    if (b[i] !== 0xff) return undefined;
    // Des octets FF de remplissage peuvent précéder un marqueur.
    let j = i + 1;
    while (j < b.length && b[j] === 0xff) j++;
    if (j >= b.length) return undefined;
    const m = b[j];
    const debut = i;
    i = j + 1;
    if (m === 0xd9) {
      if (!sof || !sos) return undefined;
      garde.push(b.subarray(debut, i));
      return Buffer.concat(garde);
    }
    if (m === 0x00 || m === 0xd8) return undefined;
    // TEM et RST : sans longueur.
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { garde.push(b.subarray(debut, i)); continue; }
    if (i + 2 > b.length) return undefined;
    const l = b.readUInt16BE(i);
    if (l < 2 || i + l > b.length) return undefined;
    const fin = i + l;
    if ((m >= 0xe0 && m <= 0xef) || m === 0xfe) { i = fin; continue; }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) sof = true;
    if (m === 0xda) {
      if (!sof) return undefined;
      sos = true;
      // Les données de l'image : jusqu'au premier marqueur qui n'est ni FF 00 (un FF échappé) ni RST.
      let k = fin;
      while (k < b.length) {
        if (b[k] === 0xff && k + 1 < b.length) {
          const n = b[k + 1];
          if (n !== 0x00 && !(n >= 0xd0 && n <= 0xd7) && n !== 0xff) break;
          k += n === 0xff ? 1 : 2;
          continue;
        }
        k++;
      }
      if (k >= b.length) return undefined;
      garde.push(b.subarray(debut, k));
      i = k;
      continue;
    }
    garde.push(b.subarray(debut, fin));
    i = fin;
  }
  return undefined;
}

export interface PhotoLue { id: string; t: number | null; lat: number | null; lon: number | null; octets: number }

const seanceExiste = (c: CarnetMontre, id: string) => !!c.base.prepare("SELECT 1 FROM seances WHERE id = ?").get(id);
const cinq = (x: number) => Math.round(x * 1e5) / 1e5;

export function listerPhotos(c: CarnetMontre, seance: string): PhotoLue[] {
  return (c.base.prepare("SELECT id, t, lat, lon, length(octets) AS octets FROM photos WHERE seance = ? ORDER BY rowid").all(seance) as PhotoLue[]);
}

/** Les paramètres de l'adresse d'un envoi ; undefined s'ils sont faux (lat et lon vont ensemble). */
export function lireParametres(q: Request["query"]): { t: number | null; lat: number | null; lon: number | null } | undefined {
  const s = (v: unknown) => (v === undefined ? undefined : typeof v === "string" ? v : null);
  const t = s(q.t), lat = s(q.lat), lon = s(q.lon);
  if (t === null || lat === null || lon === null) return undefined;
  if (t !== undefined && !T_MS.test(t)) return undefined;
  if ((lat === undefined) !== (lon === undefined)) return undefined;
  let la: number | null = null, lo: number | null = null;
  if (lat !== undefined && lon !== undefined) {
    if (!DEGRES.test(lat) || !DEGRES.test(lon)) return undefined;
    la = Number(lat); lo = Number(lon);
    if (!(Math.abs(la) <= 90) || !(Math.abs(lo) <= 180)) return undefined;
    la = cinq(la); lo = cinq(lo);
  }
  return { t: t === undefined ? null : Number(t), lat: la, lon: lo };
}

const erreur = (res: Response, status: number, mot: string) => res.status(status).json({ ok: false, error: mot });

/** Les lectures et le retrait, sur les deux portes ; `carnet` a déjà vérifié la personne et le quota. */
export function photosLectures(router: Router, p: {
  carnet: (req: Request, res: Response) => CarnetMontre | undefined;
  qui: (req: Request) => string;
  log: (l: string) => void;
}): void {
  const seance = (req: Request, res: Response): { c: CarnetMontre; id: string } | undefined => {
    const c = p.carnet(req, res);
    if (!c) return undefined;
    const id = String(req.params.id);
    if (!ID_SEANCE.test(id) || !seanceExiste(c, id)) { erreur(res, 404, "séance inconnue"); return undefined; }
    return { c, id };
  };
  router.get("/montre/seance/:id/photos", (req, res) => {
    const s = seance(req, res);
    if (s) res.json({ photos: listerPhotos(s.c, s.id) });
  });
  router.get("/montre/seance/:id/photo/:pid", (req, res) => {
    const s = seance(req, res);
    if (!s) return;
    const pid = String(req.params.pid);
    const r = ID_PHOTO.test(pid) ? (s.c.base.prepare("SELECT octets FROM photos WHERE seance = ? AND id = ?").get(s.id, pid) as { octets: Buffer } | undefined) : undefined;
    if (!r) return void erreur(res, 404, "introuvable");
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.end(r.octets);
  });
  router.delete("/montre/seance/:id/photo/:pid", (req, res) => {
    const s = seance(req, res);
    if (!s) return;
    const pid = String(req.params.pid);
    if (!ID_PHOTO.test(pid) || s.c.base.prepare("DELETE FROM photos WHERE seance = ? AND id = ?").run(s.id, pid).changes === 0) return void erreur(res, 404, "introuvable");
    p.log(`[montre] ${p.qui(req)} : photo retirée`);
    res.json({ ok: true });
  });
}

/** L'envoi d'une photo, côté téléphone seulement ; `carnet` a vérifié le droit, le quota commun et le plafond. */
export function photoEnvoi(router: Router, p: {
  carnet: (req: Request, res: Response) => CarnetMontre | undefined;
  quota: (cle: string) => boolean;
  qui: (req: Request) => string;
  bytesOf: (req: Request) => Buffer;
  log: (l: string) => void;
}): void {
  router.put("/montre/seance/:id/photo/:pid", (req, res) => {
    if (!p.quota(p.qui(req))) return void erreur(res, 429, "too soon");
    const c = p.carnet(req, res);
    if (!c) return;
    const id = String(req.params.id), pid = String(req.params.pid);
    const params = lireParametres(req.query);
    const octets = p.bytesOf(req);
    const refus = () => { p.log(`[montre] ${p.qui(req)} : photo refusée (requête refusée)`); erreur(res, 400, "requête refusée"); };
    if (!ID_SEANCE.test(id) || !ID_PHOTO.test(pid) || !params) return void refus();
    if (octets.length < 3 || octets[0] !== 0xff || octets[1] !== 0xd8 || octets[2] !== 0xff || octets.length > PHOTO_MAX_OCTETS) return void refus();
    if (!seanceExiste(c, id)) { p.log(`[montre] ${p.qui(req)} : photo refusée (séance inconnue)`); return void erreur(res, 404, "séance inconnue"); }
    if (c.base.prepare("SELECT 1 FROM photos WHERE seance = ? AND id = ?").get(id, pid)) return void res.json({ ok: true, deja: true });
    const propre = jpegSansMeta(octets);
    if (!propre) return void refus();
    const ecrite = c.base.transaction(() => {
      const n = (c.base.prepare("SELECT COUNT(*) AS n FROM photos WHERE seance = ?").get(id) as { n: number }).n;
      if (n >= PHOTOS_PAR_SEANCE) return false;
      c.base.prepare("INSERT INTO photos (seance, id, t, lat, lon, octets) VALUES (?, ?, ?, ?, ?, ?)").run(id, pid, params.t, params.lat, params.lon, propre);
      return true;
    })();
    if (!ecrite) { p.log(`[montre] ${p.qui(req)} : photo refusée (trop de photos)`); return void erreur(res, 409, "trop de photos"); }
    p.log(`[montre] ${p.qui(req)} : photo reçue`);
    res.json({ ok: true });
  });
}
