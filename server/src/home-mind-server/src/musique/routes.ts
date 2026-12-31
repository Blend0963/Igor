/**
 * Les routes de la musique d'Igor (croquis 132, conception du 12 décembre 2026 § 6) : un seul jeu de routes,
 * monté sous trois préfixes avec trois gardes.
 *
 *   le mur   `/site/app/mur/api/toile/musique…` : rôle `wall`, clé présente ; les gestes exigent en plus `son`
 *            (le droit du son de la maison) ; les reconnues (du propriétaire du mur) seulement clé présente.
 *   les appareils `/site/app/musique/lecteur…` : un appareil signé dont le rôle a `son` (le PC, le téléphone), ou
 *            `enceinte` (l'autoradio, pour son seul lecteur) ;
 *   le site  `/site/api/musique/lecteur…` (les pièces dans les fils) : la personne dont le rôle a `son`, ou le
 *            propriétaire d'Igor ; `X-Igor-Site` sur les gestes.
 *
 *   GET  ""                    ?lecteur= → {lecteur, etat, file?, lecteurs: [{lecteur, nom, etat}]}
 *   GET  /pochette             ?lecteur=&v= → l'image de ce qui joue (relayée : jamais son adresse)
 *   GET  /image/:id            une image de la bibliothèque ou d'une recherche (identifiant du relais)
 *   GET  /chercher             ?q=&type= → {titres, albums, artistes, playlists, radios, podcasts} (images en identifiants) ; un seul genre : 20 au plus
 *                              Sans genre : aussi `premier` (le meilleur résultat, tous genres) et, si c'est un artiste, `meilleurs` (ses titres)
 *   GET  /artiste              ?uri=&nom= → {uri, nom, image, meilleurs, albums, singles, apparitions, proches, encours?}
 *   GET  /apropos              ?uri=&nom= → {texte, source} (Wikipédia) ou {} : jamais une erreur
 *   GET  /bibliotheque         ?type=playlist|album|artist|track|radio|podcast&favori=1&recents=1&q= → {elements}
 *   GET  /contenu              ?lecteur=&uri=&type=playlist|album|artist|podcast&depuis= → {titre, elements, total} (titres, albums d'un
 *                              artiste, épisodes) ; {encours: true} : la liste se lit encore ; 404 `sans_episodes`
 *   POST /commande             {lecteur?, commande, valeur?} → {etat}
 *   POST /jouer                {lecteur?, uri? | recherche?, type?, mode?: play|next|add|replace, mix?} → {ok, encours?}
 *            `mix` : des titres proches de ce titre (artiste, album, playlist), sans fin ; `uri` seulement, sans `mode`
 *   POST /groupe               {lecteur, avec: [lecteurs], action: joindre|quitter} → {ok}
 *   POST /favori               {lecteur?} → {ok} | 409 « favori impossible » (seulement ce qui joue, à vérifier)
 *   GET  /stations             → {stations} : les stations de radio favorites de la maison
 *   POST /stations             {uri, nom, image?} pour ajouter, {uri, retirer: true} pour retirer → {ok} | 409 `pleine`
 *   GET  /podcasts, POST /podcasts   de même, les podcasts suivis. Dans /bibliotheque?type=podcast : ceux-ci (`favori`), ceux de Music
 *                              Assistant, puis les plus écoutés chez Deezer (`propose`)
 *   POST /playlists            {nom, titre?} pour créer, {uri, titre} pour ajouter, {uri, retirer}, {uri, supprimer: true} → {ok, uri?} |
 *                              404 | 409 `deja`, `pleine`. Ce sont celles d'Igor (`igor://playlist/…`), montrées avec les autres.
 *   GET  /reconnues            (mur, clé présente) → {reconnues: ≤ 20}
 *   POST /reconnues/:id/jouer  (mur) {lecteur?, mode?} → {ok}
 *
 * Erreurs fermées `{ok: false, error}` : 400 `requete`, 403 `refuse`, 404 `introuvable`, 429 `limite`,
 * 502 `injoignable`, 503 `non_reglee`. Le journal dit le geste, jamais un titre ni une recherche.
 * NON ESSAYÉ contre un vrai Music Assistant : Home Assistant est simulé dans les essais.
 */
