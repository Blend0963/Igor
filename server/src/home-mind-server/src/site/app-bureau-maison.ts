/**
 * Le PC et la maison (contrat « fichiers, maison, voix » du PC d'Igor) : la pièce du PC, la recherche dans la
 * maison et une action sur une tuile. Sur la porte des appareils, derrière le refus de `appBureauRoutes` (rôle
 * `bureau` exigé, 403 sinon) :
 *
 *   GET  /bureau/piece                    → { piece: <nom déclaré par le PC> | null, tuiles: [Tuile] } (6 au plus)
 *   GET  /bureau/maison/chercher?q=…      → { resultats: [Tuile] } (8 au plus) ; q : 1 à 60 caractères (400 sinon)
 *   POST /bureau/maison/action            { id, action: "basculer" | "regler", quoi?: "niveau" | "blanc" | "couleur", valeur?, confirme? }
 *                                         → { ok: true, tuile: TuileLarge } ou 409 { question, confirme }
 *
 *   Tuile = { id (≤ 80), type: "lampe" | "volet" | "prise" | "son" | "thermo", nom (≤ 60), piece | null,
 *             actif, valeur: 0..100 (°C pour « thermo ») | null, texte (≤ 40), commandable }
 *   TuileLarge (fenêtre « Maison », conception du 27 décembre 2026) = la tuile, plus :
 *             couleur: [r, v, b] | null, blanc: { k | null, min, max } | null, sait: ["niveau" | "blanc" | "couleur"],
 *             depuis: ms | null ; et trois types de plus : "ventilateur" | "humidificateur" | "aspirateur"
 *
 * La fenêtre « Maison » (PC ADMINISTRATEUR seulement : rôle `bureau` ET `admin`, quelqu'un en répond) ajoute ici, et
 * dans `app-bureau-maison-vue.ts` et `app-bureau-maison-gestes.ts` (`vue`, `ambiance`, `eteindre`, `alarme`) :
 *  - `regler` prend `quoi` : `niveau` (0..100, le défaut, comme avant), `blanc` (des kelvins, dans les bornes que la
 *    tuile annonce), `couleur` (un rang de 0 à 6 dans `PALETTE`, fermée : jamais une couleur libre) ; le blanc, la
 *    couleur et les trois types nouveaux sont refusés (403) à un PC sans `admin`, qui garde exactement ce qu'il avait ;
 *  - une action que le site juge lourde (`mur/lourdes.ts` : portail, garage, machine…) ne part pas au premier appel :
 *    409 `{ question, confirme }`, et le second appel, identique, porte le jeton (`bureau-confirme.ts` : 60 s, une
 *    fois, lié à l'appareil et à l'action exacte). Un jeton refusé rend une nouvelle question, jamais l'action.
 *
 * Les règles :
 *  - tout est borné par ce que le rôle de l'appareil lit et commande (`read`, `call` : la même portée que
 *    `/states` et `/service`, `deviceReach`), revérifié à chaque requête, l'action comprise : l'`id` d'une tuile est
 *    l'identifiant de l'entité, et il ne vise rien que la recherche n'aurait rendu ;
 *  - jamais une serrure, une alarme, une personne, un traceur ni une caméra (`BUREAU_JAMAIS`), quel que soit le
 *    rôle ; ni une entité protégée (`protectedEntities`) ; seuls cinq types existent (lampe, volet, prise, son,
 *    thermostat), donc ni script, ni scène, ni bouton ;
 *  - une action ne porte aucun nom de service : `basculer` et `regler` se traduisent ici, par type, en services
 *    fixes (`ACTIONS`), sur la seule entité visée, avec les seules données écrites ici ;
 *  - la pièce : la zone de Home Assistant qui porte EXACTEMENT le nom déclaré par le PC (casse et espaces à part),
 *    et seulement s'il n'y en a qu'une ; les entités sont celles que le registre de Home Assistant range dans cette
 *    zone (elles-mêmes ou leur appareil). Aucun lien par ressemblance : sinon `tuiles: []` ;
 *  - les noms sont du texte brut nettoyé (ni caractère de contrôle, ni caractère de sens d'écriture), bornés ;
 *  - la tuile rendue après une action est l'état attendu (Home Assistant n'a pas encore publié le sien) ;
 *  - quotas par PC, 429 `too many requests` : pièce 60/min, chercher 60/min, action 30/min ; Home Assistant qui ne
 *    répond pas : 503.
 */
