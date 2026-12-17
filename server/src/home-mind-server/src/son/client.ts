/**
 * Le client du son de la maison (contrat « son de la maison depuis Igor » du 12 décembre 2026, § 1 et § 2,
 * dans l'atelier) : l'API de `igor-sound` sur la machine du son.
 *
 *   GET  /son                                         → Etat
 *   POST /son/volume    {cible: general|tele|igor, volume}  → Etat
 *   POST /son/muet      {muet}                         → Etat (le général)
 *   POST /son/bluetooth {action}                       → Etat
 *
 *   Etat = {v: 1, general: {volume 0..100, muet, sortie: enceintes|casque}, tele: {volume 0..100 | null},
 *           bluetooth: {actif, appareil ≤ 60 | null, appareils?: [{mac, nom ≤ 60, connecte}] ≤ 8}}
 *   POST /son/bluetooth {action: "connecter", appareil: "AA:BB:CC:DD:EE:FF"} (un casque déjà appairé ;
 *   tout le son y part) ; « casque » / « enceintes » forcent la sortie (chantier Bluetooth du mur, 17 déc. 2026)
 *
 * Réglages relus à CHAQUE appel (`clientDepuisEnv`) : `SON_URL` (réglage `son_url`, ou igor.env) et le secret
 * `SON_API_TOKEN` (`son_jeton`). `http://` seulement vers une adresse privée (10/8, 172.16/12, 192.168/16),
 * `https://` vers une adresse privée ou un nom local ; le jeton part en `Authorization: Bearer`, jamais ailleurs, jamais journalisé.
 * 3 s au plus, pas de redirection, réponse de 8 Ko au plus, relue champ par champ (zod) : un champ en plus est
 * oublié, un champ faux refuse l'ensemble. Toute panne devient `ErreurSon` (sans détail ni jeton).
 */
import { z } from "zod";
import { texteNet } from "../site/phone-actions.js";

export const SON_DELAI_MS = 3_000;
const REPONSE_MAX = 8 * 1024;

/** Le jeton : 32 à 128 caractères imprimables, sans espace (le fichier de la machine du son en a autant). */
export const JETON_SON = /^[\x21-\x7e]{32,128}$/;

export type Cible = "general" | "tele" | "igor";
export type ActionBluetooth = "allumer" | "eteindre" | "appairer" | "deconnecter" | "casque" | "enceintes" | "connecter";
export const CIBLES: readonly Cible[] = ["general", "tele", "igor"];
/** Les actions sans argument ; « connecter » prend une adresse (`MAC_BLUETOOTH`). */
export const ACTIONS_BLUETOOTH: readonly ActionBluetooth[] = ["allumer", "eteindre", "appairer", "deconnecter", "casque", "enceintes"];
export const MAC_BLUETOOTH = /^[0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5}$/;
export interface AppareilBluetooth { mac: string; nom: string; connecte: boolean }

export interface EtatSon {
  v: 1;
  general: { volume: number; muet: boolean; sortie: "enceintes" | "casque" };
  tele: { volume: number | null };
  /** 0.94.1 : la voix d'Igor seule ; absent avec un igor-sound d'avant. */
  igor?: { volume: number | null };
  /** `appareils` : les casques appairés (absent avec un igor-sound d'avant). */
  bluetooth: { actif: boolean; appareil: string | null; appareils?: AppareilBluetooth[] };
}

export class ErreurSon extends Error {
  constructor() {
    super("son injoignable");
    this.name = "ErreurSon";
  }
}

const OCTET = "(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
const IPV4 = new RegExp(`^${OCTET}\\.${OCTET}\\.${OCTET}\\.${OCTET}$`);

/** Une adresse IPv4 écrite en chiffres, dans 10/8, 172.16/12 ou 192.168/16. */
export function ipPrivee(hote: string): boolean {
  if (!IPV4.test(hote)) return false;
  const [a, b] = hote.split(".").map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

const ETIQUETTE = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
/** Un nom du réseau local : sans point (« son »), ou finissant par .lan, .local, .internal ou .home.arpa. */
const NOM_LOCAL = new RegExp(`^(?:${ETIQUETTE}|(?:${ETIQUETTE}\\.)+(?:lan|local|internal|home\\.arpa))$`);

/** Une adresse privée écrite en chiffres, ou un nom du réseau local (jamais localhost). */
export function hoteLocal(hote: string): boolean {
  const h = hote.toLowerCase();
  if (h === "localhost") return false;
  return ipPrivee(h) || (!IPV4.test(h) && NOM_LOCAL.test(h));
}

/**
 * L'adresse de l'API du son : `http://` seulement vers une adresse privée écrite en chiffres ; `https://` vers
 * une adresse privée ou un nom du réseau local (`hoteLocal`), jamais un serveur public : le jeton ne peut pas
 * partir hors de la maison, même si quelqu'un qui règle le cœur change l'adresse (relecture de sécurité, M2) ;
 * ni identifiant, ni requête, ni fragment ; un chemin simple permis (un mandataire).
 */
export function adresseSonValide(url: string): boolean {
  const v = url.trim();
  if (!/^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?(\/[A-Za-z0-9._~\/-]*)?$/.test(v)) return false;
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return false;
  }
  if (u.username || u.password || u.search || u.hash) return false;
  if (u.protocol === "https:") return hoteLocal(u.hostname);
  return u.protocol === "http:" && ipPrivee(u.hostname);
}

