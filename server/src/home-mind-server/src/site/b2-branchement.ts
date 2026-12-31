/**
 * Le branchement de l'équipe B2 (conception du 12 décembre 2026 : travail, pages, musique), rassemblé ici pour
 * ne pas grossir index.ts, coeur.ts ni mur-branchement.ts :
 *
 * - la musique (musique/) : Music Assistant par Home Assistant, ses pièces, son niveau 1, la baisse pendant la
 *   voix, le suivi des écoutes (`ecoutes.db`, gardé sur le serveur) ;
 * - le navigateur du mur (site/lecture/) : le mode lecture, la recherche, les pages gardées ;
 * - le Bureau (site/bureau.ts) et le pont (site/pont.ts) ;
 * - les pièces de la vie (pieces/resolveurs-vie.ts : agenda, tâches, courses, page, suivi).
 *
 * Gardes : au mur, rôle `wall` et clé présente (les gestes de la musique exigent en plus `son`) ; sur le site,
 * la musique suit le droit du son (son/routes.ts `droitSon`), le pont la personne connectée.
 */
import type { Resoudre } from "./lecture/fetch-sur.js";
import path from "node:path";
import { Router, type Request, type RequestHandler, type Response } from "express";
import type { Role } from "./roles.js";
import type { Device, DeviceRegistry } from "./devices.js";
import type { DeviceMessages } from "./device-messages.js";
import { etatCle, type LireEtat } from "./mur-types.js";
import type { OneShot } from "../llm/one-shot.js";
import type { NotesStore } from "../notes/store.js";
import type { Agenda } from "../agenda/agenda.js";
import type { ReconnuesStore } from "../musique/reconnues.js";
import { PlaylistsStore } from "../musique/playlists.js";
import { StationsStore } from "../musique/stations.js";
import { MusicAssistant, type PorteHaMusique } from "../musique/ma.js";
import { DetecteurEntreeMusique } from "../musique/entree-auto.js";
import { Lecteur } from "../musique/lecteur.js";
import { EcoutesStore, SuiviEcoutes } from "../musique/ecoutes.js";
import { boutonFavori, mountMusique } from "../musique/routes.js";
import { setMusiqueAcces } from "../musique/pieces.js";
import { PhrasesMusique } from "../musique/phrases.js";
import { BaisseMusique } from "../musique/baisse.js";
import { RelaisImages } from "./lecture/images.js";
import { PagesMur } from "./lecture/pages.js";
import { PageOuverte } from "./lecture/page-ouverte.js";
import { mountLecture } from "./lecture/routes.js";
import { Bureau, mountBureau, phraseBureau } from "./bureau.js";
import { mountPontMur, mountPontSite, Pont } from "./pont.js";
import { setVieAcces } from "../pieces/resolveurs-vie.js";
import { setAnnoncesMaison } from "./annonces-maison.js";
import { droitSon } from "../son/routes.js";
import { Artistes } from "../musique/artiste.js";
import { Contenus, type LireJson } from "../musique/contenus.js";
import { Enceintes, serveurSlim } from "../musique/enceinte/enceinte.js";
import { appareilEnceinte, enceinteParmi, genreEnceinte, mountEnceinte } from "../musique/enceinte/routes.js";
import { ArretProgramme } from "../musique/arret.js";
import { ChercheurParoles } from "../musique/paroles.js";
import { FILE_MUSIQUE_MAX, mountPartout } from "../musique/partout.js";
import { corpsDe } from "./coeur-acces.js";
import { RAISON_NIVEAU1 } from "./toile.js";
import { versPieceIgor, type PlanToile } from "./toile-pieces.js";
import type { PieceIgor } from "../pieces/schema.js";

export type Niveau1 = (question: string, o: { appareil?: string; role: Role }) => Promise<PlanToile | undefined>;

