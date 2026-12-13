/**
 * Le pont entre le mur et l'ordinateur (conception du 12 décembre 2026 § 4, croquis 131) : une boîte par personne,
 * gardée 24 h, 20 éléments au plus (les plus anciens partent). Sur l'ordinateur, la page « Pont » du site
 * (`/site/pont`, derrière le portier comme toutes les pages du site) : coller un texte ou un lien, déposer un
 * fichier, capturer l'écran ; ce qui vient du mur y porte « Venu du mur ».
 *
 * En mémoire seulement (un redémarrage vide la boîte) ; fichiers de 5 Mo au plus, 40 Mo en tout.
 *
 * Site (`/site/api/pont…`, la personne connectée, jamais un rôle d'appareil, `X-Igor-Site` sur les gestes) :
 *   GET    /pont                     → {elements: [{id, a, sorte, de, texte?, nom?, type?, taille?}]}
 *   POST   /pont {texte}             → {ok, id}
 *   PUT    /pont/fichier?nom=        (octets bruts, Content-Type image/png|jpeg|webp|gif ou application/pdf, ou text/plain) → {ok, id}
 *   GET    /pont/:id/fichier         → les octets (en téléchargement, CSP sandbox)
 *   DELETE /pont/:id                 → {ok}
 * Mur (`/site/app/mur/api/toile/pont…`, rôle `wall`, clé présente ; la personne : le propriétaire du mur) :
 *   GET  /toile/pont                 → les éléments venus de l'ordinateur (texte et images)
 *   POST /toile/pont {texte}         → {ok, id} (« Vers l'ordinateur »)
 *   GET  /toile/pont/:id/fichier     → une image (seulement une image)
 * Le journal dit « élément déposé (site|mur) », jamais un texte ni un nom de fichier.
 */
import { randomUUID } from "node:crypto";
import { json, raw, Router, type Request, type Response } from "express";

export const PONT_MS = 24 * 3600_000;
export const PONT_MAX = 20;
export const FICHIER_MAX = 5 * 1024 * 1024;
export const TOTAL_MAX = 40 * 1024 * 1024;
const TYPES = /^(image\/(png|jpeg|webp|gif)|application\/pdf|text\/plain)$/;

export interface ElementPont {
  id: string;
  a: number;
  sorte: "texte" | "lien" | "fichier";
  de: "mur" | "site";
  texte?: string;
  nom?: string;
  type?: string;
  taille?: number;
}

export class Pont {
  private boites = new Map<string, Array<ElementPont & { corps?: Buffer }>>();
  constructor(private readonly now: () => number = Date.now) {}

  private boite(p: string): Array<ElementPont & { corps?: Buffer }> {
    const t = this.now();
    const b = (this.boites.get(p) ?? []).filter((e) => t - e.a < PONT_MS);
    this.boites.set(p, b);
    return b;
  }

  private total(): number {
    let n = 0;
    for (const b of this.boites.values()) for (const e of b) n += e.corps?.length ?? 0;
    return n;
  }

  liste(p: string): ElementPont[] {
    return this.boite(p).map(({ corps: _c, ...e }) => e).reverse();
  }

