/**
 * Les routes du relevé d'un trajet, de la santé de la voiture et de l'étalonnage de la consommation (croquis 245 ;
 * conception `architecture/2026-12-31-voiture-et-garage.md` dans l'atelier), sur la porte des applications :
 *
 *   POST   /voiture/releves       {v: 1, id, gz} : le relevé d'un trajet (l'autoradio) → {ok, deja}
 *   GET    /voiture/releves/:id   ce que la voiture a dit pendant ce trajet ; ?courbes=0 : sans les relevés
 *   GET    /voiture/sante         les tendances, le diagnostic, les codes, les moments notés, les échéances
 *   DELETE /voiture/moments/:id   (téléphone seulement)
 *   POST   /voiture/etalonnage    {v: 1, trajet, l100} : la moyenne lue sur la voiture (téléphone seulement)
 *
 * Lecture : le téléphone ou l'autoradio de la personne. Erreurs : 400 `requête refusée` | `trajet trop court`, 403
 * `not allowed`, 404 `inconnu`, 429 `too soon`, 503 `non réglé`. Le journal ne dit ni code, ni texte, ni mesure.
 */
import type { Request, Response, Router } from "express";
import { z } from "zod";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import type { HaGate } from "./router.js";
import type { VoitureReglages } from "./app-voiture.js";
import { roleRecoitCle } from "./cle-degradee.js";
import { correctionPleins, lireCarnet } from "./voiture-carnet.js";
import { lireReleve, tendance, type CleTendance, type Point, type ResumeReleve } from "./voiture-releve.js";
import type { CodeGarde, RelevesVoiture } from "./voiture-releves.js";
import type { TrajetsVoiture } from "./voiture-trajets.js";

export const RELEVE_CORPS_MAX = 512 * 1024;
/** Au redémarrage, l'autoradio peut en avoir une vingtaine à envoyer. */
const RELEVES_PAR_HEURE = 60;
const ETALON_KM_MIN = 10;
/** Une horloge d'autoradio en avance au-delà : le relevé est refusé, il fausserait les tendances pour des années. */
const AVANCE_MAX_MS = 86_400_000;

export interface SanteDeps {
  trajets?: TrajetsVoiture;
  releves?: RelevesVoiture;
  ha: Pick<HaGate, "states">;
  reglages?: () => VoitureReglages | undefined;
  now?: () => number;
  log: (line: string) => void;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
}
type Signe = Request & { device?: Device; role?: Role };

const releveSchema = z.object({ v: z.literal(1), id: z.number().int().min(1).max(1e13), gz: z.string().min(8).max(RELEVE_CORPS_MAX).regex(/^[A-Za-z0-9+/]+={0,2}$/) }).strict();
const etalonSchema = z.object({ v: z.literal(1), trajet: z.string().max(80), l100: z.number().min(2).max(30) }).strict();
const arrondi = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

/** Les morceaux d'un trajet repris, en un seul résumé. */
export function reunisResumes(l: ResumeReleve[]): ResumeReleve | null {
  if (!l.length) return null;
  const max = (k: "eauMax" | "airMax") => l.reduce<number | null>((m, r) => (r[k] !== null && (m === null || r[k]! > m) ? r[k] : m), null);
  const turbo = l.reduce((m, r) => ((r.turboMax ?? -1) > (m.turboMax ?? -1) ? r : m));
  const charges = l.flatMap((r) => (r.charge === null ? [] : [r.charge]));
  const fap = l.flatMap((r) => (r.fap === null ? [] : [r.fap]));
  return {
    montee: l.find((r) => r.montee !== null)?.montee ?? null, eauMax: max("eauMax"), charge: charges.length ? arrondi(charges.reduce((a, b) => a + b, 0) / charges.length, 1) : null,
    turboMax: turbo.turboMax, turboRegime: turbo.turboRegime, airMax: max("airMax"), fap: fap.length ? fap.reduce((a, b) => a + b, 0) : null,
  };
}

