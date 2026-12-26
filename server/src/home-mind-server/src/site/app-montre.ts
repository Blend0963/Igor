/**
 * La montre dans Igor (lot G d'Igor Connect) : le carnet de santé et de sport, PAR PERSONNE
 * (site/montre-carnet.ts). Deux portes :
 *
 *  - l'application du téléphone, signée (`/site/app/montre/*`, branchée par app-router.ts) :
 *    seul un appareil dont le rôle a `phone: "tout"` ET dont un propriétaire a répondu ; la
 *    personne est ce propriétaire (`device.owner`). Sinon 403 `not allowed` (journalisé) ;
 *  - le navigateur, derrière le portail (`/site/api/montre/*`, branchée par router.ts) : la
 *    personne connectée, jamais un rôle d'appareil (site/coeur-acces.ts) ; lectures, réglages,
 *    effacements, mais AUCUN envoi de données de la montre (seul le téléphone en envoie).
 *
 * Chacun ne lit et n'écrit que SON carnet : un appareil d'un autre propriétaire reçoit 404 pour une
 * séance qui n'est pas dans le sien. Rien de ce carnet ne va à Home Assistant, au mur, à la
 * tablette, à l'autoradio ni à la mémoire longue. Le journal dit « séance reçue », « jour reçu »,
 * « nuit reçue », « FIT reçu », un refus ; jamais une valeur, une position ni un sport.
 *
 * ── Écritures (téléphone seulement ; corps ≤ MONTRE_MAX_BODY = 4 Mo, 413 au-delà) ──────────────
 *
 *   POST /montre/jour     un Jour du contrat (Wire.kt : `"v":1,"type":"jour"`) → {"ok":true} | {"ok":true,"deja":true}
 *                         ses points restent dans [minuit local de la veille, minuit local du surlendemain]
 *                         (400 sinon) ; 288 créneaux de 5 min au plus après fusion (montre-carnet.ts)
 *   POST /montre/nuit     une Nuit                                              → idem
 *   POST /montre/seance   une Seance (flux ≤ 50 000 points)                     → idem ; une séance n'est jamais
 *                         remplacée. Avec des positions, la météo du milieu de la séance est demandée à
 *                         igor-geo (`GET /geo/weather/at`, 5 s au plus) ; une panne n'empêche pas l'écriture.
 *   PUT  /montre/fit/:id  les octets du FIT (« .FIT » aux octets 8–11)          → idem ; un FIT qu'aucune séance
 *                         ne nomme encore attend la sienne (Igor Connect annonce le FIT AVANT sa séance :
 *                         un 404 bloquerait la file du téléphone) ; 3 au plus, le plus ancien part.
 *   PUT  /montre/brut/:id?type=N   (la montre complète, 0.79.0) un fichier FIT de la montre gardé tel quel
 *                         (« .FIT » aux octets 8–11, 4 Mo au plus : BRUT_MAX_OCTETS, 413 au-delà ; N : le type FIT,
 *                         entier de 0 à 255, 400 sinon) → idem ; compressé, gardé 2 ans, compté dans le carnet ;
 *                         un id déjà reçu : « déjà ». Le journal dit « fichier brut reçu », jamais le type ni la taille.
 *   POST /montre/etat     l'état de la montre { batterie: 0..100, enCharge, derniereSynchro: ms, micrologiciel ≤ 20,
 *                         nom ≤ 40 } (tous facultatifs ; `v`/`type` vérifiés s'ils sont là, autres clés ignorées)
 *                         → {"ok":true} ; le dernier remplace le précédent (un par personne). Journal sans valeur.
 *   Jour et séance acceptent aussi les champs de la montre complète (montre-contrat.ts) ; les points `solaire`
 *   et `batterie` d'un jour hors de ses bornes, comme ses points, sont oubliés : le jour reste accepté. Un point,
 *   un tour ou une mesure faux ne refuse jamais l'ensemble (montre-contrat.ts) ; seuls `v`/`type`, l'identifiant
 *   (ou la date), le début et la durée refusent (400).
 *   Un carnet plein (2 Go, montre-carnet.ts) : toute écriture rend 507 `{"ok":false,"error":"carnet plein"}`
 *   (réglages compris) ; lire et effacer restent possibles.
 *
 * ── Lectures (les deux portes ; JSON simple, sans `ok`) ─────────────────────────────────────────
 *
 *   GET /montre/resume?de=AAAA-MM-JJ&a=AAAA-MM-JJ   (de ≤ a, 93 jours au plus)
 *     {
 *       de, a,
 *       jours: [{ date, repos, pas, calories, bpmMin, bpmMax, bpmMoy, stressMoy, energieMin, energieMax,
 *                 energieFin, spo2Min, spo2Moy, respirationMoy,          (nombres ou null)
 *                 distanceM, montee, descente, minutesModerees, minutesSoutenues, tempMin, tempMax,
 *                 solaireMoy (%), solaireGainS (s, somme), batterieMin, batterieFin (%),   (0.79.0, nombres ou null)
 *                 forme: { vo2max, vo2maxVelo, ageForme, chargeAigue, chargeChronique, recuperationH } | null,
 *                 vfc: { moyenneNuitMs, max5MinMs, baseBasseMs, baseHauteMs, statut } | null,
 *                 points: [{ t, bpm, stress, energie, spo2, respiration, pas }] }],   (par 5 min, t en ms)
 *       nuits: [{ id, debut, fin, score, dureeMin, profondMin, legerMin, paradoxalMin, eveilMin,
 *                 phases: [{ debut, fin, type: "Profond"|"Leger"|"Paradoxal"|"Eveil" }] }],
 *                 (une nuit compte pour la date locale de sa fin)
 *       charge: { j7, j28, ratio },                   (charge à `a` ; ratio = j7 / (j28 / 4), ou null)
 *       objectifs: { pas: { objectif, fait, date } | null, kmSemaine: { objectif, fait, debut } | null },
 *       semaine: [{ date, pas, repos, sommeilMin }] × 7   (les 7 jours finissant à `a`)
 *     }
 *   GET /montre/detections?de=AAAA-MM-JJ&a=AAAA-MM-JJ   (mêmes bornes que /montre/resume)
 *     { de, a, detections: [{ debut, dureeS, type }],     les activités détectées SEULES par la montre (Move IQ),
 *                                                          sans celles qui recouvrent une séance ; type : clé du catalogue
 *       apercus: [{ id, debut, dureeS, poulsMoy }] }      les aperçus santé lancés ces jours-là (pas des séances de sport)
 *   GET /montre/seances?avant=<ms>&n=<1..50>    (avant : par défaut maintenant ; n : 20 ; sans les aperçus santé)
 *     { seances: [Resume], suite: <ms à passer en `avant`> | null, records: [Record] }
 *     Resume = { id, sport, activite, nomProfil, nom, categorie, debut, dureeS, distanceM, dPlus, dMoins, calories, poulsMoy, poulsMax, cadenceMoy,
 *                teAerobie, teAnaerobie, vo2max, recuperationH, puissanceMoy, puissanceMax, longueurs,
 *                solaireIntensite, gainBatterieS, etapes: [Etape ≤ 20]   (0.79.0 ; absents d'une séance d'avant)
 *                fitId, gps, allureMoyS, apercu: [[lat, lon]] (64 au plus), meilleurs: {"1000","5000","10000"}
 *                (secondes ou null), zonesS: [5 nombres], zonesMax, meteo: Meteo | null }
 *     activite : la clé du type (catalogue public/site/activites.json, nom français et pictogramme) ; nomProfil :
 *                le nom du profil de la montre ou null ; sportFit, sousSportFit : les codes FIT bruts, s'ils sont connus
 *     Record = { sport, distanceM: {valeur, seance} | null, dureeS: idem, dPlus: idem,
 *                temps: {"1000": idem, "5000": idem, "10000": idem} }
 *     Meteo = { temp, condition, vent, pluie, source }   (°C, mot de Home Assistant, km/h, mm)
 *   GET /montre/seance/:id
 *     Resume + { tours: [{ debut, dureeS, distanceM }], flux: { t, lat, lon, alt, bpm, cadence, vitesse, temp, puissance },
 *                portions: [{ id, longueurM, debut: [lat, lon], fin: [lat, lon],
 *                             passages: [{ seance, tempsS, de, a }], meilleur }] }   (404 « introuvable »)
 *   GET /montre/fit/:id                 application/octet-stream, en pièce jointe (404 « introuvable »)
 *   GET /montre/etat                    { etat: { batterie, enCharge, derniereSynchro, micrologiciel, nom, recu } | null,
 *                                         bruts: <nombre de fichiers bruts gardés> }   (0.79.0)
 *   GET /montre/reglages                { seuilHaut, seuilBas, minutes, murRetour, zonesMax?, objectifPas?, objectifKmSemaine?, objectifSommets? }
 *                                       (murRetour : booléen, faux par défaut ; voir « Retour à la maison » plus bas)
 *   GET /montre/meteo?lat=&lon=         (téléphone seulement) la prévision, forme du contrat `Meteo` sans v ni type :
 *                                       { lieu, t, maintenant, heures ≤ 24, jours ≤ 7 } (site/montre-meteo.ts) ;
 *                                       sans position : la maison (zone.home), sinon 404 « position inconnue » ;
 *                                       igor-geo en panne ou absent : 503 « météo indisponible »
 *
 * ── Gestes (les deux portes ; le navigateur exige X-Igor-Site: 1) ────────────────────────────────
 *
 *   Par la porte des applications, tout ce qui n'est pas une lecture (GET) est au TÉLÉPHONE seulement : le PC
 *   administrateur lit le carnet, il n'y écrit et n'y efface rien (403).
 *
 *   POST   /montre/reglages        un changement strict (null retire un champ facultatif) → les réglages obtenus
 *   POST   /montre/seance/:id/nom  {nom?: texte | null, categorie?: <CATEGORIES> | null} (zod strict, un champ au moins ;
 *                                  null rend la valeur par défaut) → {"ok":true, nom, categorie} | 404 « introuvable »
 *                                  (site/montre-etiquettes.ts : nom nettoyé, 60 caractères ; jamais journalisé)
 *   DELETE /montre/seance/:id      → {"ok":true} (la séance et son FIT) | 404 « introuvable »
 *   POST   /montre/effacer-tout    {"confirmer": true} → {"ok":true} : tout le carnet de cette personne
 *
 * ── La carte Sport (croquis 95, contrat figé : conception « finir la montre », §3) ────────────────
 *
 *   PUT    /montre/seance/:id/photo/:pid   (téléphone seulement, 3 Mo au plus)   site/montre-photos.ts
 *   GET    /montre/seance/:id/photos, GET|DELETE /montre/seance/:id/photo/:pid   (deux portes)
 *   GET    /montre/passages?sport=&jours=  (deux portes)                          site/montre-passages.ts
 *
 * ── La carte Igor Sport « façon jeu » (croquis 156, conception du 20 décembre 2026) ─────────────
 *
 *   GET    /montre/seances-carte   (deux portes) mes séances avec positions, une des cinq familles   site/montre-carte-sport.ts
 *   GET    /montre/seance/:id/relief (deux portes) le tracé sur le vrai relief, pour la page Sport du mur   site/montre-relief.ts
 *   GET    /montre/courses-faites  (deux portes) les courses des tuiles déjà faites, {faites, enCours}
 *
 * ── Retour à la maison sur le mur (Igor Connect M2, éteint par défaut) ──────────────────────────
 *
 *   Une séance NOUVELLE, réglage `murRetour` allumé, et `retourMaison` vraie (site/montre-retour.ts : des
 *   positions, finie il y a moins de 2 h, dernier point à moins de 300 m de `zone.home`) : un message
 *   `{"kind":"retour","points":[[lat, lon], …]}` (300 points au plus, 5 décimales, AUCUN autre champ) part
 *   aux seuls appareils du rôle `tablette` (DeviceMessages.retour, gardé 5 min). Une fois par séance.
 *
 * Erreurs : `{"ok":false,"error":"<mot>"}` : 400 « requête refusée », 403 « not allowed »,
 * 404 « introuvable », 413 (la porte), 429 « too soon », 503 « non réglé » (pas de carnet),
 * 507 « carnet plein ».
 */
