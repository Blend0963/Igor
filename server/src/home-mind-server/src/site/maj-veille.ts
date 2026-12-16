/**
 * La veille des mises à jour (lot S2 du morceau 7) : ce que le site lit ailleurs, et ce qu'il
 * annonce aux appareils administrateurs qui reçoivent les notifications.
 *
 *  - Les sources : la version d'Igor et la génération de la machine sur `master`, la dernière
 *    publication de l'application. HTTPS seulement, sans redirection, délai court, taille bornée ;
 *    chaque valeur passe par une expression régulière stricte, le lien est construit ici.
 *  - Les annonces : une nouvelle version d'Igor (une fois par version), un nouvel APK (une fois
 *    par version), des mises à jour de Home Assistant (regroupées : un passage toutes les
 *    10 min, donc une notification au plus par passage). Rien au premier passage. Ce qui a déjà
 *    été annoncé est gardé dans `maj-vues.json` (mode 600).
 */
import { chmodSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import type { DeviceMessages } from "./device-messages.js";
import type { Role } from "./roles.js";
import { MAJ_VERSION, plusRecente, type MajIgor } from "./maj-igor.js";
import type { MajMaison } from "./maj-maison.js";

/** La dernière publication de l'application : annonce seulement. */
export interface ApkAnnonce { disponible: string; publiee_a: number; lien: string }

export const MASTER_BRUT = "https://raw.githubusercontent.com/Blend0963/Igor/master/";
export const APK_DERNIERE = "https://api.github.com/repos/Blend0963/igor-android/releases/latest";
/** Le seul début possible du lien de l'APK : l'application refuse tout autre. */
export const APK_LIEN = "https://github.com/Blend0963/igor-android/releases/tag/v";
const SOURCE_MS = 10_000;

type Fetcher = typeof fetch;

/** Le texte d'une adresse HTTPS : sans redirection, 10 s, `max` octets au plus ; sinon undefined. */
export async function lisTexte(url: string, max: number, fetcher: Fetcher = fetch, headers: Record<string, string> = {}): Promise<string | undefined> {
  if (!url.startsWith("https://")) return undefined;
  try {
    const res = await fetcher(url, { redirect: "error", signal: AbortSignal.timeout(SOURCE_MS), headers });
    if (!res.ok) return undefined;
    const annonce = Number(res.headers.get("content-length") ?? "0");
    if (annonce > max) return undefined;
    const octets = Buffer.from(await res.arrayBuffer());
    return octets.length > max ? undefined : octets.toString("utf8");
  } catch {
    return undefined;
  }
}

/** La version d'Igor sur `master` (nives/config.yaml), validée ; undefined quand elle est illisible. */
export async function versionDeMaster(fetcher: Fetcher = fetch): Promise<string | undefined> {
  const texte = await lisTexte(`${MASTER_BRUT}nives/config.yaml`, 64 * 1024, fetcher);
  const lue = texte?.match(/^version:[ \t]*["']?([0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,4})["']?[ \t]*\r?$/m)?.[1];
  return lue && MAJ_VERSION.test(lue) ? lue : undefined;
}

/** La génération de la machine que `master` demande (server/deploiement.json) ; undefined quand elle est illisible. */
export async function infraDeMaster(fetcher: Fetcher = fetch): Promise<number | undefined> {
  const texte = await lisTexte(`${MASTER_BRUT}server/deploiement.json`, 1024, fetcher);
  const lue = texte?.trim().match(/^\{"infra":([0-9]{1,4})\}$/)?.[1];
  return lue === undefined ? undefined : Number(lue);
}

/** La dernière publication de l'application ; null quand elle est illisible. Le lien est construit ici, jamais repris. */
export async function derniereApk(fetcher: Fetcher = fetch): Promise<ApkAnnonce | null> {
  const texte = await lisTexte(APK_DERNIERE, 512 * 1024, fetcher, { Accept: "application/vnd.github+json", "User-Agent": "igor-site" });
  if (texte === undefined) return null;
  try {
    const lu = JSON.parse(texte) as { tag_name?: unknown; published_at?: unknown; draft?: unknown; prerelease?: unknown };
    const version = typeof lu.tag_name === "string" ? lu.tag_name.match(/^v([0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,4})$/)?.[1] : undefined;
    const publiee = typeof lu.published_at === "string" && lu.published_at.length <= 40 ? Date.parse(lu.published_at) : NaN;
    if (!version || !Number.isFinite(publiee) || lu.draft === true || lu.prerelease === true) return null;
    return { disponible: version, publiee_a: publiee, lien: `${APK_LIEN}${version}` };
  } catch {
    return null;
  }
}

/** Une annonce d'APK n'est rendue que si elle a exactement la forme prévue. */
export function apkSure(a: unknown): ApkAnnonce | null {
  if (!a || typeof a !== "object") return null;
  const r = a as Record<string, unknown>;
  if (typeof r.disponible !== "string" || !MAJ_VERSION.test(r.disponible) || typeof r.publiee_a !== "number" || !Number.isFinite(r.publiee_a)) return null;
  return r.lien === `${APK_LIEN}${r.disponible}` ? { disponible: r.disponible, publiee_a: r.publiee_a, lien: r.lien } : null;
}

/** Garde le dernier résultat `ms` (un échec : 10 min), pour ne pas relire la source à chaque écran. */
export function garde<T>(lis: () => Promise<T | null>, ms: number, now: () => number = () => Date.now()): () => Promise<T | null> {
  let vu: { at: number; valeur: T | null; bonne: boolean } | undefined;
  let enCours: Promise<T | null> | undefined;
  return () => {
    if (vu && now() - vu.at < (vu.bonne ? ms : Math.min(ms, 10 * 60_000))) return Promise.resolve(vu.valeur);
    enCours ??= lis()
      .catch(() => null)
      .then((valeur) => {
        // Un échec ne fait pas oublier ce qu'on savait.
        vu = { at: now(), valeur: valeur ?? vu?.valeur ?? null, bonne: valeur !== null };
        return vu.valeur;
      })
      .finally(() => { enCours = undefined; });
    return enCours;
  };
}

/**
 * Une notification « Mises à jour » aux appareils actifs dont le rôle a `admin` et `notify` et
 * dont quelqu'un répond (`owner` : les autres n'ont pas l'écran), sauf `sauf` (celui qui vient
 * de faire le geste). Rend le nombre d'appareils prévenus.
 */
export function annonceAdmins(messages: DeviceMessages | undefined, roles: readonly Role[], texte: string, sauf?: string): number {
  if (!messages) return 0;
  let n = 0;
  for (const role of roles.filter((r) => r.device && r.admin && r.notify)) {
    for (const d of messages.recipients(role.name) ?? []) {
      if (d.id === sauf || !d.owner) continue;
      if (messages.notify(d.id, "Mises à jour", texte, undefined, "panneau/maj")) n++;
    }
  }
  return n;
}

export const VEILLE_MS = 10 * 60_000;
const VUES_MAX = 500;
const UPDATE_ID = /^update\.[a-z0-9_]{1,200}$/;

/** `maisonLue` : Home Assistant a déjà été lu une fois (ce qui était là ce jour-là n'est pas annoncé). */
interface Vues { igor?: string; application?: string; maisonLue: boolean; maison: Record<string, string> }

function lisVues(file: string | undefined): Vues | undefined {
  if (!file || !existsSync(file)) return undefined;
  try {
    const lu = JSON.parse(readFileSync(file, "utf8")) as { v?: unknown; igor?: unknown; application?: unknown; maisonLue?: unknown; maison?: unknown };
    if (lu.v !== 1) return undefined;
    const maison: Record<string, string> = {};
    if (lu.maison && typeof lu.maison === "object" && !Array.isArray(lu.maison)) {
      for (const [id, version] of Object.entries(lu.maison as Record<string, unknown>).slice(-VUES_MAX)) {
        if (UPDATE_ID.test(id) && typeof version === "string" && version.length <= 60) maison[id] = version;
      }
    }
    return {
      ...(typeof lu.igor === "string" && MAJ_VERSION.test(lu.igor) ? { igor: lu.igor } : {}),
      ...(typeof lu.application === "string" && MAJ_VERSION.test(lu.application) ? { application: lu.application } : {}),
      maisonLue: lu.maisonLue === true,
      maison,
    };
  } catch {
    return undefined;
  }
}

export interface VeilleOptions {
  maison: MajMaison;
  igor: MajIgor;
  application: () => Promise<ApkAnnonce | null>;
  messages: DeviceMessages;
  roles: readonly Role[];
  /** Où garder ce qui a déjà été annoncé (maj-vues.json). Sans lui, en mémoire. */
  file?: string;
  now?: () => number;
  /** L'écart entre deux passages (les essais le raccourcissent). */
  chaqueMs?: number;
  log?: (line: string) => void;
}

export function veilleMaj(o: VeilleOptions): { demarre(): void; arrete(): void; passe(): Promise<void> } {
  const log = o.log ?? (() => {});
  let vues = lisVues(o.file);
  let minuteur: ReturnType<typeof setInterval> | undefined;
  let enCours: Promise<void> | undefined;

  const ecris = () => {
    if (!o.file || !vues) return;
    try {
      const tmp = `${o.file}.tmp`;
      rmSync(tmp, { force: true });
      writeFileSync(tmp, JSON.stringify({ v: 1, ...vues }), { mode: 0o600 });
      renameSync(tmp, o.file);
      chmodSync(o.file, 0o600);
    } catch {
      log("[maj] maj-vues.json n'a pas pu être écrit");
    }
  };

  const unPassage = async (): Promise<void> => {
    // Le premier passage note ce qui est là et n'annonce rien.
    const premier = !vues;
    const avant: Vues = vues ?? { maisonLue: false, maison: {} };
    const apres: Vues = { ...avant, maison: { ...avant.maison } };
    const annonces: string[] = [];

    try {
      const igor = await o.igor.lire();
      const v = igor.disponible;
      if (v && MAJ_VERSION.test(v) && v !== avant.igor && (!avant.igor || plusRecente(v, avant.igor))) {
        apres.igor = v;
        if (!premier && igor.installee && plusRecente(v, igor.installee)) annonces.push(`Igor ${v} est disponible.`);
      }
    } catch { /* la prochaine fois */ }

    try {
      const apk = await o.application();
      if (apk && MAJ_VERSION.test(apk.disponible) && apk.disponible !== avant.application && (!avant.application || plusRecente(apk.disponible, avant.application))) {
        apres.application = apk.disponible;
        if (!premier) annonces.push(`L'application Igor ${apk.disponible} est disponible.`);
      }
    } catch { /* la prochaine fois */ }

    try {
      const nouvelles = (await o.maison.liste()).filter((l) => l.nouvelle !== null && !l.en_cours && !l.ignoree && avant.maison[l.id] !== l.nouvelle);
      for (const l of nouvelles) {
        delete apres.maison[l.id];
        apres.maison[l.id] = l.nouvelle!;
      }
      const ids = Object.keys(apres.maison);
      for (const id of ids.slice(0, Math.max(0, ids.length - VUES_MAX))) delete apres.maison[id];
      apres.maisonLue = true;
      if (!avant.maisonLue) { /* la première lecture de la maison n'annonce rien */ }
      else if (nouvelles.length === 1) annonces.push(`Home Assistant : ${nouvelles[0].nom} ${nouvelles[0].nouvelle} est disponible.`);
      else if (nouvelles.length > 1) annonces.push(`Home Assistant : ${nouvelles.length} mises à jour disponibles.`);
    } catch { /* la maison ne répond pas : la prochaine fois */ }

    const change = premier || JSON.stringify(apres) !== JSON.stringify(avant);
    vues = apres;
    if (change) ecris();
    for (const texte of annonces) annonceAdmins(o.messages, o.roles, texte);
    if (annonces.length) log(`[maj] ${annonces.length} annonce(s) de mise à jour envoyée(s)`);
  };

  const passe = (): Promise<void> => {
    enCours ??= unPassage().catch(() => {}).finally(() => { enCours = undefined; });
    return enCours;
  };

  return {
    demarre() {
      if (minuteur) return;
      minuteur = setInterval(() => void passe(), o.chaqueMs ?? VEILLE_MS);
      minuteur.unref?.();
      // Le premier passage attend que le site ait fini de démarrer.
      const debut = setTimeout(() => void passe(), Math.min(60_000, o.chaqueMs ?? VEILLE_MS));
      debut.unref?.();
    },
    arrete() {
      if (minuteur) clearInterval(minuteur);
      minuteur = undefined;
    },
    passe,
  };
}