import type { Request, Response, Router } from "express";
import { z } from "zod";
import type { Device } from "./devices.js";
import { BUREAU_JAMAIS, type Role } from "./roles.js";
import type { HaGate, SiteState } from "./router.js";
import type { HaAsk } from "./ha-ws.js";
import type { DeviceReach } from "../llm/device-turn.js";
import { cleanText } from "./device-messages.js";
import { lireRegistre, type Registry } from "./app-read.js";
import type { Bureau } from "./app-bureau.js";
import { questionLourde } from "./mur/lourdes.js";
import { Confirmations, JETON } from "./bureau-confirme.js";

export const PIECE_TUILES_MAX = 6;
export const CHERCHER_MAX = 8;
export const PIECE_PAR_MINUTE = 60;
export const CHERCHER_PAR_MINUTE = 60;
export const ACTION_PAR_MINUTE = 30;
export const Q_MAX = 60;
export const ID_MAX = 80;
export const NOM_MAX = 60;
export const TEXTE_MAX = 40;
const PIECE_NOM_MAX = 40;
/** Le registre de Home Assistant (zones, entités) est relu au plus une fois par minute. */
const REGISTRE_MS = 60_000;

export type TypeTuile = "lampe" | "volet" | "prise" | "son" | "thermo" | "ventilateur" | "humidificateur" | "aspirateur";
export interface Tuile {
  id: string; type: TypeTuile; nom: string; piece: string | null; actif: boolean; valeur: number | null; texte: string; commandable: boolean;
}
export type Reglage = "niveau" | "blanc" | "couleur";
/** La tuile de la fenêtre « Maison » : ce qu'une lampe montre et sait régler, et depuis quand l'état tient. */
export interface TuileLarge extends Tuile {
  couleur: [number, number, number] | null;
  blanc: { k: number | null; min: number; max: number } | null;
  sait: Reglage[];
  depuis: number | null;
}

/** Les seuls domaines qui deviennent une tuile pour tout PC. */
const TYPES: Readonly<Record<string, TypeTuile>> = { light: "lampe", cover: "volet", switch: "prise", media_player: "son", climate: "thermo" };
/** Ceux de la fenêtre « Maison » (PC administrateur) : ce qui se pose sur le plan. */
const TYPES_LARGES: Readonly<Record<string, TypeTuile>> = { ...TYPES, fan: "ventilateur", humidifier: "humidificateur", vacuum: "aspirateur" };
const ORDRE: readonly TypeTuile[] = ["lampe", "volet", "prise", "son", "thermo", "ventilateur", "humidificateur", "aspirateur"];
/** Les seuls services appelés d'ici : `basculer` par type ; `regler` pour la lampe et le volet seulement. */
export const ACTIONS: Readonly<Record<TypeTuile, { basculer: string; arreter?: string }>> = {
  lampe: { basculer: "light.toggle" },
  volet: { basculer: "cover.toggle" },
  prise: { basculer: "switch.toggle" },
  son: { basculer: "media_player.media_play_pause" },
  thermo: { basculer: "climate.toggle" },
  ventilateur: { basculer: "fan.toggle" },
  humidificateur: { basculer: "humidifier.toggle" },
  // Un aspirateur ne bascule pas : il part, ou il rentre s'il nettoie.
  aspirateur: { basculer: "vacuum.start", arreter: "vacuum.return_to_base" },
};
/** Les sept couleurs qu'une lampe peut prendre depuis le PC (rang 0 à 6) : rouge, orange, jaune, vert, turquoise, bleu, violet. */
export const PALETTE: readonly (readonly [number, number, number])[] = [
  [255, 60, 50], [255, 140, 30], [255, 210, 60], [70, 210, 110], [50, 200, 210], [70, 120, 255], [170, 90, 255],
];
export const KELVIN_MIN = 1000;
export const KELVIN_MAX = 12000;
const QUESTION_MAX = 200;
const ID = /^[a-z_]+\.[a-z0-9_]+$/;
const TROP = { error: "too many requests" };
const REFUS = { error: "not allowed" };
const MAUVAIS = { error: "bad request" };
const PANNE = { error: "unavailable" };