import { bilanAnnee, ChoixMateriel, ID_MATERIEL } from "./montre-bilan.js";
import { MotsIgor, SUJETS_MOT, type SujetMot } from "./montre-mots.js";
import { json, type NextFunction, type Request, type Response, type Router } from "express";
import type { Device } from "./devices.js";
import { appareilPersonnel, type Role } from "./roles.js";
import type { SiteContexte } from "./contexte.js";
import { demandeur } from "./coeur-acces.js";
import { Carnets, type CarnetMontre, type MeteoSortie } from "./montre-carnet.js";
import { DATE, ID_SEANCE, lireEtat, lireJour, lireNuit, lireSeance, reglagesSchema, type JourContrat, type SeanceContrat } from "./montre-contrat.js";
import { meteoMontreRoute, avant, lireMeteoMontre, type MeteoMontre } from "./montre-meteo.js";
import { messageRetour, retourMaison } from "./montre-retour.js";
import { lireEtiquette } from "./montre-etiquettes.js";
import { photoEnvoi, photosLectures, PHOTOS_PAR_MINUTE } from "./montre-photos.js";
import { passagesRoute } from "./montre-passages.js";
import { lirePistesGeo, lireSentiersGeo, lireSommetsGeo, sportRoutes, type SportGeo } from "./montre-sport.js";
import { carteSportRoutes, lireProchesGeo, type CarteSportGeo } from "./montre-carte-sport.js";
import { lireCarreau, reliefRoute, type ReliefGeo } from "./montre-relief.js";
import { equipementRoutes } from "./montre-equipement.js";
import { bornesJour, charge, decalerDate, ecartJours, objectifs, portions, records, semaine } from "./montre-calculs.js";

