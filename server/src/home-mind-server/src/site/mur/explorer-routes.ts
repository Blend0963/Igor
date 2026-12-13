/**
 * L'Explorer du mur (mur complet, lot L3) : ce que la fiche d'un lieu demande au cœur, sous la porte du mur
 * (`/site/app/mur/api/…`), monté par `createEcransMurRouter` (ecrans.ts) avec SA garde (rôle `wall`, clé présente).
 *
 *   POST /toile/trajet  {lat, lon, nom}  → {ok: true, a, modes: [voiture?, transports?, pied?, velo?]}
 *        Les quatre modes depuis la maison, en parallèle (pieces/itineraire-modes.ts). Le droit `geo` du rôle
 *        (`carte` ou `tout`, sinon 403 avant tout appel), igor-geo réglé (503), la maison connue (409), puis UNE
 *        demande prise dans les quotas du mur (`admission`, ceux de `POST /toile/demander` : talk, par minute,
 *        plafond du jour), quel que soit le nombre de modes. Un mode qui échoue est absent ; aucun : 502.
 *   POST /toile/lieu    {v: 1, id, nom, lat, lon, …}  → {ok: true, text}   (« l'avis d'Igor » sur le lieu touché)
 *        Le contrat et le travail de llm/phrase-lieu.ts (les faits, jamais une consigne ; son propre quota par
 *        appareil) ; le mur est un appareil PARTAGÉ (ni mémoire, ni agenda, ni courses). Le rôle doit parler (talk).
 *
 * Le corps est borné (2 Ko pour le trajet, 16 Ko pour le lieu) et relu clé par clé. Le journal ne dit ni position,
 * ni nom de lieu, ni phrase : seulement les modes obtenus ou le statut.
 */
import express, { type Request, type Response, type Router } from "express";
import type { Role } from "../roles.js";
import type { EtatHa } from "../../pieces/resolveurs.js";
import { trajetQuatreModes, type GeoItineraire } from "../../pieces/itineraire-modes.js";
import { REFUS_GEO } from "../../pieces/itineraire.js";
import type { PhraseLieu } from "../../llm/phrase-lieu.js";
import { LIEU_BODY_LIMIT } from "../app-lieu.js";

export interface DepsExplorerMur {
  etats: () => Promise<readonly EtatHa[]>;
  geo?: GeoItineraire;
  admission?: { prendre: (role: Role) => { status: 403 | 429; corps: { error: string } } | undefined };
  lieu?: PhraseLieu;
  log: (l: string) => void;
  /** Le délai de chaque mode (les essais le raccourcissent). */
  delaiModeMs?: number;
}

type Garde = (req: Request & { role?: Role }, res: Response) => { role: Role; appareil: string } | undefined;
const nombre = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

function maisonDe(etats: readonly EtatHa[]): { lat: number; lon: number } | undefined {
  const a = etats.find((e) => e.entity_id === "zone.home")?.attributes;
  const lat = a?.latitude, lon = a?.longitude;
  return nombre(lat) && nombre(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : undefined;
}

export function monterExplorerMur(router: Router, garde: Garde, d: DepsExplorerMur): void {
  const petit = express.json({ limit: "2kb" });
  const lieuCorps = express.json({ limit: LIEU_BODY_LIMIT });

  router.post("/toile/trajet", petit, async (req: Request & { role?: Role }, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const g = garde(req, res);
    if (!g) return;
    const b = req.body as Record<string, unknown> | undefined;
    const nom = typeof b?.nom === "string" ? b.nom.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "";
    if (!b || typeof b !== "object" || Array.isArray(b) || Object.keys(b).some((k) => !["lat", "lon", "nom"].includes(k))
      || !nombre(b.lat) || !nombre(b.lon) || Math.abs(b.lat) > 90 || Math.abs(b.lon) > 180 || !nom || nom.length > 120) {
      res.status(400).json({ error: "bad request" });
      return;
    }
    // Le niveau `geo` du rôle, comme la pièce trajet et la porte de la carte : aucun appel sans lui.
    const niveau = (g.role as { geo?: string }).geo;
    if (niveau !== "carte" && niveau !== "tout") {
      res.status(403).json({ error: REFUS_GEO });
      return;
    }
    if (!d.geo?.enabled) {
      res.status(503).json({ error: "Les itinéraires ne sont pas disponibles pour l'instant." });
      return;
    }
    const maison = maisonDe(await d.etats().catch(() => [] as EtatHa[]));
    if (!maison) {
      res.status(409).json({ error: "La position de la maison n'est pas connue." });
      return;
    }
    // Un trajet = une demande dans le plafond du jour, prise une fois avant tout appel.
    const refus = d.admission?.prendre(g.role);
    if (refus) {
      res.status(refus.status).json(refus.corps);
      return;
    }
    const r = await trajetQuatreModes(d.geo, maison, { nom, lat: b.lat as number, lon: b.lon as number }, d.delaiModeMs ? { delaiModeMs: d.delaiModeMs } : undefined);
    if (!r.ok) {
      d.log("[mur] trajet : aucun mode");
      res.status(502).json({ error: r.erreur });
      return;
    }
    d.log(`[mur] trajet : ${r.modes.map((m) => m.mode).join(", ")}`);
    res.json({ ok: true, a: nom.slice(0, 60), modes: r.modes });
  });

  router.post("/toile/lieu", (req: Request & { role?: Role }, res: Response, next) => {
    res.setHeader("Cache-Control", "no-store");
    const g = garde(req, res);
    if (!g) return;
    // Le droit d'abord, le corps ensuite : rien n'est lu pour qui n'a pas le droit.
    if (!g.role.talk) {
      res.status(403).json({ ok: false, error: "not allowed" });
      return;
    }
    if (!d.lieu) {
      res.status(503).json({ ok: false, error: "non réglé" });
      return;
    }
    lieuCorps(req, res, (err?: unknown) => {
      if (err) res.status(400).json({ ok: false, error: "requête refusée" });
      else next();
    });
  }, async (req: Request & { role?: Role }, res: Response) => {
    const appareil = String(res.locals.murDevice);
    const role = req.role!;
    const geo = (role as { geo?: string }).geo;
    const said = await d.lieu!(req.body, { cle: `device:${appareil}`, partage: true, court: false, carte: geo === "carte" || geo === "tout" ? geo : "none" });
    d.log(`[mur] avis sur un lieu : ${said.status}`);
    res.status(said.status).json(said.body);
  });
}
