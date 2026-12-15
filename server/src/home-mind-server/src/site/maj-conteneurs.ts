/**
 * Les mises à jour des conteneurs, par Portainer (croquis 136, planche 4). Le site ne lance ni Docker ni SSH : il
 * demande à Portainer (réglage `portainer_url`, secret `portainer_cle`, saisis par l'utilisateur dans « Réglages
 * d'Igor » ; la clé reste sur le serveur) quels conteneurs ont une image plus récente, et d'en recréer UN avec tirage
 * de l'image.
 *
 *  - Lecture : pour chaque environnement Portainer en service, les conteneurs qui tournent, puis l'état de leur image
 *    (`image_status`, qui interroge le registre : lent, donc gardé 30 min et rafraîchi à l'arrière-plan).
 *  - Installation : seulement un conteneur LISTÉ comme à mettre à jour, retrouvé par son nom dans Portainer juste
 *    avant, jamais un identifiant pris tel quel dans la requête. `igor` et `igor-geo` ne sont JAMAIS touchés (leur
 *    mise à jour passe par le service de la machine) ; Portainer non plus (il ne peut pas se recréer lui-même).
 *  - L'adresse doit être privée (comme celle du son : la clé ne peut pas partir hors de la maison). Aucune redirection
 *    suivie, délais courts, réponses bornées. Le journal ne dit ni la clé ni l'adresse.
 *
 * API de Portainer CE ≥ 2.19 : `GET /api/endpoints`, le mandataire Docker `GET /api/endpoints/{id}/docker/containers/json`,
 * `GET /api/docker/{id}/containers/{ctid}/image_status` et `POST /api/docker/{id}/containers/{ctid}/recreate`
 * ({"PullImage": true}). Ces deux derniers points n'ont pas été essayés sur un vrai Portainer (voir le rapport du lot).
 */
import { adresseSonValide } from "../son/client.js";
import type { Refus } from "./maj-igor.js";
import { refus } from "./maj-igor.js";