/** Le plus gros corps d'un envoi de la montre (une séance de 5 000 points tient en ~400 Ko). */
export const MONTRE_MAX_BODY = 4 * 1024 * 1024;
/** Le plus gros fichier brut de la montre (la porte du routeur, MONTRE_MAX_BODY, rend 413 au-delà). */
export const BRUT_MAX_OCTETS = MONTRE_MAX_BODY;
/** Le type FIT d'un fichier brut : un entier de 0 à 255. */
const TYPE_FIT = /^\d{1,3}$/;
/** La météo d'une sortie n'est pas attendue plus longtemps. */
export const METEO_SORTIE_DELAI_MS = 5_000;
const RESUME_MAX_JOURS = 93;
const SEANCES_MAX = 50;
const ECRITURES_PAR_MINUTE = 120;
const LECTURES_PAR_MINUTE = 240;
/** Les fichiers bruts (jusqu'à 4 Mo, compressés d'un trait) : un quota à part, plus bas. */
const BRUTS_PAR_MINUTE = 20;
const PORTIONS_SEANCES = 60;

export interface MontreOptions {
  carnets: Carnets;
  /** La météo à (lat, lon) à l'instant t (ms) ; peut lever ou rendre null. */
  meteo?: (lat: number, lon: number, t: number) => Promise<MeteoSortie | null>;
  /** Le fuseau de la maison (les jours locaux). */
  fuseau?: () => string;
  /** La prévision pour la montre à (lat, lon) arrondis au centième (igor-geo) ; peut lever ou rendre null. */
  prevision?: (lat: number, lon: number) => Promise<MeteoMontre | null>;
  /** La maison (`zone.home` de Home Assistant) ; peut lever ou rendre undefined. */
  maison?: () => Promise<{ lat: number; lon: number } | undefined>;
  /** Le tracé du retour à la maison aux tablettes (DeviceMessages.retour) ; rend leur nombre. */
  retour?: (points: Array<[number, number]>) => number;
  /** Le mot d'Igor (site/montre-mots.ts, croquis 145) ; absent : `texte: null`. */
  mots?: MotsIgor;
  /** Igor Sport (croquis 148, site/montre-sport.ts) : sommets et sentiers d'igor-geo ; absent : la collection attend. */
  sport?: SportGeo;
  /** La carte Igor Sport (croquis 156, site/montre-carte-sport.ts) : les courses proches d'igor-geo ; absent : « en cours ». */
  carteSport?: CarteSportGeo;
  /** Les carreaux d'altitudes de la page Sport du mur (croquis 193) ; absents : le tracé sans relief. */
  relief?: ReliefGeo;
}