import { json, Router, type Request, type RequestHandler, type Response } from "express";
import { z } from "zod";
import { ErreurMusique, LECTEUR, TYPES_JOUABLES, TYPES_MEDIA, TYPES_OUVRABLES, uriMusique, type ElementMusique, type MusicAssistant, type PorteHaMusique, type ResultatsRecherche } from "./ma.js";
import { COMMANDES, adressePochette, etatDuLecteur, sansDoublons, versionPochette, type Lecteur } from "./lecteur.js";
import type { RelaisImages } from "../site/lecture/images.js";
import type { EtatHa } from "../pieces/resolveurs.js";
import type { ReconnuesStore } from "./reconnues.js";
import type { StationsStore } from "./stations.js";
import { numeroPlaylist, type PlaylistsStore, type TitrePlaylist } from "./playlists.js";
import { memePodcast } from "./podcasts.js";
import { Contenus, PAGE_CONTENU, SansEpisodes, type PageContenu } from "./contenus.js";
import { Artistes } from "./artiste.js";
import { ENCOURS, patienter } from "./patience.js";
import { premierDe } from "./premier.js";

export const MUSIQUE_PAR_MINUTE = 60;
/** Les images (pochettes, bibliothèque) ont leur propre compte : une page de playlists en demande trente d'un coup. */
export const IMAGES_PAR_MINUTE = 600;

/** La garde d'une porte : rend la clé de quota, ou undefined quand la réponse (refus) est déjà partie. */
export type GardeMusique = (req: Request, res: Response, geste: boolean) => string | undefined;

/** Ce qu'une recherche attend les meilleurs titres de l'artiste trouvé. */
const MEILLEURS_MS = 2_500;

export interface MusiqueDeps {
  ma: MusicAssistant;
  lecteur: Lecteur;
  images: RelaisImages;
  stations?: StationsStore;
  podcasts?: StationsStore;
  playlists?: PlaylistsStore;
  /** Le contenu des listes, partagé entre les portes. */
  contenus?: Contenus;
  /** Les pages d'artiste, partagées de même. */
  artistes?: Artistes;
  ha: PorteHaMusique;
  /** Le mur seulement : les reconnues de la personne du mur (son propriétaire). */
  reconnues?: (req: Request, res: Response) => { store: ReconnuesStore; personne: string } | undefined;
  log?: (l: string) => void;
  now?: () => number;
  /** La lecture du corps, quand la porte ne donne pas du JSON (les appareils : des octets signés). */
  corps?: RequestHandler;
  /** Vrai : seulement un lecteur que Music Assistant connaît, jamais un autre `media_player` de la maison (404). */
  connusSeulement?: boolean;
  /**
   * Un appareil qui ne commande qu'un lecteur, le sien (l'enceinte « Autoradio ») : rend de quoi le reconnaître, ou undefined
   * pour un appareil sans cette limite. Tout autre lecteur demandé est inconnu (404) ; absent chez Music Assistant : 409 `absente`.
   */
  seul?: (req: Request) => ((lecteurs: readonly EtatHa[]) => EtatHa | undefined) | undefined;
}

class LecteurInconnu extends Error {}
class EnceinteAbsente extends Error {}

export const erreur = (res: Response, code: number, error: string): void => {
  res.status(code).json({ ok: false, error });
};

export function echec(res: Response, e: unknown): void {
  if (e instanceof EnceinteAbsente) return erreur(res, 409, "absente");
  if (e instanceof LecteurInconnu) return erreur(res, 404, "introuvable");
  if (e instanceof ErreurMusique) {
    if (e.code === "non_reglee") return erreur(res, 503, "non_reglee");
    if (e.code === "refuse") return erreur(res, 400, "requete");
    if (e.code === "encours") return erreur(res, 409, "encours");
  }
  erreur(res, 502, "injoignable");
}

/** Un élément pour l'écran : l'image devient un identifiant du relais. */
export function pourEcran(e: ElementMusique, images: RelaisImages): Omit<ElementMusique, "image" | "secours"> & { image?: string } {
  const { image, secours, ...reste } = e;
  const id = images.garderPochette(image, secours);
  return { ...reste, ...(id ? { image: id } : {}) };
}

