#!/usr/bin/env node
// Assemble les cartes d'Igor : les morceaux de cards/src/, mis bout à bout dans
// l'ordre de cards/src/ordre.txt, donnent le fichier livré dans l'add-on
// (nives/rootfs/opt/nives/frontend/igor-wall.js).
//
//   node cards/build.mjs           écrit le fichier livré
//   node cards/build.mjs --check   n'écrit rien : échoue si le fichier livré
//                                  n'est pas exactement l'assemblage des sources
//
// Une simple concaténation, sans transformation : le fichier livré est, à
// l'octet près, la suite des morceaux. Aucune dépendance à installer.
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, "src");
const ORDER = join(SRC, "ordre.txt");
const OUT = join(here, "..", "nives", "rootfs", "opt", "nives", "frontend", "igor-wall.js");
// Le premier morceau ouvre la fonction qui enveloppe toutes les cartes, le dernier la ferme.
const HEADER = "shared/header.js";
const FOOTER = "shared/footer.js";

function fail(message) {
  console.error("cards/build.mjs : " + message);
  process.exit(1);
}

function listed() {
  return readFileSync(ORDER, "utf8").split("\n").map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
}

function sources(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return name.endsWith(".js") ? [relative(SRC, path).split(sep).join("/")] : [];
  });
}

const order = listed();
if (order[0] !== HEADER || order[order.length - 1] !== FOOTER) fail("ordre.txt doit commencer par " + HEADER + " et finir par " + FOOTER);
const twice = order.filter((p, i) => order.indexOf(p) !== i);
if (twice.length) fail("cités deux fois dans ordre.txt : " + twice.join(", "));
const onDisk = sources(SRC);
const missing = order.filter((p) => !onDisk.includes(p));
if (missing.length) fail("cités dans ordre.txt mais absents : " + missing.join(", "));
const forgotten = onDisk.filter((p) => !order.includes(p));
if (forgotten.length) fail("présents dans cards/src/ mais absents de ordre.txt : " + forgotten.join(", "));

const parts = new Map(order.map((p) => [p, readFileSync(join(SRC, p), "utf8")]));
for (const [p, text] of parts) if (!text.endsWith("\n")) fail(p + " doit finir par un retour à la ligne");

// Chaque morceau doit se lire seul : une suite d'instructions complètes, sans
// classe ni fonction coupée en deux. On le vérifie en le compilant (sans
// l'exécuter) entre l'en-tête et le pied.
for (const [p, text] of parts) {
  if (p === HEADER || p === FOOTER) continue;
  try {
    new vm.Script(parts.get(HEADER) + text + parts.get(FOOTER), { filename: "cards/src/" + p });
  } catch (e) {
    fail(p + " ne se lit pas seul (coupé au milieu d'un bloc ?) : " + e.message);
  }
}

const built = order.map((p) => parts.get(p)).join("");
try {
  new vm.Script(built, { filename: "igor-wall.js" });
} catch (e) {
  fail("l'assemblage n'est pas du JavaScript valide : " + e.message);
}

if (process.argv.includes("--check")) {
  let current = null;
  try { current = readFileSync(OUT, "utf8"); } catch (e) { /* absent */ }
  if (current !== built) fail("le fichier livré n'est pas l'assemblage de cards/src/. Lancez : node cards/build.mjs (et ne modifiez jamais igor-wall.js à la main)");
  console.log("igor-wall.js est à jour : " + order.length + " morceaux, " + (built.split("\n").length - 1) + " lignes.");
} else {
  writeFileSync(OUT, built);
  console.log("igor-wall.js écrit : " + order.length + " morceaux, " + (built.split("\n").length - 1) + " lignes.");
}
