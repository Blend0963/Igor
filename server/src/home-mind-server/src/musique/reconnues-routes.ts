/**
 * Les routes des musiques reconnues (contrat figé du 11 décembre 2026), sur les deux portes du site :
 * `/site/api` (le navigateur, derrière le portier) et `/site/app` (appareils signés), montées par le cœur.
 *
 * Qui : le droit des notes (notes/routes.ts `droitNotes`) ; sur la porte des applications, en plus, seulement
 * un rôle `phone: "tout"` (le téléphone) ou `vehicle` (l'autoradio), jamais un rôle à `views` (`roleRecoitCle`,
 * comme la clé des appareils) : ni le mur, ni la tablette (403). La personne ne voit que les siennes, la ligne
 * d'un autre répond 404 comme une inconnue. Le journal dit « depuis le site|le téléphone|l'autoradio ».
 *
 *   GET    /musique/reconnues?avant=<ms>&n=1..100&q=≤60&appareil=telephone|voiture|maison
 *            → { reconnues: [{id, a, titre, artiste, album, dureeS, deezer, appareil, fois}], suite: ms | null }
 *   DELETE /musique/reconnues/:id                         → { ok: true }            (404 sinon)
 *   POST   /musique/reconnues/effacer-tout {confirmer: true} → { ok: true, effaces }
 *   POST   /musique/reconnues/:id/jouer {lecteur: "media_player.…"} → { ok: true }   (porte des applications seulement)
 *            la ligne relue chez la personne (404), le lecteur montré dans les vues de l'appareil et non protégé
 *            (`lecteurs`, site/shown.ts `entitiesShown` ; 403 `not allowed`), puis le site appelle lui-même
 *            `music_assistant.play_media` {media_id: "<artiste> - <titre>" de la ligne rangée, media_type: "track"} ;
 *            Home Assistant en échec : 502 `maison injoignable`. Quota des gestes.
 *
 * Zod strict (une clé inconnue, une valeur répétée : 400). Quotas par clé (`device:<id>` ou `site:<personne>`) :
 * 60 lectures et 20 gestes par minute (429). Le journal dit qui a supprimé ou effacé, jamais un titre ni un artiste.
 */
import { json, type Request, type Response, type Router } from "express";
import { z } from "zod";
import { corpsDe, type PorteCoeur } from "../site/coeur-acces.js";
import { droitNotes } from "../notes/routes.js";
import { roleRecoitCle } from "../site/cle-degradee.js";
import type { Role } from "../site/roles.js";
import type { HaGate } from "../site/router.js";
import { APPAREILS_MUSIQUE, PAGE_MAX, type ReconnuesStore } from "./reconnues.js";

export const LECTURES_PAR_MINUTE = 60;
export const GESTES_PAR_MINUTE = 20;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface ReconnuesDeps {
  store: () => ReconnuesStore | undefined;
  proprietaire: () => string | undefined;
  log: (line: string) => void;
  now?: () => number;
  /** Jouer sur un lecteur de la maison (porte des applications) : Home Assistant et les lecteurs que montrent les vues du rôle. */
  jouer?: { ha: Pick<HaGate, "call">; lecteurs: (role: Role) => Promise<Set<string>> };
}

const entier = (max: number) => z.string().regex(/^[0-9]{1,15}$/).transform(Number).pipe(z.number().int().min(0).max(max));
const listeSchema = z.object({
  avant: entier(Number.MAX_SAFE_INTEGER).optional(),
  n: entier(PAGE_MAX).pipe(z.number().min(1)).optional(),
  q: z.string().max(60).optional(),
  appareil: z.enum(APPAREILS_MUSIQUE).optional(),
}).strict();
const effacerSchema = z.object({ confirmer: z.literal(true) }).strict();
const jouerSchema = z.object({ lecteur: z.string().max(255).regex(/^media_player\.[a-z0-9_]+$/) }).strict();

/** Une fenêtre glissante d'une minute par clé. */
class ParMinute {
  private readonly vus = new Map<string, number[]>();
  constructor(private readonly max: number, private readonly now: () => number) {}
  prendre(cle: string): boolean {
    const t = this.now();
    if (this.vus.size > 1000) for (const [k, v] of this.vus) if (!v.length || t - v[v.length - 1] >= 60_000) this.vus.delete(k);
    const recents = (this.vus.get(cle) ?? []).filter((x) => t - x < 60_000);
    if (recents.length >= this.max) {
      this.vus.set(cle, recents);
      return false;
    }
    recents.push(t);
    this.vus.set(cle, recents);
    return true;
  }
}