const actionSchema = z.object({
  id: z.string().min(3).max(ID_MAX).regex(ID),
  action: z.enum(["basculer", "regler"]),
  quoi: z.enum(["niveau", "blanc", "couleur"]).optional(),
  valeur: z.number().finite().min(0).max(KELVIN_MAX).nullable().optional(),
  confirme: z.string().regex(JETON).optional(),
}).strict();

/** Un nom à afficher : texte brut sur une ligne, sans caractère de contrôle ni de sens d'écriture, `max` caractères au plus. */
export function nomNet(valeur: unknown, max: number): string {
  if (typeof valeur !== "string") return "";
  const net = cleanText(valeur.slice(0, 4 * max + 400), max + 1, false).replace(/\s+/g, " ").trim();
  return Array.from(net).slice(0, max).join("").trim();
}

/** Pour comparer deux noms de pièce : mêmes lettres, la casse et les espaces à part. Rien de plus souple. */
const pareil = (nom: string): string => nom.normalize("NFKC").toLocaleLowerCase("fr").replace(/\s+/g, " ").trim();
/** Pour chercher : sans casse ni accents. */
const pourChercher = (texte: string): string => texte.normalize("NFD").replace(/\p{M}+/gu, "").toLocaleLowerCase("fr").replace(/\s+/g, " ").trim();

const domaine = (id: string): string => id.slice(0, id.indexOf("."));
const nombre = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const pourcent = (v: number): number => Math.max(0, Math.min(100, Math.round(v)));
const INDISPONIBLE = new Set(["unavailable", "unknown"]);
const ASPIRATEUR: Readonly<Record<string, string>> = { cleaning: "nettoie", docked: "à sa base", returning: "rentre", paused: "en pause", idle: "à l'arrêt", error: "en erreur" };

/** Ce que l'état dit, par type : actif, valeur, texte. */
function lecture(type: TypeTuile, s: SiteState): Pick<Tuile, "actif" | "valeur" | "texte"> {
  const a = s.attributes ?? {};
  if (INDISPONIBLE.has(s.state)) return { actif: false, valeur: null, texte: "indisponible" };
  if (type === "lampe") {
    const actif = s.state === "on";
    const brut = nombre(a.brightness);
    const modes = Array.isArray(a.supported_color_modes) ? a.supported_color_modes : [];
    const regle = modes.some((m) => typeof m === "string" && m !== "onoff");
    const valeur = actif ? (brut === undefined ? null : Math.max(1, pourcent((brut / 255) * 100))) : regle ? 0 : null;
    return lampe(actif, valeur);
  }
  if (type === "volet") {
    const position = nombre(a.current_position);
    return volet(position === undefined ? s.state !== "closed" : position > 0, position === undefined ? null : pourcent(position));
  }
  if (type === "prise") return prise(s.state === "on");
  if (type === "son") {
    const volume = nombre(a.volume_level);
    return { actif: s.state === "playing", valeur: volume === undefined ? null : pourcent(volume * 100), texte: s.state === "playing" ? "en lecture" : s.state === "paused" ? "en pause" : s.state === "off" || s.state === "standby" ? "éteint" : "à l'arrêt" };
  }
  if (type === "ventilateur") {
    const vitesse = nombre(a.percentage);
    return ventilateur(s.state === "on", vitesse === undefined ? null : pourcent(vitesse));
  }
  if (type === "humidificateur") {
    const cible = nombre(a.humidity);
    return { actif: s.state === "on", valeur: cible === undefined ? null : pourcent(cible), texte: s.state === "on" ? "allumé" : "éteint" };
  }
  if (type === "aspirateur") {
    const batterie = nombre(a.battery_level);
    return { actif: s.state === "cleaning", valeur: batterie === undefined ? null : pourcent(batterie), texte: Object.hasOwn(ASPIRATEUR, s.state) ? ASPIRATEUR[s.state] : "à l'arrêt" };
  }
  const t = nombre(a.current_temperature) ?? nombre(a.temperature);
  return thermo(s.state !== "off", t === undefined || t < -50 || t > 100 ? null : Math.round(t * 10) / 10);
}

