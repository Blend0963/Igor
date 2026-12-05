import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

export interface VmExecResult {
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
}

const MAX_OUTPUT = 20_000; // caractères max renvoyés au LLM

export interface VmSshOptions {
  host: string;
  port: number;
  user: string;
  keyPath: string;
  /** Les clés des hôtes déjà vus : un fichier persistant (le dossier des secrets), pas ~/.ssh du conteneur. */
  knownHosts: string;
  timeoutSec: number;
}

export function getVmSshOptionsFromEnv(): VmSshOptions {
  const keyPath = process.env.VM_SSH_KEY_PATH || "/data/secrets/sandbox_ed25519";
  return {
    // Réglés dans « Réglages d'Igor » (famille Igor Code) ; aucune adresse par défaut.
    host: (process.env.VM_SSH_HOST ?? "").trim(),
    port: clampPort(Number(process.env.VM_SSH_PORT ?? 22)),
    user: process.env.VM_SSH_USER || "sandbox",
    keyPath,
    knownHosts: (process.env.VM_SSH_KNOWN_HOSTS ?? "").trim() || path.join(path.dirname(keyPath), "known_hosts"),
    timeoutSec: clampTimeout(Number(process.env.VM_SSH_TIMEOUT_SEC ?? 120)),
  };
}

function clampPort(v: number): number {
  if (!Number.isInteger(v) || v < 1 || v > 65535) return 22;
  return v;
}

const warnedMissingKeys = new Set<string>();

function clampTimeout(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 120;
  return Math.min(Math.max(Math.floor(v), 5), 600); // bornes 5s..600s
}

export function runVmCommand(command: string, timeoutSec?: number): Promise<VmExecResult> {
  const opts = getVmSshOptionsFromEnv();
  const timeout = clampTimeout(timeoutSec ?? opts.timeoutSec);
  const started = Date.now();

  if (!opts.host) {
    return Promise.resolve({ ok: false, exitCode: null, stdout: "", stderr: "La Sandbox n'est pas réglée (Réglages d'Igor → Igor Code → adresse).", durationMs: 0 });
  }
  if (!existsSync(opts.keyPath) && !warnedMissingKeys.has(opts.keyPath)) {
    warnedMissingKeys.add(opts.keyPath);
    console.warn(
      `[vmSsh] Clé SSH introuvable : ${opts.keyPath}. Elle est fabriquée sur la machine d'Igor ` +
        `par le script de la Sandbox (sa clé publique va sur la Sandbox).`
    );
  }

  return new Promise((resolve) => {
    // execFile = pas de shell local : la commande n'est jamais réinterprétée côté serveur
    execFile(
      "ssh",
      sshArgs(opts, command),
      { timeout: timeout * 1000, maxBuffer: 4 * 1024 * 1024, killSignal: "SIGKILL" },
      (error, stdout, stderr) => {
        const code = error && typeof (error as any).code === "number" ? (error as any).code : null;
        resolve({
          ok: code === 0,
          exitCode: code,
          stdout: truncate(String(stdout)),
          stderr: truncate(String(stderr)),
          durationMs: Date.now() - started,
        });
      }
    );
  });
}

function truncate(s: string): string {
  return s.length > MAX_OUTPUT
    ? s.slice(0, MAX_OUTPUT) + `\n…[tronqué — ${s.length} caractères au total]`
    : s;
}
/** Les arguments de ssh (sans shell local) ; exportés pour les essais. */
export function sshArgs(opts: VmSshOptions, command: string): string[] {
  return [
    "-i", opts.keyPath,
    "-o", "BatchMode=yes",               // jamais de prompt interactif
    // La première clé vue est gardée, puis exigée : dans un fichier qui survit au conteneur.
    "-o", "StrictHostKeyChecking=accept-new",
    "-o", `UserKnownHostsFile=${opts.knownHosts}`,
    "-o", "ConnectTimeout=10",
    "-o", "ServerAliveInterval=15",
    "-p", String(opts.port),
    `${opts.user}@${opts.host}`,
    command,                              // exécutée par le shell distant (voulu)
  ];
}
