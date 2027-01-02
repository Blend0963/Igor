/**
 * Ce que lit l'administration (croquis 249), sous /site/api, pour une personne dont le rôle a la page « appareils » :
 *
 *   GET /etat          Igor, Home Assistant, modèle local, cartes, appareils, mises à jour, journaux, points à voir
 *   GET|POST /maj…     les mêmes routes que l'application (site/app-maj.ts), un geste exigeant X-Igor-Site
 *
 * « Clé refusée » est un vrai essai auprès de chaque service (igor-geo, /geo/internal/keys/test : un appel gratuit par clé),
 * au plus un toutes les 30 min, en arrière-plan : la page n'attend jamais un fournisseur. Aucune valeur de clé ne passe ici.
 */
import { json, type Request, type Response, type Router } from "express";
import type { TamponJournal } from "../journal/tampon.js";
import type { ClientPilote } from "../ia/pilote.js";
import { appMajRoutes, type MajDeps, type MajOptions } from "./app-maj.js";
import { deviceRows } from "./devices-admin.js";
import type { DeviceRegistry } from "./devices.js";
import type { DeviceMessages } from "./device-messages.js";
import type { GeoRelay } from "./geo-relay.js";
import type { HaGate } from "./router.js";
import type { Identity, Role } from "./roles.js";

const SERVICES: Readonly<Record<string, string>> = { mapbox: "Mapbox", tomtom: "TomTom", here: "HERE", foursquare: "Foursquare", prim: "PRIM", sncf: "SNCF", meteofrance: "Météo-France" };
const CARTES = ["mapbox", "tomtom", "here"];
export const ESSAI_CLES_MS = 30 * 60_000;
const ATTENTE_MS = 4_000;

export interface AdminDeps {
  version: string;
  depuisMs: () => number;
  ha: Pick<HaGate, "states">;
  /** Le client du modèle local ; undefined : non réglé. */
  pilote: () => Pick<ClientPilote, "etat"> | undefined;
  geo?: Pick<GeoRelay, "enabled" | "internal">;
  devices?: DeviceRegistry;
  messages?: DeviceMessages;
  maj?: MajOptions;
  journal: Pick<TamponJournal, "recentes">;
  /** Les dispositions sont reprises de Home Assistant (site/dispositions.ts) ; undefined : sans objet. */
  dispositionsTenues?: () => boolean;
  tell: MajDeps["tell"];
  now?: () => number;
  log: (l: string) => void;
}
export interface Point { titre: string; detail: string; depuis?: number; action: string; lien: string }
type Asked = Request & { who?: Identity; role?: Role };

const borne = <T>(p: Promise<T>): Promise<T | undefined> => {
  let m: NodeJS.Timeout | undefined;
  return Promise.race([p.catch(() => undefined), new Promise<undefined>((r) => { m = setTimeout(() => r(undefined), ATTENTE_MS); })]).finally(() => clearTimeout(m));
};

/** Les essais de clés : le dernier résultat, et depuis quand chacune est refusée. */
export class EssaiCles {
  private a = -Infinity;
  private encours: Promise<void> | undefined;
  private present: string[] | undefined;
  readonly refusees = new Map<string, number>();
  constructor(private readonly geo: AdminDeps["geo"], private readonly now: () => number) {}

  /** Les services dont la clé est posée, d'après le dernier essai. */
  get posees(): string[] | undefined { return this.present; }

  /** Lance l'essai s'il est temps ; l'appelant n'a pas à attendre. */
  async essayer(): Promise<void> {
    if (!this.geo?.enabled) return;
    if (!this.encours && this.now() - this.a >= ESSAI_CLES_MS) {
      this.a = this.now();
      this.encours = this.lire().finally(() => { this.encours = undefined; });
    }
    await this.encours;
  }
  /** Une clé vient peut-être de changer : le prochain essai n'attend pas. */
  perime(): void { this.a = -Infinity; }

  private async lire(): Promise<void> {
    try {
      const r = await this.geo!.internal("GET", "/geo/internal/keys/test", "administration");
      const apis = (r.body as { ok?: unknown; apis?: Record<string, { present?: unknown; detail?: unknown }> } | undefined)?.apis;
      if (r.status !== 200 || !apis || typeof apis !== "object") throw new Error("réponse");
      this.present = Object.keys(SERVICES).filter((n) => apis[n]?.present === true);
      for (const n of Object.keys(SERVICES)) {
        if (apis[n]?.present === true && /refusée/.test(String(apis[n].detail))) { if (!this.refusees.has(n)) this.refusees.set(n, this.now()); }
        // Une panne du service ne dit rien de la clé : seul un essai réussi, ou une clé retirée, efface le refus.
        else if (!apis[n]?.present || apis[n].detail === "OK") this.refusees.delete(n);
      }
    } catch { this.a = this.now() - ESSAI_CLES_MS + 60_000; }
  }
}