const recherchePourEcran = (r: ResultatsRecherche, images: RelaisImages) => ({
  titres: r.titres.map((e) => pourEcran(e, images)),
  albums: r.albums.map((e) => pourEcran(e, images)),
  artistes: r.artistes.map((e) => pourEcran(e, images)),
  playlists: r.playlists.map((e) => pourEcran(e, images)),
  radios: r.radios.map((e) => pourEcran(e, images)),
  podcasts: r.podcasts.map((e) => pourEcran(e, images)),
});

/** Des mots, jamais une adresse : Music Assistant ouvrirait un « http://… » ou un chemin de fichier donné en recherche. */
export const rechercheMusique = (q: string): boolean => !/:\/\/|^[\s\u0000-\u001f\u007f<>]*[\/\\]/.test(q);

const lecteurOpt = z.string().regex(LECTEUR).optional();
const commandeSchema = z.object({ lecteur: lecteurOpt, commande: z.enum(COMMANDES), valeur: z.number().finite().optional() }).strict();
const jouerSchema = z.object({
  lecteur: lecteurOpt,
  uri: z.string().min(3).max(300).refine(uriMusique).optional(),
  recherche: z.string().min(1).max(100).refine(rechercheMusique).optional(),
  type: z.enum(TYPES_JOUABLES).optional(),
  mode: z.enum(["play", "next", "add", "replace"]).optional(),
  mix: z.literal(true).optional(),
}).strict().refine((b) => !!b.uri !== !!b.recherche && (!b.mix || (!!b.uri && !b.mode && /^[^:]+:\/\/(track|artist|album|playlist)\//i.test(b.uri) && (!b.type || b.uri.toLowerCase().includes(`://${b.type}/`)))));
const groupeSchema = z.object({ lecteur: z.string().regex(LECTEUR), avec: z.array(z.string().regex(LECTEUR)).max(12), action: z.enum(["joindre", "quitter"]) }).strict();
const favoriSchema = z.object({ lecteur: lecteurOpt }).strict();
const uriDe = (type: string) => z.string().min(3).max(300).refine((u) => uriMusique(u) && u.split("://")[1].split("/")[0].toLowerCase() === type);
const imageOpt = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/).optional();
const gardeSchema = (type: string) => z.union([
  z.object({ uri: uriDe(type), nom: z.string().trim().min(1).max(200), image: imageOpt }).strict(),
  z.object({ uri: uriDe(type), retirer: z.literal(true) }).strict(),
]);
const nomPlaylist = z.string().trim().min(1).max(100).refine((n) => !/[\u0000-\u001f\u007f<>]/.test(n));
const titreSchema = z.object({ uri: uriDe("track"), nom: z.string().trim().min(1).max(200), artiste: z.string().trim().max(200).optional(), duree: z.number().int().positive().max(86_400).optional(), image: imageOpt }).strict();
const uriIgor = z.string().refine((u) => !!numeroPlaylist(u));
const playlistSchema = z.union([
  z.object({ nom: nomPlaylist, titre: titreSchema.optional() }).strict(),
  z.object({ uri: uriIgor, titre: titreSchema }).strict(),
  z.object({ uri: uriIgor, retirer: uriDe("track") }).strict(),
  z.object({ uri: uriIgor, supprimer: z.literal(true) }).strict(),
]);
const reconnueJouerSchema = z.object({ lecteur: lecteurOpt, mode: z.enum(["play", "next", "add"]).optional() }).strict();

/** Le bouton « favori » de ce qui joue, que l'intégration Music Assistant crée par lecteur (nom à vérifier à la maison). */
export function boutonFavori(etats: readonly { entity_id: string }[], lecteur: string): string | undefined {
  const objet = lecteur.slice("media_player.".length);
  return etats.map((e) => e.entity_id).find((id) => id.startsWith(`button.${objet}`) && /favou?rite|favori/.test(id));
}

/** La pochette de ce que joue ce lecteur (déjà permis) ; [v] : la version attendue. */
export async function servirPochette(deps: Pick<MusiqueDeps, "ma" | "images">, lecteur: string, v: unknown, res: Response): Promise<void> {
  const e = await deps.ma.etat(lecteur);
  const adresse = typeof e?.attributes?.entity_picture === "string" ? e.attributes.entity_picture : "";
  if (!adresse || (v !== undefined && v !== versionPochette(adresse))) return erreur(res, 404, "introuvable");
  const id = deps.images.garder(adressePochette(lecteur, adresse));
  const image = id ? await deps.images.servir(id) : undefined;
  if (!image) return erreur(res, 404, "introuvable");
  res.setHeader("Content-Type", image.type);
  res.setHeader("Cache-Control", v === undefined ? "private, max-age=600" : "private, max-age=86400, immutable");
  res.end(image.corps);
}

export function mountMusique(router: Router, prefixe: string, deps: MusiqueDeps, garde: GardeMusique): void {
  const log = deps.log ?? (() => {});
  const now = deps.now ?? Date.now;
  const fenetres = new Map<string, number[]>();
  const corps = deps.corps ?? json({ limit: "4kb" });
  const contenus = deps.contenus ?? new Contenus(deps.ma);
  const artistes = deps.artistes ?? new Artistes(deps.ma, contenus);

  const passer = (req: Request, res: Response, geste: boolean, image = false): string | undefined => {
    const qui = garde(req, res, geste);
    if (!qui) return undefined;
    const cle = image ? `${qui}|images` : qui;
    const t = now();
    const f = (fenetres.get(cle) ?? []).filter((x) => t - x < 60_000);
    if (f.length >= (image ? IMAGES_PAR_MINUTE : MUSIQUE_PAR_MINUTE)) {
      erreur(res, 429, "limite");
      return undefined;
    }
    f.push(t);
    fenetres.set(cle, f);
    if (fenetres.size > 500) fenetres.delete(fenetres.keys().next().value as string);
    res.setHeader("Cache-Control", "no-store");
    return qui;
  };

  const leLecteur = async (req: Request, demande: unknown): Promise<string | undefined> => {
    const sien = deps.seul?.(req);
    if (sien) {
      const e = sien(await deps.ma.lecteurs());
      if (!e) throw new EnceinteAbsente();
      if (typeof demande === "string" && demande !== e.entity_id) throw new LecteurInconnu();
      return e.entity_id;
    }
    if (typeof demande !== "string" || !LECTEUR.test(demande)) return deps.lecteur.parDefaut();
    if (deps.connusSeulement && !(await deps.ma.lecteurs()).some((e) => e.entity_id === demande)) throw new LecteurInconnu();
    return demande;
  };

  router.get(prefixe, async (req, res) => {
    if (!passer(req, res, false)) return;
    try {
      const lecteur = await leLecteur(req, req.query.lecteur);
      if (!lecteur) return erreur(res, 503, "non_reglee");
      const [lecture, tous] = await Promise.all([deps.lecteur.lire(lecteur), deps.ma.lecteurs()]);
      const courant = lecture.file?.courant;
      const file = lecture.file
        ? { ...lecture.file, courant: courant ? { ...pourEcran(courant, deps.images), ...(deps.ma.estAime(courant) ? { favori: true } : {}) } : undefined, suivants: lecture.file.suivants.map((e) => pourEcran(e, deps.images)) }
        : undefined;
      deps.images.preparer([file?.courant?.image, ...(file?.suivants ?? []).slice(0, 8).map((e) => e.image)]);
      res.json({
        lecteur, etat: lecture.etat, ...(file ? { file } : {}),
        lecteurs: sansDoublons((deps.seul?.(req) ? tous.filter((e) => e.entity_id === lecteur) : tous).map((e) => { const s = etatDuLecteur(e, e.entity_id, now()); return { lecteur: s.lecteur, nom: s.nom, etat: s.etat, ...(s.groupe ? { groupe: s.groupe } : {}) }; })),
      });
    } catch (e) { echec(res, e); }
  });

  router.get(`${prefixe}/pochette`, async (req, res) => {
    if (!passer(req, res, false, true)) return;
    const lecteur = typeof req.query.lecteur === "string" && LECTEUR.test(req.query.lecteur) ? req.query.lecteur : undefined;
    if (!lecteur) return erreur(res, 400, "requete");
    try {
      await leLecteur(req, lecteur);
      await servirPochette(deps, lecteur, req.query.v, res);
    } catch (e) { echec(res, e); }
  });

  router.get(`${prefixe}/image/:id`, async (req, res) => {
    if (!passer(req, res, false, true)) return;
    const image = await deps.images.servir(String(req.params.id)).catch(() => undefined);
    if (!image) return erreur(res, 404, "introuvable");
    res.setHeader("Content-Type", image.type);
    res.setHeader("Cache-Control", "private, max-age=86400, immutable");
    res.end(image.corps);
  });

  router.get(`${prefixe}/chercher`, async (req, res) => {
    if (!passer(req, res, false)) return;
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!q || q.length > 100) return erreur(res, 400, "requete");
    const type = TYPES_MEDIA.find((t) => t === req.query.type);
    if (req.query.type !== undefined && !type) return erreur(res, 400, "requete");
    try {
      const brut = await deps.ma.chercher(q, type ? { types: [type], limite: type === "radio" ? 25 : 20 } : { limite: 8 });
      // Le meilleur résultat est de Music Assistant : un podcast public au nom d'un artiste ne passe pas devant lui.
      const premier = type ? undefined : premierDe(q, brut);
      // Music Assistant sans podcast à ce nom : la liste publique de Deezer.
      if (!brut.podcasts.length && (!type || type === "podcast")) {
        const p = await patienter(contenus.publics.chercher(q, type ? 20 : 8), MEILLEURS_MS);
        if (p !== ENCOURS) brut.podcasts = p;
      }
      contenus.montres(brut.podcasts);
      const r = recherchePourEcran(brut, deps.images);
      // Les résultats n'attendent pas Deezer longtemps : sans ses meilleurs titres, les titres trouvés les remplacent.
      const lus = premier?.type === "artist" ? await patienter(artistes.meilleurs(premier.uri, premier.nom).catch(() => []), MEILLEURS_MS) : [];
      const meilleurs = (lus === ENCOURS ? [] : lus).map((e) => pourEcran(e, deps.images));
      deps.images.preparer([...meilleurs, ...Object.values(r).flat()].map((e) => e.image));
      res.json({ ...r, ...(premier ? { premier: pourEcran(premier, deps.images) } : {}), ...(meilleurs.length ? { meilleurs } : {}) });
    } catch (e) { echec(res, e); }
  });

  /** L'artiste demandé, ou rien : son adresse, et son nom (des mots). */
  const artisteDe = (req: Request): { uri: string; nom: string } | undefined => {
    const { uri, nom = "" } = req.query;
    return typeof uri === "string" && uri.length <= 300 && uriMusique(uri) && /^[^:]+:\/\/artist\//i.test(uri) && typeof nom === "string" && nom.length <= 120 && rechercheMusique(nom) ? { uri, nom: nom.trim() } : undefined;
  };

  router.get(`${prefixe}/artiste`, async (req, res) => {
    if (!passer(req, res, false)) return;
    const a = artisteDe(req);
    if (!a) return erreur(res, 400, "requete");
    try {
      const lecteur = await leLecteur(req, req.query.lecteur);
      if (!lecteur) return erreur(res, 503, "non_reglee");
      const p = await artistes.page(lecteur, a.uri, a.nom);
      if (!p.encours && !p.meilleurs.length && !p.albums.length && !p.singles.length) return erreur(res, 404, "introuvable");
      const vus = (l: ElementMusique[]) => l.map((e) => pourEcran(e, deps.images)), image = deps.images.garderPochette(p.image);
      const r = { uri: p.uri, nom: p.nom, ...(image ? { image } : {}), meilleurs: vus(p.meilleurs), albums: vus(p.albums), singles: vus(p.singles), apparitions: vus(p.apparitions), proches: vus(p.proches), ...(p.encours ? { encours: true } : {}) };
      deps.images.preparer([image, ...[r.meilleurs, r.albums, r.singles, r.apparitions, r.proches].flatMap((l) => l.slice(0, 8).map((e) => e.image))]);
      res.json(r);
    } catch (e) { echec(res, e); }
  });

  router.get(`${prefixe}/apropos`, async (req, res) => {
    if (!passer(req, res, false)) return;
    const a = artisteDe(req);
    if (!a) return erreur(res, 400, "requete");
    const texte = await artistes.presentation(a.nom).catch(() => undefined);
    res.json(texte ? { texte, source: "Wikipédia" } : {});
  });

  router.get(`${prefixe}/bibliotheque`, async (req, res) => {
    if (!passer(req, res, false)) return;
    const type = typeof req.query.type === "string" && (TYPES_MEDIA as readonly string[]).includes(req.query.type) ? (req.query.type as (typeof TYPES_MEDIA)[number]) : "playlist";
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    try {
      const favori = req.query.favori === "1", cle = q.toLowerCase();
      const lus = deps.ma.bibliotheque(type, { favori, ...(q ? { recherche: q } : {}), ...(req.query.recents === "1" ? { ordre: "last_played_desc" } : {}), limite: 30 });
      // Ce qu'Igor garde passe devant ; un de ses fichiers abîmé ne cache pas la bibliothèque.
      const siens = (l?: { lister: () => ElementMusique[] }) => { try { return (l?.lister() ?? []).filter((e) => !cle || e.nom.toLowerCase().includes(cle)); } catch { log(`[musique] ${type} : fichier illisible`); return []; } };
      let elements: ElementMusique[];
      if (type === "playlist" && !favori && req.query.recents !== "1") elements = [...siens(deps.playlists), ...(await lus)];
      else if (type === "podcast" && req.query.recents !== "1") {
        const suivis = siens(deps.podcasts).map((e) => ({ ...e, favori: true })), manque = suivis.length ? lus.catch(() => []) : lus;
        // Un podcast suivi chez Deezer l'est déjà ici.
        const connus = [...suivis, ...(await manque).map((e) => ({ ...e, favori: true }))].filter((e, i, l) => l.findIndex((x) => x.uri === e.uri || x.nom === e.nom) === i);
        const autres = favori ? [] : await patienter(cle ? contenus.publics.chercher(q, 20) : contenus.publics.populaires(), MEILLEURS_MS);
        elements = [...connus, ...(autres === ENCOURS ? [] : autres).filter((e) => !connus.some((x) => x.uri === e.uri || memePodcast(x.nom, e.nom))).map((e) => ({ ...e, propose: true }))];
        contenus.montres(elements);
      } else elements = await lus;
      const vus = elements.map((e) => pourEcran(e, deps.images));
      deps.images.preparer(vus.map((e) => e.image));
      // Dit que le tri a bien eu lieu : une application ne montre « Écoutés récemment » qu'à cette condition.
      res.json({ type, ...(req.query.recents === "1" ? { recents: true } : {}), elements: vus });
    } catch (e) { echec(res, e); }
  });

  router.get(`${prefixe}/contenu`, async (req, res) => {
    if (!passer(req, res, false)) return;
    const uri = typeof req.query.uri === "string" && req.query.uri.length <= 300 && uriMusique(req.query.uri) ? req.query.uri : undefined;
    const type = ([...TYPES_OUVRABLES, "podcast"] as const).find((t) => t === req.query.type);
    const depuis = req.query.depuis === undefined ? 0 : /^\d{1,5}$/.test(String(req.query.depuis)) ? Number(req.query.depuis) : -1;
    if (!uri || !type || depuis < 0 || uri.split("://")[1].split("/")[0].toLowerCase() !== type) return erreur(res, 400, "requete");
    try {
      const lecteur = await leLecteur(req, req.query.lecteur);
      if (!lecteur) return erreur(res, 503, "non_reglee");
      const sienne = numeroPlaylist(uri), p = sienne ? deps.playlists?.lire(sienne) : undefined;
      if (sienne && !p) return erreur(res, 404, "introuvable");
      const c = p ? { titre: p.nom, elements: p.titres.slice(depuis, depuis + PAGE_CONTENU), total: p.titres.length } as PageContenu : await contenus.lire(lecteur, uri, type, depuis);
      const vus = c.elements.map((e) => pourEcran(e, deps.images));
      deps.images.preparer(vus.slice(0, 30).map((e) => e.image));
      res.json({ titre: c.titre, elements: vus, total: c.total, ...(c.encours ? { encours: true } : {}) });
    } catch (e) { if (e instanceof SansEpisodes) erreur(res, 404, "sans_episodes"); else echec(res, e); }
  });

  router.post(`${prefixe}/commande`, corps, async (req, res) => {
    const qui = passer(req, res, true);
    if (!qui) return;
    const b = commandeSchema.safeParse(req.body);
    if (!b.success) return erreur(res, 400, "requete");
    try {
      const lecteur = await leLecteur(req, b.data.lecteur);
      if (!lecteur) return erreur(res, 503, "non_reglee");
      const etat = await deps.lecteur.commande(lecteur, b.data.commande, b.data.valeur);
      log(`[musique] ${qui} : ${b.data.commande}`);
      res.json({ ok: true, etat });
    } catch (e) {
      if (e instanceof Error && e.message === "commande mal formée") return erreur(res, 400, "requete");
      echec(res, e);
    }
  });

  router.post(`${prefixe}/jouer`, corps, async (req, res) => {
    const qui = passer(req, res, true);
    if (!qui) return;
    const b = jouerSchema.safeParse(req.body);
    if (!b.success) return erreur(res, 400, "requete");
    try {
      const lecteur = await leLecteur(req, b.data.lecteur);
      if (!lecteur) return erreur(res, 503, "non_reglee");
      const sienne = b.data.uri && numeroPlaylist(b.data.uri), titres = sienne ? deps.playlists?.lire(sienne)?.titres.map((t) => t.uri) : undefined;
      if (sienne && !titres?.length) return erreur(res, 404, "introuvable");
      if (titres && !b.data.mix) {
        const r = await deps.ma.lancerListe(lecteur, titres, b.data.mode === "next" || b.data.mode === "add" ? b.data.mode : "replace", log);
        log(`[musique] ${qui} : jouer (playlist d'Igor)`);
        return void res.json({ ok: true, ...r });
      }
      // Le mix d'une playlist d'Igor part de l'un de ses titres.
      if (titres) b.data = { ...b.data, uri: titres[Math.floor(Math.random() * titres.length)], type: "track" };
      const r = await deps.ma.lancer(lecteur, { media: (b.data.uri ?? b.data.recherche)!, ...(b.data.type ? { type: b.data.type } : {}), enqueue: b.data.mode ?? "play", ...(b.data.mix ? { mix: true } : {}) }, log);
      log(`[musique] ${qui} : jouer (${b.data.mix ? "mix" : b.data.mode ?? "play"})`);
      res.json({ ok: true, ...r });
    } catch (e) { echec(res, e); }
  });

  router.post(`${prefixe}/groupe`, corps, async (req, res) => {
    const qui = passer(req, res, true);
    if (!qui) return;
    if (deps.seul?.(req)) return erreur(res, 403, "refuse");
    const b = groupeSchema.safeParse(req.body);
    if (!b.success) return erreur(res, 400, "requete");
    try {
      const connus = new Set((await deps.ma.lecteurs()).map((e) => e.entity_id));
      if (!connus.has(b.data.lecteur) || b.data.avec.some((x) => !connus.has(x))) return erreur(res, 404, "introuvable");
      if (b.data.action === "joindre") await deps.ma.service("media_player", "join", [b.data.lecteur], { group_members: b.data.avec });
      else await deps.ma.service("media_player", "unjoin", b.data.avec.length ? b.data.avec : [b.data.lecteur]);
      log(`[musique] ${qui} : groupe ${b.data.action}`);
      res.json({ ok: true });
    } catch (e) { echec(res, e); }
  });

  router.post(`${prefixe}/favori`, corps, async (req, res) => {
    const qui = passer(req, res, true);
    if (!qui) return;
    const b = favoriSchema.safeParse(req.body ?? {});
    if (!b.success) return erreur(res, 400, "requete");
    try {
      const lecteur = await leLecteur(req, b.data.lecteur);
      if (!lecteur) return erreur(res, 503, "non_reglee");
      const bouton = boutonFavori(await deps.ha.states(), lecteur);
      if (!bouton) return erreur(res, 409, "favori impossible");
      const aime = (await deps.ma.file(lecteur).catch(() => undefined))?.courant?.uri;
      await deps.ha.call("button", "press", [bouton], {});
      if (aime) deps.ma.aime(aime);
      log(`[musique] ${qui} : favori`);
      res.json({ ok: true });
    } catch (e) { echec(res, e); }
  });

  /** Une liste gardée par Igor : les stations de la maison, les podcasts suivis. */
  const gardees = (chemin: "stations" | "podcasts", type: "radio" | "podcast", store: StationsStore | undefined) => {
    if (!store) return;
    const schema = gardeSchema(type), nom = type === "radio" ? "station" : "podcast", fin = type === "radio" ? "e" : "";
    router.get(`${prefixe}/${chemin}`, (req, res) => {
      if (!passer(req, res, false)) return;
      try {
        const vues = store.lister().map((e) => pourEcran(e, deps.images));
        deps.images.preparer(vues.map((e) => e.image));
        res.json({ [chemin]: vues });
      } catch { log(`[musique] ${chemin}.json illisible`); erreur(res, 500, "illisible"); }
    });

    router.post(`${prefixe}/${chemin}`, corps, (req, res) => {
      const qui = passer(req, res, true);
      if (!qui) return;
      const b = schema.safeParse(req.body);
      if (!b.success) return erreur(res, 400, "requete");
      try {
        if ("retirer" in b.data) store.retirer(b.data.uri);
        else {
          const image = b.data.image && deps.images.publique(b.data.image);
          if (!store.ajouter({ uri: b.data.uri, nom: b.data.nom, ...(image ? { image } : {}) })) return erreur(res, 409, "pleine");
        }
        log(`[musique] ${qui} : ${nom} ${"retirer" in b.data ? `retiré${fin}` : `ajouté${fin}`}`);
        res.json({ ok: true });
      } catch { log(`[musique] ${chemin}.json illisible ou non écrit`); erreur(res, 500, "illisible"); }
    });
  };
  gardees("stations", "radio", deps.stations);
  gardees("podcasts", "podcast", deps.podcasts);

  const playlists = deps.playlists;
  if (playlists) router.post(`${prefixe}/playlists`, corps, (req, res) => {
    const qui = passer(req, res, true);
    if (!qui) return;
    const b = playlistSchema.safeParse(req.body);
    if (!b.success) return erreur(res, 400, "requete");
    const d = b.data;
    const garde = ({ image, ...t }: z.infer<typeof titreSchema>): TitrePlaylist => { const vraie = image && deps.images.publique(image); return { ...t, ...(vraie ? { image: vraie } : {}) }; };
    try {
      let uri: string | undefined;
      if ("nom" in d) {
        uri = playlists.creer(d.nom, d.titre && garde(d.titre));
        if (!uri) return erreur(res, 409, "pleine");
      } else {
        const id = numeroPlaylist(d.uri)!;
        if ("titre" in d) {
          const r = playlists.ajouter(id, garde(d.titre));
          if (r !== "ok") return erreur(res, r === "absente" ? 404 : 409, r === "absente" ? "introuvable" : r);
        } else if ("retirer" in d) playlists.retirer(id, d.retirer);
        else playlists.supprimer(id);
      }
      log(`[musique] ${qui} : playlist changée`);
      res.json({ ok: true, ...(uri ? { uri } : {}) });
    } catch { log("[musique] playlists.json illisible ou non écrit"); erreur(res, 500, "illisible"); }
  });

  if (!deps.reconnues) return;
  router.get(`${prefixe}/reconnues`, (req, res) => {
    if (!passer(req, res, false)) return;
    const r = deps.reconnues!(req, res);
    if (!r) return;
    res.json({ reconnues: r.store.lister(r.personne, { n: 20 }).reconnues });
  });

  router.post(`${prefixe}/reconnues/:id/jouer`, corps, async (req, res) => {
    const qui = passer(req, res, true);
    if (!qui) return;
    const b = reconnueJouerSchema.safeParse(req.body ?? {});
    if (!b.success) return erreur(res, 400, "requete");
    const r = deps.reconnues!(req, res);
    if (!r) return;
    const m = r.store.lire(r.personne, String(req.params.id));
    if (!m) return erreur(res, 404, "introuvable");
    try {
      const lecteur = await leLecteur(req, b.data.lecteur);
      if (!lecteur) return erreur(res, 503, "non_reglee");
      const media = m.deezer ? `deezer://track/${m.deezer}` : m.artiste ? `${m.artiste} - ${m.titre}` : m.titre;
      await deps.ma.lancer(lecteur, { media, type: "track", enqueue: b.data.mode ?? "play" });
      log(`[musique] ${qui} : reconnue jouée (${b.data.mode ?? "play"})`);
      res.json({ ok: true });
    } catch (e) { echec(res, e); }
  });
}