const lampe = (actif: boolean, valeur: number | null) => ({ actif, valeur, texte: !actif ? "éteinte" : valeur === null ? "allumée" : `${valeur} %` });
const volet = (actif: boolean, valeur: number | null) => ({ actif, valeur, texte: !actif ? "fermé" : valeur === null || valeur === 100 ? "ouvert" : `${valeur} %` });
const prise = (actif: boolean) => ({ actif, valeur: null, texte: actif ? "allumée" : "éteinte" });
const ventilateur = (actif: boolean, valeur: number | null) => ({ actif, valeur, texte: !actif ? "éteint" : valeur === null || valeur === 0 ? "allumé" : `${valeur} %` });
const thermo = (actif: boolean, valeur: number | null) => ({ actif, valeur, texte: !actif ? "éteint" : valeur === null ? "allumé" : `${String(valeur).replace(".", ",")} °C` });

/** Ce qu'une lampe montre et sait régler ; rien pour un autre type. Tout nombre est borné, tout le reste écarté. */
export function detailLampe(type: TypeTuile, s: SiteState): Pick<TuileLarge, "couleur" | "blanc" | "sait"> {
  if (type !== "lampe") return { couleur: null, blanc: null, sait: [] };
  const a = s.attributes ?? {};
  const modes = new Set((Array.isArray(a.supported_color_modes) ? a.supported_color_modes : []).filter((m): m is string => typeof m === "string"));
  const allumee = s.state === "on";
  const sait: Reglage[] = [];
  if ([...modes].some((m) => m !== "onoff")) sait.push("niveau");
  let blanc: TuileLarge["blanc"] = null;
  if (modes.has("color_temp")) {
    const borne = (v: unknown, defaut: number): number => { const n = nombre(v); return n === undefined ? defaut : Math.max(KELVIN_MIN, Math.min(KELVIN_MAX, Math.round(n))); };
    const min = borne(a.min_color_temp_kelvin, 2000), max = borne(a.max_color_temp_kelvin, 6500);
    if (min < max) {
      const k = allumee && (a.color_mode === "color_temp" || a.color_mode === undefined) ? nombre(a.color_temp_kelvin) : undefined;
      blanc = { k: k === undefined ? null : Math.max(min, Math.min(max, Math.round(k))), min, max };
      sait.push("blanc");
    }
  }
  if (["hs", "rgb", "rgbw", "rgbww", "xy"].some((m) => modes.has(m))) sait.push("couleur");
  const rgb = Array.isArray(a.rgb_color) && a.rgb_color.length === 3 ? a.rgb_color : undefined;
  const couleur = allumee && blanc?.k == null && rgb?.every((x) => typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 255) ? ([rgb[0], rgb[1], rgb[2]] as [number, number, number]) : null;
  return { couleur, blanc, sait };
}

/** Depuis quand l'état tient (ms), ou null quand Home Assistant ne le dit pas proprement. */
export function depuisQuand(s: SiteState): number | null {
  const t = typeof s.last_changed === "string" && s.last_changed.length <= 40 ? Date.parse(s.last_changed) : NaN;
  return Number.isFinite(t) && t > 0 && t < 4_102_444_800_000 ? t : null;
}

