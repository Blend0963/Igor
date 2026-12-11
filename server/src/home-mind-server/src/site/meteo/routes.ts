/**
 * Les routes de la météo (contrat § 4.2 de la conception « météo et widgets » du 11 décembre 2026,
 * dans l'atelier), sur les deux portes du site, montées par `coeur.monter` :
 *
 *   GET    /meteo?lieu=maison|ici|<uuid>[&lat=&lon=]
 *          → {v: 1, lieu: {id, nom}, t, departement, maintenant, pluie15, heures, jours, air, pollens,
 *             vigilance, sources} ; pour `ici` en plus `procheMaison` : le carreau au centième de la
 *             position donnée contre celui de `zone.home`, vrai à 1 km au plus de l'un à l'autre (jamais la
 *             position précise : ce n'est pas un oracle de distance) ; faux si la maison est inconnue.
 *          `ici` exige lat et lon (400) ; `maison` : `zone.home` (404 `position inconnue`) et, sans
 *          vigilance d'igor-geo, celle du capteur d'alerte de Home Assistant (`source: "ha"`) ;
 *          un uuid inconnu ou d'un autre → 404 `lieu inconnu`. 5 s au plus ; panne → 503 `météo indisponible`.
 *   GET    /meteo/lieux            → {lieux: [{id, nom}]}           (jamais de coordonnées)
 *   POST   /meteo/lieux {nom, lat, lon} (zod strict) → {id}       (409 `trop de lieux` au-delà de 12)
 *   DELETE /meteo/lieux/:id        → {ok: true}                    (404 `lieu inconnu`)
 *   GET    /meteo/chercher?q=      → {ok: true, lieux: [{nom, detail, lat, lon}] ≤ 8} (relais d'igor-geo)
 *
 * Droit (`droitMeteo`, aussi celui de `GET /site/app/moment`) : un appareil avec propriétaire dont
 * le rôle a `talk` ou `admin` (la personne est ce propriétaire) ; au navigateur, une personne dont le
 * rôle a `talk`, ou le propriétaire d'Igor, jamais un rôle d'appareil ; `X-Igor-Site` sur les gestes
 * du navigateur. Par appareil ou personne : `GET /meteo` 20 demandes par minute, les autres routes 60
 * (429 `too soon`), et 5 000 par jour. Erreurs
 * `{ok: false, error}`. Le journal ne dit jamais une position, un nom de lieu ni une recherche.
 */
import { json, type Request, type Response, type Router } from "express";
import { z } from "zod";
import { corpsDe, type PorteCoeur } from "../coeur-acces.js";
import type { Device } from "../devices.js";
import type { Identity, Role } from "../roles.js";
import { PhraseQuota } from "../../llm/phrase.js";
import { avant } from "../montre-meteo.js";
import { NOM_LIEU_MAX, UUID, type LieuxMeteo } from "./lieux.js";
import { centieme, distanceM, type Position, type ServiceMeteo } from "./service.js";
import type { Meteo } from "./contrat.js";

export const METEO_DELAI_MS = 5_000;
export const METEO_PAR_MINUTE = 20;
export const AUTRES_PAR_MINUTE = 60;
export const PAR_JOUR = 5_000;
export const PROCHE_MAISON_M = 1_000;
export const METEO_CORPS_MAX = 2048;

export interface MeteoRoutesDeps {
  service: () => ServiceMeteo | undefined;
  lieux: LieuxMeteo;
  proprietaire: () => string | undefined;
  log: (l: string) => void;
  now?: () => number;
  /** Essais : un délai et un quota plus courts (`parMinute` : les routes autres que `GET /meteo`). */
  delai?: number;
  parMinute?: number;
}

export interface QuiMeteo { personne: string; qui: string; cle: string }
type Demande = Request & { who?: Identity; role?: Role; device?: Device };

const erreur = (res: Response, status: number, mot: string) => void res.status(status).json({ ok: false, error: mot });