export interface B2 {
  /** Les routes du mur (sous `/site/app/mur/api`), avec le plafond du jour de la toile. */
  routeurMur: (plafond: { prendre: () => boolean }) => Router;
  niveau1: Niveau1[];
  /** La page web ouverte sur chaque mur (croquis 136) : l'agent la dit fermée, la clé retirée la ferme. */
  pagesOuvertes: PageOuverte;
  /** L'ordre `fermer_page` à un mur (rend le nombre d'appareils atteints). */
  fermerPage: (appareil: string) => number;
  /** Les routes de la porte « site » (`/site/api`). */
  monterSite: (router: Router) => void;
  /** Les routes de la musique à la porte des appareils (`/site/app/musique/lecteur…`), pour un rôle qui a `son`. */
  monterApp: (router: Router) => void;
  /** La voix de la maison (api/routes.ts) : la musique baisse puis revient. */
  voix: (etape: "debut" | "fin", reponse?: string) => void;
  /** L'appel entrant (site/appel/maison.ts) : met en pause les lecteurs qui jouent, puis les relance. */
  musique: { pauser: () => Promise<string[]>; reprendre: (lecteurs: string[]) => Promise<void> };
  arreter: () => void;
}

const estMur = (role: Role | undefined): role is Role => !!role && (role as { wall?: boolean }).wall === true;

