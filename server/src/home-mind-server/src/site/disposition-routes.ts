/**
 * Modifier la page Maison depuis le téléphone (croquis 249), sur la porte des applications :
 *
 *   GET /disposition/:tableau?vue=…   ses commandes avec leur pièce, ce qui peut s'ajouter par pièce, les nouveaux
 *                                     appareils, et les écrans modifiables
 *   PUT /disposition/:tableau         { vue, version, ordre, aussi? } → { version, ailleurs } ; 409 si la disposition
 *                                     a changé entre-temps (rien n'est écrit)
 *
 * Propriétaire d'Igor seulement, depuis son appareil personnel (le téléphone). Une entité ajoutée à la tablette lui en
 * donne le droit (shown.ts) : on n'ajoute donc que ce que la maison propose (`pieces`), jamais une serrure, une alarme
 * ni une entité protégée, sur aucun écran.
 */
import type { Request, Response, Router } from "express";
import { ajouter, commandesDe, peutSAjouter, recomposer, vueModifiable } from "./disposition-ecran.js";
import { oneAtATime, type EditorOptions } from "./editor-routes.js";
import { dashboardVersion } from "./editor.js";
import type { AppareilsVus } from "./appareils-vus.js";
import type { Role } from "./roles.js";
import type { Dashboard } from "./router.js";

export interface PieceAjout { nom: string; /** Une vraie pièce de la maison ; sinon un groupe par type (« sans pièce »). */ vraie: boolean; appareils: Array<{ entite: string; nom: string; /** Masqué au mur : proposé seulement en le recherchant. */ discret?: boolean }> }
export interface DispositionDeps {
  roles: readonly Role[];
  editor?: Pick<EditorOptions, "read" | "writer" | "refresh">;
  /** Les appareils de la maison par pièce, parmi ceux que le rôle lit. */
  pieces?: (lisible: (id: string) => boolean) => Promise<PieceAjout[]>;
  vus: AppareilsVus;
  protegees?: ReadonlySet<string>;
  /** Le rôle qui demande, s'il a le droit de modifier ; undefined sinon. */
  permis(req: Request): Role | undefined;
  lisible(role: Role): Promise<(id: string) => boolean>;
  corps(req: Request): Record<string, unknown> | undefined;
  qui(req: Request): string;
  log(l: string): void;
}

interface Ecran { tableau: string; vue: string; nom: string; borne: boolean; d: Dashboard }

