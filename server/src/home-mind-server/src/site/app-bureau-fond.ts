/**
 * Le fond de carte du PC (page « Maison » et position du téléphone) : le quartier, dessiné en mètres autour du point
 * par igor-geo (`geo/igor_geo/dessin.py`), que le PC peint lui-même aux couleurs d'Igor. Réservé au PC ADMINISTRATEUR.
 *
 *   GET /bureau/fond?lieu=maison|telephone → { dessin: { rayon, eau, vert, bati, routes }, a: ms | null }
 *
 *  - le PC n'envoie JAMAIS de coordonnées : la maison est `zone.home`, le téléphone celui de la personne qui répond de
 *    ce PC (et seulement si son rôle donne sa position) ; une demande avec autre chose que `lieu` est refusée ;
 *  - la réponse ne porte aucune coordonnée ; le fond de la maison perd les noms des rues ;
 *  - seul le fond de la maison est gardé, en mémoire, un jour ; ni la position ni le dessin ne vont au journal ;
 *  - 12 demandes par minute et par PC (429) ; sans carte, sans maison ou sans position : 404 ; igor-geo muet : 503.
 */
import type { Router } from "express";
import type { HaGate } from "./router.js";
import type { GeoRelay } from "./geo-relay.js";
import type { OutilsMaison } from "./app-bureau-maison.js";

export const FONDS_PAR_MINUTE = 12;
export const RAYON = { maison: 450, telephone: 650 } as const;
const REPONSE_MAX = 2 * 1024 * 1024;
const JOUR_MS = 24 * 3_600_000;

export interface AppBureauFondOptions {
  ha: Pick<HaGate, "states">;
  geo?: Pick<GeoRelay, "internal" | "enabled">;
  outils: OutilsMaison | undefined;
  now: () => number;
}

type Dessin = Record<string, unknown> & { routes: { n?: unknown }[] };
const coordonnee = (x: unknown, max: number): x is number => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= max;
const RIEN = { error: "aucun_fond" };

export function appBureauFondRoutes(router: Router, o: AppBureauFondOptions): void {
  const outils = o.outils;
  if (!outils) return;
  let garde: { cle: string; a: number; dessin: Dessin } | undefined;

  const dessiner = async (lat: number, lon: number, rayon: number): Promise<Dessin | undefined> => {
    const r = await o.geo!.internal("POST", "/geo/internal/dessin", "site:bureau", { lat, lon, rayon }, { maxAnswer: REPONSE_MAX });
    const b = r.body as { ok?: unknown; dessin?: Dessin } | undefined;
    return r.status === 200 && b?.ok === true && b.dessin && Array.isArray(b.dessin.routes) ? b.dessin : undefined;
  };

  router.get("/bureau/fond", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!outils.administrateur(req, res)) return;
    const lieu = req.query.lieu;
    if ((lieu !== "maison" && lieu !== "telephone") || Object.keys(req.query).length !== 1) { res.status(400).json({ error: "bad_request" }); return; }
    if (!outils.quota(req, res, "fond", FONDS_PAR_MINUTE)) return;
    if (!o.geo?.enabled) { res.status(404).json(RIEN); return; }
    try {
      if (lieu === "telephone") {
        const p = outils.bureau.telephone(outils.qui(req).device.owner)?.position;
        if (!p || !coordonnee(p.lat, 85) || !coordonnee(p.lon, 180)) { res.status(404).json(RIEN); return; }
        const dessin = await dessiner(p.lat, p.lon, RAYON.telephone);
        if (!dessin) { res.status(503).json({ error: "unavailable" }); return; }
        res.json({ dessin, a: p.at });
        return;
      }
      const z = (await o.ha.states()).find((e) => e.entity_id === "zone.home")?.attributes;
      const lat = z?.latitude, lon = z?.longitude;
      if (!coordonnee(lat, 85) || !coordonnee(lon, 180)) { res.status(404).json(RIEN); return; }
      const cle = `${lat},${lon}`, t = o.now();
      if (!garde || garde.cle !== cle || t - garde.a >= JOUR_MS || t < garde.a) {
        const lu = await dessiner(lat, lon, RAYON.maison);
        if (!lu) { res.status(503).json({ error: "unavailable" }); return; }
        garde = { cle, a: t, dessin: { ...lu, routes: lu.routes.map(({ n: _nom, ...r }) => r) } };
      }
      res.json({ dessin: garde.dessin, a: null });
    } catch {
      res.status(503).json({ error: "unavailable" });
    }
  });
}
