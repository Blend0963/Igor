/**
 * Écrit le jeu d'entraînement de la parole dans un dossier :
 *   npx tsx src/train/parole-dataset-cli.ts <dossier> [nombre=3000] [--maison maison.json]
 * → train.jsonl, test.jsonl (un dixième, autre graine), outils.json, entrainer-parole.py, LISEZMOI.md, repartition.txt.
 * `--maison` : les vrais appareils (fichier du dépôt privé de travail, forme `Maison` de train/parole-maison.ts) ;
 * sans lui, une maison inventée.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { construireJeuParole } from "./parole-dataset.js";
import { outilsVoixEntrainee } from "./parole-outils.js";
import { lireMaison, MAISON_EXEMPLE } from "./parole-maison.js";
import { repartition } from "./parole-repartition.js";

const args = process.argv.slice(2);
const iMaison = args.indexOf("--maison");
const maison = iMaison >= 0 ? lireMaison(readFileSync(args[iMaison + 1], "utf8")) : MAISON_EXEMPLE;
if (iMaison >= 0) args.splice(iMaison, 2);
const dossier = args[0];
const n = Number(args[1] ?? 3000);
if (!dossier || !Number.isInteger(n) || n < 10) {
  console.error("usage : parole-dataset-cli.ts <dossier> [nombre]");
  process.exit(1);
}
mkdirSync(dossier, { recursive: true });
const jeu = construireJeuParole(n, 20261216, maison);
const lignes = (l: typeof jeu) => l.map((e) => JSON.stringify({ messages: e.messages })).join("\n") + "\n";
writeFileSync(join(dossier, "train.jsonl"), lignes(jeu));
writeFileSync(join(dossier, "repartition.txt"), repartition(jeu));
writeFileSync(join(dossier, "test.jsonl"), lignes(construireJeuParole(Math.max(10, Math.round(n / 10)), 7, maison)));
writeFileSync(join(dossier, "outils.json"), JSON.stringify(outilsVoixEntrainee(), null, 1));
copyFileSync(join(dirname(fileURLToPath(import.meta.url)), "entrainer-parole.py"), join(dossier, "entrainer-parole.py"));
writeFileSync(join(dossier, "LISEZMOI.md"), `# Jeu d'entraînement de la parole d'Igor

${iMaison >= 0 ? "Les appareils de la maison sont les VRAIS (fichier --maison) : ce jeu reste dans le dépôt privé." : "Aucune donnée personnelle : maison, noms, rendez-vous et messages sont inventés."} Les noms d'outils et
leurs paramètres sont ceux qu'Igor envoie vraiment (version raccourcie, celle du réglage « Parole entraînée »).
La répartition exacte (outils, silences, sans outil) est dans \`repartition.txt\`.

- \`train.jsonl\` : ${n} exemples, une ligne \`{"messages": [...]}\` au format OpenAI (\`tool_calls\` dont \`arguments\`
  est un texte JSON, messages \`tool\`).
- \`test.jsonl\` : ${Math.max(10, Math.round(n / 10))} exemples tirés autrement, pour l'évaluation.
- \`outils.json\` : la liste des outils, la même pour tous les exemples (à passer au modèle de conversation,
  \`apply_chat_template(messages, tools=...)\`).
- \`entrainer-parole.py\` : l'entraînement LoRA de Qwen3-4B-Instruct-2507 avec Unsloth (RunPod ou Colab) et l'export GGUF Q4_K_M.

Si le site demande un autre format (par exemple les outils dans chaque ligne), le dire à Igor : le jeu se refait
en une commande. Après l'entraînement, poser le GGUF à côté de l'ancien modèle sur vm-ia et allumer
« Parole entraînée » dans les réglages ; l'éteindre revient à l'ancien comportement.
`);
console.log(`écrit dans ${dossier}`);
