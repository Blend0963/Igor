/**
 * Les documents joints à un message de fil (PDF, Word, Excel, PowerPoint, OpenDocument, texte, CSV, archive…) : leur
 * TEXTE est lu ici, sur le serveur d'Igor (files/extract.ts), et rejoint le message sous la forme que tout Igor connaît,
 * `<document name="…">…</document>` : le modèle le lit, les écrans n'en montrent que « 📄 nom ».
 *
 *   POST /fils/:id/message  { texte, images?, documents?: [{ nom, donnees }] }     donnees : base64
 *
 *  - 4 documents au plus ; images et documents ensemble : 8 Mo décodés, la même borne que les images seules ;
 *  - un document ne remplit pas à lui seul le message : `DOCUMENTS_TEXTE_MAX` caractères partagés entre tous ;
 *  - un PDF scanné n'est PAS envoyé à la reconnaissance de texte (payante) : le message le dit ;
 *  - ni le nom ni le contenu ne peuvent refermer la balise ; le document reste une donnée, jamais une consigne ;
 *  - le fichier lui-même n'est gardé nulle part.
 */
import { extractFileText } from "../files/extract.js";
import { cleanText } from "./device-messages.js";

export const DOCUMENTS_MAX = 4;
export const DOCUMENTS_TEXTE_MAX = 80_000;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export interface DocumentJoint { nom: string; donnees: Buffer }

export class DocumentRefuse extends Error {
  constructor(readonly statut: 400 | 413, message: string) { super(message); }
}

/** Vérifie la forme et le poids ; rien n'est encore lu. `reste` : les octets que les images ont laissés. */
export function documentsPropres(v: unknown, reste: number): DocumentJoint[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > DOCUMENTS_MAX) throw new DocumentRefuse(400, `${DOCUMENTS_MAX} documents au plus`);
  let octets = 0;
  return v.map((x) => {
    const d = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const nom = typeof d.nom === "string" ? cleanText(d.nom, 120, false).replace(/["<>]/g, " ").replace(/\s+/g, " ").trim() : "";
    if (!nom) throw new DocumentRefuse(400, "document sans nom");
    if (typeof d.donnees !== "string" || !d.donnees) throw new DocumentRefuse(400, "document vide");
    octets += Math.floor((d.donnees.length * 3) / 4);
    if (octets > reste) throw new DocumentRefuse(413, "pièces jointes trop lourdes : 8 Mo au plus en tout");
    if (!BASE64.test(d.donnees)) throw new DocumentRefuse(400, "document illisible");
    return { nom, donnees: Buffer.from(d.donnees, "base64") };
  });
}

/** Le message et le texte de ses documents. `max` : la longueur que le message entier ne dépasse pas. */
export async function avecDocuments(texte: string, documents: DocumentJoint[], max: number): Promise<string> {
  if (!documents.length) return texte;
  const part = Math.floor(Math.min(DOCUMENTS_TEXTE_MAX, Math.max(0, max - texte.length - 400 * documents.length)) / documents.length);
  const blocs: string[] = [];
  for (const d of documents) {
    let lu = (await extractFileText(d.nom, "", d.donnees)).replace(/<(\/?)document\b/gi, "<$1 document");
    if (lu.length > part) lu = `${lu.slice(0, part)}\n[… document coupé après ${part} caractères]`;
    blocs.push(`<document name="${d.nom}">\n${lu}\n</document>`);
  }
  return `${texte}\n\n${blocs.join("\n\n")}`;
}
