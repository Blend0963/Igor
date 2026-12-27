/**
 * Le PC et la maison (contrat « fichiers, maison, voix » du PC d'Igor) : la pièce du PC, la recherche dans la
 * maison et une action sur une tuile. Sur la porte des appareils, derrière le refus de `appBureauRoutes` (rôle
 * `bureau` exigé, 403 sinon) :
 *
 *   GET  /bureau/piece                    → { piece: <nom déclaré par le PC> | null, tuiles: [Tuile] } (6 au plus)
 *   GET  /bureau/maison/chercher?q=…      → { resultats: [Tuile] } (8 au plus) ; q : 1 à 60 caractères (400 sinon)
 *   POST /bureau/maison/action            { id, action: "basculer" | "regler", valeur?: 0..100 } → { ok: true, tuile }
 *
 *   Tuile = { id (≤ 80), type: "lampe" | "volet" | "prise" | "son" | "thermo", nom (≤ 60), piece | null,
 *             actif, valeur: 0..100 (°C pour « thermo ») | null, texte (≤ 40), commandable }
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

export type TypeTuile = "lampe" | "volet" | "prise" | "son" | "thermo";
export interface Tuile {
  id: string; type: TypeTuile; nom: string; piece: string | null; actif: boolean; valeur: number | null; texte: string; commandable: boolean;
}

/** Les seuls domaines qui deviennent une tuile. */
const TYPES: Readonly<Record<string, TypeTuile>> = { light: "lampe", cover: "volet", switch: "prise", media_player: "son", climate: "thermo" };
const ORDRE: readonly TypeTuile[] = ["lampe", "volet", "prise", "son", "thermo"];
/** Les seuls services appelés d'ici : `basculer` par type ; `regler` pour la lampe et le volet seulement. */
const ACTIONS: Readonly<Record<TypeTuile, { basculer: string }>> = {
  lampe: { basculer: "light.toggle" },
  volet: { basculer: "cover.toggle" },
  prise: { basculer: "switch.toggle" },
  son: { basculer: "media_player.media_play_pause" },
  thermo: { basculer: "climate.toggle" },
};
const ID = /^[a-z_]+\.[a-z0-9_]+$/;
const TROP = { error: "too many requests" };
const REFUS = { error: "not allowed" };
const MAUVAIS = { error: "bad request" };
const PANNE = { error: "unavailable" };