/** Le demandeur de la météo et des moments, ou undefined quand le refus est déjà parti. */
export function droitMeteo(req: Request, res: Response, porte: PorteCoeur, proprietaire: string | undefined, log: (l: string) => void, quoi = "meteo"): QuiMeteo | undefined {
  const r = req as Demande;
  if (porte === "site") {
    if (!r.who || !r.role) {
      erreur(res, 401, "not signed in");
      return undefined;
    }
    const personne = r.who.user;
    if (r.role.device || !(r.role.talk || (proprietaire && personne === proprietaire))) {
      log(`[${quoi}] ${personne} (${r.role.name}): REFUSED`);
      erreur(res, 403, "not allowed");
      return undefined;
    }
    if (req.method !== "GET" && req.method !== "HEAD" && req.headers["x-igor-site"] !== "1") {
      erreur(res, 400, "missing X-Igor-Site");
      return undefined;
    }
    return { personne, qui: personne, cle: `personne:${personne}` };
  }
  const d = r.device;
  if (!d || !r.role || !d.owner || !(r.role.talk || r.role.admin)) {
    log(`[${quoi}] ${d?.id ?? "?"} (${r.role?.name ?? "?"}): REFUSED (no owner or no right)`);
    erreur(res, 403, "not allowed");
    return undefined;
  }
  return { personne: d.owner, qui: `« ${d.name} » (${d.owner})`, cle: `appareil:${d.id}` };
}

const NOMBRE = /^-?\d{1,3}(\.\d{1,12})?$/;
const chaine = z.string().max(40);
const requeteSchema = z.object({ lieu: chaine, lat: chaine.optional(), lon: chaine.optional() }).strict();
const lieuSchema = z.object({
  nom: z.string().max(NOM_LIEU_MAX * 4),
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
}).strict();

function coordonnee(v: string | undefined, max: number): number | undefined {
  if (v === undefined || !NOMBRE.test(v)) return undefined;
  const x = Number(v);
  return Number.isFinite(x) && Math.abs(x) <= max ? x : undefined;
}

/** La réponse du contrat : `{v: 1, lieu: {id, nom}, …Meteo sans lieu}`. */
function reponse(id: string, nom: string, m: Meteo, plus: Record<string, unknown> = {}) {
  return {
    v: 1, lieu: { id, nom }, t: m.t, departement: m.departement, maintenant: m.maintenant, pluie15: m.pluie15, heures: m.heures,
    jours: m.jours, air: m.air, pollens: m.pollens, vigilance: m.vigilance, sources: m.sources, ...plus,
  };
}

