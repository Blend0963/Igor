/**
 * Le plan de la maison pour la maquette du mur (croquis 193) : les murs, les meubles, la plante, la fenêtre, et la
 * place des lampes et des appareils. Il décrit un logement : il vit dans un fichier privé du dossier de données
 * (`mur_plan.json`), déposé par le propriétaire, jamais dans ce dépôt. Sans lui, le mur le dit et marche sans maquette.
 *
 *   GET /toile/plan  → { plan, rev, modifiable } ; { plan: null, modifiable: false } sans fichier (ou fichier abîmé)
 *   GET /toile/plan/appareils → { appareils } : ce qui se pose, de toutes les pièces en une fois, avec ses jetons
 *   PUT /toile/plan  { rev, emplacements, meubles } : l'écran « Placer ». Seulement la place des appareils et des
 *                    meubles : les murs, les hauteurs, les noms et les meubles `fixe` ne changent que par le fichier.
 *
 * L'application a les mêmes trois routes par sa propre porte, signée : /site/app/toile/plan (app-router.ts, croquis 208).
 *
 * Écrire : le propriétaire d'Igor, clé en place ; jamais verrouillé, en alarme ni en mode invité (403). `rev` est
 * l'empreinte du fichier lu : un plan remplacé entre-temps n'est pas écrasé (409). Le fichier est relu quand il change,
 * sans redémarrer. Le journal ne dit ni place ni nom.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express, { type Request, type Response, type Router } from "express";
import { z } from "zod";
import type { Role } from "../roles.js";

export const FICHIER_PLAN = "mur_plan.json";
export const ECRITURES_PAR_MINUTE = 10;
/** Ce qui se pose sur la maquette. Ni serrure ni alarme : elles gardent leur question dans la Maison. */
export const PLACABLES = ["light", "switch", "fan", "cover", "media_player", "climate", "humidifier", "vacuum"] as const;
/** La voix d'Igor : une pastille du mur, pas une entité de la maison. Elle se pose et se retire, et ne commande rien. */
export const VOIX_IGOR = { entite: "igor.voix", nom: "Voix d'Igor", domaine: "igor", etat: "on" } as const;
const TAILLE_MAX = 256 * 1024;
/** Le plus grand corps d'une écriture. */
export const PLAN_CORPS_MAX = 64 * 1024;

const n = z.number().min(-50).max(4000);
const rect = z.tuple([n, n, n, n]).refine(([x0, y0, x1, y1]) => x1 > x0 && y1 > y0);
const hauteur = z.number().min(0).max(400);
const boite = z.tuple([n, n, n, n, hauteur, hauteur, z.number().min(0.1).max(3)]).refine((b) => b[2] > b[0] && b[3] > b[1] && b[5] > b[4]);
const nom = z.string().trim().min(1).max(40).regex(/^[^\u0000-\u001f\u007f-\u009f]*$/);
const entite = z.string().max(120).regex(new RegExp(`^(?:(?:${PLACABLES.join("|")})\\.[a-z0-9_]+|igor\\.voix)$`));
const emplacements = z.record(entite, z.strictObject({ x: n, y: n, z: hauteur })).refine((e) => Object.keys(e).length <= 120);
const schema = z.strictObject({
  v: z.literal(1),
  /** Le tour extérieur des murs : [x0, y0, x1, y1], dans l'unité du plan (300 à 1 800 de côté). */
  cadre: rect.refine(([x0, y0, x1, y1]) => [x1 - x0, y1 - y0].every((l) => l >= 300 && l <= 1800)),
  hauteur: z.number().min(40).max(300),
  murs: z.array(rect).max(80),
  /** Ce qui arrête la lumière en plus des murs (un placard jusqu'au plafond). */
  ombres: z.array(rect).max(20).optional(),
  /** L'ouverture dans un mur extérieur : le jour y entre, le volet la ferme. */
  fenetre: rect.optional(),
  plante: z.tuple([n, n]).optional(),
  meubles: z.array(z.strictObject({ nom, fixe: z.boolean().optional(), boites: z.array(boite).min(1).max(20) })).max(60),
  /** Le nom des endroits, dit par « Placer » ; le premier qui contient le point l'emporte. */
  pieces: z.array(z.strictObject({ nom, boite: rect })).max(30).optional(),
  emplacements,
});
export type PlanMaison = z.infer<typeof schema>;
type Cadre = PlanMaison["cadre"];