export function mountReconnues(router: Router, deps: ReconnuesDeps, porte: PorteCoeur): void {
  const log = deps.log;
  const now = deps.now ?? Date.now;
  const lectures = new ParMinute(LECTURES_PAR_MINUTE, now);
  const gestes = new ParMinute(GESTES_PAR_MINUTE, now);
  if (porte === "site") router.use("/musique/reconnues", json({ limit: "4kb" }));

  /** Le magasin et le demandeur, le quota pris ; undefined quand la réponse est partie. */
  const prendre = (req: Request, res: Response, quota: ParMinute) => {
    const store = deps.store();
    if (!store) {
      res.status(503).json({ error: "musiques reconnues indisponibles" });
      return undefined;
    }
    const d = droitNotes(req, res, porte, deps.proprietaire(), log, "musique");
    if (!d) return undefined;
    if (porte === "app" && !roleRecoitCle(d.role)) {
      log(`[musique] ${d.appareil?.id ?? "?"} (${d.role.name}): REFUSED the reconnues (not a phone nor a car)`);
      res.status(403).json({ error: "not allowed" });
      return undefined;
    }
    const cle = d.appareil ? `device:${d.appareil.id}` : `site:${d.personne}`;
    if (!quota.prendre(cle)) {
      res.status(429).json({ error: "trop de demandes" });
      return undefined;
    }
    res.setHeader("Cache-Control", "no-store");
    const depuis = d.appareil ? (d.role.vehicle ? "l'autoradio" : "le téléphone") : "le site";
    return { store, d, depuis };
  };

  router.get("/musique/reconnues", (req, res) => {
    const p = prendre(req, res, lectures);
    if (!p) return;
    const lu = listeSchema.safeParse(req.query);
    if (!lu.success) {
      res.status(400).json({ error: "requête mal formée" });
      return;
    }
    res.json(p.store.lister(p.d.personne, lu.data));
  });

  router.delete("/musique/reconnues/:id", (req, res) => {
    const p = prendre(req, res, gestes);
    if (!p) return;
    const id = String(req.params.id ?? "");
    if (!ID.test(id) || !p.store.supprimer(p.d.personne, id)) {
      res.status(404).json({ error: "musique inconnue" });
      return;
    }
    log(`[musique] reconnue ${id} supprimée par ${p.d.qui} depuis ${p.depuis}`);
    res.json({ ok: true });
  });

  router.post("/musique/reconnues/effacer-tout", (req, res) => {
    const p = prendre(req, res, gestes);
    if (!p) return;
    const b = corpsDe(req);
    if (!b || !effacerSchema.safeParse(b).success) {
      res.status(400).json({ error: "requête mal formée : {confirmer: true}" });
      return;
    }
    const effaces = p.store.effacerTout(p.d.personne);
    log(`[musique] ${effaces} reconnue(s) effacée(s) par ${p.d.qui} depuis ${p.depuis}`);
    res.json({ ok: true, effaces });
  });

  if (porte !== "app") return;
  router.post("/musique/reconnues/:id/jouer", async (req, res) => {
    const p = prendre(req, res, gestes);
    if (!p) return;
    const b = corpsDe(req);
    const lu = b ? jouerSchema.safeParse(b) : undefined;
    if (!lu?.success) {
      res.status(400).json({ error: "requête mal formée : {lecteur: \"media_player.…\"}" });
      return;
    }
    const id = String(req.params.id ?? "");
    const ligne = ID.test(id) ? p.store.lire(p.d.personne, id) : undefined;
    if (!ligne) {
      res.status(404).json({ error: "musique inconnue" });
      return;
    }
    const { lecteur } = lu.data;
    const jouer = deps.jouer;
    const montres = jouer ? await jouer.lecteurs(p.d.role).catch(() => new Set<string>()) : new Set<string>();
    if (!jouer || !montres.has(lecteur)) {
      log(`[musique] ${p.d.qui}: REFUSED playing on ${lecteur} (not shown in its views)`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const mediaId = ligne.artiste ? `${ligne.artiste} - ${ligne.titre}` : ligne.titre;
    try {
      await jouer.ha.call("music_assistant", "play_media", [lecteur], { media_id: mediaId, media_type: "track" });
    } catch {
      res.status(502).json({ error: "maison injoignable" });
      return;
    }
    log(`[musique] reconnue ${id} jouée sur ${lecteur} par ${p.d.qui} depuis ${p.depuis}`);
    res.json({ ok: true });
  });
}