type Geste = { action: "basculer" } | { action: "regler"; quoi: Reglage; valeur: number };
/** La tuile telle qu'elle sera une fois l'action faite : Home Assistant n'a pas encore publié son nouvel état. */
function attendue(t: TuileLarge, g: Geste): TuileLarge {
  if (g.action === "regler") {
    if (g.quoi === "blanc") return { ...t, ...lampe(true, t.valeur || null), couleur: null, blanc: t.blanc ? { ...t.blanc, k: g.valeur } : null };
    if (g.quoi === "couleur") return { ...t, ...lampe(true, t.valeur || null), couleur: [...PALETTE[g.valeur]] as [number, number, number], blanc: t.blanc ? { ...t.blanc, k: null } : null };
    if (t.type === "lampe") return { ...t, ...lampe(g.valeur > 0, g.valeur) };
    return { ...t, ...volet(g.valeur > 0, g.valeur) };
  }
  const actif = !t.actif;
  if (t.type === "lampe") return { ...t, ...lampe(actif, actif ? (t.valeur ? t.valeur : null) : t.valeur === null ? null : 0) };
  if (t.type === "volet") return { ...t, ...volet(actif, t.valeur === null ? null : actif ? 100 : 0) };
  if (t.type === "prise") return { ...t, ...prise(actif) };
  if (t.type === "son") return { ...t, actif, texte: actif ? "en lecture" : "en pause" };
  if (t.type === "ventilateur") return { ...t, ...ventilateur(actif, t.valeur) };
  if (t.type === "humidificateur") return { ...t, actif, texte: actif ? "allumé" : "éteint" };
  if (t.type === "aspirateur") return { ...t, actif, texte: actif ? "nettoie" : "rentre" };
  return { ...t, ...thermo(actif, t.valeur) };
}

/** Le service de « basculer » pour cette tuile, dans cet état. */
export const serviceBasculer = (t: Pick<Tuile, "type" | "actif">): string => (t.actif && ACTIONS[t.type].arreter) || ACTIONS[t.type].basculer;

/** Le PC administrateur : rôle `bureau` ET `admin`, et quelqu'un répond de l'appareil. Lui seul a la fenêtre « Maison ». */
export const pcAdministrateur = (role: Pick<Role, "device" | "bureau" | "admin">, device: Pick<Device, "owner">): boolean =>
  role.device && role.bureau && role.admin && !!device.owner;

export interface AppBureauMaisonOptions {
  bureau?: Bureau;
  ha: HaGate;
  /** Le registre de Home Assistant (zones, appareils, entités) ; absent : aucune pièce, la recherche se fait par le nom. */
  ask?: HaAsk;
  /** Ce que le rôle lit et commande (la portée de `/states` et de `/service`). */
  reach: (role: Role) => Promise<DeviceReach>;
  /** Les entités protégées : jamais rendues, jamais commandées d'ici. */
  protegees?: ReadonlySet<string>;
  /** Ce qui a son propre écran et n'est jamais une tuile (l'interrupteur de l'alarme, le masque de la caméra), relu à chaque fois. */
  reservees?: () => ReadonlySet<string>;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
  log: (line: string) => void;
  now: () => number;
}

/** Ce que les trois modules de la maison du PC partagent : le registre gardé, les droits relus, les quotas, les jetons. */
export interface OutilsMaison {
  bureau: Bureau;
  confirmations: Confirmations;
  registre(): Promise<Registry | undefined>;
  /** Vrai : cette entité peut devenir une tuile pour ce rôle (`large` : avec les types de la fenêtre « Maison »). */
  visible(reach: DeviceReach, id: string, large?: boolean): boolean;
  tuileLarge(reach: DeviceReach, s: SiteState, reg: Registry | undefined, pieces: ReadonlyMap<string, string>): TuileLarge;
  nomsDesPieces(reg: Registry | undefined): Map<string, string>;
  rangees(a: Tuile, b: Tuile): number;
  quota(req: Request, res: Response, geste: string, parMinute: number): boolean;
  qui(req: Request): Request & { device: Device; role: Role };
  /** Refuse (403) tout appareil qui n'est pas le PC administrateur ; vrai quand la requête peut continuer. */
  administrateur(req: Request, res: Response): boolean;
  /** La question d'une action lourde, bornée ; undefined : elle agit au premier appel. */
  question(service: string, id: string, nom: string, toucher?: boolean): string | undefined;
  /** Vrai : la requête peut agir. Sinon la réponse 409 `{ question, confirme }` est déjà partie. */
  confirme(req: Request, res: Response, action: string, question: string, jeton: unknown): boolean;
}