/** La clé d'API de Portainer : imprimable, sans espace. */
export const CLE_PORTAINER = /^[\x21-\x7e]{16,256}$/;
/** L'adresse de Portainer : celle du son (http vers une adresse privée, https vers une adresse privée ou un nom local). */
export const adressePortainerValide = adresseSonValide;
/** Ce que le site ne recrée jamais : Igor (le service de la machine s'en charge), igor-geo, et Portainer lui-même. */
export const EXCLUS = /^(igor|igor-geo|portainer)([-_.].*)?$/i;
const SERVICES_EXCLUS = new Set(["igor", "igor-geo", "portainer", "portainer_agent", "agent"]);
export const ID_CONTENEUR = /^ct:\d{1,5}:[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;

const TTL_MS = 30 * 60_000;
const ECHEC_MS = 5 * 60_000;
const SUIVI_MS = 10 * 60_000;
const COURT_MS = 10_000;
const STATUT_MS = 20_000;
const RECREER_MS = 5 * 60_000;
const REPONSE_MAX = 2 * 1024 * 1024;
const ENV_MAX = 5;
const CT_MAX = 100;
const PARALLELE = 4;

export type EtatLigne = "dispo" | "en_cours" | "fait" | "erreur";
export interface LigneConteneur { id: string; nom: string; de: string; a: string; etat: EtatLigne }

export interface MajConteneurs {
  /** Portainer est-il réglé (adresse et clé bien formées) ? */
  configure(): boolean;
  /** Les conteneurs à mettre à jour (et ceux dont le suivi est récent) ; la lecture est gardée 30 min. */
  liste(): Promise<LigneConteneur[]>;
  /** Recrée UN conteneur listé, avec tirage de l'image ; rend quand il est fini (long). */
  installer(id: string): Promise<{ ok: true } | Refus>;
}

type Fetcher = typeof fetch;

interface Connu { id: string; endpoint: number; nom: string; image: string }

export function createMajConteneurs(o: { env?: NodeJS.ProcessEnv; fetcher?: Fetcher; now?: () => number; log?: (ligne: string) => void } = {}): MajConteneurs {
  const env = o.env ?? process.env;
  const fetcher = o.fetcher ?? fetch;
  const now = o.now ?? Date.now;
  const log = o.log ?? (() => {});

  /** Lus à chaque appel (réglages à chaud). */
  const reglage = (): { base: string; cle: string } | undefined => {
    const base = (env.PORTAINER_URL ?? "").trim().replace(/\/+$/, "");
    const cle = (env.PORTAINER_API_KEY ?? "").trim();
    if (!base || !adressePortainerValide(base) || !CLE_PORTAINER.test(cle)) return undefined;
    return { base, cle };
  };

  const appeler = async (chemin: string, init: { method?: string; corps?: unknown; delai?: number } = {}): Promise<unknown> => {
    const r = reglage();
    if (!r) throw new Error("portainer non réglé");
    const res = await fetcher(`${r.base}${chemin}`, {
      method: init.method ?? "GET", redirect: "manual", signal: AbortSignal.timeout(init.delai ?? COURT_MS),
      headers: { "X-API-Key": r.cle, Accept: "application/json", ...(init.corps !== undefined ? { "Content-Type": "application/json" } : {}) },
      ...(init.corps !== undefined ? { body: JSON.stringify(init.corps) } : {}),
    });
    if (!res.ok) throw new Error(`portainer ${res.status}`);
    const annonce = Number(res.headers.get("content-length") ?? "0");
    if (annonce > REPONSE_MAX) throw new Error("réponse trop grosse");
    const texte = await res.text();
    if (texte.length > REPONSE_MAX) throw new Error("réponse trop grosse");
    if (!texte.trim()) return undefined;
    try {
      return JSON.parse(texte) as unknown;
    } catch {
      return undefined;
    }
  };

  const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
  const nomDe = (c: Record<string, unknown>): string | undefined => {
    const n = Array.isArray(c.Names) && typeof c.Names[0] === "string" ? c.Names[0].replace(/^\//, "") : undefined;
    return n && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(n) ? n : undefined;
  };
  const exclu = (nom: string, c: Record<string, unknown>): boolean => {
    const labels = objet(c.Labels) ? c.Labels : {};
    const service = typeof labels["com.docker.compose.service"] === "string" ? (labels["com.docker.compose.service"] as string).toLowerCase() : "";
    return EXCLUS.test(nom) || SERVICES_EXCLUS.has(service) || EXCLUS.test(service);
  };

  /** Les conteneurs qui tournent, par environnement en service. */
  const conteneurs = async (): Promise<Connu[]> => {
    const envs = await appeler("/api/endpoints");
    const out: Connu[] = [];
    if (!Array.isArray(envs)) return out;
    for (const e of envs.slice(0, 50)) {
      if (out.length >= CT_MAX || !objet(e) || !Number.isInteger(e.Id) || (e.Id as number) < 1 || (e.Id as number) > 99_999 || e.Status !== 1) continue;
      const nbEnv = new Set(out.map((c) => c.endpoint)).size;
      if (nbEnv >= ENV_MAX) break;
      let liste: unknown;
      try {
        liste = await appeler(`/api/endpoints/${e.Id}/docker/containers/json`);
      } catch {
        continue;
      }
      if (!Array.isArray(liste)) continue;
      for (const c of liste.slice(0, CT_MAX)) {
        if (!objet(c) || typeof c.Id !== "string" || !/^[0-9a-f]{12,64}$/.test(c.Id) || c.State !== "running") continue;
        const nom = nomDe(c);
        if (!nom || exclu(nom, c)) continue;
        out.push({ id: c.Id, endpoint: e.Id as number, nom, image: typeof c.Image === "string" ? c.Image.slice(0, 120) : "" });
      }
    }
    return out.slice(0, CT_MAX);
  };

  const enRetard = async (c: Connu): Promise<boolean> => {
    try {
      const s = await appeler(`/api/docker/${c.endpoint}/containers/${c.id}/image_status`, { delai: STATUT_MS });
      return objet(s) && s.Status === "outdated";
    } catch {
      return false;
    }
  };

  let garde: { at: number; bonne: boolean; lignes: Array<LigneConteneur & { endpoint: number }> } | undefined;
  let enVol: Promise<void> | undefined;
  const suivi = new Map<string, { etat: EtatLigne; at: number; nom: string; de: string; a: string }>();

  const rafraichir = (): Promise<void> => {
    if (enVol) return enVol;
    enVol = (async () => {
      try {
        const tous = await conteneurs();
        const retard: Connu[] = [];
        for (let i = 0; i < tous.length; i += PARALLELE) {
          const lot = await Promise.all(tous.slice(i, i + PARALLELE).map(async (c) => ((await enRetard(c)) ? c : undefined)));
          for (const c of lot) if (c) retard.push(c);
        }
        garde = { at: now(), bonne: true, lignes: retard.map((c) => ({ id: `ct:${c.endpoint}:${c.nom}`, nom: c.nom, de: c.image, a: "nouvelle image", etat: "dispo" as const, endpoint: c.endpoint })) };
      } catch {
        log("[maj] Portainer : lecture des conteneurs impossible");
        garde = { at: now(), bonne: false, lignes: garde?.lignes ?? [] };
      } finally {
        enVol = undefined;
      }
    })();
    return enVol;
  };

  return {
    configure: () => reglage() !== undefined,

    async liste() {
      if (!reglage()) return [];
      const perime = !garde || now() - garde.at >= (garde.bonne ? TTL_MS : ECHEC_MS);
      if (perime) {
        const lecture = rafraichir();
        // Rien en mémoire : on attend un peu (l'écran n'a que ça à montrer) ; sinon la lecture se poursuit sans nous.
        if (!garde) await Promise.race([lecture, new Promise<void>((r) => { setTimeout(r, 8_000).unref?.(); })]);
      }
      const t = now();
      for (const [id, s] of suivi) if (s.etat !== "en_cours" && t - s.at >= SUIVI_MS) suivi.delete(id);
      const lignes: LigneConteneur[] = (garde?.lignes ?? []).map(({ endpoint: _e, ...l }) => ({ ...l, etat: suivi.get(l.id)?.etat === "en_cours" ? ("en_cours" as const) : suivi.get(l.id)?.etat === "erreur" ? ("erreur" as const) : l.etat }));
      for (const [id, s] of suivi) if (s.etat === "fait" && !lignes.some((l) => l.id === id)) lignes.push({ id, nom: s.nom, de: s.de, a: s.a, etat: "fait" });
      return lignes;
    },

    async installer(id) {
      const m = /^ct:(\d{1,5}):(.+)$/.exec(id);
      if (!ID_CONTENEUR.test(id) || !m) return refus(400, "requête refusée");
      if (!reglage()) return refus(503, "portainer non réglé");
      const ligne = garde?.lignes.find((l) => l.id === id);
      // Seulement un conteneur que la liste a dit à mettre à jour.
      if (!ligne) return refus(409, "à jour");
      if (suivi.get(id)?.etat === "en_cours") return refus(409, "en cours");
      const endpoint = Number(m[1]), nom = m[2];
      if (EXCLUS.test(nom)) return refus(403, "not allowed");
      suivi.set(id, { etat: "en_cours", at: now(), nom: ligne.nom, de: ligne.de, a: ligne.a });
      try {
        // Retrouvé par son nom juste avant : l'identifiant a pu changer depuis la lecture.
        const actuels = (await conteneurs()).filter((c) => c.endpoint === endpoint && c.nom === nom);
        if (actuels.length !== 1) throw new Error("conteneur introuvable");
        await appeler(`/api/docker/${endpoint}/containers/${actuels[0].id}/recreate`, { method: "POST", corps: { PullImage: true }, delai: RECREER_MS });
        suivi.set(id, { etat: "fait", at: now(), nom: ligne.nom, de: ligne.de, a: ligne.a });
        if (garde) garde.lignes = garde.lignes.filter((l) => l.id !== id);
        log(`[maj] conteneur ${nom} recréé avec une nouvelle image`);
        return { ok: true };
      } catch (e) {
        suivi.set(id, { etat: "erreur", at: now(), nom: ligne.nom, de: ligne.de, a: ligne.a });
        log(`[maj] conteneur ${nom} : la recréation a échoué (${e instanceof Error ? e.message.slice(0, 60) : "erreur"})`);
        return refus(502, "portainer a refusé");
      }
    },
  };
}