interface Porte {
  montre?: MontreOptions;
  now?: () => number;
  log: (line: string) => void;
}

type Signee = Request & { device?: Device; role?: Role };

const erreur = (res: Response, status: number, mot: string) => res.status(status).json({ ok: false, error: mot });
/** Le carnet de cette personne a atteint sa borne (montre-carnet.ts CARNET_MAX_OCTETS) : 507. */
export const CARNET_PLEIN = "carnet plein";
const fuseauSysteme = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** Un compteur par clé et par minute. */
function quota(par: number, now: () => number) {
  const vus = new Map<string, number[]>();
  return (cle: string): boolean => {
    const t = now();
    const l = (vus.get(cle) ?? []).filter((x) => t - x < 60_000);
    if (l.length >= par) { vus.set(cle, l); return false; }
    l.push(t);
    vus.set(cle, l);
    if (vus.size > 1000) for (const [k, v] of vus) if (!v.some((x) => t - x < 60_000)) vus.delete(k);
    return true;
  };
}

/** Les points (suivi, solaire, batterie) d'un jour hors de ses bornes sont oubliés : le jour, lui, est gardé. */
function sansPointsEgares(j: JourContrat, tz: string): JourContrat {
  const [debut, fin] = bornesJour(j.date, tz);
  const dedans = (p: { t: number }) => p.t >= debut && p.t <= fin;
  return { ...j, points: j.points.filter(dedans), solaire: j.solaire.filter(dedans), batterie: j.batterie.filter(dedans) };
}

/** Le point de la trace le plus proche du milieu de la séance, arrondi au centième ; undefined sans position. */
export function milieu(s: SeanceContrat): { lat: number; lon: number; t: number } | undefined {
  const { t, lat, lon } = s.flux;
  if (!lat.length || !lon.length) return undefined;
  const mi = s.dureeS / 2;
  let best: number | undefined;
  for (let i = 0; i < t.length; i++) {
    const a = lat[i], o = lon[i];
    if (a == null || o == null) continue;
    if (best === undefined || Math.abs(t[i] - mi) < Math.abs(t[best] - mi)) best = i;
  }
  if (best === undefined) return undefined;
  const r = (x: number) => Math.round(x * 100) / 100;
  return { lat: r(lat[best]!), lon: r(lon[best]!), t: s.debut + Math.round(s.dureeS * 500) };
}