const volume = z.number().finite().min(0).max(100).transform((n) => Math.round(n));
const etatSchema = z.object({
  v: z.literal(1),
  general: z.object({ volume, muet: z.boolean(), sortie: z.enum(["enceintes", "casque"]) }),
  tele: z.object({ volume: volume.nullable() }),
  igor: z.object({ volume: volume.nullable() }).optional(),
  bluetooth: z.object({ actif: z.boolean(), appareil: z.string().max(60).nullable(), appareils: z.array(z.unknown()).max(64).optional() }),
});
const appareilSchema = z.object({ mac: z.string().regex(MAC_BLUETOOTH), nom: z.string().max(60), connecte: z.boolean() });

function lireAppareils(brut: unknown[]): AppareilBluetooth[] {
  const out: AppareilBluetooth[] = [];
  for (const x of brut) {
    const a = appareilSchema.safeParse(x);
    if (!a.success) continue;
    out.push({ mac: a.data.mac.toUpperCase(), nom: texteNet(a.data.nom).slice(0, 60) || a.data.mac.toUpperCase(), connecte: a.data.connecte });
    if (out.length >= 8) break;
  }
  return out;
}

/** L'état du contrat, reconstruit champ par champ, ou undefined. */
export function lireEtat(brut: unknown): EtatSon | undefined {
  const lu = etatSchema.safeParse(brut);
  if (!lu.success) return undefined;
  const e = lu.data;
  const appareil = e.bluetooth.appareil === null ? null : texteNet(e.bluetooth.appareil).slice(0, 60) || null;
  return {
    v: 1,
    general: { volume: e.general.volume, muet: e.general.muet, sortie: e.general.sortie },
    tele: { volume: e.tele.volume },
    ...(e.igor ? { igor: { volume: e.igor.volume } } : {}),
    bluetooth: { actif: e.bluetooth.actif, appareil, ...(e.bluetooth.appareils ? { appareils: lireAppareils(e.bluetooth.appareils) } : {}) },
  };
}

export interface ClientSonOptions {
  base: string;
  jeton: string;
  delaiMs?: number;
  fetch?: typeof fetch;
}

export class ClientSon {
  private readonly base: string;
  constructor(private readonly o: ClientSonOptions) {
    this.base = o.base.trim().replace(/\/+$/, "");
  }

  etat(): Promise<EtatSon> {
    return this.demander("GET", "/son");
  }
  volume(cible: Cible, valeur: number): Promise<EtatSon> {
    return this.demander("POST", "/son/volume", { cible, volume: Math.round(Math.min(100, Math.max(0, valeur))) });
  }
  muet(muet: boolean): Promise<EtatSon> {
    return this.demander("POST", "/son/muet", { muet });
  }
  bluetooth(action: ActionBluetooth, appareil?: string): Promise<EtatSon> {
    return this.demander("POST", "/son/bluetooth", action === "connecter" ? { action, appareil } : { action });
  }

  private async demander(methode: "GET" | "POST", chemin: string, corps?: Record<string, unknown>): Promise<EtatSon> {
    const f = this.o.fetch ?? fetch;
    const arret = new AbortController();
    const minuterie = setTimeout(() => arret.abort(), this.o.delaiMs ?? SON_DELAI_MS);
    try {
      const res = await f(`${this.base}${chemin}`, {
        method: methode,
        redirect: "error",
        signal: arret.signal,
        headers: {
          Authorization: `Bearer ${this.o.jeton}`,
          Accept: "application/json",
          ...(corps ? { "Content-Type": "application/json" } : {}),
        },
        ...(corps ? { body: JSON.stringify(corps) } : {}),
      });
      if (!res.ok) {
        await res.body?.cancel().catch(() => undefined);
        throw new ErreurSon();
      }
      const texte = await lireBorne(res, REPONSE_MAX);
      const etat = lireEtat(JSON.parse(texte));
      if (!etat) throw new ErreurSon();
      return etat;
    } catch {
      throw new ErreurSon();
    } finally {
      clearTimeout(minuterie);
    }
  }
}

/** Le corps en texte, `max` octets au plus (au-delà : refusé). */
async function lireBorne(res: Response, max: number): Promise<string> {
  const lecteur = res.body?.getReader();
  if (!lecteur) return "";
  const morceaux: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) {
      await lecteur.cancel().catch(() => undefined);
      throw new ErreurSon();
    }
    morceaux.push(value);
  }
  return Buffer.concat(morceaux).toString("utf8");
}

/** Le client d'après l'environnement (relu à chaque appel), ou undefined quand le son n'est pas réglé. */
export function clientDepuisEnv(env: NodeJS.ProcessEnv = process.env): ClientSon | undefined {
  const base = (env.SON_URL ?? "").trim();
  const jeton = (env.SON_API_TOKEN ?? "").trim();
  if (!base || !adresseSonValide(base) || !JETON_SON.test(jeton)) return undefined;
  return new ClientSon({ base, jeton });
}

/** Vrai quand le son de la maison est réglé (adresse et jeton bien formés). */
export const sonRegle = (env: NodeJS.ProcessEnv = process.env): boolean => clientDepuisEnv(env) !== undefined;
