/** Les procédures gardées du PC administrateur : des suites de commandes à relire et à taper, jamais exécutées par le cœur. Fichier privé (0600). */
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { nomNet } from "../app-bureau-maison.js";
import { commandeNette, COMMANDE_MAX, modifie } from "./classement.js";
import { fichier } from "./fichier.js";

export const PROCEDURES_MAX = 100, ETAPES_PROCEDURE_MAX = 20;
export const idProcedure = z.string().regex(/^p_[0-9a-f]{12}$/);
export const procedureSchema = z.strictObject({
  nom: z.string().min(1).max(60), etapes: z.array(z.strictObject({ commande: z.string().max(COMMANDE_MAX), modifie: z.boolean().optional() })).min(1).max(ETAPES_PROCEDURE_MAX),
});
const garde = z.object({ v: z.literal(1), procedures: z.array(z.object({ id: idProcedure, nom: z.string().max(60), etapes: z.array(z.string().max(COMMANDE_MAX)).max(ETAPES_PROCEDURE_MAX) })).max(PROCEDURES_MAX) });

export interface Procedure { id: string; nom: string; etapes: { commande: string; modifie: boolean }[] }
export interface Procedures {
  /** undefined : le fichier est illisible, et rien ne l'écrase. */
  lire(): Procedure[] | undefined;
  /** L'identifiant, ou pourquoi non. */
  ajouter(x: z.infer<typeof procedureSchema>): { id: string } | "abime" | "invalide" | "plein";
  retirer(id: string): boolean | "abime";
}
export function creerProcedures(dataDir: string | undefined): Procedures {
  const f = fichier(dataDir, "homelab_procedures.json", garde);
  const la = () => { const x = f.lire(); return x === "abime" ? undefined : (x?.procedures ?? []); };
  return {
    lire: () => la()?.map((p) => ({ id: p.id, nom: p.nom, etapes: p.etapes.map((commande) => ({ commande, modifie: modifie(commande) })) })),
    ajouter: (x) => {
      const l = la(), nom = nomNet(x.nom, 60), etapes = x.etapes.map((e) => commandeNette(e.commande));
      if (!l) return "abime";
      if (!nom || !etapes.every((e): e is string => !!e)) return "invalide";
      if (l.length >= PROCEDURES_MAX) return "plein";
      const id = `p_${randomBytes(6).toString("hex")}`;
      f.ecrire({ v: 1, procedures: [...l, { id, nom, etapes }] });
      return { id };
    },
    retirer: (id) => {
      const l = la();
      if (!l) return "abime";
      const reste = l.filter((p) => p.id !== id);
      if (reste.length === l.length) return false;
      f.ecrire({ v: 1, procedures: reste });
      return true;
    },
  };
}
