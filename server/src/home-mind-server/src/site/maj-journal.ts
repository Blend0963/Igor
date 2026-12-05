/**
 * Qui a lancé quoi (`maj-journal.jsonl`, mode 600, à côté de devices.json) : une ligne par
 * mise à jour lancée depuis l'application. Jamais un secret (ni jeton de confirmation, ni
 * signature), jamais une sortie de commande : une heure, le nom de l'appareil (nettoyé),
 * des versions validées, des identifiants d'entités `update.*`, l'identifiant de la demande.
 * 200 lignes gardées ; une ligne illisible est ignorée à la relecture.
 */
import { appendFileSync, chmodSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { cleanText } from "./device-messages.js";
import { MAJ_VERSION } from "./maj-igor.js";

export interface MajJournalLigne { at: number; quoi: "igor" | "maison"; par: string; id?: string; de?: string; vers?: string; ids?: string[] }

/** Qui a lancé quoi (maj-journal.jsonl) : jamais un secret, jamais une sortie de commande. */
export interface MajJournal {
  note(ligne: MajJournalLigne): void;
  /** Le nom de l'appareil qui a lancé la mise à jour d'Igor de cet identifiant. */
  parDe?(id: string): string | undefined;
}

export const JOURNAL_LIGNES = 200;
const DEMANDE_ID = /^[0-9a-f]{16}$/;
const UPDATE_ID = /^update\.[a-z0-9_]{1,200}$/;

/** Une ligne réduite à ce que le journal a le droit de garder ; undefined quand elle ne tient pas debout. */
export function ligneSure(l: unknown): MajJournalLigne | undefined {
  if (!l || typeof l !== "object") return undefined;
  const r = l as Record<string, unknown>;
  if (typeof r.at !== "number" || !Number.isFinite(r.at) || (r.quoi !== "igor" && r.quoi !== "maison") || typeof r.par !== "string") return undefined;
  const version = (v: unknown) => (typeof v === "string" && MAJ_VERSION.test(v) ? v : undefined);
  const de = version(r.de), vers = version(r.vers);
  const id = typeof r.id === "string" && DEMANDE_ID.test(r.id) ? r.id : undefined;
  const ids = Array.isArray(r.ids) ? r.ids.filter((x): x is string => typeof x === "string" && UPDATE_ID.test(x)).slice(0, 30) : undefined;
  return {
    at: r.at, quoi: r.quoi, par: cleanText(r.par, 80, false) || "?",
    ...(id ? { id } : {}), ...(de ? { de } : {}), ...(vers ? { vers } : {}), ...(ids?.length ? { ids } : {}),
  };
}

export function createMajJournal(o: { file?: string; log?: (line: string) => void }): Required<MajJournal> & { lignes(): MajJournalLigne[] } {
  const log = o.log ?? (() => {});
  let lignes: MajJournalLigne[] = [];
  if (o.file && existsSync(o.file)) {
    try {
      for (const brut of readFileSync(o.file, "utf8").split("\n")) {
        if (!brut.trim()) continue;
        try {
          const l = ligneSure(JSON.parse(brut));
          if (l) lignes.push(l);
        } catch { /* ligne illisible : ignorée */ }
      }
      lignes = lignes.slice(-JOURNAL_LIGNES);
    } catch {
      log("[maj] maj-journal.jsonl illisible : le journal repart vide");
    }
  }
  return {
    note(ligne) {
      const sure = ligneSure(ligne);
      if (!sure) return;
      lignes.push(sure);
      const file = o.file;
      if (!file) {
        lignes = lignes.slice(-JOURNAL_LIGNES);
        return;
      }
      try {
        if (lignes.length > JOURNAL_LIGNES) {
          lignes = lignes.slice(-JOURNAL_LIGNES);
          const tmp = `${file}.tmp`;
          rmSync(tmp, { force: true });
          writeFileSync(tmp, lignes.map((l) => `${JSON.stringify(l)}\n`).join(""), { mode: 0o600 });
          renameSync(tmp, file);
        } else {
          appendFileSync(file, `${JSON.stringify(sure)}\n`, { mode: 0o600 });
        }
        chmodSync(file, 0o600);
      } catch {
        log("[maj] maj-journal.jsonl n'a pas pu être écrit");
      }
    },
    parDe(id) {
      if (!DEMANDE_ID.test(id)) return undefined;
      for (let i = lignes.length - 1; i >= 0; i--) if (lignes[i].quoi === "igor" && lignes[i].id === id) return lignes[i].par;
      return undefined;
    },
    lignes: () => [...lignes],
  };
}
