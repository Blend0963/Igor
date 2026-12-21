/**
 * Les routes signées de la maison qui écoute (porte des applications, /site/app), montées après la signature par
 * site/app-router.ts (`maison`) :
 *   POST /igor/invite {actif: boolean}         → {ok, actif}     le téléphone du propriétaire (rôle `admin`, avec `owner`)
 *   POST /igor/sourdine {active, duree?}       → {ok, sourdine}  le même
 *   GET  /igor/maison                          → {sourdine, invite}  le même (l'état lu par l'application)
 *   POST /igor/arreter {}                      → {ok: true}      l'oreille (rôle `oreille`) : un mot d'arrêt entendu
 *   GET  /igor/alarme/photos                   → {alarme, photos} les adresses fraîches (1 h) des photos de la
 *                                                dernière alarme, pour le téléphone du propriétaire ; 404 sans alarme
 */
import type { Request, Response, Router } from "express";
import type { Signed } from "../app-signature.js";
import type { MaisonEcoute } from "./maison.js";
import { corpsInvite, corpsSourdine } from "./corps.js";

const proprietaire = (req: Signed): boolean => !!req.role?.admin && !!req.device?.owner;

export function monterMaisonApp(router: Router, corpsDe: (req: Request) => Record<string, unknown> | undefined, o: { maison: MaisonEcoute; alarme?: { photosDeLaDerniere(): { alarme: string; photos: string[] } | undefined }; log?: (l: string) => void }): void {
  const log = o.log ?? (() => {});
  const refus = (res: Response) => res.status(403).json({ error: "not allowed" });

  router.post("/igor/invite", (req: Signed, res: Response) => {
    if (!proprietaire(req)) return void refus(res);
    const lu = corpsInvite.safeParse(corpsDe(req) ?? {});
    if (!lu.success) return void res.status(400).json({ error: "bad request" });
    const r = o.maison.reglerInvite(lu.data.actif, "telephone");
    log(`[app] ${req.device!.id} (${req.role!.name}): mode invité ${lu.data.actif ? "ouvert" : "fermé"}`);
    res.json(r);
  });

  router.post("/igor/sourdine", (req: Signed, res: Response) => {
    if (!proprietaire(req)) return void refus(res);
    const lu = corpsSourdine.safeParse(corpsDe(req) ?? {});
    if (!lu.success) return void res.status(400).json({ error: "bad request" });
    res.json({ ok: true, sourdine: o.maison.reglerSourdine(lu.data.active, lu.data.duree, "bouton") });
  });

  router.get("/igor/maison", (req: Signed, res: Response) => {
    if (!proprietaire(req)) return void refus(res);
    res.json(o.maison.etatTelephone());
  });

  router.get("/igor/alarme/photos", (req: Signed, res: Response) => {
    if (!proprietaire(req)) return void refus(res);
    const d = o.alarme?.photosDeLaDerniere();
    if (!d) return void res.status(404).json({ error: "not found" });
    res.json(d);
  });

  router.post("/igor/arreter", (req: Signed, res: Response) => {
    if (!req.role?.oreille || !req.device?.owner) return void refus(res);
    o.maison.arreter("oreille");
    res.json({ ok: true });
  });
}
