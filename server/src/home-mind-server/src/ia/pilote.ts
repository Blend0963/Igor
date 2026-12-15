/**
 * Le client d'igor-pilote (vm-ia, port 8190 ; contrat du lot 2) : l'état des briques de la machine des
 * modèles et leurs interrupteurs.
 *
 *   GET  /etat            → {"briques":{"<nom>":{"installee","actif","repond","ms","carte_mo"}}}
 *   POST /brique/<nom>    {"actif": bool}
 *
 * La clé est celle du modèle local (secret `local_cle`, variable LOCAL_LLM_KEY), en `Authorization: Bearer` :
 * elle ne quitte jamais le cœur. Adresse : réglage `pilote_url` (IGOR_PILOTE_URL), relue à chaque appel,
 * http:// vers une adresse privée seulement (la même règle que le son de la maison). Délai court, sans
 * redirection, réponse bornée ; seules les briques de la liste blanche sont lues ou commandées.
 */
import { adresseSonValide } from "../son/client.js";

export const BRIQUES_PILOTE = ["oreille", "mains", "parole", "recherche", "aec", "empreinte", "detection"] as const;
export type NomBrique = (typeof BRIQUES_PILOTE)[number];
export const LIBELLES_BRIQUES: Readonly<Record<NomBrique, string>> = {
  oreille: "Oreille (transcription)",
  mains: "Mains (modèle de la maison)",
  parole: "Parole locale",
  recherche: "Recherche (SearXNG)",
  aec: "Annulation d'écho",
  empreinte: "Empreinte vocale",
  detection: "Détection de musique",
};
export const estBrique = (n: unknown): n is NomBrique => typeof n === "string" && (BRIQUES_PILOTE as readonly string[]).includes(n);

export const PILOTE_DELAI_MS = 2_500;
const REPONSE_MAX = 64 * 1024;

export interface EtatBrique {
  installee: boolean;
  actif: boolean;
  repond: boolean;
  ms: number | null;
  carte_mo: number | null;
}
export type EtatPilote = Record<NomBrique, EtatBrique>;

export class ErreurPilote extends Error {
  constructor() {
    super("vm-ia ne répond pas");
    this.name = "ErreurPilote";
  }
}

const nombre = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e9 ? Math.round(v) : null);

/** L'état lu strictement : chaque brique connue, les absentes « non installée » ; undefined si illisible. */
export function lireEtatPilote(brut: unknown): EtatPilote | undefined {
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return undefined;
  const b = (brut as { briques?: unknown }).briques;
  if (!b || typeof b !== "object" || Array.isArray(b)) return undefined;
  const out = {} as EtatPilote;
  for (const nom of BRIQUES_PILOTE) {
    const e = Object.prototype.hasOwnProperty.call(b, nom) ? (b as Record<string, unknown>)[nom] : undefined;
    const o = e && typeof e === "object" && !Array.isArray(e) ? (e as Record<string, unknown>) : {};
    out[nom] = { installee: o.installee === true, actif: o.actif === true, repond: o.repond === true, ms: nombre(o.ms), carte_mo: nombre(o.carte_mo) };
  }
  return out;
}

export interface ClientPiloteOptions {
  base: string;
  cle?: string;
  delaiMs?: number;
  fetch?: typeof fetch;
}

/** Ce dont les routes ont besoin (les essais en donnent un faux). */
export interface Pilote {
  etat(): Promise<EtatPilote>;
  brique(nom: NomBrique, actif: boolean): Promise<void>;
}

export class ClientPilote implements Pilote {
  private readonly base: string;
  constructor(private readonly o: ClientPiloteOptions) {
    this.base = o.base.trim().replace(/\/+$/, "");
  }

  async etat(): Promise<EtatPilote> {
    let brut: unknown;
    try {
      brut = JSON.parse(await this.demander("GET", "/etat"));
    } catch {
      throw new ErreurPilote();
    }
    const e = lireEtatPilote(brut);
    if (!e) throw new ErreurPilote();
    return e;
  }

  async brique(nom: NomBrique, actif: boolean): Promise<void> {
    if (!estBrique(nom)) throw new ErreurPilote();
    await this.demander("POST", `/brique/${nom}`, { actif: actif === true });
  }

  private async demander(methode: "GET" | "POST", chemin: string, corps?: Record<string, unknown>): Promise<string> {
    const f = this.o.fetch ?? fetch;
    const arret = new AbortController();
    const minuterie = setTimeout(() => arret.abort(), this.o.delaiMs ?? PILOTE_DELAI_MS);
    try {
      const cle = (this.o.cle ?? "").trim();
      const res = await f(`${this.base}${chemin}`, {
        method: methode,
        redirect: "error",
        signal: arret.signal,
        headers: {
          Accept: "application/json",
          ...(cle ? { Authorization: `Bearer ${cle}` } : {}),
          ...(corps ? { "Content-Type": "application/json" } : {}),
        },
        ...(corps ? { body: JSON.stringify(corps) } : {}),
      });
      if (!res.ok) {
        await res.body?.cancel().catch(() => undefined);
        throw new ErreurPilote();
      }
      return await lireBorne(res);
    } catch {
      throw new ErreurPilote();
    } finally {
      clearTimeout(minuterie);
    }
  }
}

async function lireBorne(res: Response): Promise<string> {
  const lecteur = res.body?.getReader();
  if (!lecteur) return "";
  const morceaux: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    n += value.byteLength;
    if (n > REPONSE_MAX) {
      await lecteur.cancel().catch(() => undefined);
      throw new ErreurPilote();
    }
    morceaux.push(value);
  }
  return Buffer.concat(morceaux).toString("utf8");
}

/** Le client d'après l'environnement (relu à chaque appel), ou undefined quand le pilote n'est pas réglé. */
export function clientPiloteDepuisEnv(env: NodeJS.ProcessEnv = process.env): ClientPilote | undefined {
  const base = (env.IGOR_PILOTE_URL ?? "").trim();
  if (!base || !adresseSonValide(base)) return undefined;
  return new ClientPilote({ base, cle: env.LOCAL_LLM_KEY ?? "" });
}
