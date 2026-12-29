/**
 * L'interphone de la maison (un Aiphone JO-1MDW, par le service en ligne du fabricant) sur les deux portes du site
 * (`coeur.monter`). Un seul geste : ouvrir. L'interphone ne sait pas fermer (la gâche se reverrouille seule) et ne
 * dit pas l'état de la porte.
 *
 *   GET    /interphone             → { ok, regle, nom? }                   qui a le droit d'ouvrir
 *   POST   /interphone/ouvrir      → { ok: true }                          qui a le droit d'ouvrir
 *   GET    /interphone/reglage     → { identite: reglee|vide, expire?, platine?, sortie, nom? }   propriétaire, au navigateur
 *   PUT    /interphone/reglage     { identite?, platine?, sortie?, nom? } → idem   propriétaire, au navigateur
 *   DELETE /interphone/identite    → idem                                   propriétaire, au navigateur
 *   POST   /interphone/platines    → { platines: [{id, nom}], expire? }     propriétaire, au navigateur
 *
 * Qui ouvre : au navigateur, le propriétaire d'Igor seulement (jamais un rôle d'appareil : le mur n'ouvre pas) ;
 * par une application, un appareil DU propriétaire : son téléphone ou son PC administrateur, ou celui dont le rôle a
 * `interphone` (l'autoradio). Jamais un PC ordinaire. Jamais par la voix ni par un fil : aucun outil du modèle
 * n'appelle cette route.
 *
 * Garde-fous : une ouverture à la fois (409 `en cours`), 3 secondes entre deux (429 `too soon`), 10 par minute et
 * par demandeur. Erreurs `{ok: false, error}` : 503 `interphone non réglé`, 502 avec le mot du programme
 * (interphone/lanceur.ts). L'identité est écrite seulement : aucune réponse ni ligne du journal ne la porte.
 */
import { json, type Request, type Response, type Router } from "express";
import { z } from "zod";
import { corpsDe, demandeur, proprietaireSeul, type PorteCoeur } from "../site/coeur-acces.js";
import type { Device } from "../site/devices.js";
import { appareilPersonnel, type Identity, type Role } from "../site/roles.js";
import { PhraseQuota } from "../llm/phrase.js";
import { IDENTITE_MAX, lireIdentite, lireNom, type MagasinInterphone } from "./magasin.js";
import type { LanceurInterphone } from "./lanceur.js";

export const INTERPHONE_PAUSE_MS = 3000;
const INTERPHONE_DOUTE_MS = 15_000;
export const INTERPHONE_PAR_MINUTE = 10;
const INTERPHONE_PAR_JOUR = 200;
/** Le plus grand corps : l'identité et un peu de marge. */
export const INTERPHONE_CORPS_MAX = IDENTITE_MAX + 4096;

export interface InterphoneDeps {
  /** Undefined : pas de dossier de données, l'interphone n'existe pas ici (503). */
  magasin?: MagasinInterphone;
  lanceur: LanceurInterphone;
  proprietaire: () => string | undefined;
  log: (l: string) => void;
  now?: () => number;
}

type Demande = Request & { who?: Identity; role?: Role; device?: Device; deMur?: boolean };

const erreur = (res: Response, status: number, mot: string) => {
  res.setHeader("Cache-Control", "no-store");
  res.status(status).json({ ok: false, error: mot });
};

/**
 * Ce rôle d'appareil ouvre-t-il la porte ? L'appareil personnel du propriétaire d'Igor (son téléphone administrateur
 * ou son PC administrateur, `appareilPersonnel`), ou un autre appareil à lui dont le rôle porte `interphone` (l'autoradio).
 * Jamais le mur, jamais un PC sans `admin`.
 */
export function appareilOuvre(role: Role, appareil: Device, proprietaire: string | undefined): boolean {
  if (!role.device || role.wall) return false;
  // Toujours un appareil du propriétaire d'Igor : une autre personne qui sait appairer ne se donne pas l'ouverture.
  if (!proprietaire || appareil.owner !== proprietaire) return false;
  return appareilPersonnel(role) || (role.interphone && !role.bureau);
}

