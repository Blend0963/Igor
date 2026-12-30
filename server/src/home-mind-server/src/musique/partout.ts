/**
 * La musique partout (croquis 239, conception du 30 décembre 2026) : une seule file, qui passe du téléphone à l'autoradio,
 * à la maison et au PC. Monté à la porte des appareils (`/site/app/musique/partout…`), pour les seuls appareils du
 * propriétaire qui sont eux-mêmes une enceinte (enceinte/routes.ts `genreEnceinte`).
 *
 *   GET  ""            les enceintes, celle qui joue, celle à proposer ici, l'arrêt programmé
 *   GET  /pochette     ?de=&v=            GET /file ?lecteur=      GET /paroles ?lecteur=
 *   POST /deplacer     {vers, de?, lecture?} ; `vers` et `de` : un genre ou un lecteur
 *   POST /file         {lecteur, courant, ordre}   POST /arret {minutes}|{fin}|{annuler}
 *   POST /suite        {suite}            GET /selections      POST /selection {cle, vers?}
 *
 * L'autoradio voit et déplace, mais ne touche qu'à la file de son lecteur, et de la maison ne voit que l'enceinte par défaut :
 * une voiture volée n'est pas une télécommande de la maison. Le journal ne dit ni titre ni adresse.
 */
import type { Request, RequestHandler, Response, Router } from "express";
import { z } from "zod";
import { fichier } from "../site/homelab/fichier.js";
import type { EtatHa } from "../pieces/resolveurs.js";
import type { RelaisImages } from "../site/lecture/images.js";
import type { ArretProgramme } from "./arret.js";
import type { EcoutesStore } from "./ecoutes.js";
import type { Enceintes } from "./enceinte/enceinte.js";
import { enceinteParmi } from "./enceinte/routes.js";
import { etatDuLecteur, GENRES_ENCEINTE, nomAffiche, NOMS_ENCEINTE, sansDoublons, type EtatLecteur, type GenreEnceinte, type Lecteur } from "./lecteur.js";
import { LECTEUR, type MusicAssistant } from "./ma.js";
import type { ChercheurParoles } from "./paroles.js";
import { echec, erreur, pourEcran, servirPochette, uriMusique, IMAGES_PAR_MINUTE } from "./routes.js";

export const REVEIL_MS = 15_000;
export const PROPOSER_MS = 30 * 60_000;
/** Le corps le plus long : deux cents titres rangés. */
export const FILE_MUSIQUE_MAX = 65_536;
const PAR_MINUTE = 120;
/** Au-delà, l'écran n'attend plus la fin d'une liste. */
const PATIENCE_MS = 6_000;
const JOUR = 86_400_000;
/** En dessous, une sélection n'en est pas une. */
const SELECTION_MIN = 8;
const SUITES = ["proposer", "auto", "jamais"] as const;
type Suite = (typeof SUITES)[number];

export type Lieu = GenreEnceinte | "maison";
export interface EnceinteVue {
  genre: Lieu; nom: string; lecteur?: string; etat: EtatLecteur["etat"]; ici: boolean; present: boolean;
  titre?: string; artiste?: string; album?: string; duree?: number; position?: number; pochette?: string; volume?: number; groupe?: string[];
}
export interface Selection { cle: string; titre: string; sous: string; uris: string[]; radio?: boolean }

export interface PartoutDeps {
  ma: MusicAssistant;
  lecteur: Lecteur;
  images: RelaisImages;
  enceintes: Enceintes;
  paroles: ChercheurParoles;
  arret: ArretProgramme;
  ecoutes?: EcoutesStore;
  dataDir?: string;
  /** L'appareil qui demande : son genre et son numéro ; undefined : aucun droit ici. */
  qui: (req: Request) => { genre: GenreEnceinte; id: string } | undefined;
  /** Demande à un appareil endormi de se tenir prêt ; faux : aucun. */
  reveiller: (g: GenreEnceinte) => boolean;
  corps: RequestHandler;
  log: (l: string) => void;
  now?: () => number;
  attendre?: (ms: number) => Promise<void>;
  patienceMs?: number;
}

const cible = z.union([z.enum([...GENRES_ENCEINTE, "maison"]), z.string().regex(LECTEUR)]);
const deplacerSchema = z.object({ vers: cible, de: cible.optional(), lecture: z.boolean().optional() }).strict();
const uri = z.string().min(3).max(300).refine(uriMusique);
const rangerSchema = z.object({ lecteur: z.string().regex(LECTEUR), courant: uri, ordre: z.array(uri).min(1).max(200) }).strict();
const arretSchema = z.union([z.object({ minutes: z.number().int().min(1).max(240) }).strict(), z.object({ fin: z.literal(true) }).strict(), z.object({ annuler: z.literal(true) }).strict()]);
const suiteSchema = z.object({ suite: z.enum(SUITES) }).strict();
const selectionSchema = z.object({ cle: z.string().regex(/^[a-z0-9-]{1,40}$/), vers: cible.optional() }).strict();

