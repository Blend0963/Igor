/**
 * Les routes du carnet des trajets et du plein saisi au téléphone (croquis 147, C et § 5 ; conception
 * `architecture/2026-12-19-api-peages-fin-de-trajet-plein.md` dans l'atelier), sur la porte des applications :
 *
 *   POST   /voiture/trajets       la part du téléphone (rôle `phone: "tout"`, avec propriétaire) → {ok, deja}
 *   GET    /voiture/trajets?avant=&n=   → {trajets, suite}       (téléphone ou autoradio de la personne)
 *   GET    /voiture/trajets/:id   → {trajet: {…, points ≤ 300}}  (idem ; 404 inconnu ou d'un autre)
 *   DELETE /voiture/trajets/:id   → {ok: true}                    (téléphone seulement ; ?paiements=1 : ses péages payés aussi)
 *   GET    /voiture/depenses      → {mois: [{mois, peagesEur, carburantEur}]}  (téléphone ou autoradio ; croquis 244)
 *   POST   /voiture/peages        {v: 1, id: 32 hex, eur, a, nom?} : un péage payé au badge → {ok, deja} (téléphone seulement)
 *   POST   /voiture/cout          {v: 1, debut, peages} : les péages du trajet en cours (téléphone seulement)
 *   GET    /voiture/cout          → {trajet: {debut, peages} | null, prixLitre}  (téléphone ou autoradio)
 *   GET    /voiture/pompe         → {plein, km, litres, montant, note}  (idem ; croquis 242)
 *   POST   /voiture/pompe         {v: 1, eur} : le montant payé, pour l'autoradio (téléphone seulement)
 *   POST   /voiture/plein         {v: 1, id: 32 hex, litres, prix_litre?, km} → {ok, deja} (téléphone seulement)
 *
 * Erreurs `{ok: false, error}` : 400 `requête refusée` | `non réglé`, 403 `not allowed`, 404 `inconnu`,
 * 429 `too soon`, 502 `maison injoignable`, 503 `non réglé` (pas de carnet). Le journal ne dit ni lieu,
 * ni position, ni montant, ni volume.
 */
import { join } from "node:path";
import type { Request, Response, Router } from "express";
import { z } from "zod";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import type { HaGate } from "./router.js";
import { roleRecoitCle } from "./cle-degradee.js";
import { FileVue } from "./voiture-relais.js";
import type { VoitureReglages } from "./app-voiture.js";
import { faitPlein, pleinSchema, PLEIN_PAR_JOUR, PLEIN_PAR_MINUTE, type Plein } from "./voiture-plein.js";
import { montantSchema, Pompe } from "./voiture-pompe.js";
import { correctionPleins, kilometres, litresEstimes, pleinsConnus, prixDuLitre } from "./voiture-carnet.js";
import { CoutEnCours, coutSchema, paiementSchema } from "./voiture-peages.js";
import type { RelevesVoiture } from "./voiture-releves.js";
import { lireTrajetTelephone, TRAJETS_PAR_HEURE, type PrixLitre, type TrajetsVoiture } from "./voiture-trajets.js";

export interface TrajetsDeps {
  trajets?: TrajetsVoiture;
  /** La correction de la consommation, et le relevé effacé avec son trajet. */
  releves?: Pick<RelevesVoiture, "correction" | "effacer">;
  ha: Pick<HaGate, "call" | "states">;
  /** Le plein en cours, partagé entre le téléphone et l'autoradio. */
  pompe?: Pompe;
  /** Les péages du trajet en cours. */
  cout?: CoutEnCours;
  reglages?: () => VoitureReglages | undefined;
  dossier?: string;
  now?: () => number;
  log: (line: string) => void;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
}

type Signe = Request & { device?: Device; role?: Role };

const pleinTelSchema = pleinSchema.extend({ v: z.literal(1), id: z.string().regex(/^[0-9a-f]{32}$/) }).strict();
const listeSchema = z.object({
  avant: z.string().regex(/^\d{1,14}$/).transform(Number).optional(),
  n: z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.number().int().min(1).max(100)).optional(),
}).strict();

