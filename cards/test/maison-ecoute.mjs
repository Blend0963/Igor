#!/usr/bin/env node
// Les essais des petites règles du lot « la maison qui écoute » (mur), sans navigateur : node cards/test/maison-ecoute.mjs
//  - le ciel « Doux » (croquis 166) : quel dessin pour quel code, mini sous 32 px, la baie ;
//  - la vitre (croquis 168, règle F et paliers P) ;
//  - la zone d'écoute A2 et l'étiquette B2 (croquis 168 et 169) ;
//  - la sourdine (croquis 167, S1 et S3) ;
//  - le mode maison / invité et la puce « seul » (croquis 170 G2a, 167 M1).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import assert from "node:assert/strict";

const here = dirname(fileURLToPath(import.meta.url));
const src = (p) => readFileSync(join(here, "..", "src", p), "utf8");
// Un morceau de la toile compose sa feuille avec les pièces communes de la matière (MATIERE, toile-matiere.js) :
// elles sont chargées devant lui.
function charger(fichiers, noms) {
  if (fichiers.some((f) => f.startsWith("wall/toile/"))) fichiers = ["wall/toile/toile-matiere.js", ...fichiers];
  return vm.runInNewContext(fichiers.map(src).join("\n") + "\n;({ " + noms.join(", ") + " })", {});
}

let n = 0;
function essai(nom, f) {
  try { f(); n += 1; } catch (e) { console.error("ÉCHEC : " + nom + "\n" + (e && e.stack || e)); process.exitCode = 1; }
}

// ---------- le ciel « Doux » ----------
const M = charger(["shared/pieces/meteo-doux-dessins.js", "shared/pieces/meteo-doux.js"],
  ["METEO_DOUX_PICTOS", "METEO_DOUX_BAIES", "meteoDouxCiel", "meteoDouxVariante", "meteoBaieScene", "meteoDouxIds"]);