class Refus extends Error { constructor(readonly code: number, readonly mot: string) { super(mot); } }

/** Les sélections d'Igor : tirées des écoutes de la maison, sans modèle et sans rien envoyer. */
export function selections(e: EcoutesStore, t: number): Selection[] {
  const titre = (d: string) => `deezer://track/${d}`;
  const out: Selection[] = [];
  const mois = e.preferes({ depuis: t - 30 * JOUR, n: 40 });
  if (mois.length >= SELECTION_MIN) out.push({ cle: "mois", titre: "Le mois en musique", sous: "Les titres les plus écoutés", uris: mois.map((x) => titre(x.deezer)) });
  const perdus = e.preferes({ fois: 3, avant: t - 45 * JOUR, n: 40 });
  if (perdus.length >= SELECTION_MIN) out.push({ cle: "retrouver", titre: "À réécouter", sous: "Aimés, puis laissés de côté", uris: perdus.map((x) => titre(x.deezer)) });
  const artistes = new Set<string>();
  for (const x of mois) {
    if (!x.artiste || artistes.has(x.artiste) || artistes.size >= 4) continue;
    artistes.add(x.artiste);
    out.push({ cle: `comme-${x.deezer}`, titre: x.artiste, sous: "Et des titres proches", uris: [titre(x.deezer)], radio: true });
  }
  return out;
}

/** La même suite, dans un autre ordre ou raccourcie : jamais un titre qui n'y était pas. */
export function memeSuite(avant: readonly string[], ordre: readonly string[]): boolean {
  const reste = new Map<string, number>();
  for (const u of avant) reste.set(u, (reste.get(u) ?? 0) + 1);
  return ordre.every((u) => { const n = reste.get(u) ?? 0; reste.set(u, n - 1); return n > 0; });
}

