/**
 * L'enceinte « Autoradio » à la porte des applications (`/site/app`), pour l'appareil du propriétaire d'Igor dont le
 * rôle porte `enceinte` : les ordres en flux, le son, et ce que l'autoradio dit jouer. Rien d'autre n'y a accès, et
 * aucune adresse de la maison n'en sort.
 */
import type { Request, Response, Router } from "express";
import { z } from "zod";
import type { Device } from "../../site/devices.js";
import type { Role } from "../../site/roles.js";
import { corpsDe } from "../../site/coeur-acces.js";
import type { EtatHa } from "../../pieces/resolveurs.js";
import { NOM_ENCEINTE } from "../lecteur.js";
import { QUOI, type Enceinte } from "./enceinte.js";

type Demande = Request & { role?: Role; device?: Device };

/** L'autoradio du propriétaire, au rôle `enceinte` : une autre personne qui sait appairer ne se donne pas ce droit. */
export const appareilEnceinte = (role: Role | undefined, appareil: Device | undefined, proprietaire: string | undefined): boolean =>
  !!role?.device && role.enceinte === true && !!proprietaire && appareil?.owner === proprietaire;

/**
 * L'entité de Home Assistant de l'enceinte : par l'adresse que le cœur s'est donnée, sinon par son nom exact parmi les
 * lecteurs de Music Assistant. La file (`active_queue`) ne suffit pas : une enceinte de la maison groupée avec l'autoradio
 * suit la même. Deux candidats : aucun, plutôt que de commander la mauvaise.
 */
export const enceinteParmi = (enceinte: Enceinte) => (liste: readonly EtatHa[]): EtatHa | undefined => {
  const lettres = (v: unknown) => (typeof v === "string" ? v.toLowerCase().replace(/[^a-z0-9]/g, "") : "");
  const mac = lettres(enceinte.mac);
  const a = (nom: string) => (e: EtatHa) => !!mac && lettres(e.attributes?.[nom]).endsWith(mac);
  const seul = (l: readonly EtatHa[]) => (l.length === 1 ? l[0] : undefined);
  const siens = liste.filter(a("mass_player_id"));
  if (siens.length) return seul(siens);
  const nommes = liste.filter((e) => e.attributes?.friendly_name === NOM_ENCEINTE);
  return seul(nommes) ?? seul(nommes.filter(a("active_queue")));
};

const etatSchema = z.object({ id: z.string().regex(/^[a-z0-9]{1,12}-\d{1,9}$/), quoi: z.enum(QUOI), ms: z.number().int().min(0).max(86_400_000).optional() }).strict();
const BATTEMENT_MS = 25_000;
const ETATS_PAR_MINUTE = 120;

export function mountEnceinte(router: Router, d: { enceinte: Enceinte; proprietaire: () => string | undefined; encoreAdmis: (appareil: string) => boolean; log: (l: string) => void; battementMs?: number; now?: () => number }): void {
  const now = d.now ?? Date.now;
  let etats: number[] = [];
  /** Un seul flux d'ordres, et un seul son par morceau en main : une reprise ferme le flux d'avant, resté suspendu. */
  let courant: Response | undefined;
  const sons = new Map<string, Response>();
  const admis = (req: Request, res: Response): string | undefined => {
    const r = req as Demande;
    res.setHeader("Cache-Control", "no-store");
    if (appareilEnceinte(r.role, r.device, d.proprietaire())) return r.device!.id;
    res.status(403).json({ ok: false, error: "refuse" });
    return undefined;
  };

  router.get("/musique/enceinte/ordres", (req, res) => {
    const id = admis(req, res);
    if (!id) return;
    courant?.end();
    courant = res;
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    const arrete = d.enceinte.branche(id, (o) => { res.write(`data: ${JSON.stringify(o)}\n\n`); });
    const battement = setInterval(() => {
      if (!d.encoreAdmis(id)) { d.enceinte.coupe(); res.end(); return; }
      res.write(": \n\n");
    }, d.battementMs ?? BATTEMENT_MS);
    res.on("close", () => { clearInterval(battement); arrete(); if (courant === res) courant = undefined; });
  });

  router.get("/musique/enceinte/flux/:id/:octet", async (req, res) => {
    const id = admis(req, res);
    if (!id) return;
    const octet = /^\d{1,12}$/.test(String(req.params.octet)) ? Number(req.params.octet) : -1;
    const m = octet < 0 ? undefined : d.enceinte.morceau(id, String(req.params.id));
    if (!m) { res.status(404).json({ ok: false, error: "introuvable" }); return; }
    for (const [quoi, avant] of [...sons]) if (quoi === m.id || !d.enceinte.morceau(id, quoi)) { sons.delete(quoi); avant.destroy(); }
    sons.set(m.id, res);
    const parti = new AbortController();
    res.on("close", () => { if (sons.get(m.id) === res) sons.delete(m.id); parti.abort(); });
    // La tête attend le premier octet : le type du son n'est connu qu'alors.
    while (!m.total && !m.fini && !parti.signal.aborted) await m.attend(parti.signal);
    if (m.depuis(octet) === undefined) { if (!parti.signal.aborted) res.status(416).json({ ok: false, error: "oublie" }); return; }
    res.setHeader("Content-Type", m.type);
    res.setHeader("X-Accel-Buffering", "no");
    let ici = octet;
    while (!parti.signal.aborted) {
      const b = m.depuis(ici);
      if (b === undefined) { res.destroy(); return; }
      if (b.length) {
        if (!res.write(b)) await new Promise<void>((r) => { const f = () => { res.off("drain", f); res.off("close", f); r(); }; res.on("drain", f); res.on("close", f); });
        ici += b.length;
        m.avance(ici);
      } else if (m.fini) {
        // Coupé chez Music Assistant : la réponse casse, l'autoradio ne la prend pas pour une vraie fin.
        if (m.echec) res.destroy(); else res.end();
        return;
      } else await m.attend(parti.signal);
    }
  });

  router.post("/musique/enceinte/etat", (req, res) => {
    const id = admis(req, res);
    if (!id) return;
    const t = now();
    etats = etats.filter((x) => t - x < 60_000);
    if (etats.length >= ETATS_PAR_MINUTE) { res.status(429).json({ ok: false, error: "limite" }); return; }
    etats.push(t);
    const b = etatSchema.safeParse(corpsDe(req));
    if (!b.success) { res.status(400).json({ ok: false, error: "requete" }); return; }
    if (!d.enceinte.dit(id, b.data.id, b.data.quoi, b.data.ms)) { res.status(409).json({ ok: false, error: "remplace" }); return; }
    res.json({ ok: true });
  });
}