/** Les lectures et les gestes, communs aux deux portes ; `personne` rend la personne ou a déjà répondu. */
function lectures(router: Router, p: Porte, personne: (req: Request, res: Response) => string | undefined, cleQuota: (req: Request) => string, corps: (req: Request) => unknown) {
  const now = p.now ?? Date.now;
  const lire = quota(LECTURES_PAR_MINUTE, now);
  const fuseau = () => p.montre?.fuseau?.() ?? fuseauSysteme();
  const carnet = (req: Request, res: Response): CarnetMontre | undefined => {
    const qui = personne(req, res);
    if (!qui) return undefined;
    if (!p.montre) { erreur(res, 503, "non réglé"); return undefined; }
    if (!lire(cleQuota(req))) { erreur(res, 429, "too soon"); return undefined; }
    try {
      return p.montre.carnets.pour(qui);
    } catch {
      erreur(res, 400, "requête refusée");
      return undefined;
    }
  };
  const texte = (v: unknown) => (typeof v === "string" ? v : undefined);

  router.get("/montre/resume", (req, res) => {
    const c = carnet(req, res);
    if (!c) return;
    const de = texte(req.query.de), a = texte(req.query.a);
    if (!de || !a || !DATE.test(de) || !DATE.test(a) || Number.isNaN(Date.parse(de)) || Number.isNaN(Date.parse(a))) return void erreur(res, 400, "requête refusée");
    const ecart = ecartJours(de, a);
    if (ecart < 0 || ecart >= RESUME_MAX_JOURS) return void erreur(res, 400, "requête refusée");
    const tz = fuseau();
    const { jours, nuits } = c.lireResume(de, a);
    const sept = c.lireResume(decalerDate(a, -6), a);
    const debut28 = Date.parse(`${decalerDate(a, -30)}T00:00:00Z`);
    const resumes = c.resumes(debut28);
    res.json({
      de, a, jours, nuits,
      charge: charge(resumes, a, tz),
      objectifs: objectifs(c.lireReglages(), resumes, sept.jours, a, tz),
      semaine: semaine(sept.jours, sept.nuits, a, tz),
    });
  });

  router.get("/montre/detections", (req, res) => {
    const c = carnet(req, res);
    if (!c) return;
    const de = texte(req.query.de), a = texte(req.query.a);
    if (!de || !a || !DATE.test(de) || !DATE.test(a) || Number.isNaN(Date.parse(de)) || Number.isNaN(Date.parse(a))) return void erreur(res, 400, "requête refusée");
    const ecart = ecartJours(de, a);
    if (ecart < 0 || ecart >= RESUME_MAX_JOURS) return void erreur(res, 400, "requête refusée");
    res.json({ de, a, ...c.lireDetections(de, a) });
  });

  router.get("/montre/seances", (req, res) => {
    const c = carnet(req, res);
    if (!c) return;
    const av = texte(req.query.avant), nn = texte(req.query.n);
    const avant = av === undefined ? now() + 1 : /^\d{1,14}$/.test(av) ? Number(av) : NaN;
    const n = nn === undefined ? 20 : /^\d{1,2}$/.test(nn) ? Number(nn) : NaN;
    if (!Number.isFinite(avant) || !Number.isInteger(n) || n < 1 || n > SEANCES_MAX) return void erreur(res, 400, "requête refusée");
    const seances = c.lireSeances(avant, n);
    res.json({ seances, suite: seances.length === n ? seances[seances.length - 1].debut : null, records: records(c.resumes()) });
  });

  router.get("/montre/seance/:id", (req, res) => {
    const c = carnet(req, res);
    if (!c) return;
    const id = String(req.params.id);
    const s = ID_SEANCE.test(id) ? c.lireSeance(id) : undefined;
    if (!s) return void erreur(res, 404, "introuvable");
    res.json({ ...s, portions: s.gps ? portions(c.seancesAvecTrace(id, PORTIONS_SEANCES), id) : [] });
  });

  router.get("/montre/fit/:id", (req, res) => {
    const c = carnet(req, res);
    if (!c) return;
    const id = String(req.params.id);
    const octets = ID_SEANCE.test(id) ? c.lireFit(id) : undefined;
    if (!octets) return void erreur(res, 404, "introuvable");
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${id}.fit"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.end(octets);
  });

  router.get("/montre/reglages", (req, res) => {
    const c = carnet(req, res);
    if (c) res.json(c.lireReglages());
  });

  router.get("/montre/etat", (req, res) => {
    const c = carnet(req, res);
    if (c) res.json({ etat: c.lireEtat(), bruts: c.compterBruts() });
  });

  router.post("/montre/reglages", (req, res) => {
    const c = carnet(req, res);
    if (!c) return;
    const r = reglagesSchema.safeParse(corps(req));
    if (!r.success) return void erreur(res, 400, "requête refusée");
    if (c.plein()) return void erreur(res, 507, CARNET_PLEIN);
    res.json(c.ecrireReglages(r.data));
  });

  router.get("/montre/mot", async (req, res) => {
    const sujet = texte(req.query.sujet);
    const id = texte(req.query.id);
    if (!sujet || !(SUJETS_MOT as readonly string[]).includes(sujet) || (id !== undefined && !ID_SEANCE.test(id))) return void erreur(res, 400, "requête refusée");
    const c = carnet(req, res);
    if (!c) return;
    const r = p.montre?.mots ? await p.montre.mots.mot(c, sujet as SujetMot, id) : { texte: null, sources: [], date: null };
    if (!r) return void erreur(res, 404, "introuvable");
    res.setHeader("Cache-Control", "private, no-store");
    res.json(r);
  });

  router.get("/montre/bilan", (req, res) => {
    const annee = Number(texte(req.query.annee));
    if (!Number.isInteger(annee) || annee < 2000 || annee > 2100) return void erreur(res, 400, "requête refusée");
    const c = carnet(req, res);
    if (!c) return;
    const r = c.lireReglages();
    const seances = c.lireSeances(Date.UTC(annee + 1, 0, 2), 20_000);
    res.setHeader("Cache-Control", "private, no-store");
    res.json(bilanAnnee(seances, annee, fuseau(), { materiel: r.materiel ?? [], sets: r.sets ?? [], defis: r.defis ?? [] }, new ChoixMateriel(c.base).tous()));
  });

  router.post("/montre/seance/:id/materiel", (req, res) => {
    const c = carnet(req, res);
    if (!c) return;
    const id = String(req.params.id);
    const m = (corps(req) as { materiel?: unknown } | undefined)?.materiel;
    if (!ID_SEANCE.test(id) || !(m === null || (typeof m === "string" && ID_MATERIEL.test(m)))) return void erreur(res, 400, "requête refusée");
    if (!c.lireSeance(id)) return void erreur(res, 404, "introuvable");
    if (m !== null && !(c.lireReglages().materiel ?? []).some((x) => x.id === m)) return void erreur(res, 400, "matériel inconnu");
    if (c.plein()) return void erreur(res, 507, CARNET_PLEIN);
    new ChoixMateriel(c.base).poser(id, m);
    p.log(`[montre] ${cleQuota(req)} : matériel d'une séance choisi`);
    res.json({ ok: true, materiel: m });
  });

  router.post("/montre/seance/:id/nom", (req, res) => {
    const c = carnet(req, res);
    if (!c) return;
    const id = String(req.params.id);
    const chg = lireEtiquette(corps(req));
    if (!ID_SEANCE.test(id) || !chg) return void erreur(res, 400, "requête refusée");
    if (c.plein()) return void erreur(res, 507, CARNET_PLEIN);
    const e = c.ecrireEtiquette(id, chg);
    if (!e) return void erreur(res, 404, "introuvable");
    p.log(`[montre] ${cleQuota(req)} : séance renommée`);
    res.json({ ok: true, nom: e.nom, categorie: e.categorie });
  });

  router.delete("/montre/seance/:id", (req, res) => {
    const c = carnet(req, res);
    if (!c) return;
    const id = String(req.params.id);
    if (!ID_SEANCE.test(id) || !c.effacerSeance(id)) return void erreur(res, 404, "introuvable");
    p.log(`[montre] ${cleQuota(req)} : séance effacée`);
    res.json({ ok: true });
  });

  // La carte Sport (croquis 95) : les photos d'une sortie et « Tous mes passages » (montre-photos.ts, montre-passages.ts).
  photosLectures(router, { carnet, qui: cleQuota, log: p.log });
  passagesRoute(router, { carnet, now, cle: cleQuota });
  // Igor Sport (croquis 148) : casier, collection des sommets, territoire, fantôme (montre-sport.ts).
  sportRoutes(router, {
    carnet, now, cle: cleQuota, corps, fuseau, choix: (c) => new ChoixMateriel(c.base).tous(),
    ...(p.montre?.sport ? { geo: p.montre.sport } : {}), ...(p.montre?.maison ? { maison: p.montre.maison } : {}),
  });
  // La carte Igor Sport « façon jeu » (croquis 156) : mes séances sur la carte, courses faites (montre-carte-sport.ts).
  carteSportRoutes(router, { carnet, now, cle: cleQuota, ...(p.montre?.carteSport ? { geo: p.montre.carteSport } : {}) });
  // La page Sport du mur (croquis 193) : le tracé d'une séance sur le vrai relief (montre-relief.ts).
  reliefRoute(router, { carnet, now, cle: cleQuota, ...(p.montre?.relief ? { geo: p.montre.relief } : {}) });
  // Le casier, partie 2 : l'équipement d'une séance et le set prévu (montre-equipement.ts).
  equipementRoutes(router, { carnet, now, cle: cleQuota, corps, fuseau, log: p.log });

  router.post("/montre/effacer-tout", (req, res) => {
    const c = carnet(req, res);
    if (!c) return;
    const b = corps(req) as Record<string, unknown> | undefined;
    if (!b || typeof b !== "object" || Object.keys(b).length !== 1 || b.confirmer !== true) return void erreur(res, 400, "requête refusée");
    c.effacerTout();
    p.log(`[montre] ${cleQuota(req)} : carnet effacé`);
    res.json({ ok: true });
  });
}

