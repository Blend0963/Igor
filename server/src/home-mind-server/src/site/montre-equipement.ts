/**
 * Le casier, partie 2 (conception `architecture/2026-12-20-sport-dans-igor-sport.md` dans l'atelier) : l'équipement
 * porté pendant une séance et le set prévu pour une sortie. Le calcul est dans montre-bilan.ts (`equipementDe`) ;
 * monté par app-montre.ts sur les deux portes, à côté des gestes (le navigateur exige X-Igor-Site: 1).
 *
 *   GET  /montre/seance/:id/equipement → {set: id | null, objets: [id], source: objets|set|un|prevu|defaut|places}
 *   POST /montre/seance/:id/equipement {set?: id | null, objets?: [id] ≤ 20 | null} (zod strict ; absent = null)
 *        → {ok: true, set, objets, source} ; les deux à null : retour au choix par défaut ; remplace l'ancien choix
 *        d'un seul objet. 400 « requête refusée » | « set inconnu » | « matériel inconnu », 404 « introuvable »,
 *        507 carnet plein.
 *   GET  /montre/set-prevu?jour=AAAA-MM-JJ&sport=<catégorie> → {set: id | null}
 *   POST /montre/set-prevu {jour, sport, set: id | null} (zod strict) → {ok: true, set} : « Je prends ce set » de
 *        Sorties ; la première séance de ce sport ce jour-là (heure de la maison) le reçoit. Jour d'hier à dans
 *        60 jours (400 sinon) ; les jours de plus de 60 jours sont oubliés.
 *
 * Règle de la santé : rien vers Home Assistant, le mur ni la mémoire ; le journal ne dit ni set, ni objet, ni jour.
 */
import type { Request, Response, Router } from "express";
import { z } from "zod";
import type { CarnetMontre, SeanceLue } from "./montre-carnet.js";
import { ChoixMateriel, equipementDe, ID_MATERIEL, premiersDuJour, SET_OBJETS_MAX } from "./montre-bilan.js";
import { dateLocale } from "./montre-calculs.js";
import { DATE, ID_SEANCE } from "./montre-contrat.js";
import { CATEGORIES } from "./montre-etiquettes.js";

const J = 86_400_000;
export const PREVU_JOURS_MAX = 60;

export interface EquipementPorte {
  carnet: (req: Request, res: Response) => CarnetMontre | undefined;
  now: () => number;
  cle: (req: Request) => string;
  corps: (req: Request) => unknown;
  fuseau: () => string;
  log: (l: string) => void;
}

const equipementSchema = z.object({
  set: z.string().regex(ID_MATERIEL).nullable().optional(),
  objets: z.array(z.string().regex(ID_MATERIEL)).max(SET_OBJETS_MAX).nullable().optional(),
}).strict();
const prevuSchema = z.object({
  jour: z.string().regex(DATE),
  sport: z.enum(CATEGORIES),
  set: z.string().regex(ID_MATERIEL).nullable(),
}).strict();

export function equipementRoutes(router: Router, p: EquipementPorte): void {
  const erreur = (res: Response, s: number, mot: string) => void res.status(s).json({ ok: false, error: mot });

  /** L'équipement lu d'une séance : les séances du même jour disent si elle est la première de son sport. */
  const lire = (c: CarnetMontre, s: SeanceLue) => {
    const r = c.lireReglages();
    const choix = new ChoixMateriel(c.base).tous();
    const tz = p.fuseau();
    const jour = dateLocale(s.debut, tz);
    const memeJour = [s, ...c.lireSeances(s.debut + J, 50).filter((x) => x.id !== s.id && dateLocale(x.debut, tz) === jour)];
    const prevu = premiersDuJour(memeJour, choix.prevus, tz).get(s.id);
    return equipementDe(s, { materiel: r.materiel ?? [], sets: r.sets ?? [] }, choix, prevu);
  };

  router.get("/montre/seance/:id/equipement", (req, res) => {
    const c = p.carnet(req, res);
    if (!c) return;
    const id = String(req.params.id);
    const s = ID_SEANCE.test(id) ? c.lireSeance(id) : undefined;
    if (!s) return void erreur(res, 404, "introuvable");
    res.setHeader("Cache-Control", "private, no-store");
    res.json(lire(c, s));
  });

  router.post("/montre/seance/:id/equipement", (req, res) => {
    const c = p.carnet(req, res);
    if (!c) return;
    const id = String(req.params.id);
    const b = equipementSchema.safeParse(p.corps(req));
    if (!ID_SEANCE.test(id) || !b.success) return void erreur(res, 400, "requête refusée");
    const s = c.lireSeance(id);
    if (!s) return void erreur(res, 404, "introuvable");
    const r = c.lireReglages();
    const set = b.data.set ?? null, objets = b.data.objets ?? null;
    if (set !== null && !(r.sets ?? []).some((x) => x.id === set)) return void erreur(res, 400, "set inconnu");
    if (objets !== null && objets.some((o) => !(r.materiel ?? []).some((m) => m.id === o))) return void erreur(res, 400, "matériel inconnu");
    if (c.plein()) return void erreur(res, 507, "carnet plein");
    new ChoixMateriel(c.base).poserEquipement(id, { set, objets: objets === null ? null : [...new Set(objets)] });
    p.log(`[montre] ${p.cle(req)} : équipement d'une séance choisi`);
    res.json({ ok: true, ...lire(c, s) });
  });

  const jourPermis = (jour: string): boolean => {
    const tz = p.fuseau();
    return jour >= dateLocale(p.now() - J, tz) && jour <= dateLocale(p.now() + PREVU_JOURS_MAX * J, tz);
  };

  router.get("/montre/set-prevu", (req, res) => {
    const c = p.carnet(req, res);
    if (!c) return;
    const jour = typeof req.query.jour === "string" ? req.query.jour : "";
    const sport = typeof req.query.sport === "string" ? req.query.sport : "";
    if (!DATE.test(jour) || !(CATEGORIES as readonly string[]).includes(sport)) return void erreur(res, 400, "requête refusée");
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ set: new ChoixMateriel(c.base).tous().prevus.get(`${jour}|${sport}`) ?? null });
  });

  router.post("/montre/set-prevu", (req, res) => {
    const c = p.carnet(req, res);
    if (!c) return;
    const b = prevuSchema.safeParse(p.corps(req));
    if (!b.success || !jourPermis(b.data.jour)) return void erreur(res, 400, "requête refusée");
    if (b.data.set !== null && !(c.lireReglages().sets ?? []).some((x) => x.id === b.data.set)) return void erreur(res, 400, "set inconnu");
    if (c.plein()) return void erreur(res, 507, "carnet plein");
    new ChoixMateriel(c.base).poserPrevu(b.data.jour, b.data.sport, b.data.set, dateLocale(p.now() - PREVU_JOURS_MAX * J, p.fuseau()));
    p.log(`[montre] ${p.cle(req)} : set prévu ${b.data.set === null ? "retiré" : "choisi"}`);
    res.json({ ok: true, set: b.data.set });
  });
}