  deposerTexte(p: string, texte: string, de: "mur" | "site"): ElementPont | undefined {
    const t = texte.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, 20_000);
    if (!t) return undefined;
    const lien = /^https:\/\/\S+$/.test(t) && t.length <= 2000;
    return this.ajouter(p, { id: randomUUID(), a: this.now(), sorte: lien ? "lien" : "texte", de, texte: t });
  }

  deposerFichier(p: string, nom: string, type: string, corps: Buffer, de: "mur" | "site"): ElementPont | undefined {
    if (!TYPES.test(type) || !corps.length || corps.length > FICHIER_MAX || this.total() + corps.length > TOTAL_MAX) return undefined;
    const n = nom.replace(/[\u0000-\u001f\u007f/\\<>:"|?*]/g, "_").trim().slice(0, 100) || "fichier";
    return this.ajouter(p, { id: randomUUID(), a: this.now(), sorte: "fichier", de, nom: n, type, taille: corps.length, corps });
  }

  private ajouter(p: string, e: ElementPont & { corps?: Buffer }): ElementPont {
    const b = this.boite(p);
    b.push(e);
    while (b.length > PONT_MAX) b.shift();
    const { corps: _c, ...vu } = e;
    return vu;
  }

  fichier(p: string, id: string): { nom: string; type: string; corps: Buffer } | undefined {
    const e = this.boite(p).find((x) => x.id === id);
    return e?.corps && e.type && e.nom ? { nom: e.nom, type: e.type, corps: e.corps } : undefined;
  }

  retirer(p: string, id: string): boolean {
    const b = this.boite(p);
    const i = b.findIndex((x) => x.id === id);
    if (i < 0) return false;
    b.splice(i, 1);
    return true;
  }
}

const erreur = (res: Response, code: number, error: string): void => { res.status(code).json({ ok: false, error }); };
type Demande = Request & { who?: { user: string }; role?: { device?: boolean } };
const ID = /^[0-9a-f-]{36}$/;

/** Les routes du site (porte « site » seulement). */
export function mountPontSite(router: Router, pont: Pont, log: (l: string) => void = () => {}): void {
  const personne = (req: Request, res: Response): string | undefined => {
    const r = req as Demande;
    if (!r.who || !r.role) { erreur(res, 401, "not signed in"); return undefined; }
    if (r.role.device) { erreur(res, 403, "not allowed"); return undefined; }
    if (req.method !== "GET" && req.headers["x-igor-site"] !== "1") { erreur(res, 400, "missing X-Igor-Site"); return undefined; }
    res.setHeader("Cache-Control", "no-store");
    return r.who.user;
  };
  router.get("/pont", (req, res) => {
    const p = personne(req, res);
    if (p) res.json({ elements: pont.liste(p) });
  });
  router.post("/pont", json({ limit: "64kb" }), (req, res) => {
    const p = personne(req, res);
    if (!p) return;
    const e = typeof req.body?.texte === "string" ? pont.deposerTexte(p, req.body.texte, "site") : undefined;
    if (!e) return erreur(res, 400, "requete");
    log("[pont] élément déposé (site)");
    res.json({ ok: true, id: e.id });
  });
  router.put("/pont/fichier", raw({ type: () => true, limit: FICHIER_MAX }), (req, res) => {
    const p = personne(req, res);
    if (!p) return;
    const type = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    const nom = typeof req.query.nom === "string" ? req.query.nom : "fichier";
    const e = Buffer.isBuffer(req.body) ? pont.deposerFichier(p, nom, type, req.body, "site") : undefined;
    if (!e) return erreur(res, 400, "fichier refusé");
    log("[pont] élément déposé (site)");
    res.json({ ok: true, id: e.id });
  });
  router.get("/pont/:id/fichier", (req, res) => {
    const p = personne(req, res);
    if (!p) return;
    const f = ID.test(req.params.id) ? pont.fichier(p, req.params.id) : undefined;
    if (!f) return erreur(res, 404, "introuvable");
    res.setHeader("Content-Type", f.type.startsWith("image/") ? f.type : "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(f.nom)}"`);
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.end(f.corps);
  });
  router.delete("/pont/:id", (req, res) => {
    const p = personne(req, res);
    if (!p) return;
    if (!ID.test(req.params.id) || !pont.retirer(p, req.params.id)) return erreur(res, 404, "introuvable");
    res.json({ ok: true });
  });
}

/** Les routes du mur ; `personne` rend la personne du mur (ou undefined : la réponse est partie). */
export function mountPontMur(router: Router, pont: Pont, personne: (req: Request, res: Response) => string | undefined, log: (l: string) => void = () => {}): void {
  router.get("/toile/pont", (req, res) => {
    const p = personne(req, res);
    if (!p) return;
    res.setHeader("Cache-Control", "no-store");
    res.json({ elements: pont.liste(p).filter((e) => e.de === "site" && (e.sorte !== "fichier" || e.type?.startsWith("image/"))) });
  });
  router.post("/toile/pont", json({ limit: "64kb" }), (req, res) => {
    const p = personne(req, res);
    if (!p) return;
    const e = typeof req.body?.texte === "string" ? pont.deposerTexte(p, req.body.texte, "mur") : undefined;
    if (!e) return erreur(res, 400, "requete");
    log("[pont] élément déposé (mur)");
    res.json({ ok: true, id: e.id });
  });
  router.get("/toile/pont/:id/fichier", (req, res) => {
    const p = personne(req, res);
    if (!p) return;
    const f = ID.test(req.params.id) ? pont.fichier(p, req.params.id) : undefined;
    if (!f || !f.type.startsWith("image/")) return erreur(res, 404, "introuvable");
    res.setHeader("Content-Type", f.type);
    res.setHeader("Cache-Control", "private, no-store");
    res.end(f.corps);
  });
}