/** Ce qu'un appareil personnel qui n'est pas le téléphone (le PC administrateur) peut faire du carnet : le lire. */
const LECTURES: ReadonlySet<string> = new Set(["GET", "HEAD"]);

/** La porte du téléphone (signée) : app-router.ts l'appelle avec ses propres `bodyOf` / `bytesOf`. */
export function appMontreRoutes(router: Router, p: Porte & { bodyOf: (req: Request) => unknown; bytesOf: (req: Request) => Buffer }): void {
  const now = p.now ?? Date.now;
  const ecrire = quota(ECRITURES_PAR_MINUTE, now);
  const ecrireBrut = quota(BRUTS_PAR_MINUTE, now);
  const nom = (req: Request) => `« ${(req as Signee).device?.name ?? "?"} »`;
  // Le droit, avant toute route de la montre : l'appareil personnel d'un propriétaire qui a répondu (roles.ts
  // `appareilPersonnel`). Le téléphone « tout » fait tout. Le PC administrateur LIT le carnet, et rien d'autre : ni les
  // envois de la montre, ni les réglages, ni aucun effacement (une séance, une photo, « tout effacer »). La règle est
  // la méthode, pas une liste de chemins : une route d'écriture ajoutée demain reste fermée au PC sans qu'on y pense.
  router.use("/montre", (req: Request, res: Response, next: NextFunction) => {
    const d = (req as Signee).device, role = (req as Signee).role;
    const admis = !!role && (role.phone === "tout" || (appareilPersonnel(role) && LECTURES.has(req.method)));
    if (!d || !role || !admis || !d.owner) {
      p.log(`[montre] ${nom(req)} (${role?.name ?? "?"}) : REFUSÉ`);
      return void erreur(res, 403, "not allowed");
    }
    next();
  });
  const personne = (req: Request) => (req as Signee).device!.owner!;
  const fuseau = () => p.montre?.fuseau?.() ?? fuseauSysteme();
  // Chaque envoi de la montre passe ici : un carnet plein n'en reçoit plus aucun (507).
  const carnet = (req: Request, res: Response): CarnetMontre | undefined => {
    if (!p.montre) { erreur(res, 503, "non réglé"); return undefined; }
    if (!ecrire(nom(req))) { erreur(res, 429, "too soon"); return undefined; }
    let c: CarnetMontre;
    try {
      c = p.montre.carnets.pour(personne(req));
    } catch {
      erreur(res, 400, "requête refusée");
      return undefined;
    }
    if (c.plein()) {
      p.log(`[montre] ${nom(req)} : envoi refusé (carnet plein)`);
      erreur(res, 507, CARNET_PLEIN);
      return undefined;
    }
    return c;
  };
  const repondre = (res: Response, deja: boolean) => res.json(deja ? { ok: true, deja: true } : { ok: true });

  router.post("/montre/jour", (req, res) => {
    const c = carnet(req, res);
    if (!c) return;
    const lu = lireJour(p.bodyOf(req));
    const j = lu ? sansPointsEgares(lu, fuseau()) : undefined;
    if (!j) { p.log(`[montre] ${nom(req)} : jour refusé (requête refusée)`); return void erreur(res, 400, "requête refusée"); }
    const r = c.ecrireJour(j);
    p.log(`[montre] ${nom(req)} : jour reçu${r.deja ? " (déjà là)" : ""}`);
    repondre(res, r.deja);
  });

  router.post("/montre/nuit", (req, res) => {
    const c = carnet(req, res);
    if (!c) return;
    const n = lireNuit(p.bodyOf(req));
    if (!n) { p.log(`[montre] ${nom(req)} : nuit refusée (requête refusée)`); return void erreur(res, 400, "requête refusée"); }
    const r = c.ecrireNuit(n);
    p.log(`[montre] ${nom(req)} : nuit reçue${r.deja ? " (déjà là)" : ""}`);
    repondre(res, r.deja);
  });

  router.post("/montre/seance", async (req, res) => {
    const c = carnet(req, res);
    if (!c) return;
    const s = lireSeance(p.bodyOf(req));
    if (!s) { p.log(`[montre] ${nom(req)} : séance refusée (requête refusée)`); return void erreur(res, 400, "requête refusée"); }
    const r = c.ecrireSeance(s);
    if (!r.deja) {
      // La météo de la sortie : après l'écriture, jamais bloquante (5 s au plus, une panne ne change rien).
      const m = milieu(s);
      if (m && p.montre!.meteo) {
        let minuteur: ReturnType<typeof setTimeout> | undefined;
        try {
          const demande = p.montre!.meteo(m.lat, m.lon, m.t);
          demande.catch(() => {});
          const meteo = await Promise.race([demande, new Promise<null>((ok) => { minuteur = setTimeout(() => ok(null), METEO_SORTIE_DELAI_MS); minuteur.unref?.(); })]);
          if (meteo) c.majMeteo(s.id, meteo);
        } catch {
          p.log(`[montre] ${nom(req)} : séance sans météo (igor-geo injoignable)`);
        } finally {
          if (minuteur) clearTimeout(minuteur);
        }
      }
    }
    // Le retour à la maison sur le mur : une fois par séance (une séance n'est jamais réécrite),
    // seulement si la personne l'a voulu ; une maison illisible ne change rien.
    if (!r.deja && p.montre!.retour && p.montre!.maison && c.lireReglages().murRetour === true) {
      try {
        const maison = await avant(p.montre!.maison(), METEO_SORTIE_DELAI_MS);
        if (retourMaison(s, maison, now())) {
          const n = p.montre!.retour(messageRetour(s).points);
          p.log(`[montre] ${nom(req)} : retour à la maison montré au mur (${n} tablette${n > 1 ? "s" : ""})`);
        }
      } catch {
        p.log(`[montre] ${nom(req)} : retour à la maison non montré (maison inconnue)`);
      }
    }
    p.log(`[montre] ${nom(req)} : séance reçue${r.deja ? " (déjà là)" : ""}`);
    repondre(res, r.deja);
  });

  router.put("/montre/fit/:id", (req, res) => {
    const c = carnet(req, res);
    if (!c) return;
    const id = String(req.params.id);
    const octets = p.bytesOf(req);
    if (!ID_SEANCE.test(id) || octets.length < 14 || octets.subarray(8, 12).toString("latin1") !== ".FIT") {
      p.log(`[montre] ${nom(req)} : FIT refusé (requête refusée)`);
      return void erreur(res, 400, "requête refusée");
    }
    const r = c.ecrireFit(id, octets);
    p.log(`[montre] ${nom(req)} : FIT reçu${r.deja ? " (déjà là)" : ""}`);
    repondre(res, r.deja);
  });

  router.put("/montre/brut/:id", (req, res) => {
    if (!ecrireBrut(nom(req))) return void erreur(res, 429, "too soon");
    const c = carnet(req, res);
    if (!c) return;
    const id = String(req.params.id);
    const type = typeof req.query.type === "string" && TYPE_FIT.test(req.query.type) ? Number(req.query.type) : NaN;
    const octets = p.bytesOf(req);
    if (!ID_SEANCE.test(id) || !(type >= 0 && type <= 255) || octets.length < 14 || octets.length > BRUT_MAX_OCTETS || octets.subarray(8, 12).toString("latin1") !== ".FIT") {
      p.log(`[montre] ${nom(req)} : fichier brut refusé (requête refusée)`);
      return void erreur(res, 400, "requête refusée");
    }
    const r = c.ecrireBrut(id, type, octets);
    p.log(`[montre] ${nom(req)} : fichier brut reçu${r.deja ? " (déjà là)" : ""}`);
    repondre(res, r.deja);
  });

  router.post("/montre/etat", (req, res) => {
    const c = carnet(req, res);
    if (!c) return;
    const e = lireEtat(p.bodyOf(req));
    if (!e) { p.log(`[montre] ${nom(req)} : état de la montre refusé (requête refusée)`); return void erreur(res, 400, "requête refusée"); }
    c.ecrireEtat(e);
    p.log(`[montre] ${nom(req)} : état de la montre reçu`);
    res.json({ ok: true });
  });

  photoEnvoi(router, { carnet, quota: quota(PHOTOS_PAR_MINUTE, now), qui: nom, bytesOf: p.bytesOf, log: p.log });
  meteoMontreRoute(router, { options: () => p.montre, now, nom, cle: nom, log: p.log });
  lectures(router, p, (req) => personne(req), nom, p.bodyOf);
}

