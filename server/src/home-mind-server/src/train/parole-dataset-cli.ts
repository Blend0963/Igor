/**
 * Écrit le jeu d'entraînement de la parole dans un dossier :
 *   npx tsx src/train/parole-dataset-cli.ts <dossier> [nombre=3000]
 * → train.jsonl, test.jsonl (un dixième, autre graine), outils.json, entrainer-parole.py, LISEZMOI.md.
 */
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { construireJeuParole } from "./parole-dataset.js";
import { outilsVoixEntrainee } from "./parole-outils.js";

const dossier = process.argv[2];
const n = Number(process.argv[3] ?? 3000);
if (!dossier || !Number.isInteger(n) || n < 10) {
  console.error("usage : parole-dataset-cli.ts <dossier> [nombre]");
  process.exit(1);
}
mkdirSync(dossier, { recursive: true });
const lignes = (g: number, k: number) => construireJeuParole(k, g).map((e) => JSON.stringify({ messages: e.messages })).join("\n") + "\n";
writeFileSync(join(dossier, "train.jsonl"), lignes(20261215, n));
writeFileSync(join(dossier, "test.jsonl"), lignes(7, Math.max(10, Math.round(n / 10))));
writeFileSync(join(dossier, "outils.json"), JSON.stringify(outilsVoixEntrainee(), null, 1));
copyFileSync(join(dirname(fileURLToPath(import.meta.url)), "entrainer-parole.py"), join(dossier, "entrainer-parole.py"));
writeFileSync(join(dossier, "LISEZMOI.md"), `# Jeu d'entraînement de la parole d'Igor

Aucune donnée personnelle : maison, noms, rendez-vous et messages sont inventés ; les noms d'outils et leurs
paramètres sont ceux qu'Igor envoie vraiment (version raccourcie, celle du réglage « Parole entraînée »).

- \`train.jsonl\` : ${n} exemples, une ligne \`{"messages": [...]}\` au format OpenAI (\`tool_calls\` dont \`arguments\`
  est un texte JSON, messages \`tool\`).
- \`test.jsonl\` : ${Math.max(10, Math.round(n / 10))} exemples tirés autrement, pour l'évaluation.
- \`outils.json\` : la liste des outils, la même pour tous les exemples (à passer au modèle de conversation,
  \`apply_chat_template(messages, tools=...)\`).
- \`entrainer-parole.py\` : l'entraînement LoRA de Qwen3-4B-Instruct-2507 avec Unsloth (Colab) et l'export GGUF Q4_K_M.

Si le site demande un autre format (par exemple les outils dans chaque ligne), le dire à Igor : le jeu se refait
en une commande. Après l'entraînement, poser le GGUF à côté de l'ancien modèle sur vm-ia et allumer
« Parole entraînée » dans les réglages ; l'éteindre revient à l'ancien comportement.
`);
console.log(`écrit dans ${dossier}`);