const actionSchema = z.object({
  id: z.string().min(3).max(ID_MAX).regex(ID),
  action: z.enum(["basculer", "regler"]),
  valeur: z.number().finite().min(0).max(100).nullable().optional(),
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
  const t = nombre(a.current_temperature) ?? nombre(a.temperature);
  return thermo(s.state !== "off", t === undefined || t < -50 || t > 100 ? null : Math.round(t * 10) / 10);
}

const lampe = (actif: boolean, valeur: number | null) => ({ actif, valeur, texte: !actif ? "éteinte" : valeur === null ? "allumée" : `${valeur} %` });
const volet = (actif: boolean, valeur: number | null) => ({ actif, valeur, texte: !actif ? "fermé" : valeur === null || valeur === 100 ? "ouvert" : `${valeur} %` });
const prise = (actif: boolean) => ({ actif, valeur: null, texte: actif ? "allumée" : "éteinte" });
const thermo = (actif: boolean, valeur: number | null) => ({ actif, valeur, texte: !actif ? "éteint" : valeur === null ? "allumé" : `${String(valeur).replace(".", ",")} °C` });

/** La tuile telle qu'elle sera une fois l'action faite : Home Assistant n'a pas encore publié son nouvel état. */
function attendue(t: Tuile, action: "basculer" | "regler", valeur: number): Tuile {
  if (action === "regler") {
    if (t.type === "lampe") return { ...t, ...lampe(valeur > 0, valeur) };
    return { ...t, ...volet(valeur > 0, valeur) };
  }
  const actif = !t.actif;
  if (t.type === "lampe") return { ...t, ...lampe(actif, actif ? (t.valeur ? t.valeur : null) : t.valeur === null ? null : 0) };
  if (t.type === "volet") return { ...t, ...volet(actif, t.valeur === null ? null : actif ? 100 : 0) };
  if (t.type === "prise") return { ...t, ...prise(actif) };
  if (t.type === "son") return { ...t, actif, texte: actif ? "en lecture" : "en pause" };
  return { ...t, ...thermo(actif, t.valeur) };
}

export interface AppBureauMaisonOptions {
  bureau?: Bureau;
  ha: HaGate;
  /** Le registre de Home Assistant (zones, appareils, entités) ; absent : aucune pièce, la recherche se fait par le nom. */
  ask?: HaAsk;
  /** Ce que le rôle lit et commande (la portée de `/states` et de `/service`). */
  reach: (role: Role) => Promise<DeviceReach>;
  /** Les entités protégées : jamais rendues, jamais commandées d'ici. */
  protegees?: ReadonlySet<string>;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
  log: (line: string) => void;
  now: () => number;
}

/** À brancher après `appBureauRoutes` : c'est lui qui refuse (403) tout rôle sans `bureau`. */
export function appBureauMaisonRoutes(router: Router, options: AppBureauMaisonOptions): void {
  const bureau = options.bureau;
  if (!bureau) return;
  const who = (req: Request) => req as Request & { device: Device; role: Role };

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
  const visible = (reach: DeviceReach, id: string): boolean =>
    ID.test(id) && id.length <= ID_MAX && Object.hasOwn(TYPES, domaine(id)) && !BUREAU_JAMAIS.includes(domaine(id)) &&
    !options.protegees?.has(id) && reach.mayRead(id);

  const tuile = (reach: DeviceReach, s: SiteState, reg: Registry | undefined, pieces: ReadonlyMap<string, string>): Tuile => {
    const type = TYPES[domaine(s.entity_id)];
    const info = reg?.entities.get(s.entity_id);
    const lu = lecture(type, s);
    const nom = nomNet(s.attributes?.friendly_name, NOM_MAX) || nomNet(info?.nom, NOM_MAX) || nomNet(info?.appareil_nom, NOM_MAX) || s.entity_id.slice(s.entity_id.indexOf(".") + 1).replace(/_/g, " ").slice(0, NOM_MAX);
    return {
      id: s.entity_id, type, nom, piece: (info?.piece ? pieces.get(info.piece) : undefined) ?? null, ...lu,
      commandable: lu.texte !== "indisponible" && reach.mayCall(ACTIONS[type].basculer, [s.entity_id]),
    };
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
    const regle = typeof parsed.data.valeur === "number" ? pourcent(parsed.data.valeur) : undefined;
    if (action === "regler" && regle === undefined) { res.status(400).json(MAUVAIS); return; }
    if (!quota(req, res, "action", ACTION_PAR_MINUTE)) return;
    const refuse = (quoi: string): void => {
      options.log(`[app] ${device.id} (${role.name}): REFUSÉ, maison ${quoi} sur ${id}`);
      res.status(403).json(REFUS);
    };
    try {
      const reach = await options.reach(role);
      // Les droits sont relus ici : l'`id` vient du client, il ne vaut rien par lui-même.
      if (!visible(reach, id)) return refuse(action);
      const type = TYPES[domaine(id)];
      if (action === "regler" && type !== "lampe" && type !== "volet") { res.status(400).json(MAUVAIS); return; }
      // Le service et ses données : écrits ici, jamais lus du corps.
      let service = ACTIONS[type].basculer;
      let data: Record<string, unknown> = {};
      if (action === "regler" && type === "lampe") [service, data] = regle! > 0 ? ["light.turn_on", { brightness_pct: regle! }] : ["light.turn_off", {}];
      if (action === "regler" && type === "volet") [service, data] = ["cover.set_cover_position", { position: regle! }];
      if (!reach.mayCall(service, [id])) return refuse(service);
      const [etats, reg] = await Promise.all([options.ha.states(), registre()]);
      const etat = etats.find((s) => s.entity_id === id);
      if (!etat) return refuse(service);
      const avant = tuile(reach, etat, reg, nomsDesPieces(reg));
      if (avant.texte === "indisponible") { res.status(503).json(PANNE); return; }
      const [dom, nom] = service.split(".");
      await options.ha.call(dom, nom, [id], data);
      options.log(`[app] ${device.id} (${role.name}): maison, ${service} sur ${id}`);
      res.json({ ok: true, tuile: attendue(avant, action, regle ?? 0) });
    } catch {
      res.status(503).json(PANNE);
    }
  });
}