essai("les 14 ciels du croquis 166 sont là, riches et minis", () => {
  const noms = Object.keys(M.METEO_DOUX_PICTOS);
  assert.equal(noms.length, 14);
  for (const k of noms) {
    const [nom, riche, mini] = M.METEO_DOUX_PICTOS[k];
    assert.ok(nom && riche.length > 100 && mini.length > 100, k);
    assert.ok(!/class="a-/.test(mini), "un mini ne bouge jamais : " + k);
    assert.ok(!/<script|on[a-z]+=/i.test(riche + mini), "aucun script : " + k);
  }
});

essai("les codes WMO et les conditions de Home Assistant vers les ciels", () => {
  const c = M.meteoDouxCiel;
  assert.equal(c(0, true), "soleil"); assert.equal(c(0, false), "lune");
  assert.equal(c(1, true), "peu"); assert.equal(c(2, false), "peu-nuit");
  assert.equal(c(3, true), "nuage"); assert.equal(c(45), "brouillard");
  assert.equal(c(53), "bruine"); assert.equal(c(63), "pluie"); assert.equal(c(81), "pluie");
  assert.equal(c(65), "forte"); assert.equal(c(82), "forte");
  assert.equal(c(73), "neige"); assert.equal(c(85), "neige"); assert.equal(c(95), "orage"); assert.equal(c(99), "grele");
  assert.equal(c("sunny", false), "lune"); assert.equal(c("partlycloudy", false), "peu-nuit");
  assert.equal(c("snowy-rainy"), "pluie-neige"); assert.equal(c("windy"), "vent"); assert.equal(c("hail"), "grele");
  assert.equal(c("exceptional"), "alerte");
  assert.equal(c(null), "nuage"); assert.equal(c("n'importe quoi"), "nuage"); assert.equal(c(12345), "nuage");
  assert.equal(c("61"), "pluie");
});

essai("mini sous 32 px, riche au-dessus", () => {
  assert.equal(M.meteoDouxVariante(17), "mini"); assert.equal(M.meteoDouxVariante(31), "mini");
  assert.equal(M.meteoDouxVariante(32), "riche"); assert.equal(M.meteoDouxVariante(120), "riche");
  assert.equal(M.meteoDouxVariante(undefined), "riche");
});

essai("la baie : six paysages, un pour chaque ciel", () => {
  assert.deepEqual(Object.keys(M.METEO_DOUX_BAIES).sort(), ["brouillard", "neige", "nuit", "orage", "pluie", "soleil"]);
  const b = M.meteoBaieScene;
  assert.equal(b("soleil"), "soleil"); assert.equal(b("peu"), "soleil"); assert.equal(b("lune"), "nuit"); assert.equal(b("peu-nuit"), "nuit");
  assert.equal(b("bruine"), "pluie"); assert.equal(b("forte"), "pluie"); assert.equal(b("neige"), "neige"); assert.equal(b("pluie-neige"), "neige");
  assert.equal(b("grele"), "orage"); assert.equal(b("nuage"), "brouillard"); assert.equal(b("alerte"), "brouillard");
  for (const v of Object.values(M.METEO_DOUX_BAIES)) assert.ok(!/<text/.test(v), "la baie ne porte aucun texte");
});

essai("chaque dessin a ses propres identifiants de dégradés", () => {
  const a = M.meteoDouxIds(M.METEO_DOUX_PICTOS.peu[1]), b = M.meteoDouxIds(M.METEO_DOUX_PICTOS.peu[1]);
  assert.ok(!/@\d+_/.test(a));
  const ids = (s) => [...s.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids(a).length > 3);
  assert.equal(ids(a).filter((x) => ids(b).includes(x)).length, 0);
  for (const id of ids(a)) assert.ok(a.includes("url(#" + id + ")") || /^[a-z0-9_]+$/.test(id));
});

// ---------- la vitre ----------
const V = charger(["wall/toile/toile-vitre.js"], ["VITRE_NIVEAUX", "vitreReglages", "vitrePalier", "vitreRessort"]);

essai("la vitre : les valeurs retenues au croquis 168", () => {
  const f = V.vitreReglages("fenetre", 1, false, false);
  assert.equal(f.flou, 14); assert.equal(f.voile, 0.35); assert.equal(f.echelle, 0.985); assert.equal(f.entree, 240); assert.equal(f.sortie, 180);
  const i = V.vitreReglages("igor", 1, false, false);
  assert.equal(i.flou, 16); assert.equal(i.voile, 0.4); assert.equal(i.echelle, 0.98); assert.equal(i.entree, 420); assert.equal(i.sortie, 400);
  const d = V.vitreReglages("discussion", 1, false, false);
  assert.equal(d.flou, 8); assert.equal(d.voile, 0.22);
  assert.equal(V.vitreReglages("fenetre", 1, false, true).voile, 0.5, "fenêtre sur fenêtre : voile 50 %");
  assert.equal(V.vitreReglages("inconnu", 1, false, false).flou, 14);
});

essai("la vitre : les paliers de repli et le mouvement réduit", () => {
  const p2 = V.vitreReglages("igor", 2, false, false);
  assert.equal(p2.flou, 16); assert.equal(p2.flouAnime, false);
  assert.equal(V.vitreReglages("igor", 1, false, false).flouAnime, true);
  const p3 = V.vitreReglages("igor", 3, false, false);
  assert.equal(p3.flou, 0); assert.equal(p3.voile, 0.6);
  const r = V.vitreReglages("fenetre", 1, true, false);
  assert.equal(r.entree, 150); assert.equal(r.sortie, 150); assert.equal(r.echelle, 1); assert.equal(r.flouAnime, false);
  assert.equal(V.vitrePalier(null, null), 1);
  assert.equal(V.vitrePalier(2, null), 2);
  assert.equal(V.vitrePalier(9, null), 1, "un palier sauvé inconnu est oublié");
  assert.equal(V.vitrePalier(1, 16.8), 1);
  assert.equal(V.vitrePalier(1, 24), 2, "médiane au-delà de 20 ms : un palier plus bas");
  assert.equal(V.vitrePalier(3, 40), 3, "jamais plus bas que le voile seul");
});

essai("le ressort en CSS linear() : part de 0, dépasse un peu, finit à 1", () => {
  const s = V.vitreRessort(480, 0.72, 16);
  assert.match(s, /^linear\(0(\.000)?, /);
  const v = s.slice(7, -1).split(", ").map(Number);
  assert.equal(v[v.length - 1], 1);
  const max = Math.max(...v);
  assert.ok(max > 1.01 && max < 1.08, "dépassement ≈ 4 % : " + max);
});

// ---------- la zone d'écoute et l'étiquette B2 ----------
const E = charger(["wall/toile/toile-ecoute.js"], ["ecouteEtiquette", "ecouteParleMs", "ecouteEtat"]);

essai("B2 : reconnu, incertain, inconnu ; rien sans locuteur", () => {
  assert.equal(E.ecouteEtiquette(null), null);
  assert.equal(E.ecouteEtiquette(undefined), null);
  assert.equal(E.ecouteEtiquette({ nom: "x", etat: "bizarre" }), null);
  const r = E.ecouteEtiquette({ nom: "Camille", etat: "reconnu" });
  assert.deepEqual({ ...r }, { initiale: "C", texte: "CAMILLE", classe: "reconnu" });
  const i = E.ecouteEtiquette({ nom: "élodie", etat: "incertain" });
  assert.deepEqual({ ...i }, { initiale: "É", texte: "ÉLODIE ?", classe: "incertain" });
  const u = E.ecouteEtiquette({ nom: null, etat: "inconnu" });
  assert.deepEqual({ ...u }, { initiale: "?", texte: "VOIX INCONNUE", classe: "inconnu" });
  assert.equal(E.ecouteEtiquette({ nom: null, etat: "incertain" }).initiale, "?");
  assert.equal(E.ecouteEtiquette({ nom: "  ", etat: "reconnu" }).texte, "VOIX RECONNUE");
  assert.ok(E.ecouteEtiquette({ nom: "A".repeat(200), etat: "reconnu" }).texte.length <= 24);
});

essai("la zone : quel état montrer", () => {
  assert.equal(E.ecouteEtat("ecoute", false), "ecoute");
  assert.equal(E.ecouteEtat("demande", false), "reflechit");
  assert.equal(E.ecouteEtat("fin", false), "parle");
  assert.equal(E.ecouteEtat(null, true), "discussion");
  assert.equal(E.ecouteEtat(null, false), "repos");
  assert.equal(E.ecouteEtat("ecoute", true), "ecoute");
});

essai("la durée imitée de la voix : 60 ms par lettre, entre 2 et 20 s", () => {
  assert.equal(E.ecouteParleMs(""), 2000);
  assert.equal(E.ecouteParleMs("a".repeat(100)), 6000);
  assert.equal(E.ecouteParleMs("a".repeat(1000)), 20000);
  assert.equal(E.ecouteParleMs(null), 2000);
});

// ---------- la sourdine ----------
const S = charger(["wall/toile/toile-sourdine.js"], ["sourdineLire", "sourdineTexte", "SOURDINE_DUREES"]);

essai("la sourdine : lire l'état du site prudemment", () => {
  assert.equal(S.sourdineLire({}), null);
  assert.equal(S.sourdineLire({ sourdine: null }), null);
  assert.equal(S.sourdineLire({ sourdine: { active: false } }), null);
  assert.deepEqual({ ...S.sourdineLire({ sourdine: { active: true, jusqu_a: null, cause: "bouton" } }) }, { active: true, jusqua: null, cause: "bouton" });
  assert.equal(S.sourdineLire({ sourdine: { active: true, cause: "pirate" } }).cause, "bouton");
  assert.equal(S.sourdineLire({ sourdine: { active: true, jusqu_a: "2026-12-21T22:14:00Z" } }).jusqua, Date.parse("2026-12-21T22:14:00Z"));
  assert.equal(S.sourdineLire({ sourdine: { active: true, jusqu_a: 1766355240000 } }).jusqua, 1766355240000);
});

essai("la sourdine : ce que dit le bandeau", () => {
  const maintenant = new Date(2026, 11, 21, 21, 14).getTime();
  assert.equal(S.sourdineTexte({ active: true, jusqua: null, cause: "bouton" }, maintenant), "jusqu'à ce que vous le réveilliez");
  assert.equal(S.sourdineTexte({ active: true, jusqua: new Date(2026, 11, 21, 22, 14).getTime(), cause: "bouton" }, maintenant), "jusqu'à 22 h 14");
  assert.equal(S.sourdineTexte({ active: true, jusqua: new Date(2026, 11, 22, 7, 0).getTime(), cause: "bouton" }, maintenant), "jusqu'à demain 7 h");
  assert.equal(S.sourdineTexte({ active: true, jusqua: null, cause: "cle" }, maintenant), "la clé est retirée · elle le réveillera");
  assert.equal(S.sourdineTexte({ active: true, jusqua: null, cause: "voix" }, maintenant), "à la voix · réveil au doigt seulement");
  assert.deepEqual([...S.SOURDINE_DUREES.map((d) => d[0])], ["toujours", "1h", "demain7h"]);
});

// ---------- le mode maison / invité, la puce « seul » ----------
const I = charger(["wall/toile/toile-invite.js"], ["presencePuce", "presenceSeul", "inviteDesactiverTexte", "inviteGarder"]);

essai("la puce : « Mode maison », « Mode invité »", () => {
  assert.deepEqual({ ...I.presencePuce({}) }, { texte: "Mode maison", invite: false });
  assert.deepEqual({ ...I.presencePuce({ invite: true }) }, { texte: "Mode invité", invite: true });
  assert.deepEqual({ ...I.presencePuce({ invite: "oui" }) }, { texte: "Mode maison", invite: false });
});

essai("la puce « seul » : seulement quand l'état la donne", () => {
  assert.equal(I.presenceSeul({}), null);
  assert.equal(I.presenceSeul({ seul: null }), null);
  assert.deepEqual({ ...I.presenceSeul({ seul: true }) }, { texte: "Seul · ordres sans le nom", seul: true });
  assert.deepEqual({ ...I.presenceSeul({ seul: false }) }, { texte: "Pas seul · dites « Igor »", seul: false });
  assert.equal(I.presenceSeul({ seul: true, invite: true }), null, "en mode invité, jamais d'ordres sans le nom");
});

essai("désactiver le mode invité : le prénom vient de l'état, jamais du code", () => {
  assert.equal(I.inviteDesactiverTexte("Camille"), "Seul le téléphone de Camille peut le désactiver.");
  assert.equal(I.inviteDesactiverTexte(""), "Seul le téléphone du propriétaire peut le désactiver.");
  assert.equal(I.inviteDesactiverTexte(null), "Seul le téléphone du propriétaire peut le désactiver.");
  assert.ok(I.inviteDesactiverTexte("x".repeat(500)).length < 120);
  assert.ok(!/téléphone de [A-ZÀ-Ý][a-zà-ÿ]+/.test(src("wall/toile/toile-invite.js")), "aucun prénom écrit dans le code : il vient de l'état");
});

essai("le mur invité G2a : lumières, volets, musique, température, ambiances seulement", () => {
  for (const d of ["light", "cover", "media_player", "climate", "scene"]) assert.equal(I.inviteGarder({ domaine: d }), true, d);
  for (const d of ["lock", "alarm_control_panel", "camera", "switch", "sensor", "button", undefined]) assert.equal(I.inviteGarder({ domaine: d }), false, String(d));
  assert.equal(I.inviteGarder(null), false);
});

console.log(process.exitCode ? "\nDes essais échouent." : `\n${n} essais passent.`);
