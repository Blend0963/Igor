/** Un petit fichier privé du dossier de données : JSON validé, borné, écrit d'un coup (0600). */
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { z } from "zod";

const TAILLE_MAX = 4 * 1024 * 1024;

export interface Fichier<T> {
  /** undefined : il n'existe pas. « abime » : il existe et ne se lit pas. */
  lire(): T | undefined | "abime";
  /** Lève une erreur sans dossier de données ou si le disque refuse. */
  ecrire(x: T): void;
}

export function fichier<T>(dataDir: string | undefined, nom: string, schema: z.ZodType<T>): Fichier<T> {
  const ou = dataDir ? path.join(dataDir, nom) : undefined;
  return {
    lire: () => {
      if (!ou) return undefined;
      try {
        if (fs.statSync(ou).size > TAILLE_MAX) return "abime";
        const lu = schema.safeParse(JSON.parse(fs.readFileSync(ou, "utf8")));
        return lu.success ? lu.data : "abime";
      } catch (e) {
        return (e as NodeJS.ErrnoException).code === "ENOENT" ? undefined : "abime";
      }
    },
    ecrire: (x) => {
      if (!ou) throw new Error("pas de dossier de données");
      const texte = JSON.stringify(x), tmp = `${ou}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
      if (Buffer.byteLength(texte) > TAILLE_MAX) throw new Error("trop grand");
      try { fs.writeFileSync(tmp, texte, { mode: 0o600 }); fs.renameSync(tmp, ou); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
    },
  };
}