export function appVoitureTrajetsRoutes(router: Router, deps: TrajetsDeps): void {
  const now = deps.now ?? Date.now;
  const log = deps.log;
  const refus = (res: Response, status: number, error: string) => { res.status(status).json({ ok: false, error }); };
  const vue = new FileVue(deps.dossier ? join(deps.dossier, "voiture-plein-telephone.json") : undefined, now, log);

  /** Le téléphone de la personne (`phone: "tout"` avec propriétaire), ou 403. */
  const telephone = (req: Signe, res: Response): (Device & { owner: string }) | undefined => {
    const d = req.device;
    if (!d || req.role?.phone !== "tout" || !d.owner) {
      log(`[voiture] ${d?.id ?? "?"} (${d?.role ?? "?"}) : REFUSÉ (carnet des trajets : pas un téléphone avec propriétaire)`);
      refus(res, 403, "not allowed");
      return undefined;
    }
    return d as Device & { owner: string };
  };
  /** Le téléphone ou l'autoradio de la personne (jamais un rôle à vues), ou 403. */
  const lecteur = (req: Signe, res: Response): (Device & { owner: string }) | undefined => {
    const d = req.device;
    if (!d || !roleRecoitCle(req.role) || !d.owner) {
      log(`[voiture] ${d?.id ?? "?"} (${d?.role ?? "?"}) : REFUSÉ (lecture du carnet des trajets)`);
      refus(res, 403, "not allowed");
      return undefined;
    }
    return d as Device & { owner: string };
  };

  const fenetres = new Map<string, number[]>();
  const compte = (key: string, limites: Array<[number, number]>, noter = true): boolean => {
    const t = now();
    const garde = Math.max(...limites.map(([, ms]) => ms));
    const times = (fenetres.get(key) ?? []).filter((x) => t - x < garde && x <= t);
    const ok = limites.every(([max, ms]) => times.filter((x) => t - x < ms).length < max);
    if (ok && noter) times.push(t);
    fenetres.set(key, times);
    return ok;
  };

  /** Le prix du litre et la correction des litres, selon la maison ; sans elle, aucun prix (les péages restent), et la dernière correction connue. */
  const calcul = async (owner: string): Promise<[PrixLitre, number]> => {
    const k = (pleins: number | null | undefined) => deps.releves?.correction(owner, pleins).valeur ?? 1;
    try {
      const r = deps.reglages?.();
      if (!r?.carnet) return [() => null, k(null)];
      const states = await deps.ha.states(), pleins = r.carnet.pleins ? pleinsConnus(states, r) : [];
      return [(a) => prixDuLitre(pleins, a), k(correctionPleins(states, r))];
    } catch { return [() => null, k(undefined)]; }
  };

  const cout = deps.cout ?? new CoutEnCours(now);
  router.post("/voiture/peages", (req: Signe, res: Response) => {
    const d = telephone(req, res);
    if (!d) return;
    if (!deps.trajets) { refus(res, 503, "non réglé"); return; }
    const p = paiementSchema.safeParse(deps.bodyOf(req));
    if (!p.success) { refus(res, 400, "requête refusée"); return; }
    if (!compte(`peages:${d.id}`, [[TRAJETS_PAR_HEURE, 3_600_000]])) { refus(res, 429, "too soon"); return; }
    const r = deps.trajets.ajouterPaiement(d.owner, p.data);
    if (r === "ok") log(`[voiture] ${d.id} : péage payé rangé`);
    res.json({ ok: true, deja: r === "deja" });
  });
  router.get("/voiture/depenses", async (req: Signe, res: Response) => {
    const d = lecteur(req, res);
    if (!d) return;
    if (!deps.trajets) { refus(res, 503, "non réglé"); return; }
    if (!compte(`trajets-lire:${d.id}`, [[60, 60_000]])) { refus(res, 429, "too soon"); return; }
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, mois: deps.trajets.depenses(d.owner, ...(await calcul(d.owner))) });
  });
  router.post("/voiture/cout", (req: Signe, res: Response) => {
    const d = telephone(req, res);
    if (!d) return;
    const c = coutSchema.safeParse(deps.bodyOf(req));
    if (!c.success) { refus(res, 400, "requête refusée"); return; }
    if (!compte(`cout:${d.id}`, [[20, 60_000]])) { refus(res, 429, "too soon"); return; }
    cout.recoit(d.owner, c.data);
    res.json({ ok: true });
  });
  router.get("/voiture/cout", async (req: Signe, res: Response) => {
    const d = lecteur(req, res);
    if (!d) return;
    if (!compte(`cout-lire:${d.id}`, [[20, 60_000]])) { refus(res, 429, "too soon"); return; }
    const [prix] = await calcul(d.owner);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, at: now(), trajet: cout.vue(d.owner), prixLitre: prix(now()) });
  });

  router.post("/voiture/trajets", (req: Signe, res: Response) => {
    const d = telephone(req, res);
    if (!d) return;
    if (!deps.trajets) { refus(res, 503, "non réglé"); return; }
    const t = lireTrajetTelephone(deps.bodyOf(req));
    if (!t) { refus(res, 400, "requête refusée"); return; }
    if (!compte(`trajets:${d.id}`, [[TRAJETS_PAR_HEURE, 3_600_000]])) { refus(res, 429, "too soon"); return; }
    const r = deps.trajets.ajouterTelephone(d.owner, t);
    if (r === "ok") log(`[voiture] ${d.id} : trajet du téléphone rangé`);
    res.json({ ok: true, deja: r === "deja" });
  });

  router.get("/voiture/trajets", async (req: Signe, res: Response) => {
    const d = lecteur(req, res);
    if (!d) return;
    if (!deps.trajets) { refus(res, 503, "non réglé"); return; }
    const q = listeSchema.safeParse(req.query);
    if (!q.success) { refus(res, 400, "requête refusée"); return; }
    if (!compte(`trajets-lire:${d.id}`, [[60, 60_000]])) { refus(res, 429, "too soon"); return; }
    res.setHeader("Cache-Control", "no-store");
    res.json(deps.trajets.liste(d.owner, q.data.avant, q.data.n ?? 20, ...(await calcul(d.owner))));
  });

  router.get("/voiture/trajets/:id", async (req: Signe, res: Response) => {
    const d = lecteur(req, res);
    if (!d) return;
    if (!deps.trajets) { refus(res, 503, "non réglé"); return; }
    if (!compte(`trajets-lire:${d.id}`, [[60, 60_000]])) { refus(res, 429, "too soon"); return; }
    const t = deps.trajets.detail(d.owner, String(req.params.id), ...(await calcul(d.owner)));
    if (!t) { refus(res, 404, "inconnu"); return; }
    res.setHeader("Cache-Control", "no-store");
    res.json({ trajet: t });
  });

  router.delete("/voiture/trajets/:id", (req: Signe, res: Response) => {
    const d = telephone(req, res);
    if (!d) return;
    if (!deps.trajets) { refus(res, 503, "non réglé"); return; }
    if (!compte(`trajets-geste:${d.id}`, [[20, 60_000]])) { refus(res, 429, "too soon"); return; }
    const v = deps.releves && deps.trajets.voiture(d.owner, String(req.params.id));
    if (!deps.trajets.effacer(d.owner, String(req.params.id), req.query.paiements === "1")) { refus(res, 404, "inconnu"); return; }
    // Un trajet que le téléphone remplace (sans ?paiements=1) laisse ses relevés à la part qui vient.
    if (v && (req.query.paiements === "1" || String(req.params.id).startsWith("v-"))) deps.releves!.effacer(d.owner, v.ids, v.debut, v.fin);
    log(`[voiture] ${d.id} : trajet effacé`);
    res.json({ ok: true });
  });

  const pompe = deps.pompe ?? new Pompe(now);
  // À la pompe (croquis 242) : de quoi préremplir le plein, pour le téléphone comme pour l'autoradio.
  router.get("/voiture/pompe", async (req: Signe, res: Response) => {
    const d = lecteur(req, res);
    if (!d) return;
    if (!compte(`pompe-lire:${d.id}`, [[20, 60_000]])) { refus(res, 429, "too soon"); return; }
    const reglages = deps.reglages?.();
    let km: number | null = null, litres: number | null = null;
    // Sans la maison, le montant lu et le plein noté valent quand même.
    try {
      const states = reglages?.carnet ? await deps.ha.states() : [];
      if (reglages) { km = kilometres(states, reglages); litres = litresEstimes(states, reglages); }
    } catch { /* null */ }
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, at: now(), plein: !!reglages?.plein_script, km: km !== null && km >= 0 && km <= 999_999 ? Math.round(km) : null, litres, ...pompe.vue(d.owner) });
  });
  router.post("/voiture/pompe", (req: Signe, res: Response) => {
    const d = telephone(req, res);
    if (!d) return;
    const m = montantSchema.safeParse(deps.bodyOf(req));
    if (!m.success) { refus(res, 400, "requête refusée"); return; }
    if (!compte(`pompe:${d.id}`, [[10, 60_000]])) { refus(res, 429, "too soon"); return; }
    pompe.montant(d.owner, m.data.eur);
    res.json({ ok: true });
  });

  const enCours = new Set<string>();
  router.post("/voiture/plein", async (req: Signe, res: Response) => {
    const d = telephone(req, res);
    if (!d) return;
    const p = pleinTelSchema.safeParse(deps.bodyOf(req));
    if (!p.success) { refus(res, 400, "requête refusée"); return; }
    const { id, v: _v, ...plein } = p.data;
    if (vue.vu(id)) { res.json({ ok: true, deja: true }); return; }
    if (!(compte(`plein-jour:${d.id}`, PLEIN_PAR_JOUR, false) && compte(`plein:${d.id}`, PLEIN_PAR_MINUTE))) { refus(res, 429, "too soon"); return; }
    if (enCours.has(id)) { refus(res, 429, "too soon"); return; }
    enCours.add(id);
    try {
      const r = await faitPlein(deps.ha, deps.reglages?.(), plein as Plein);
      if (!r.ok) {
        log(`[voiture] ${d.id} : plein du téléphone ${r.status} « ${r.error} » : ${r.cause}`);
        refus(res, r.status, r.error);
        return;
      }
      vue.note(id);
      pompe.noter(d.owner, plein as Plein, true);
      fenetres.set(`plein-jour:${d.id}`, [...(fenetres.get(`plein-jour:${d.id}`) ?? []), now()]);
      log(`[voiture] ${d.id} : plein enregistré depuis le téléphone`);
      res.json({ ok: true, deja: false });
    } finally {
      enCours.delete(id);
    }
  });
}