export function brancherB2(o: {
  ha: PorteHaMusique;
  readState?: LireEtat;
  devices?: DeviceRegistry;
  roles: readonly Role[];
  messages?: DeviceMessages;
  dataDir?: string;
  oneShot?: OneShot;
  notes?: NotesStore;
  agenda?: Agenda;
  reconnues?: ReconnuesStore;
  proprietaire: () => string | undefined;
  fuseau: () => string;
  log?: (l: string) => void;
  /** La résolution des noms du relais de lecture (les essais ; sinon le DNS de la machine). */
  resoudre?: Resoudre;
  /** La lecture des listes publiques de Deezer (les essais ; sinon le vrai site). */
  lireJson?: LireJson;
  /** Une commande du websocket de Home Assistant : pour trouver Music Assistant quand `musique_entree` est vide. */
  demanderHa?: (commande: { type: string; domain: string }) => Promise<unknown>;
}): B2 {
  const log = o.log ?? (() => {});
  const detecteur = o.demanderHa ? new DetecteurEntreeMusique(o.demanderHa, Date.now, log) : undefined;
  const ma = new MusicAssistant(o.ha, process.env, detecteur ? () => detecteur.entree() : undefined);
  const lecteur = new Lecteur(ma);
  const images = new RelaisImages({ log, ...(o.dataDir ? { dossier: path.join(o.dataDir, "pochettes") } : {}), ...(o.ha.picture ? { picture: (p: string) => o.ha.picture!(p) } : {}) });
  const stations = new StationsStore(o.dataDir), podcasts = new StationsStore(o.dataDir, "podcasts.json", "podcast"), playlists = new PlaylistsStore(o.dataDir);
  const web = o.lireJson ? { lireJson: o.lireJson } : {}, contenus = new Contenus(ma, web), artistes = new Artistes(ma, contenus, web);
  const pagesOuvertes = new PageOuverte();
  const fermerPage = (appareil: string): number => o.messages?.order(appareil, { kind: "fermer_page", value: null }) ?? 0;
  const pages = new PagesMur(o.dataDir ? path.join(o.dataDir, "mur-pages.json") : undefined);
  const bureau = new Bureau();
  const pont = new Pont();
  const baisse = new BaisseMusique(ma, lecteur);
  const phrases = new PhrasesMusique(ma, lecteur);
  let ecoutes: EcoutesStore | undefined;
  try {
    ecoutes = new EcoutesStore({ ...(o.dataDir ? { chemin: path.join(o.dataDir, "ecoutes.db") } : {}) });
  } catch (e) {
    log(`[musique] écoutes indisponibles : ${e instanceof Error ? e.message : "?"}`);
  }
  const suivi = new SuiviEcoutes(() => ecoutes);
  const enceintes = new Enceintes({ serveur: () => serveurSlim(process.env.MUSIQUE_SERVEUR, process.env.HA_URL), log });
  const enceinte = enceintes.pour("voiture");
  const arret = new ArretProgramme({ ma, lecteur, log });
  const paroles = new ChercheurParoles();
  const porteEnceinte = (req: Request) => { const r = req as Request & { role?: Role; device?: Device }; return appareilEnceinte(r.role, r.device, o.proprietaire()); };

  setVieAcces({ ...(o.agenda ? { agenda: o.agenda } : {}), ...(o.notes ? { notes: o.notes } : {}), proprietaire: o.proprietaire, fuseau: o.fuseau });
  setMusiqueAcces({
    ma, lecteur, images, ...(o.reconnues ? { reconnues: o.reconnues } : {}), proprietaire: o.proprietaire,
    favori: async (l) => {
      const bouton = boutonFavori(await o.ha.states(), l);
      if (!bouton) return false;
      await o.ha.call("button", "press", [bouton], {});
      return true;
    },
  });
  setAnnoncesMaison({ retenir: (sorte, dire) => bureau.retenir(sorte, dire), avant: (texte) => baisse.annonce(texte) });

  // Le suivi des écoutes (toutes les 15 s, seulement quand Music Assistant est réglé) et le tic du Bureau.
  const tic = setInterval(() => {
    bureau.tic();
    if (!ma.reglage.entree && !ma.reglage.lecteur) return;
    lecteur.quiJoue(true).then((e) => suivi.observer(e)).catch(() => {});
  }, 15_000);
  tic.unref?.();
  const purge = setInterval(() => { try { ecoutes?.purger(); } catch { /* demain */ } }, 24 * 3600_000);
  purge.unref?.();

  /** Le mur, clé présente ; la personne : le propriétaire du mur, sinon celui d'Igor. */
  const mur = (req: Request, res: Response): Role | undefined => {
    const role = (req as Request & { role?: Role }).role;
    if (!estMur(role) || !o.readState || etatCle(o.readState) !== "on") {
      res.status(403).json({ ok: false, error: "refuse" });
      return undefined;
    }
    return role;
  };
  const personneDuMur = (req: Request, res: Response): string | undefined => {
    if (!mur(req, res)) return undefined;
    const id = typeof res.locals.murDevice === "string" ? res.locals.murDevice : undefined;
    const p = (id ? o.devices?.list().find((d) => d.id === id)?.owner : undefined) ?? o.proprietaire();
    if (!p) res.status(503).json({ ok: false, error: "non_reglee" });
    return p;
  };

  const envoyer = (req: Request, res: Response, vers: "mur" | "telephone", url: string): number => {
    if (!o.messages || !o.devices) return 0;
    const id = typeof res.locals.murDevice === "string" ? res.locals.murDevice : undefined;
    if (vers === "mur") return id ? o.messages.order(id, { kind: "lien", value: url }) ?? 0 : 0;
    const owner = (id ? o.devices.list().find((d) => d.id === id)?.owner : undefined) ?? o.proprietaire();
    if (!owner) return 0;
    let n = 0;
    for (const d of o.devices.list()) {
      const r = o.roles.find((x) => x.name === d.role);
      if (d.state === "active" && d.owner === owner && (r as { phone?: string } | undefined)?.phone === "tout") n += o.messages.order(d.id, { kind: "lien", value: url }) ?? 0;
    }
    return n;
  };

  const piece = (type: string): PieceIgor | undefined => versPieceIgor({ type } as never);
  const niveau1: Niveau1[] = [
    async (question) => {
      const q = phraseBureau(question);
      if (!q) return undefined;
      bureau.regler(q === "entrer");
      log(`[bureau] ${q === "entrer" ? "entrée" : "sortie"} (voix)`);
      return q === "entrer"
        ? { v: 1, phrase: "Mode Bureau. Je garde les annonces pour la pause.", pieces: [piece("agenda"), piece("taches")].filter((p): p is PieceIgor => !!p), suite: [], niveau: 1, raison: RAISON_NIVEAU1, ecran: "bureau" }
        : { v: 1, phrase: "Bureau fermé. Bonne fin de journée.", pieces: [], suite: [], niveau: 1, raison: RAISON_NIVEAU1, ecran: "maison" };
    },
    // La musique : ses phrases d'action seulement pour un rôle qui a le son (I-3).
    async (question, x) => phrases.reconnaitre(question, x.appareil ?? "mur", { son: x.role.son === true }),
  ];

  return {
    routeurMur: (plafond) => {
      const r = Router();
      mountMusique(r, "/toile/musique", {
        ma, lecteur, images, stations, podcasts, playlists, contenus, artistes, ha: o.ha, log,
        ...(o.reconnues ? { reconnues: (req: Request, res: Response) => { const p = personneDuMur(req, res); return p ? { store: o.reconnues!, personne: p } : undefined; } } : {}),
      }, (req, res, geste) => {
        const role = mur(req, res);
        if (!role) return undefined;
        if (geste && !role.son) { res.status(403).json({ ok: false, error: "refuse" }); return undefined; }
        return `mur:${String(res.locals.murDevice ?? "?")}`;
      });
      mountLecture(r, "/toile", { pages, images, ...(o.resoudre ? { resoudre: o.resoudre } : {}), ...(o.oneShot ? { oneShot: o.oneShot } : {}), prendre: () => plafond.prendre(), envoyer, ouvertes: pagesOuvertes, fermer: (_req, res) => (typeof res.locals.murDevice === "string" ? fermerPage(res.locals.murDevice) : 0), log }, (req, res) => (mur(req, res) ? `mur:${String(res.locals.murDevice ?? "?")}` : undefined));
      mountBureau(r, { bureau, ...(o.notes ? { notes: o.notes } : {}), personne: personneDuMur, fuseau: o.fuseau, log }, (req, res) => !!mur(req, res));
      mountPontMur(r, pont, personneDuMur, log);
      return r;
    },
    niveau1,
    pagesOuvertes,
    fermerPage,
    monterSite: (router) => {
      mountMusique(router, "/musique/lecteur", { ma, lecteur, images, stations, podcasts, playlists, contenus, artistes, ha: o.ha, log }, (req, res) => droitSon(req, res, "site", o.proprietaire(), log)?.cle);
      mountPontSite(router, pont, log);
    },
    // À la porte des appareils, la signature couvre le corps : il arrive en octets, lu ici après elle (`corpsDe`).
    monterApp: (router) => {
      mountEnceinte(router, {
        enceinte: (g) => enceintes.pour(g), proprietaire: o.proprietaire, log,
        encoreAdmis: (id, g) => { const d = o.devices?.list().find((x) => x.id === id); return d?.state === "active" && genreEnceinte(o.roles.find((r) => r.name === d.role), d, o.proprietaire()) === g; },
      });
      const corps: RequestHandler = (req, res, next) => {
        const max = req.path.endsWith("/partout/file") ? FILE_MUSIQUE_MAX : 4096;
        if (Buffer.isBuffer(req.body) && req.body.length > max) { res.status(413).json({ ok: false, error: "requete" }); return; }
        req.body = corpsDe(req);
        next();
      };
      mountPartout(router, {
        ma, lecteur, images, enceintes, paroles, arret, ...(ecoutes ? { ecoutes } : {}), ...(o.dataDir ? { dataDir: o.dataDir } : {}), corps, log,
        qui: (req) => { const r = req as Request & { role?: Role; device?: Device }; const genre = genreEnceinte(r.role, r.device, o.proprietaire()); return genre && { genre, id: r.device!.id }; },
        // L'autoradio et le PC écoutent en permanence ; seul le téléphone s'endort.
        reveiller: (g) => g === "telephone" && (o.messages?.enceinte(o.proprietaire() ?? "") ?? 0) > 0,
      });
      mountMusique(router, "/musique/lecteur", { ma, lecteur, images, stations, podcasts, playlists, contenus, artistes, ha: o.ha, log, connusSeulement: true, seul: (req) => (porteEnceinte(req) ? enceinteParmi(enceinte) : undefined), corps }, (req, res) => {
        const r = req as Request & { role?: Role; device?: Device };
        if (porteEnceinte(req)) return `enceinte:${r.device!.id}`;
        // Un rôle d'enceinte sur l'appareil d'une autre personne ne se rabat pas sur les enceintes de la maison.
        if (r.role?.enceinte) { res.status(403).json({ ok: false, error: "refuse" }); return undefined; }
        return droitSon(req, res, "app", o.proprietaire(), log)?.cle;
      });
    },
    voix: (etape, reponse) => {
      if (etape === "debut") void baisse.debut();
      else baisse.fin(reponse ?? "");
    },
    musique: {
      pauser: async () => {
        const ids = (await lecteur.quiJoue()).map((e) => e.lecteur);
        if (ids.length) await ma.service("media_player", "media_pause", ids);
        return ids;
      },
      reprendre: (ids) => (ids.length ? ma.service("media_player", "media_play", ids) : Promise.resolve()),
    },
    arreter: () => {
      clearInterval(tic);
      clearInterval(purge);
      arret.annule();
      enceintes.coupe();
      try { ecoutes?.fermer(); } catch { /* déjà fermé */ }
    },
  };
}