/** La porte du navigateur (le portail) : router.ts l'appelle. Lectures et gestes, aucun envoi de la montre. */
export function siteMontreRoutes(router: Router, p: Porte): void {
  router.use("/montre", json({ limit: "16kb" }));
  const personne = (req: Request, res: Response) => demandeur(req, res, "site", p.log)?.personne;
  const qui = (req: Request) => `${String((req as Request & { who?: { user: string } }).who?.user ?? "?")} (site)`;
  lectures(router, p, personne, qui, (req) => req.body);
}

/**
 * Ce que index.ts prépare : les carnets sous `<dataDir>/sante/`, le fuseau de la maison (relu
 * toutes les 30 min) et la météo d'une sortie par igor-geo (niveau « site »). Sans dossier de
 * données, rien (la montre répond 503 « non réglé »).
 */
export function montreDeps(site: SiteContexte): MontreOptions | undefined {
  if (!site.dataDir) return undefined;
  let tz = fuseauSysteme();
  let lu = 0;
  const fuseau = () => {
    const t = Date.now();
    if (site.timeZone && t - lu > 30 * 60_000) {
      lu = t;
      site.timeZone().then((x) => { if (x) tz = x; }).catch(() => {});
    }
    return tz;
  };
  fuseau();
  const carnets = new Carnets({ dossier: site.dataDir, fuseau });
  const geo = site.geo;
  const meteo = geo?.enabled
    ? async (lat: number, lon: number, t: number): Promise<MeteoSortie | null> => {
        const r = await geo.internal("GET", `/geo/weather/at?lat=${lat}&lon=${lon}&t=${t}`, "site:montre");
        return lireMeteo(r.status, r.body);
      }
    : undefined;
  const prevision = geo?.enabled
    ? async (lat: number, lon: number): Promise<MeteoMontre | null> => {
        const r = await geo.internal("GET", `/geo/weather/forecast?lat=${lat}&lon=${lon}`, "site:montre");
        return lireMeteoMontre(r.status, r.body);
      }
    : undefined;
  // La maison : `zone.home` de Home Assistant, par la passerelle du site.
  const maison = async (): Promise<{ lat: number; lon: number } | undefined> => {
    const z = (await site.ha.states()).find((x) => x.entity_id === "zone.home");
    const lat = z?.attributes?.latitude, lon = z?.attributes?.longitude;
    return typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : undefined;
  };
  const messages = site.messages;
  const retour = messages ? (points: Array<[number, number]>) => messages.retour(points) : undefined;
  const sport: SportGeo | undefined = geo?.enabled
    ? {
        sommets: async (b) => {
          const r = await geo.internal("GET", `/geo/sommets?bbox=${b.map((x) => x.toFixed(5)).join(",")}`, "site:montre", undefined, { maxAnswer: 1024 * 1024 });
          return lireSommetsGeo(r.status, r.body);
        },
        sentiers: async (x, y) => {
          const r = await geo.internal("GET", `/geo/trails?t=10/${x}/${y}`, "site:montre", undefined, { maxAnswer: 4 * 1024 * 1024 });
          return lireSentiersGeo(r.status, r.body);
        },
        pistes: async (x, y) => {
          const r = await geo.internal("GET", `/geo/pistes?t=10/${x}/${y}`, "site:montre", undefined, { maxAnswer: 4 * 1024 * 1024 });
          return lirePistesGeo(r.status, r.body);
        },
      }
    : undefined;
  const carteSport: CarteSportGeo | undefined = geo?.enabled
    ? {
        proches: async (lat, lon) => {
          const r = await geo.internal("GET", `/geo/sport/proches?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}&rayon_km=2`, "site:montre", undefined, { maxAnswer: 2 * 1024 * 1024 });
          return lireProchesGeo(r.status, r.body);
        },
      }
    : undefined;
  const relief: ReliefGeo | undefined = geo?.enabled
    ? {
        // Un numéro de carreau, et rien de la séance (montre-relief.ts).
        carreau: async (z, x, y) => {
          const r = await geo.internal("GET", `/geo/relief?t=${z}/${x}/${y}`, "site:montre", undefined, { maxAnswer: 256 * 1024 });
          return lireCarreau(r.status, r.body);
        },
      }
    : undefined;
  const oneShot = site.oneShot("montre-mot");
  const mots = new MotsIgor({ ...(oneShot ? { oneShot } : {}), fuseau, log: site.log });
  return { carnets, fuseau, maison, mots, ...(sport ? { sport } : {}), ...(carteSport ? { carteSport } : {}), ...(relief ? { relief } : {}), ...(meteo ? { meteo } : {}), ...(prevision ? { prevision } : {}), ...(retour ? { retour } : {}) };
}

const CONDITION = /^[a-z][a-z-]{0,29}$/;
const nombre = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null);

/** La réponse d'igor-geo réduite aux champs attendus ; null si rien n'y est lisible. */
export function lireMeteo(status: number, body: unknown): MeteoSortie | null {
  if (status !== 200 || !body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (b.ok !== true) return null;
  const temp = nombre(b.temp, -90, 70);
  const condition = typeof b.condition === "string" && CONDITION.test(b.condition) ? b.condition : null;
  if (temp === null && condition === null) return null;
  return { temp, condition, vent: nombre(b.vent, 0, 500), pluie: nombre(b.pluie, 0, 500), source: "open-meteo" };
}