/** À brancher après `appBureauRoutes` : c'est lui qui refuse (403) tout rôle sans `bureau`. Rend ce que les modules de la fenêtre « Maison » partagent. */
export function appBureauMaisonRoutes(router: Router, options: AppBureauMaisonOptions): OutilsMaison | undefined {
  const bureau = options.bureau;
  if (!bureau) return undefined;
  const who = (req: Request) => req as Request & { device: Device; role: Role };
  const confirmations = new Confirmations(options.now);

  let garde: { a: number; valeur: Promise<Registry> } | undefined;
  /** Le registre, ou undefined quand il n'est pas lu (pas branché, en panne) : alors aucune pièce n'est connue. */
  const registre = async (): Promise<Registry | undefined> => {
    if (!options.ask) return undefined;
    const t = options.now();
    if (!garde || t - garde.a >= REGISTRE_MS || t < garde.a) {
      const valeur = lireRegistre(options.ask);
      garde = { a: t, valeur };
      valeur.catch(() => { if (garde?.valeur === valeur) garde = undefined; });
    }
    return garde.valeur.catch(() => undefined);
  };

  /** Vrai : cette entité peut devenir une tuile pour ce rôle. Revérifié à chaque requête, l'action comprise. */
  const visible = (reach: DeviceReach, id: string, large = false): boolean =>
    ID.test(id) && id.length <= ID_MAX && Object.hasOwn(large ? TYPES_LARGES : TYPES, domaine(id)) && !BUREAU_JAMAIS.includes(domaine(id)) &&
    !options.protegees?.has(id) && !options.reservees?.().has(id) && reach.mayRead(id);

  const tuile = (reach: DeviceReach, s: SiteState, reg: Registry | undefined, pieces: ReadonlyMap<string, string>): Tuile => {
    const type = TYPES_LARGES[domaine(s.entity_id)];
    const info = reg?.entities.get(s.entity_id);
    const lu = lecture(type, s);
    const nom = nomNet(s.attributes?.friendly_name, NOM_MAX) || nomNet(info?.nom, NOM_MAX) || nomNet(info?.appareil_nom, NOM_MAX) || s.entity_id.slice(s.entity_id.indexOf(".") + 1).replace(/_/g, " ").slice(0, NOM_MAX);
    return {
      id: s.entity_id, type, nom, piece: (info?.piece ? pieces.get(info.piece) : undefined) ?? null, ...lu,
      commandable: lu.texte !== "indisponible" && reach.mayCall(serviceBasculer({ type, actif: lu.actif }), [s.entity_id]),
    };
  };
  const tuileLarge = (reach: DeviceReach, s: SiteState, reg: Registry | undefined, pieces: ReadonlyMap<string, string>): TuileLarge => {
    const t = tuile(reach, s, reg, pieces);
    return { ...t, ...detailLampe(t.type, s), depuis: depuisQuand(s) };
  };
  const nomsDesPieces = (reg: Registry | undefined): Map<string, string> => {
    const noms = new Map<string, string>();
    for (const a of reg?.areas ?? []) { const nom = nomNet(a.nom, PIECE_NOM_MAX); if (nom) noms.set(a.id, nom); }
    return noms;
  };
  const rangees = (a: Tuile, b: Tuile): number => ORDRE.indexOf(a.type) - ORDRE.indexOf(b.type) || a.nom.localeCompare(b.nom, "fr") || a.id.localeCompare(b.id);
  const quota = (req: Request, res: Response, geste: string, parMinute: number): boolean => {
    if (bureau.permis(`maison ${geste}`, who(req).device.id, parMinute, parMinute * 60)) return true;
    res.status(429).json(TROP);
    return false;
  };

  const administrateur = (req: Request, res: Response): boolean => {
    const { device, role } = who(req);
    if (pcAdministrateur(role, device)) return true;
    options.log(`[app] ${device.id} (${role.name}): REFUSÉ, la fenêtre Maison est au PC administrateur`);
    res.status(403).json(REFUS);
    return false;
  };
  const question = (service: string, id: string, nom: string, toucher = false): string | undefined => {
    const q = questionLourde({ service, entites: [id], nom: () => nom, protegees: options.protegees, ...(toucher ? { toucher: true } : {}) });
    return q === undefined ? undefined : nomNet(q, QUESTION_MAX) || "Confirmer ?";
  };
  const confirme = (req: Request, res: Response, action: string, q: string, jeton: unknown): boolean => {
    const id = who(req).device.id;
    if (jeton !== undefined && confirmations.consommer(id, action, jeton)) return true;
    res.status(409).json({ question: q, confirme: confirmations.demander(id, action) });
    return false;
  };

  router.get("/bureau/piece", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (!quota(req, res, "piece", PIECE_PAR_MINUTE)) return;
    const { device, role } = who(req);
    const piece = bureau.pieceDe(device.id) ?? null;
    if (piece === null) { res.json({ piece: null, tuiles: [] }); return; }
    const reg = await registre();
    // Une zone, et une seule, porte ce nom : sinon on ne sait pas, et rien n'est rendu.
    const zones = (reg?.areas ?? []).filter((a) => pareil(a.nom) === pareil(piece));
    if (!reg || zones.length !== 1) { res.json({ piece, tuiles: [] }); return; }
    try {
      const [reach, etats] = await Promise.all([options.reach(role), options.ha.states()]);
      const pieces = nomsDesPieces(reg);
      const tuiles = etats
        .filter((s) => visible(reach, s.entity_id) && reg.entities.get(s.entity_id)?.piece === zones[0].id)
        .map((s) => tuile(reach, s, reg, pieces))
        .sort(rangees)
        .slice(0, PIECE_TUILES_MAX);
      res.json({ piece, tuiles });
    } catch {
      res.status(503).json(PANNE);
    }
  });

  router.get("/bureau/maison/chercher", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const brut = req.query.q;
    const q = typeof brut === "string" && Array.from(brut).length <= Q_MAX ? pourChercher(nomNet(brut, Q_MAX)) : "";
    if (!q) { res.status(400).json(MAUVAIS); return; }
    if (!quota(req, res, "chercher", CHERCHER_PAR_MINUTE)) return;
    try {
      const [reach, etats, reg] = await Promise.all([options.reach(who(req).role), options.ha.states(), registre()]);
      const pieces = nomsDesPieces(reg);
      const mots = q.split(" ");
      const trouvees: { t: Tuile; rang: number }[] = [];
      for (const s of etats) {
        if (!visible(reach, s.entity_id)) continue;
        const t = tuile(reach, s, reg, pieces);
        const nom = pourChercher(t.nom);
        const tout = `${nom} ${pourChercher(t.piece ?? "")}`;
        if (!mots.every((m) => tout.includes(m))) continue;
        trouvees.push({ t, rang: nom.startsWith(q) ? 0 : mots.every((m) => nom.includes(m)) ? 1 : 2 });
      }
      trouvees.sort((a, b) => a.rang - b.rang || a.t.nom.localeCompare(b.t.nom, "fr") || a.t.id.localeCompare(b.t.id));
      res.json({ resultats: trouvees.slice(0, CHERCHER_MAX).map((x) => x.t) });
    } catch {
      res.status(503).json(PANNE);
    }
  });

  router.post("/bureau/maison/action", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const { device, role } = who(req);
    const parsed = actionSchema.safeParse(options.bodyOf(req));
    if (!parsed.success) { res.status(400).json(MAUVAIS); return; }
    const { id, action } = parsed.data;
    const quoi: Reglage = parsed.data.quoi ?? "niveau";
    const v = typeof parsed.data.valeur === "number" ? parsed.data.valeur : undefined;
    // `quoi` ne va qu'avec « régler » ; chaque réglage a ses bornes (celles de la tuile, pour le blanc, viennent plus bas).
    if (action === "basculer" && parsed.data.quoi !== undefined) { res.status(400).json(MAUVAIS); return; }
    if (action === "regler" && (v === undefined || (quoi === "niveau" && v > 100) || (quoi === "couleur" && (!Number.isInteger(v) || v >= PALETTE.length)) || (quoi === "blanc" && v < KELVIN_MIN))) { res.status(400).json(MAUVAIS); return; }
    const regle = action !== "regler" ? 0 : quoi === "niveau" ? pourcent(v!) : Math.round(v!);
    const geste: Geste = action === "regler" ? { action, quoi, valeur: regle } : { action };
    if (!quota(req, res, "action", ACTION_PAR_MINUTE)) return;
    const refuse = (motif: string): void => {
      options.log(`[app] ${device.id} (${role.name}): REFUSÉ, maison ${motif} sur ${id}`);
      res.status(403).json(REFUS);
    };
    try {
      const admin = pcAdministrateur(role, device);
      // Le blanc, la couleur et les types nouveaux sont à la fenêtre « Maison » : le PC borné garde ce qu'il avait.
      if (!admin && quoi !== "niveau") return refuse(`${action} ${quoi}`);
      const reach = await options.reach(role);
      // Les droits sont relus ici : l'`id` vient du client, il ne vaut rien par lui-même.
      if (!visible(reach, id, admin)) return refuse(action);
      const type = TYPES_LARGES[domaine(id)];
      if (action === "regler" && (quoi === "niveau" ? type !== "lampe" && type !== "volet" : type !== "lampe")) { res.status(400).json(MAUVAIS); return; }
      const [etats, reg] = await Promise.all([options.ha.states(), registre()]);
      const etat = etats.find((s) => s.entity_id === id);
      if (!etat) return refuse(action);
      const avant = tuileLarge(reach, etat, reg, nomsDesPieces(reg));
      // Le service et ses données : écrits ici, jamais lus du corps.
      let service = serviceBasculer(avant);
      let data: Record<string, unknown> = {};
      if (action === "regler" && type === "volet") [service, data] = ["cover.set_cover_position", { position: regle }];
      else if (action === "regler" && quoi === "niveau") [service, data] = regle > 0 ? ["light.turn_on", { brightness_pct: regle }] : ["light.turn_off", {}];
      else if (action === "regler") {
        // La lampe doit savoir le faire, et le blanc tenir dans les bornes qu'elle annonce.
        if (!avant.sait.includes(quoi) || (quoi === "blanc" && (!avant.blanc || regle < avant.blanc.min || regle > avant.blanc.max))) { res.status(400).json(MAUVAIS); return; }
        [service, data] = ["light.turn_on", quoi === "blanc" ? { color_temp_kelvin: regle } : { rgb_color: [...PALETTE[regle]] }];
      }
      if (!reach.mayCall(service, [id])) return refuse(service);
      if (avant.texte === "indisponible") { res.status(503).json(PANNE); return; }
      // Une action lourde : la question d'abord, l'action au second appel, avec le jeton de CETTE action.
      const q = question(service, id, avant.nom);
      if (q !== undefined && !confirme(req, res, ["action", id, action, action === "regler" ? quoi : "", String(regle), service].join("|"), q, parsed.data.confirme)) return;
      const [dom, nom] = service.split(".");
      await options.ha.call(dom, nom, [id], data);
      options.log(`[app] ${device.id} (${role.name}): maison, ${service} sur ${id}`);
      res.json({ ok: true, tuile: attendue(avant, geste) });
    } catch {
      res.status(503).json(PANNE);
    }
  });

  return { bureau, confirmations, registre, visible, tuileLarge, nomsDesPieces, rangees, quota, qui: who, administrateur, question, confirme };
}