export function dispositionRoutes(router: Router, o: DispositionDeps): void {
  /** L'écran de celui qui demande (sa vue `demandee`), et les écrans bornés à une vue (la tablette). */
  const ecrans = async (role: Role, tableau: string, demandee: string | undefined): Promise<Ecran[]> => {
    const out: Ecran[] = [];
    const ajoute = async (nomTableau: string, r: Role, vueDemandee: string | undefined, nom: string) => {
      if (out.some((e) => e.tableau === nomTableau)) return;
      const d = await o.editor!.read(nomTableau);
      const vue = d && vueModifiable(d, r, vueDemandee);
      if (d && vue) out.push({ tableau: nomTableau, vue, nom, borne: !!r.views, d });
    };
    for (const r of o.roles) {
      if (!r.device || !r.views || r.admin || r.wall || r.vehicle) continue;
      for (const t of r.dashboards) await ajoute(t, r, undefined, r.name.charAt(0).toUpperCase() + r.name.slice(1));
    }
    const sien = role.home?.split("/")[1];
    if (sien && role.dashboards.includes(sien) && demandee !== undefined && tableau === sien) await ajoute(sien, role, demandee, "Téléphone");
    return out;
  };
  const entree = (req: Request, res: Response): Role | undefined => {
    const role = o.permis(req);
    if (!role) { res.status(403).json({ error: "not allowed" }); return undefined; }
    if (!o.editor?.writer || !o.pieces) { res.status(503).json({ error: "dispositions absentes" }); return undefined; }
    return role;
  };
  const texte = (x: unknown): string | undefined => (typeof x === "string" && /^[a-z0-9_-]{1,40}$/.test(x) ? x : undefined);
  const proposees = async (role: Role) => (await o.pieces!(await o.lisible(role)))
    .map((p) => ({ ...p, appareils: p.appareils.filter((a) => peutSAjouter(a.entite, false) && !o.protegees?.has(a.entite)) }))
    .filter((p) => p.appareils.length);

  router.get("/disposition/:tableau", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const role = entree(req, res);
    if (!role) return;
    try {
      const tableau = String(req.params.tableau);
      const tous = await ecrans(role, tableau, texte(req.query.vue));
      const e = tous.find((x) => x.tableau === tableau);
      if (!e) return void res.status(404).json({ error: "not found" });
      const pieces = await proposees(role);
      const range = new Map(pieces.flatMap((p) => p.appareils.map((a) => [a.entite, { piece: p.nom, nom: a.nom, vraie: p.vraie }] as const)));
      const neufs = o.vus.noter([...range.keys()]);
      res.json({
        version: dashboardVersion(e.d), vue: e.vue,
        commandes: commandesDe(e.d, e.vue).map((c) => {
          const r = c.entite ? range.get(c.entite) : undefined;
          const nom = c.nom ?? r?.nom;
          return { id: c.id, ...(c.entite ? { entite: c.entite } : {}), ...(nom ? { nom } : {}), piece: r?.piece ?? null };
        }),
        pieces: pieces.map((p) => ({ nom: p.nom, vraie: p.vraie, appareils: p.appareils.filter((a) => peutSAjouter(a.entite, e.borne)) })).filter((p) => p.appareils.length),
        nouveaux: [...neufs].filter(([id]) => peutSAjouter(id, e.borne)).sort((a, b) => b[1] - a[1]).slice(0, 20)
          .map(([entite, vu]) => { const r = range.get(entite)!; return { entite, nom: r.nom, vu, piece: r.vraie ? r.piece : null }; }),
        ecrans: tous.map((x) => ({ tableau: x.tableau, vue: x.vue, nom: x.nom, borne: x.borne, commandes: commandesDe(x.d, x.vue).length })),
      });
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  router.put("/disposition/:tableau", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const role = entree(req, res);
    if (!role) return;
    const corps = o.corps(req) ?? {};
    const tableau = String(req.params.tableau), vue = texte(corps.vue), ordre = corps.ordre;
    const aussi = corps.aussi ?? {};
    if (!vue || typeof corps.version !== "string" || !Array.isArray(ordre) || typeof aussi !== "object" || Array.isArray(aussi) || Object.keys(aussi as object).length > 5) {
      return void res.status(400).json({ error: "bad request" });
    }
    try {
      const tous = await ecrans(role, tableau, vue);
      const e = tous.find((x) => x.tableau === tableau && x.vue === vue);
      if (!e) return void res.status(404).json({ error: "not found" });
      const connues = new Set((await proposees(role)).flatMap((p) => p.appareils.map((a) => a.entite)));
      const bonne = (x: unknown, borne: boolean): boolean => typeof x === "string" && connues.has(x) && peutSAjouter(x, borne);
      if (ordre.some((x) => typeof x !== "string" && !bonne((x as { entite?: unknown } | null)?.entite, e.borne))) return void res.status(400).json({ error: "appareil refusé" });
      const plus = Object.entries(aussi as Record<string, unknown>).map(([t, ids]) => ({ autre: tous.find((x) => x.tableau === t && x.tableau !== tableau), ids }));
      if (plus.some((p) => !p.autre || !Array.isArray(p.ids) || p.ids.length > 40 || !p.ids.every((i) => bonne(i, p.autre!.borne)))) return void res.status(400).json({ error: "appareil refusé" });

      /** Lire, comparer, refaire, enregistrer en un seul pas par disposition. */
      const change = (nom: string, version: string | undefined, refaire: (d: Dashboard) => Dashboard | undefined) => oneAtATime(nom, async (): Promise<{ statut: number; version?: string }> => {
        const d = await o.editor!.read(nom);
        if (!d) return { statut: 502 };
        const la = dashboardVersion(d);
        if (version !== undefined && version !== la) return { statut: 409, version: la };
        const suite = refaire(d);
        if (!suite) return { statut: 400 };
        const neuve = dashboardVersion(suite);
        if (neuve === la) return { statut: 200, version: la };
        const r = await o.editor!.writer!.save(nom, d, suite);
        if (!r.ok) return { statut: r.error === "too large" ? 413 : 502 };
        o.editor!.refresh();
        o.log(`[dispositions] ${o.qui(req)}: ${nom} modifiée (${commandesDe(d, nom === tableau ? vue : tous.find((x) => x.tableau === nom)!.vue).length} → ${commandesDe(suite, nom === tableau ? vue : tous.find((x) => x.tableau === nom)!.vue).length} commandes)`);
        return { statut: 200, version: neuve };
      });
      const r = await change(tableau, corps.version, (d) => recomposer(d, vue, ordre));
      if (r.statut !== 200) return void res.status(r.statut).json({ error: r.statut === 409 ? "stale" : "refused", ...(r.version ? { version: r.version } : {}) });
      const ailleurs: Record<string, boolean> = {};
      for (const { autre, ids } of plus) ailleurs[autre!.tableau] = (await change(autre!.tableau, undefined, (d) => ajouter(d, autre!.vue, ids as string[]))).statut === 200;
      res.json({ version: r.version, ailleurs });
    } catch {
      if (!res.headersSent) res.status(502).json({ error: "home assistant unavailable" });
    }
  });
}