export function appVoitureSanteRoutes(router: Router, deps: SanteDeps): void {
  const now = deps.now ?? Date.now;
  const refus = (res: Response, status: number, error: string) => { res.status(status).json({ ok: false, error }); };

  const garde = (permis: (r: Role | undefined) => boolean) => (req: Signe, res: Response): { d: Device & { owner: string }; trajets: TrajetsVoiture; releves: RelevesVoiture } | undefined => {
    const d = req.device;
    if (!d || !d.owner || !permis(req.role)) {
      deps.log(`[voiture] ${d?.id ?? "?"} (${d?.role ?? "?"}) : REFUSÉ (santé de la voiture)`);
      refus(res, 403, "not allowed");
      return undefined;
    }
    if (!deps.trajets || !deps.releves) { refus(res, 503, "non réglé"); return undefined; }
    res.setHeader("Cache-Control", "no-store");
    return { d: d as Device & { owner: string }, trajets: deps.trajets, releves: deps.releves };
  };
  const autoradio = garde((r) => r?.vehicle === true);
  const telephone = garde((r) => r?.phone === "tout");
  const lecteur = garde((r) => roleRecoitCle(r));

  const fenetres = new Map<string, number[]>();
  const compte = (cle: string, max: number, ms: number): boolean => {
    const t = now();
    const l = (fenetres.get(cle) ?? []).filter((x) => t - x < ms && x <= t);
    const ok = l.length < max;
    if (ok) l.push(t);
    fenetres.set(cle, l);
    return ok;
  };

  /** Les états de la maison ; undefined si elle ne répond pas ou n'est pas réglée. */
  const maison = async () => {
    const r = deps.reglages?.();
    if (!r?.carnet) return undefined;
    try { return { states: await deps.ha.states(), r }; } catch { return undefined; }
  };
  const correction = (releves: RelevesVoiture, owner: string, m: Awaited<ReturnType<typeof maison>>) => releves.correction(owner, m ? correctionPleins(m.states, m.r) : undefined);
  const avecTrajet = (t: TrajetsVoiture, owner: string, c: CodeGarde) => ({ a: c.a, code: c.code, description: c.description, attente: c.attente, trajet: t.trajetA(owner, c.a), figee: c.figee });

  router.post("/voiture/releves", (req: Signe, res: Response) => {
    const g = autoradio(req, res);
    if (!g) return;
    if (!compte(`releves:${g.d.id}`, RELEVES_PAR_HEURE, 3_600_000)) { refus(res, 429, "too soon"); return; }
    const p = releveSchema.safeParse(deps.bodyOf(req));
    const r = p.success ? lireReleve(p.data.id, p.data.gz) : undefined;
    const loin = now() + AVANCE_MAX_MS;
    if (!p.success || !r || r.id > loin || r.debut > loin || r.codes.some((c) => c.a > loin)) { refus(res, 400, "requête refusée"); return; }
    // Effacé par la personne avant que l'autoradio ne l'envoie : reçu, pas rangé.
    if (g.trajets.estEfface(g.d.owner, r.debut, r.debut + r.n * 1000)) { res.json({ ok: true, deja: true }); return; }
    const fait = g.releves.ajouter(g.d.owner, r, p.data.gz);
    if (fait === "ok") deps.log(`[voiture] ${g.d.id} : relevé d'un trajet rangé`);
    res.json({ ok: true, deja: fait === "deja" });
  });

  router.get("/voiture/releves/:id", async (req: Signe, res: Response) => {
    const g = lecteur(req, res);
    if (!g) return;
    if (!compte(`sante:${g.d.id}`, 60, 60_000)) { refus(res, 429, "too soon"); return; }
    const owner = g.d.owner, v = g.trajets.voiture(owner, String(req.params.id));
    if (!v) { refus(res, 404, "inconnu"); return; }
    const k = correction(g.releves, owner, await maison()).valeur;
    const dedans = (x: { a: number }) => x.a >= v.debut && x.a <= v.fin;
    const brute = v.km !== null && v.litres !== null && v.km >= 1 ? (v.litres / v.km) * 100 : null;
    res.json({
      ok: true, debut: v.debut, fin: v.fin, eco: v.eco, freinages: v.freinages, ralentiMin: v.ralentiMin, creux: v.creux,
      resume: reunisResumes(v.ids.flatMap((id) => g.releves.resume(owner, id) ?? [])),
      conso: brute === null ? null : { km: arrondi(v.km!, 1), brute: arrondi(brute, 1), corrigee: arrondi(brute * k, 1) },
      codes: g.releves.codes(owner).filter(dedans).map((c) => avecTrajet(g.trajets, owner, c)),
      moments: g.releves.moments(owner).filter(dedans),
      ...(req.query.courbes === "0" ? {} : { parts: v.ids.flatMap((id) => g.releves.gz(owner, id) ?? []) }),
    });
  });

  router.get("/voiture/sante", async (req: Signe, res: Response) => {
    const g = lecteur(req, res);
    if (!g) return;
    if (!compte(`sante:${g.d.id}`, 60, 60_000)) { refus(res, 429, "too soon"); return; }
    const owner = g.d.owner, m = await maison(), carnet = m ? lireCarnet(m.states, m.r) : null;
    const l = g.releves.resumes(owner), e = g.releves.etat(owner);
    const points = (k: "charge" | "montee" | "turboMax" | "airMax"): Point[] => l.flatMap(({ id, resume }) => { const v = resume[k]; return v === null ? [] : [{ a: id, v }]; });
    const series: Array<[CleTendance, Point[]]> = [["demarrage", g.trajets.creux(owner).filter((p) => p.a <= now() + AVANCE_MAX_MS)], ["charge", points("charge")], ["montee", points("montee")], ["turbo", points("turboMax")], ["air", points("airMax")]];
    res.json({
      ok: true, a: now(), trajets: l.length, depuis: l[0]?.id ?? null, km: carnet?.km ?? null, vehicule: carnet?.vehicule ?? deps.reglages?.()?.vehicule ?? null, serie: e.serie,
      tendances: series.map(([c, p]) => tendance(c, p)), diag: e.diag, efface: e.efface,
      codes: g.releves.codes(owner, 40).map((c) => avecTrajet(g.trajets, owner, c)),
      moments: g.releves.moments(owner).slice(0, 40).map((x) => ({ ...x, trajet: g.trajets.trajetA(owner, x.a) })),
      echeances: carnet?.echeances ?? [], correction: correction(g.releves, owner, m),
    });
  });

  router.delete("/voiture/moments/:id", (req: Signe, res: Response) => {
    const g = telephone(req, res);
    if (!g) return;
    if (!compte(`moments:${g.d.id}`, 30, 60_000)) { refus(res, 429, "too soon"); return; }
    if (!g.releves.effacerMoment(g.d.owner, String(req.params.id))) { refus(res, 404, "inconnu"); return; }
    res.json({ ok: true });
  });

  router.post("/voiture/etalonnage", async (req: Signe, res: Response) => {
    const g = telephone(req, res);
    if (!g) return;
    if (!compte(`etalon:${g.d.id}`, 10, 60_000)) { refus(res, 429, "too soon"); return; }
    const p = etalonSchema.safeParse(deps.bodyOf(req));
    if (!p.success) { refus(res, 400, "requête refusée"); return; }
    const owner = g.d.owner, v = g.trajets.voiture(owner, p.data.trajet);
    if (!v) { refus(res, 404, "inconnu"); return; }
    if (!v.km || !v.litres || v.km < ETALON_KM_MIN || !v.complet) { refus(res, 400, "trajet trop court"); return; }
    const m = await maison();
    if (!g.releves.etalonner(owner, p.data.l100 / ((v.litres / v.km) * 100), m ? correctionPleins(m.states, m.r) : undefined)) { refus(res, 400, "requête refusée"); return; }
    deps.log(`[voiture] ${g.d.id} : consommation étalonnée`);
    res.json({ ok: true, correction: correction(g.releves, owner, m).valeur });
  });
}