/** Qui demande à ouvrir : `{qui, cle}`, ou undefined quand le refus est parti. */
function ouvreur(req: Request, res: Response, porte: PorteCoeur, proprietaire: string | undefined, log: (l: string) => void): { qui: string; cle: string } | undefined {
  const r = req as Demande;
  if (porte === "site") {
    if (!r.who || !r.role) {
      erreur(res, 401, "not signed in");
      return undefined;
    }
    // Le mur parle parfois au nom de son propriétaire (site/mur/onglets.ts) : il n'ouvre pas la porte pour autant.
    if (r.deMur === true || r.role.device || !proprietaire || r.who.user !== proprietaire) {
      log(`[interphone] ${r.who.user} (${r.role.name}): REFUSED`);
      erreur(res, 403, "not allowed");
      return undefined;
    }
    if (req.method !== "GET" && req.method !== "HEAD" && req.headers["x-igor-site"] !== "1") {
      erreur(res, 400, "missing X-Igor-Site");
      return undefined;
    }
    return { qui: r.who.user, cle: `personne:${r.who.user}` };
  }
  const d = r.device;
  if (!d || !r.role || !appareilOuvre(r.role, d, proprietaire)) {
    // L'autoradio demande à chaque connexion s'il montre le bouton : seul un essai d'ouvrir se note.
    if (req.method === "POST") log(`[interphone] ${d?.id ?? "?"} (${r.role?.name ?? "?"}): REFUSED`);
    erreur(res, 403, "not allowed");
    return undefined;
  }
  return { qui: `« ${d.name} » (${r.role.name})`, cle: `appareil:${d.id}` };
}

const reglageSchema = z.object({
  identite: z.union([z.string().max(IDENTITE_MAX), z.record(z.string(), z.unknown())]).optional(),
  platine: z.number().int().min(1).max(65535).optional(),
  sortie: z.union([z.literal(1), z.literal(2)]).optional(),
  /** Le nom du bouton ; vide : effacé. */
  nom: z.string().max(80).optional(),
}).strict();

