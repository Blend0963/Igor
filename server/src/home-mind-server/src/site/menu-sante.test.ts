import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Le menu du site : deux onglets, Santé et Sport, en deuxième et troisième place.
const site = join(__dirname, "../../public/site");
const lis = (f: string) => readFileSync(join(site, f), "utf8");

describe("l'onglet Santé du site", () => {
  it("le menu ajoute Santé puis Sport juste après le premier onglet", () => {
    const index = lis("index.html");
    expect(index).toMatch(/\["sante", "sport"\]\.forEach/);
    expect(index).toContain("var apres = box.firstChild ? box.firstChild.nextSibling : null;");
    expect(index).toContain("box.insertBefore(c, apres);");
  });
  it("les pages Santé et Sport gardent toutes deux le bandeau Santé · Sport", () => {
    for (const f of ["sante.js", "sport.js"]) {
      expect(lis(f)).toContain('[["sante", "Santé", "/site/sante"], ["sport", "Sport", "/site/sport"]]');
    }
  });
});

describe("la page Santé : le retour à la maison sur le mur", () => {
  it("une case pour murRetour, avec sa phrase, envoyée avec les réglages", () => {
    const js = lis("sante.js");
    expect(js).toContain("Montrer le tracé de la sortie sur la tablette du mur en rentrant");
    expect(js).toContain("Le tracé seul, sans aucun chiffre, pendant 5 minutes.");
    expect(js).toContain("corps.murRetour = mur.checked;");
    expect(js).toContain("mur.checked = r.murRetour === true;");
  });
});

describe("la page Sport : le nom et la catégorie d'une séance (demande 9)", () => {
  it("montre le nom choisi (sinon le nom de son type) et la catégorie, et renomme par POST …/nom", () => {
    const js = lis("sport.js");
    expect(js).toContain("function titreDe(s) { return s.nom || A.type(s).nom; }");
    expect(js).toContain('["course", "Course"], ["velo", "Vélo"], ["randonnee", "Randonnée"], ["marche", "Marche"], ["natation", "Natation"], ["musculation", "Musculation"], ["autre", "Autre"]');
    expect(js).toContain('"/montre/seance/" + encodeURIComponent(s.id) + "/nom"');
    // Le nom passe par textContent (el), jamais par innerHTML.
    expect(js).not.toMatch(/innerHTML/);
  });
});

describe("les pages Sport et Santé : types d'activité et détections de la montre", () => {
  it("les deux pages chargent le catalogue partagé et dessinent les pictogrammes d'Igor, sans HTML fabriqué", () => {
    for (const f of ["sport.html", "sante.html"]) expect(lis(f)).toContain('<script src="/site/activites.js"></script>');
    const a = lis("activites.js");
    expect(a).toContain('fetch("/site/activites.json"');
    expect(a).not.toMatch(/innerHTML/);
    const js = lis("sport.js");
    expect(js).toContain('"/montre/detections?de="');
    expect(js).toContain('"Détecté par la montre"');
    expect(js).toContain("A.picto(s, 22)");
    expect(js).toContain("!A.sante(s)");
    expect(lis("sante.js")).toContain('"/montre/detections?de="');
  });
});

describe("les pages Notes, Agenda et Rappels : aucun HTML fabriqué", () => {
  it("notes.js, agenda.js et rappels.js n'emploient jamais innerHTML", () => {
    for (const f of ["notes.js", "agenda.js", "rappels.js"]) expect(lis(f), f).not.toMatch(/innerHTML/);
  });
  it("« Me le rappeler » ne préremplit pas le titre d'une note privée ou fermée à Igor", () => {
    const js = lis("notes.js");
    expect(js).toContain('function texteRappel(n) { return n.local ? "Note privée" : n.igor === "fermee" ? "Votre note" : titre(n); }');
    expect(js).toContain("texte.value = texteRappel(n);");
    expect(js).not.toContain("texte.value = titre(n);");
  });
});

describe("la montre complète (0.79.0) sur les pages Santé et Sport", () => {
  it("Santé : le bloc « Montre », l'activité du jour, la forme et la VFC, lus par /montre/etat et /montre/resume, sans HTML fabriqué", () => {
    const js = lis("sante.js");
    expect(js).toContain('C.api("GET", "/montre/etat")');
    for (const t of ['"Montre"', '"Batterie"', '"en charge"', '"Recharge solaire"', '"Dernière synchronisation"', '"Micrologiciel"', '"Fichiers bruts gardés"',
      '"Activité du jour"', '"Distance"', '"Montée"', '"Minutes d\'intensité"', '"Température de la montre"', '"Respiration"', '"Calories"',
      '"VO2max"', '"Charge d\'entraînement"', '"Récupération"', '"VFC de la nuit"']) expect(js, t).toContain(t);
    expect(js).not.toMatch(/innerHTML/);
  });
  it("Sport : Training Effect, VO2max, récupération, puissance, longueurs, étapes, solaire, D- et température du capteur", () => {
    const js = lis("sport.js");
    for (const t of ['"effet aérobie"', '"effet anaérobie"', '"VO2max"', '"récupération"', '["Puissance", "W", f.puissance', '"puissance moy."', '"puissance max"',
      '"longueurs"', '"Étapes"', 's.solaireIntensite', '"descente"', '"température"']) expect(js, t).toContain(t);
    expect(js).not.toMatch(/innerHTML/);
  });
});