const contient = (c: Cadre, r: readonly number[]): boolean => r[0] >= c[0] && r[1] >= c[1] && r[2] <= c[2] && r[3] <= c[3];
const place = (c: Cadre, x: number, y: number): boolean => contient(c, [x, y, x, y]);

/** Le plan validé, ou undefined : forme stricte, et tout dans le cadre. */
export function validerPlan(x: unknown): PlanMaison | undefined {
  const lu = schema.safeParse(x);
  if (!lu.success) return undefined;
  const p = lu.data, c = p.cadre, f = p.fenetre;
  if (![...p.murs, ...(p.ombres ?? []), ...p.meubles.flatMap((m) => m.boites), ...(f ? [f] : [])].every((r) => contient(c, r))) return undefined;
  if (f && f[0] !== c[0] && f[1] !== c[1] && f[2] !== c[2] && f[3] !== c[3]) return undefined;
  if (p.plante && !place(c, p.plante[0], p.plante[1])) return undefined;
  if (!Object.values(p.emplacements).every((e) => place(c, e.x, e.y))) return undefined;
  return p;
}

export interface MemoirePlan { lire: () => { plan: PlanMaison; rev: string } | undefined; ecrire: (p: PlanMaison) => string }

const empreinte = (texte: string): string => createHash("sha256").update(texte).digest("hex").slice(0, 16);

