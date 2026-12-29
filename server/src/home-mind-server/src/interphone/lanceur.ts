/**
 * Le programme de l'interphone (`python3 -m igor_interphone`, dossier interphone/ du dépôt) lancé par le cœur.
 *
 * La demande (identité comprise) part par l'entrée standard, jamais par les arguments ni l'environnement ; la
 * réponse est la dernière ligne JSON de la sortie standard. La sortie d'erreur est jetée (une trace pourrait
 * citer l'identité). Le programme est tué après `delaiMs`. Environnement réduit : PATH, PYTHONPATH, langue, TMPDIR.
 */
import { spawn as spawnNode, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { z } from "zod";

export const DELAI_INTERPHONE_MS = 45_000;
const SORTIE_MAX = 64 * 1024;
/** Où l'image pose le programme et ses bibliothèques (nives/Dockerfile). */
export const CHEMIN_INTERPHONE = "/opt/igor-interphone:/opt/igor-interphone/vendor";

export type ModeInterphone = "ouvrir" | "platines";
export interface Platine { id: number; nom: string }
export type ResultatInterphone =
  | { ok: true; platines?: Platine[]; expire?: string | null }
  | { ok: false; erreur: string };
export type LanceurInterphone = (mode: ModeInterphone, demande: Record<string, unknown>) => Promise<ResultatInterphone>;

/** Les mots que le programme peut rendre, plus ceux du lanceur : « absent » (pas installé), « interne ». */
export const MOTS_ERREUR = ["demande", "identite", "expiree", "refusee", "injoignable", "occupee", "rejetee", "delai", "interne", "absent"] as const;

const reponse = z.union([
  z.object({
    ok: z.literal(true),
    platines: z.array(z.object({ id: z.number().int().min(1).max(65535), nom: z.string().max(40) })).max(64).optional(),
    expire: z.string().max(40).nullable().optional(),
  }),
  z.object({ ok: z.literal(false), erreur: z.enum(MOTS_ERREUR) }),
]);

/** La dernière ligne non vide de la sortie, lue comme une réponse ; « interne » si elle n'en est pas une. */
export function lireReponse(sortie: string): ResultatInterphone {
  const lignes = sortie.split("\n").map((l) => l.trim()).filter(Boolean);
  const derniere = lignes[lignes.length - 1];
  if (!derniere) return { ok: false, erreur: "interne" };
  try {
    const lu = reponse.safeParse(JSON.parse(derniere));
    return lu.success ? (lu.data as ResultatInterphone) : { ok: false, erreur: "interne" };
  } catch {
    return { ok: false, erreur: "interne" };
  }
}

export interface LanceurOptions {
  python?: string;
  chemin?: string;
  delaiMs?: number;
  /** Essais : un faux `spawn`. */
  spawn?: (commande: string, args: string[], options: { env: NodeJS.ProcessEnv; stdio: ["pipe", "pipe", "pipe"] }) => ChildProcessWithoutNullStreams;
}

export function lanceurPython(o: LanceurOptions = {}): LanceurInterphone {
  const lancer = o.spawn ?? ((c, a, opt) => spawnNode(c, a, opt));
  return (mode, demande) =>
    new Promise<ResultatInterphone>((resolve) => {
      let fini = false;
      let sortie = "";
      const rendre = (r: ResultatInterphone) => {
        if (fini) return;
        fini = true;
        clearTimeout(minuteur);
        resolve(r);
      };
      // La bibliothèque pose un instant la clé dans un fichier temporaire : en mémoire, jamais sur le disque, dans un
      // dossier à elle, effacé même si le programme est tué. Sans /dev/shm, Python revient de lui-même à /tmp.
      let dossier: string | undefined;
      try { dossier = mkdtempSync("/dev/shm/igor-interphone-"); } catch { /* pas de mémoire partagée ici */ }
      const efface = () => { if (dossier) try { rmSync(dossier, { recursive: true, force: true }); } catch { /* déjà parti */ } };
      const env: NodeJS.ProcessEnv = {
        PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
        PYTHONPATH: o.chemin ?? process.env.IGOR_INTERPHONE_CHEMIN ?? CHEMIN_INTERPHONE,
        PYTHONDONTWRITEBYTECODE: "1",
        LANG: "C.UTF-8",
        TMPDIR: dossier ?? "/dev/shm",
        // Le dossier courant n'est pas une source de modules.
        PYTHONSAFEPATH: "1",
      };
      let enfant: ChildProcessWithoutNullStreams;
      try {
        enfant = lancer(o.python ?? "python3", ["-m", "igor_interphone", mode], { env, stdio: ["pipe", "pipe", "pipe"] });
      } catch {
        efface();
        resolve({ ok: false, erreur: "absent" });
        return;
      }
      const minuteur = setTimeout(() => {
        rendre({ ok: false, erreur: "delai" });
        enfant.kill("SIGKILL");
      }, o.delaiMs ?? DELAI_INTERPHONE_MS);
      enfant.on("error", () => { efface(); rendre({ ok: false, erreur: "absent" }); });
      enfant.stdout.on("data", (d: Buffer) => {
        if (sortie.length < SORTIE_MAX) sortie += d.toString("utf8");
      });
      enfant.stderr.on("data", () => undefined);
      enfant.stdin.on("error", () => undefined);
      // Aucune ligne : le programme ou une de ses bibliothèques manque dans cette installation.
      enfant.on("close", () => { efface(); rendre(sortie.trim() ? lireReponse(sortie) : { ok: false, erreur: "absent" }); });
      enfant.stdin.end(JSON.stringify(demande));
    });
}
