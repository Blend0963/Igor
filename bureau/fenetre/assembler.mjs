#!/usr/bin/env node
// Fabrique cinq fichiers de page à partir du code du mur. `page/pages/homelab-blocs.js` : le réseau en blocs
// (cards/src/wall/toile/toile-reseau-blocs.js), avec le moteur de la maquette dont il se sert. `page/explorer/horaires.js` : la lecture des horaires
// (cards/src/map/gps-horaires.js), pour la fenêtre « Explorer ». Et bureau/fenetre/page/maquette.js : le moteur de la maquette du mur (cards/src/wall/toile/toile-maquette.js),
// LE MÊME FICHIER, à l'octet près, enveloppé pour la page embarquée de la fenêtre « Maison ». Ne jamais modifier
// maquette.js à la main : on modifie le moteur commun, puis on relance les deux assemblages (cards/build.mjs et celui-ci).
//
//   node bureau/fenetre/assembler.mjs           écrit les cinq fichiers
//   node bureau/fenetre/assembler.mjs --check   n'écrit rien : échoue si l'un d'eux n'est pas à jour
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ici = dirname(fileURLToPath(import.meta.url));
const MOTEUR = join(ici, "..", "..", "cards", "src", "wall", "toile", "toile-maquette.js");
const SORTIE = join(ici, "page", "maquette.js");
const AVANT = "// FABRIQUÉ par bureau/fenetre/assembler.mjs à partir de cards/src/wall/toile/toile-maquette.js : ne pas modifier à la main.\nwindow.IgorMaquette = (function () {\n";
const APRES = "\n  return { maquette: maquette, LX: MAQUETTE_LX, LY: MAQUETTE_LY };\n})();\n";

const HORAIRES = join(ici, "..", "..", "cards", "src", "map", "gps-horaires.js");
const AVANT_H = "// FABRIQUÉ par bureau/fenetre/assembler.mjs à partir de cards/src/map/gps-horaires.js : ne pas modifier à la main.\nwindow.IgorHoraires = (function () {\n";
const APRES_H = "\n  return { etat: gpsOpenState };\n})();\n";
const INTERDIT = /\beval\(|new Function|innerHTML|fetch\(|XMLHttpRequest|WebSocket|import\(/;

const BLOCS = join(ici, "..", "..", "cards", "src", "wall", "toile", "toile-reseau-blocs.js");
const AVANT_B = "// FABRIQUÉ par bureau/fenetre/assembler.mjs à partir de cards/src/wall/toile/toile-maquette.js et toile-reseau-blocs.js : ne pas modifier à la main.\nwindow.IgorBlocs = (function () {\n";
const APRES_B = "\n  return { reseauBlocs: reseauBlocs, vues: reseauBlocsVues, serveurs: reseauBlocsServeurs, appareils: reseauBlocsAppareils, fiche: reseauBlocsFiche, dit: reseauBlocsDit };\n})();\n";

function fabriquer(source, sortie, avant, apres, voulue) {
  const moteur = [].concat(source).map((f) => readFileSync(f, "utf8").replace(/\n+$/, "")).join("\n\n"), nom = sortie.slice(ici.length + 1);
  if (!voulue.test(moteur)) { console.error("assembler.mjs : une fonction attendue manque dans " + source); process.exit(1); }
  if (INTERDIT.test(moteur)) { console.error("assembler.mjs : une construction interdite dans une page embarquée, " + source); process.exit(1); }
  const attendu = avant + moteur.replace(/\n+$/, "") + apres;
  if (process.argv.includes("--check")) {
    let actuel = "";
    try { actuel = readFileSync(sortie, "utf8"); } catch (e) { /* absent */ }
    if (actuel !== attendu) { console.error(nom + " n'est pas à jour : relancez node bureau/fenetre/assembler.mjs"); process.exit(1); }
    console.log(nom + " est à jour.");
  } else {
    writeFileSync(sortie, attendu);
    console.log(nom + " écrit (" + attendu.split("\n").length + " lignes).");
  }
}
fabriquer(MOTEUR, SORTIE, AVANT, APRES, /\n  function maquette\(boite, opts\) \{/);
fabriquer(HORAIRES, join(ici, "page", "explorer", "horaires.js"), AVANT_H, APRES_H, /\n  function gpsOpenState\(oh, date\) \{/);
fabriquer([MOTEUR, BLOCS], join(ici, "page", "pages", "homelab-blocs.js"), AVANT_B, APRES_B, /\n  function maquette\(boite, opts\) \{[^]*\n  function reseauBlocs\(boite, o\) \{/);
// Les onglets qui glissent : la même source pour les trois dossiers de page.
for (const dossier of ["pages", "explorer"]) fabriquer(join(ici, "page", "glisse.js"), join(ici, "page", dossier, "glisse.js"), "// FABRIQUÉ par bureau/fenetre/assembler.mjs à partir de page/glisse.js : ne pas modifier à la main.\n", "\n", /pseudoElement: "::before"/);