/** Le plan gardé dans son fichier, relu quand il change ; sans dossier de données, il n'y en a pas. */
export function memoirePlan(dataDir: string | undefined): MemoirePlan {
  const fichier = dataDir ? path.join(dataDir, FICHIER_PLAN) : undefined;
  let vu = "", garde: { plan: PlanMaison; rev: string } | undefined;
  return {
    lire: () => {
      if (!fichier) return undefined;
      try {
        const s = fs.statSync(fichier), cle = `${s.mtimeMs}:${s.size}:${s.ino}`;
        if (cle === vu) return garde;
        vu = cle; garde = undefined;
        if (s.size > TAILLE_MAX) return undefined;
        const texte = fs.readFileSync(fichier, "utf8"), plan = validerPlan(JSON.parse(texte));
        if (plan) garde = { plan, rev: empreinte(texte) };
      } catch (e) {
        // Absent : à relire dès qu'il arrive. Abîmé : pas de plan, jusqu'à ce qu'il change.
        if ((e as NodeJS.ErrnoException).code) vu = "";
        garde = undefined;
      }
      return garde;
    },
    ecrire: (p) => {
      if (!fichier) throw new Error("pas de dossier de données");
      const texte = JSON.stringify(p), tmp = `${fichier}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, texte, { mode: 0o600 });
      fs.renameSync(tmp, fichier);
      vu = "";
      return empreinte(texte);
    },
  };
}

/** Le plan tel qu'un lecteur le voit : sans la place de ce qu'il ne lit pas. */
export const planVu = (p: PlanMaison, lisible: (id: string) => boolean): PlanMaison =>
  ({ ...p, emplacements: Object.fromEntries(Object.entries(p.emplacements).filter(([id]) => lisible(id))) });

const corpsEcriture = z.strictObject({ rev: z.string().max(64), emplacements, meubles: z.array(z.array(rect).max(20)).max(60) });
const rond = (v: number): number => Math.round(v * 10) / 10;

/** Un appareil qui se pose sur la maquette. */
export interface Placable { entite: string; nom: string; domaine: string }

/** Parmi les appareils de la Maison, ceux qui se posent, une seule fois chacun. */
export function seulementPlacables<T extends { entite: string; domaine: string }>(l: readonly T[]): T[] {
  const vus = new Set<string>();
  return l.filter((a) => (PLACABLES as readonly string[]).includes(a.domaine) && !vus.has(a.entite) && vus.add(a.entite));
}

export interface ReponsePlan { status: number; corps: { ok: true; rev: string } | { error: string }; places?: number }

/**
 * L'écriture de « Placer », la même pour le mur et le téléphone (le droit d'écrire se vérifie avant, chacun à sa porte) :
 * [qui] : l'appareil, pour la limite par minute ; [lisible] : ce qu'il lit. Ce qu'il ne lit pas garde sa place.
 */
export function ecrivainPlan(memoire: MemoirePlan, now: () => number = Date.now) {
  const ecritures = new Map<string, number[]>();
  const non = (status: number, error: string): ReponsePlan => ({ status, corps: { error } });
  return async (qui: string, demande: unknown, lisible: () => Promise<(id: string) => boolean>): Promise<ReponsePlan> => {
    const t = now(), recentes = (ecritures.get(qui) ?? []).filter((x) => t - x < 60_000);
    if (recentes.length >= ECRITURES_PAR_MINUTE) return non(429, "trop de demandes");
    const corps = corpsEcriture.safeParse(demande);
    if (!corps.success) return non(400, "bad request");
    let voit: (id: string) => boolean;
    try { voit = await lisible(); } catch { return non(502, "maison injoignable"); }
    const lu = memoire.lire();
    if (!lu) return non(404, "pas de plan");
    if (corps.data.rev !== lu.rev) return non(409, "le plan a changé");
    const m = corps.data.meubles;
    if (m.length !== lu.plan.meubles.length || lu.plan.meubles.some((x, i) => x.boites.length !== m[i].length)) return non(400, "bad request");
    const neuf = validerPlan({
      ...lu.plan,
      meubles: lu.plan.meubles.map((x, i) => (x.fixe ? x : { ...x, boites: x.boites.map((b, k) => [...m[i][k].map(rond), ...b.slice(4)]) })),
      emplacements: {
        ...Object.fromEntries(Object.entries(lu.plan.emplacements).filter(([id]) => !voit(id))),
        ...Object.fromEntries(Object.entries(corps.data.emplacements).filter(([id]) => voit(id)).map(([id, e]) => [id, { x: rond(e.x), y: rond(e.y), z: rond(e.z) }])),
      },
    });
    if (!neuf) return non(400, "bad request");
    recentes.push(t); ecritures.set(qui, recentes);
    try {
      return { status: 200, corps: { ok: true, rev: memoire.ecrire(neuf) }, places: Object.keys(neuf.emplacements).length };
    } catch {
      return non(500, "écriture impossible");
    }
  };
}

export interface DepsPlan {
  garde: (req: Request, res: Response) => { role: Role; appareil: string } | undefined;
  /** Ce que ce rôle lit : une entité illisible n'est ni montrée, ni déplacée. */
  lisible: (role: Role) => Promise<(id: string) => boolean>;
  /** Les appareils de la Maison (toutes les pièces), chacun avec ses jetons ⚡ pour ce mur. */
  appareils?: (g: { role: Role; appareil: string }) => Promise<Array<{ entite: string; domaine: string }>>;
  proprietaireDIgor?: (appareil: string) => boolean;
  invite?: () => boolean;
  alarme?: () => boolean;
  memoire: MemoirePlan;
  now?: () => number;
  log?: (l: string) => void;
}

export function monterPlan(router: Router, d: DepsPlan): void {
  const ecrire = ecrivainPlan(d.memoire, d.now);
  const permis = (res: Response, appareil: string): boolean =>
    res.locals.murVerrouille !== true && d.alarme?.() !== true && d.invite?.() !== true && d.proprietaireDIgor?.(appareil) === true;

  const lisibleOuVoix = async (role: Role): Promise<(id: string) => boolean> => {
    const lisible = await d.lisible(role);
    return (id) => id === VOIX_IGOR.entite || lisible(id);
  };

  router.get("/toile/plan", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const g = d.garde(req, res);
    if (!g) return;
    const lu = d.memoire.lire();
    if (!lu) { res.json({ plan: null, modifiable: false }); return; }
    try {
      const lisible = await lisibleOuVoix(g.role);
      res.json({ plan: planVu(lu.plan, lisible), rev: lu.rev, modifiable: permis(res, g.appareil) });
    } catch {
      res.status(502).json({ error: "maison injoignable" });
    }
  });

  router.get("/toile/plan/appareils", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const g = d.garde(req, res);
    if (!g) return;
    try {
      res.json({ appareils: [...seulementPlacables((await d.appareils?.(g)) ?? []), VOIX_IGOR] });
    } catch {
      res.status(502).json({ error: "maison injoignable" });
    }
  });

  router.put("/toile/plan", express.json({ limit: PLAN_CORPS_MAX }), async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const g = d.garde(req, res);
    if (!g) return;
    if (!permis(res, g.appareil)) { res.status(403).json({ error: "réservé au propriétaire d'Igor" }); return; }
    if (req.headers["x-igor-site"] !== "1") { res.status(400).json({ error: "bad request" }); return; }
    const r = await ecrire(g.appareil, req.body, () => lisibleOuVoix(g.role));
    if (r.status === 200) d.log?.(`[mur] ${g.appareil}: plan enregistré (${r.places} appareils placés)`);
    res.status(r.status).json(r.corps);
  });
}
