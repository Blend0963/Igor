#!/usr/bin/env node
// Fabrique bureau/fenetre/page/maquette.js : le moteur de la maquette du mur (cards/src/wall/toile/toile-maquette.js),
// LE MÊME FICHIER, à l'octet près, enveloppé pour la page embarquée de la fenêtre « Maison ». Ne jamais modifier
// maquette.js à la main : on modifie le moteur commun, puis on relance les deux assemblages (cards/build.mjs et celui-ci).
//
//   node bureau/fenetre/assembler.mjs           écrit page/maquette.js
//   node bureau/fenetre/assembler.mjs --check   n'écrit rien : échoue si page/maquette.js n'est pas à jour du moteur
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ici = dirname(fileURLToPath(import.meta.url));
const MOTEUR = join(ici, "..", "..", "cards", "src", "wall", "toile", "toile-maquette.js");
const SORTIE = join(ici, "page", "maquette.js");
const AVANT = "// FABRIQUÉ par bureau/fenetre/assembler.mjs à partir de cards/src/wall/toile/toile-maquette.js : ne pas modifier à la main.\nwindow.IgorMaquette = (function () {\n";
const APRES = "\n  return { maquette: maquette, LX: MAQUETTE_LX, LY: MAQUETTE_LY };\n})();\n";

const moteur = readFileSync(MOTEUR, "utf8");
if (!/\n  function maquette\(boite, opts\) \{/.test(moteur)) { console.error("assembler.mjs : le moteur n'a plus la fonction maquette(boite, opts)"); process.exit(1); }
if (/\beval\(|new Function|innerHTML|fetch\(|XMLHttpRequest|WebSocket|import\(/.test(moteur)) { console.error("assembler.mjs : le moteur contient une construction interdite dans la page embarquée"); process.exit(1); }
const attendu = AVANT + moteur.replace(/\n+$/, "") + APRES;
if (process.argv.includes("--check")) {
  let actuel = "";
  try { actuel = readFileSync(SORTIE, "utf8"); } catch (e) { /* absent */ }
  if (actuel !== attendu) { console.error("page/maquette.js n'est pas à jour du moteur : relancez node bureau/fenetre/assembler.mjs"); process.exit(1); }
  console.log("page/maquette.js est à jour du moteur.");
} else {
  writeFileSync(SORTIE, attendu);
  console.log("page/maquette.js écrit (" + attendu.split("\n").length + " lignes).");
}