export function mountMeteo(router: Router, deps: MeteoRoutesDeps, porte: PorteCoeur): void {
  const log = deps.log;
  const delai = deps.delai ?? METEO_DELAI_MS;
  const quotaMeteo = new PhraseQuota(deps.now ?? Date.now, METEO_PAR_MINUTE, PAR_JOUR);
  const quota = new PhraseQuota(deps.now ?? Date.now, deps.parMinute ?? AUTRES_PAR_MINUTE, PAR_JOUR);
  if (porte === "site") router.use("/meteo", json({ limit: METEO_CORPS_MAX }));

  const prendre = (req: Request, res: Response, q2: PhraseQuota = quota): QuiMeteo | undefined => {
    const q = droitMeteo(req, res, porte, deps.proprietaire(), log);
    if (!q) return undefined;
    if (!q2.take(q.cle)) {
      erreur(res, 429, "too soon");
      return undefined;
    }
    return q;
  };

  router.get("/meteo", async (req, res) => {
    const q = prendre(req, res, quotaMeteo);
    if (!q) return;
    const lu = requeteSchema.safeParse(req.query);
    if (!lu.success) return erreur(res, 400, "requête refusée");
    const { lieu } = lu.data;
    const service = deps.service();
    let ici: Position | undefined;
    let enregistre: { id: string; nom: string; lat: number; lon: number } | undefined;
    if (lieu === "ici") {
      const lat = coordonnee(lu.data.lat, 90), lon = coordonnee(lu.data.lon, 180);
      if (lat === undefined || lon === undefined) return erreur(res, 400, "requête refusée");
      ici = { lat, lon };
    } else if (lieu !== "maison") {
      if (!UUID.test(lieu)) return erreur(res, 400, "requête refusée");
      enregistre = deps.lieux.trouver(q.personne, lieu);
      if (!enregistre) return erreur(res, 404, "lieu inconnu");
    }
    if (!service?.pret) {
      log(`[meteo] ${q.qui} : météo indisponible (igor-geo non réglé)`);
      return erreur(res, 503, "météo indisponible");
    }

    type Issue = { meteo: Meteo | null; inconnue?: boolean; proche?: boolean };
    const calcul = async (): Promise<Issue> => {
      if (lieu === "maison") {
        const m = await service.deLaMaison();
        return m.position ? { meteo: m.meteo } : { meteo: null, inconnue: true };
      }
      if (ici) {
        const [meteo, maison] = await Promise.all([service.pour(ici), service.maison()]);
        // Carreau contre carreau : la réponse est la même pour toute position du même centième.
        const carreau = (p: Position) => ({ lat: centieme(p.lat), lon: centieme(p.lon) });
        return { meteo, proche: !!maison && distanceM(carreau(ici), carreau(maison)) <= PROCHE_MAISON_M };
      }
      return { meteo: await service.pour(enregistre!) };
    };
    let issue: Issue | undefined;
    try {
      issue = await avant(calcul(), delai);
    } catch {
      issue = undefined;
    }
    if (issue?.inconnue) return erreur(res, 404, "position inconnue");
    if (!issue?.meteo) {
      log(`[meteo] ${q.qui} : météo indisponible`);
      return erreur(res, 503, "météo indisponible");
    }
    const m = issue.meteo;
    if (lieu === "maison") return void res.json(reponse("maison", "Maison", m));
    if (ici) return void res.json(reponse("ici", m.lieu, m, { procheMaison: issue.proche === true }));
    res.json(reponse(enregistre!.id, enregistre!.nom, m));
  });

  router.get("/meteo/lieux", (req, res) => {
    const q = prendre(req, res);
    if (!q) return;
    res.json({ lieux: deps.lieux.lister(q.personne) });
  });

  router.post("/meteo/lieux", (req, res) => {
    const q = prendre(req, res);
    if (!q) return;
    const corps = lieuSchema.safeParse(corpsDe(req));
    if (!corps.success) return erreur(res, 400, "requête refusée");
    let r: ReturnType<LieuxMeteo["ajouter"]>;
    try {
      r = deps.lieux.ajouter(q.personne, corps.data.nom, corps.data.lat, corps.data.lon);
    } catch {
      log(`[meteo] ${q.qui} : lieu non enregistré (écriture impossible)`);
      return erreur(res, 500, "lieu non enregistré");
    }
    if (!r.ok) return erreur(res, r.erreur === "trop" ? 409 : 400, r.erreur === "trop" ? "trop de lieux" : "requête refusée");
    log(`[meteo] ${q.qui} : lieu enregistré`);
    res.json({ id: r.id });
  });

  router.delete("/meteo/lieux/:id", (req, res) => {
    const q = prendre(req, res);
    if (!q) return;
    const id = String(req.params.id);
    let retire = false;
    try {
      retire = UUID.test(id) && deps.lieux.retirer(q.personne, id);
    } catch {
      return erreur(res, 500, "lieu non retiré");
    }
    if (!retire) return erreur(res, 404, "lieu inconnu");
    log(`[meteo] ${q.qui} : lieu retiré`);
    res.json({ ok: true });
  });

  router.get("/meteo/chercher", async (req, res) => {
    const q = prendre(req, res);
    if (!q) return;
    const brut = req.query.q;
    const texte = typeof brut === "string" ? brut.trim() : "";
    if (Object.keys(req.query).some((k) => k !== "q") || Array.from(texte).length < 2 || Array.from(texte).length > 80 || /[\u0000-\u001f\u007f]/.test(texte)) return erreur(res, 400, "requête refusée");
    const service = deps.service();
    let lieux: Awaited<ReturnType<ServiceMeteo["chercher"]>> | undefined;
    try {
      lieux = service?.pret ? await avant(service.chercher(texte), delai) : undefined;
    } catch {
      lieux = undefined;
    }
    if (!lieux) {
      log(`[meteo] ${q.qui} : recherche de lieux indisponible`);
      return erreur(res, 503, "recherche indisponible");
    }
    res.json({ ok: true, lieux });
  });
}