export function mountInterphone(router: Router, deps: InterphoneDeps, porte: PorteCoeur): void {
  const { log, lanceur } = deps;
  const now = deps.now ?? Date.now;
  const quota = new PhraseQuota(now, INTERPHONE_PAR_MINUTE, INTERPHONE_PAR_JOUR);
  // Partagés par les deux portes : une ouverture à la fois et une pause, quel que soit le demandeur.
  const etat = partage(deps);
  if (porte === "site") router.use("/interphone", json({ limit: INTERPHONE_CORPS_MAX }));

  router.get("/interphone", (req, res) => {
    if (!ouvreur(req, res, porte, deps.proprietaire(), log)) return;
    res.setHeader("Cache-Control", "no-store");
    const nom = deps.magasin?.reglage().nom;
    res.json({ ok: true, regle: !!deps.magasin?.pret(), ...(nom ? { nom } : {}) });
  });

  router.post("/interphone/ouvrir", async (req, res) => {
    const q = ouvreur(req, res, porte, deps.proprietaire(), log);
    if (!q) return;
    if (!quota.take(q.cle)) return erreur(res, 429, "too soon");
    const pret = deps.magasin?.pret();
    if (!pret) {
      log(`[interphone] ${q.qui} : ouvrir : non réglé`);
      return erreur(res, 503, "interphone non réglé");
    }
    if (etat.enCours) return erreur(res, 409, "en cours");
    if (now() - etat.dernier < INTERPHONE_PAUSE_MS) return erreur(res, 429, "too soon");
    etat.enCours = true;
    let r;
    try {
      r = await lanceur("ouvrir", { identite: pret.identite, terminal: pret.platine, sortie: pret.sortie });
    } finally {
      etat.enCours = false;
      etat.dernier = now();
    }
    // Sans réponse, l'impulsion est peut-être partie : une seconde refermerait un portail qui s'inverse.
    if (!r.ok && r.erreur === "delai") etat.dernier += INTERPHONE_DOUTE_MS;
    if (!r.ok) {
      log(`[interphone] ${q.qui} : ouvrir : ${r.erreur}`);
      return erreur(res, 502, r.erreur);
    }
    log(`[interphone] ${q.qui} : ouvrir : ok`);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true });
  });

  // Le réglage : au navigateur seulement, pour le propriétaire d'Igor.
  if (porte !== "site") return;

  const regleur = (req: Request, res: Response): { magasin: MagasinInterphone; qui: string } | undefined => {
    if ((req as Demande).deMur === true) {
      erreur(res, 403, "not allowed");
      return undefined;
    }
    const d = demandeur(req, res, porte, log);
    if (!d || !proprietaireSeul(d, deps.proprietaire(), res, log)) return undefined;
    if (!deps.magasin) {
      erreur(res, 503, "réglages indisponibles");
      return undefined;
    }
    return { magasin: deps.magasin, qui: d.qui };
  };
  const rendre = (res: Response, magasin: MagasinInterphone) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, ...magasin.etat() });
  };

  router.get("/interphone/reglage", (req, res) => {
    const g = regleur(req, res);
    if (g) rendre(res, g.magasin);
  });

  router.put("/interphone/reglage", (req, res) => {
    const g = regleur(req, res);
    if (!g) return;
    const lu = reglageSchema.safeParse(corpsDe(req));
    if (!lu.success) return erreur(res, 400, "requête refusée");
    const b = lu.data;
    if (b.identite !== undefined) {
      const id = lireIdentite(b.identite);
      if ("erreur" in id) return erreur(res, 400, id.erreur);
      g.magasin.ecrireIdentite(id.identite);
      log(`[interphone] ${g.qui} : identité enregistrée`);
    }
    if (b.platine !== undefined || b.sortie !== undefined || b.nom !== undefined) {
      const avant = g.magasin.reglage();
      const platine = b.platine ?? avant.platine;
      const nom = b.nom !== undefined ? lireNom(b.nom) : avant.nom;
      g.magasin.ecrireReglage({ ...(platine !== undefined ? { platine } : {}), sortie: b.sortie ?? avant.sortie, ...(nom ? { nom } : {}) });
      log(`[interphone] ${g.qui} : réglage enregistré`);
    }
    rendre(res, g.magasin);
  });

  router.delete("/interphone/identite", (req, res) => {
    const g = regleur(req, res);
    if (!g) return;
    g.magasin.effacerIdentite();
    log(`[interphone] ${g.qui} : identité effacée`);
    rendre(res, g.magasin);
  });

  router.post("/interphone/platines", async (req, res) => {
    const g = regleur(req, res);
    if (!g) return;
    if (!quota.take(`reglage:${g.qui}`)) return erreur(res, 429, "too soon");
    const identite = g.magasin.identite();
    if (!identite) return erreur(res, 503, "interphone non réglé");
    if (etat.enCours) return erreur(res, 409, "en cours");
    etat.enCours = true;
    let r;
    try {
      r = await lanceur("platines", { identite });
    } finally {
      etat.enCours = false;
    }
    if (!r.ok) {
      log(`[interphone] ${g.qui} : platines : ${r.erreur}`);
      return erreur(res, 502, r.erreur);
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ ok: true, platines: r.platines ?? [] });
  });
}

/** L'état commun aux deux portes d'un même cœur (une seule connexion à la fois par identité). */
interface Partage { enCours: boolean; dernier: number }
const PARTAGES = new WeakMap<object, Partage>();
function partage(deps: InterphoneDeps): Partage {
  const cle = deps.lanceur;
  let p = PARTAGES.get(cle);
  if (!p) {
    p = { enCours: false, dernier: -INTERPHONE_PAUSE_MS };
    PARTAGES.set(cle, p);
  }
  return p;
}