export function adminRoutes(router: Router, o: AdminDeps): void {
  const now = o.now ?? Date.now;
  const cles = new EssaiCles(o.geo, now);
  const permis = (req: Asked, res: Response): boolean => {
    if (!req.role || req.role.device || !req.role.pages.includes("appareils")) { res.status(403).json({ error: "not allowed" }); return false; }
    return true;
  };

  router.use("/reglages", (req, _res, next) => { if (req.method !== "GET") cles.perime(); next(); });

  router.get("/etat", async (req: Asked, res: Response) => {
    if (!permis(req, res)) return;
    void cles.essayer();
    const client = o.pilote();
    const [ha, ia, igor, maison, posees] = await Promise.all([
      borne(o.ha.states()).then((s) => !!s?.length),
      client ? borne(client.etat()).then((e) => (!e ? "sans réponse" : !e.mains.installee ? "non installé" : !e.mains.actif ? "arrêté" : e.mains.repond ? "prêt" : "sans réponse")) : "non réglé",
      o.maj?.igor ? borne(o.maj.igor.lire()) : undefined,
      o.maj?.maison ? borne(o.maj.maison.liste()) : undefined,
      cles.posees ?? (o.geo?.enabled ? borne(cles.essayer()).then(() => cles.posees) : undefined),
    ]);
    const appareils = o.devices ? deviceRows(o.devices, o.messages).filter((d) => d.state !== "revoked") : [];
    const points: Point[] = [];
    if (!ha) points.push({ titre: "Home Assistant", detail: "aucune réponse", action: "Voir", lien: "/site/reglages" });
    if (ia === "sans réponse") points.push({ titre: "Modèle local", detail: "aucune réponse", action: "Voir", lien: "/site/reglages#modeles" });
    for (const [n, depuis] of cles.refusees) points.push({ titre: `Clé ${SERVICES[n]}`, detail: "refusée", depuis, action: "Remplacer", lien: "/site/cles" });
    for (const d of appareils) {
      if (d.state === "pending") points.push({ titre: d.name, detail: "en attente de confirmation", action: "Confirmer", lien: "/site/appareils" });
      else if (d.locked) points.push({ titre: d.name, detail: "code de l'alarme bloqué", action: "Gérer", lien: "/site/appareils" });
    }
    if (o.dispositionsTenues?.() === false) points.push({ titre: "Dispositions", detail: "encore lues dans Home Assistant", action: "Voir", lien: "/site/journaux" });
    const alertes = o.journal.recentes(4, true);
    res.json({
      version: o.version, en_service_ms: now() - o.depuisMs(), ha: ha ? "connecté" : "déconnecté", modele: ia,
      cartes: posees ? CARTES.filter((c) => posees.includes(c)).map((c) => SERVICES[c]) : null,
      appareils: appareils.sort((a, b) => (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0)).map((d) => ({ nom: d.name, role: d.role, etat: d.state, vu: d.lastSeenAt ?? null })),
      maj: {
        igor: igor ? { a_jour: igor.a_jour, disponible: igor.disponible } : null,
        maison: maison ? maison.filter((l) => !l.ignoree).length : null,
      },
      journaux: (alertes.length ? alertes : o.journal.recentes(4)).map((l) => ({ a: l.a, niveau: l.niveau, texte: l.texte.slice(0, 160) })),
      points,
    });
  });

  router.use("/maj", json({ limit: "12kb" }));
  appMajRoutes(router, {
    ...o.maj, tell: o.tell, now, log: o.log,
    bodyOf: (req) => (req.body && typeof req.body === "object" && !Array.isArray(req.body) ? (req.body as Record<string, unknown>) : undefined),
    demandeur: (req, res) => {
      if (!permis(req as Asked, res)) return undefined;
      // Une page du site pose cet en-tête elle-même ; le formulaire d'un autre site ne le peut pas.
      if (req.method !== "GET" && req.headers["x-igor-site"] !== "1") { res.status(400).json({ error: "missing X-Igor-Site" }); return undefined; }
      const { user, name } = (req as Asked).who!;
      return { id: `site:${user}`, name: `l'administration (${name ?? user})` };
    },
  });
}