export function mountPartout(router: Router, d: PartoutDeps): void {
  const now = d.now ?? Date.now;
  const attendre = d.attendre ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const reglage = fichier(d.dataDir, "musique-partout.json", z.object({ suite: z.enum(SUITES) }).strict());
  const suite = (): Suite => { const l = reglage.lire(); return l && l !== "abime" ? l.suite : "proposer"; };
  const fenetres = new Map<string, number[]>();
  /** Un déplacement à la fois, et le dernier geste l'emporte sur ceux qui attendent encore un réveil. */
  let chaine: Promise<unknown> = Promise.resolve();
  let geste = 0;
  let enCours: { cle: string; fait: Promise<string> } | undefined;
  /** Les lecteurs dont Music Assistant prépare encore une liste. */
  const listes = new Set<string>();

  type Qui = { genre: GenreEnceinte; id: string };
  const passer = (req: Request, res: Response, o: { image?: boolean; sansVoiture?: boolean } = {}): Qui | undefined => {
    res.setHeader("Cache-Control", "no-store");
    const qui = d.qui(req);
    if (!qui || (o.sansVoiture && qui.genre === "voiture")) { erreur(res, 403, "refuse"); return undefined; }
    const cle = o.image ? `${qui.id}|i` : qui.id, t = now();
    const f = (fenetres.get(cle) ?? []).filter((x) => t - x < 60_000);
    if (f.length >= (o.image ? IMAGES_PAR_MINUTE : PAR_MINUTE)) { erreur(res, 429, "limite"); return undefined; }
    f.push(t);
    fenetres.set(cle, f);
    if (fenetres.size > 100) fenetres.delete(fenetres.keys().next().value as string);
    return qui;
  };

  /** Ce que cet appareil voit ; [pauses] : depuis quand chaque lecteur est en pause. */
  interface Vues { l: EnceinteVue[]; pauses: Map<string, number>; defaut?: string }
  const vues = async (qui: Qui): Promise<Vues> => {
    const tous = await d.ma.lecteurs(), t = now();
    const pauses = new Map<string, number>();
    const vue = (genre: Lieu, nom: string, e: EtatHa | undefined, present: boolean, ici: boolean): EnceinteVue => {
      if (!e) return { genre, nom, etat: "indisponible", ici, present };
      const s = etatDuLecteur(e, e.entity_id, t);
      if (s.etat === "pause") pauses.set(s.lecteur, Date.parse(e.last_changed ?? "") || t);
      return {
        genre, nom, lecteur: s.lecteur, etat: s.etat, ici, present,
        ...(s.titre ? { titre: s.titre } : {}), ...(s.artiste ? { artiste: s.artiste } : {}), ...(s.album ? { album: s.album } : {}),
        ...(s.duree ? { duree: s.duree } : {}), ...(s.position !== undefined ? { position: s.position } : {}), ...(s.pochette ? { pochette: s.pochette } : {}),
        // Les appareils jouent à plein volume : le leur se règle dessus.
        ...(genre === "maison" && s.volume !== undefined ? { volume: s.volume } : {}), ...(qui.genre !== "voiture" && s.groupe && s.groupe.length > 1 ? { groupe: s.groupe } : {}),
      };
    };
    const l = GENRES_ENCEINTE.map((g) => {
      const e = d.enceintes.pour(g), ha = e.tenuePar ? enceinteParmi(e)(tous) : undefined;
      return vue(g, NOMS_ENCEINTE[g], ha, e.presente && !!ha, g === qui.genre && (!e.tenuePar || e.tenuePar === qui.id));
    });
    const noms = new Set<unknown>(Object.values(NOMS_ENCEINTE));
    const defaut = await d.lecteur.parDefaut();
    const maison = tous.filter((e) => !noms.has(e.attributes?.friendly_name) && (qui.genre !== "voiture" || e.entity_id === defaut));
    const gardes = new Set(sansDoublons(maison.map((e) => ({ lecteur: e.entity_id, nom: String(e.attributes?.friendly_name ?? ""), etat: e.state === "playing" ? "lecture" : "" }))).map((x) => x.lecteur));
    for (const e of maison) if (gardes.has(e.entity_id)) l.push(vue("maison", nomAffiche(etatDuLecteur(e, e.entity_id, t).nom), e, true, false));
    return { l, pauses, ...(defaut ? { defaut } : {}) };
  };

  /** Là où est la musique : ce qui joue (ici d'abord), sinon la pause la plus récente de moins de trente minutes. */
  const ouEst = ({ l, pauses }: Vues, sauf?: EnceinteVue): EnceinteVue | undefined => {
    const autres = l.filter((e) => e !== sauf && e.lecteur);
    const joue = autres.filter((e) => e.etat === "lecture");
    if (joue.length) return joue.find((e) => e.ici) ?? joue[0];
    return autres.filter((e) => e.etat === "pause" && now() - pauses.get(e.lecteur!)! < PROPOSER_MS).sort((a, b) => pauses.get(b.lecteur!)! - pauses.get(a.lecteur!)!)[0];
  };

  const trouve = ({ l, defaut }: Pick<Vues, "l" | "defaut">, x: string): EnceinteVue => {
    // « maison » : l'enceinte par défaut, jamais une autre pièce à sa place.
    const e = l.find((v) => v.lecteur === x) ?? (x === "maison" ? l.find((v) => v.genre === x && v.lecteur === defaut) : l.find((v) => v.genre === x));
    if (!e && x === "maison") throw new Refus(409, "absente");
    if (!e) throw new Refus(404, "introuvable");
    return e;
  };

  /** Le lecteur d'arrivée, réveillé au besoin ; 409 `absente` s'il ne se montre pas à temps. */
  const pret = async (qui: Qui, e: EnceinteVue, tenu: () => boolean = () => true): Promise<string> => {
    if (e.present && e.lecteur) return e.lecteur;
    if (e.genre === "maison") throw new Refus(409, "absente");
    const enceinte = d.enceintes.pour(e.genre);
    if (!enceinte.ecoutee && !d.reveiller(e.genre) && !e.ici) throw new Refus(409, "absente");
    const limite = now() + REVEIL_MS;
    while (now() < limite && tenu()) {
      await attendre(500);
      if (!enceinte.presente) continue;
      const v = (await vues(qui)).l.find((x) => x.genre === e.genre);
      if (v?.present && v.lecteur) return v.lecteur;
    }
    throw new Refus(409, "absente");
  };

  /** Le lecteur nommé, s'il est de ceux que cet appareil voit ; l'autoradio : le sien seulement. */
  const lecteurVu = async (qui: Qui, x: unknown): Promise<string> => {
    if (typeof x !== "string" || !LECTEUR.test(x)) throw new Refus(400, "requete");
    const e = trouve(await vues(qui), x);
    if (qui.genre === "voiture" && !e.ici) throw new Refus(403, "refuse");
    return e.lecteur!;
  };

  const route = (methode: "get" | "post", chemin: string, o: { image?: boolean; sansVoiture?: boolean }, f: (req: Request, res: Response, qui: Qui) => Promise<void>) =>
    router[methode](`/musique/partout${chemin}`, ...(methode === "post" ? [d.corps] : []), async (req: Request, res: Response) => {
      const qui = passer(req, res, o);
      if (!qui) return;
      try { await f(req, res, qui); } catch (e) { if (e instanceof Refus) erreur(res, e.code, e.mot); else echec(res, e); }
    });
  const lu = <T>(s: z.ZodType<T>, req: Request): T => {
    const b = s.safeParse(req.body);
    if (!b.success) throw new Refus(400, "requete");
    return b.data;
  };

  route("get", "", {}, async (_req, res, qui) => {
    const v = await vues(qui), ou = ouEst(v), ici = v.l.find((e) => e.ici);
    const ailleurs = ici && ici.etat !== "lecture" ? ouEst(v, ici) : undefined;
    // En pause des deux côtés : ici l'emporte s'il a été écouté en dernier.
    const mienne = ici?.etat === "pause" && ailleurs?.etat === "pause" && v.pauses.get(ici.lecteur!)! >= v.pauses.get(ailleurs.lecteur!)!;
    res.json({
      enceintes: v.l, ...(ou ? { joue: v.l.indexOf(ou) } : {}), ...(ailleurs && !mienne ? { proposer: v.l.indexOf(ailleurs) } : {}),
      suite: suite(), ...(d.arret.etat ? { arret: d.arret.etat } : {}), paroles: d.paroles.actif,
    });
  });

  route("get", "/pochette", { image: true }, async (req, res, qui) => {
    const e = trouve(await vues(qui), String(req.query.de ?? ""));
    if (!e.lecteur) throw new Refus(404, "introuvable");
    await servirPochette(d, e.lecteur, req.query.v, res);
  });

  route("post", "/deplacer", {}, async (req, res, qui) => {
    const b = lu(deplacerSchema, req);
    const cle = JSON.stringify([qui.id, b]);
    // Un second appui sur la même enceinte attend la même réponse.
    if (enCours?.cle !== cle) {
      const tour = ++geste;
      const tenu = () => tour === geste;
      const fait = (async () => {
        const avant = await vues(qui), vers = trouve(avant, b.vers);
        const source = async (v: Vues): Promise<EnceinteVue | undefined> => {
          const la = trouve(v, vers.lecteur ?? b.vers), de = b.de ? trouve(v, b.de) : ouEst(v, la);
          // Déjà là : une vieille pause d'ailleurs ne remplace pas ce qui joue.
          if (de === la || (!b.de && la.etat === "lecture" && de?.etat !== "lecture")) return undefined;
          if (!de?.lecteur || de.etat === "arret" || de.etat === "indisponible") throw new Refus(409, "vide");
          return de;
        };
        if (!(await source(avant))) return vers.lecteur!;
        const arrivee = await pret(qui, vers, tenu);
        const suite = chaine.then(async () => {
          if (!tenu()) throw new Refus(409, "remplace");
          const de = await source(await vues(qui));
          if (!de) return arrivee;
          // Une source sans file (AirPlay…) ne se déplace pas ; Home Assistant ne le dirait que par une erreur muette.
          if (!(await d.ma.file(de.lecteur!))?.courant) throw new Refus(409, "vide");
          await d.ma.deplacer(arrivee, de.lecteur!, b.lecture ?? true);
          d.arret.deplace(arrivee);
          d.log(`[musique] ${qui.genre} : musique déplacée (${de.genre} → ${vers.genre})`);
          return arrivee;
        });
        chaine = suite.catch(() => {});
        return suite;
      })();
      const moi = { cle, fait };
      enCours = moi;
      fait.catch(() => {}).finally(() => { if (enCours === moi) enCours = undefined; });
    }
    res.json({ ok: true, lecteur: await enCours!.fait });
  });

  /**
   * Une liste donnée à Music Assistant, qui résout les titres un par un : au-delà de quelques secondes, l'écran reçoit
   * `encours` et la suite se fait sans lui. Une seule liste à la fois par lecteur.
   */
  const liste = async (lecteur: string, f: () => Promise<void>): Promise<{ encours?: true }> => {
    if (listes.has(lecteur)) throw new Refus(409, "encours");
    listes.add(lecteur);
    const fait = f().finally(() => listes.delete(lecteur));
    fait.catch(() => d.log("[musique] liste refusée par Music Assistant"));
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const tard = new Promise<{ encours: true }>((r) => { minuteur = setTimeout(() => r({ encours: true }), d.patienceMs ?? PATIENCE_MS); minuteur.unref?.(); });
    try { return await Promise.race([fait.then(() => ({})), tard]); } finally { clearTimeout(minuteur); }
  };

  route("get", "/file", {}, async (req, res, qui) => {
    const s = await d.ma.suite(await lecteurVu(qui, req.query.lecteur));
    const elements = s.suivants.map((e) => pourEcran(e, d.images));
    d.images.preparer(elements.slice(0, 20).map((e) => e.image));
    res.json({ ...(s.courant ? { courant: pourEcran(s.courant, d.images) } : {}), elements, total: s.reste, modifiable: s.complet && !s.aleatoire && !!s.courant && s.suivants.length > 0 && s.suivants.every((e) => uriMusique(e.uri)) });
  });

  route("post", "/file", {}, async (req, res, qui) => {
    const b = lu(rangerSchema, req);
    const lecteur = await lecteurVu(qui, b.lecteur), s = await d.ma.suite(lecteur);
    if (!s.complet || s.aleatoire || s.courant?.uri !== b.courant || !memeSuite(s.suivants.map((e) => e.uri), b.ordre)) throw new Refus(409, "change");
    const premier = s.suivants[0].uri;
    const r = await liste(lecteur, async () => {
      await d.ma.jouerListe(lecteur, b.ordre, "replace_next");
      // Le titre suivant, déjà confié à l'enceinte, reste en tête quoi qu'on demande : il ne doit pas y être deux fois.
      const i = b.ordre.indexOf(premier);
      if (i <= 0) return;
      const apres = await d.ma.suite(lecteur);
      if (apres.courant?.uri === b.courant && apres.suivants[0]?.uri === premier && apres.suivants.length === b.ordre.length + 1) await d.ma.jouerListe(lecteur, b.ordre.filter((_, k) => k !== i), "replace_next");
    });
    d.log(`[musique] ${qui.genre} : file rangée`);
    res.json({ ok: true, ...r });
  });

  route("get", "/paroles", {}, async (req, res, qui) => {
    const e = etatDuLecteur(await d.ma.etat(await lecteurVu(qui, req.query.lecteur)), String(req.query.lecteur), now());
    const p = e.titre && e.artiste ? await d.paroles.de({ titre: e.titre, artiste: e.artiste, ...(e.album ? { album: e.album } : {}), ...(e.duree ? { duree: e.duree } : {}) }) : undefined;
    if (!p) throw new Refus(404, "sans_paroles");
    res.json({ titre: e.titre, ...p });
  });

  route("post", "/arret", { sansVoiture: true }, async (req, res, qui) => {
    const b = lu(arretSchema, req);
    if ("annuler" in b) d.arret.annule();
    else if ("minutes" in b) d.arret.dans(b.minutes);
    else {
      const ou = ouEst(await vues(qui));
      if (!ou?.lecteur || ou.etat !== "lecture") throw new Refus(409, "vide");
      d.arret.finDuTitre((await d.lecteur.lire(ou.lecteur, false)).etat);
    }
    res.json({ ok: true, ...(d.arret.etat ? { arret: d.arret.etat } : {}) });
  });

  route("post", "/suite", { sansVoiture: true }, async (req, res) => {
    reglage.ecrire(lu(suiteSchema, req));
    res.json({ ok: true });
  });

  route("get", "/selections", { sansVoiture: true }, async (_req, res) => {
    res.json({ selections: d.ecoutes ? selections(d.ecoutes, now()).map(({ uris, radio: _r, ...s }) => ({ ...s, n: uris.length })) : [] });
  });

  route("post", "/selection", { sansVoiture: true }, async (req, res, qui) => {
    const b = lu(selectionSchema, req);
    const s = d.ecoutes && selections(d.ecoutes, now()).find((x) => x.cle === b.cle);
    if (!s) throw new Refus(404, "introuvable");
    const v = await vues(qui);
    const lecteur = await pret(qui, b.vers ? trouve(v, b.vers) : ouEst(v) ?? v.l.find((e) => e.ici) ?? trouve(v, "maison"));
    const r = await liste(lecteur, () => (s.radio ? d.ma.jouer(lecteur, { media: s.uris[0], type: "track", enqueue: "replace", radio: true }) : d.ma.jouerListe(lecteur, s.uris, "replace")));
    d.log(`[musique] ${qui.genre} : sélection jouée`);
    res.json({ ok: true, ...r });
  });
}
