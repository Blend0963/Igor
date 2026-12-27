// La fenêtre « Maison » : le second tri des données, et la fabrique d'éléments.
// Ce qui vient du service a déjà été borné et nettoyé (igor_bureau/maison.py, plan.py). La page refait le tri : types
// connus, nombres finis et bornés, textes courts. Rien de ce qui vient d'ailleurs n'est jamais interprété : un texte
// n'entre dans la page que par `textContent`, un nombre que par un style calculé ici. Aucun innerHTML, aucun eval.
(function () {
  "use strict";
  var TYPES = ["lampe", "volet", "prise", "son", "thermo", "ventilateur", "humidificateur", "aspirateur"];
  var QUOI = ["niveau", "blanc", "couleur"];
  var ETATS_ALARME = ["desarmee", "armee", "en_cours", "declenchee", "inconnue"], ETATS_SERRURE = ["verrouillee", "ouverte", "inconnue"];
  var MODES = ["absence", "presence", "nuit", "vacances"];
  // Les sept couleurs de la fiche, dans l'ordre du site (rang 0 à 6) : jamais une couleur libre.
  var PALETTE = [[255, 60, 50], [255, 140, 30], [255, 210, 60], [70, 210, 110], [50, 200, 210], [70, 120, 255], [170, 90, 255]];
  var ENTITE = /^(?:(?:light|switch|fan|cover|media_player|climate|humidifier|vacuum)\.[a-z0-9_]+|igor\.voix)$/;

  function texte(v, maxi) { return typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\u2028\u2029]/g, " ").slice(0, maxi).trim() : ""; }
  function nombre(v, mini, maxi) { return typeof v === "number" && isFinite(v) && v >= mini && v <= maxi ? v : null; }
  function liste(v, maxi) { return Array.isArray(v) ? v.slice(0, maxi) : []; }
  function objet(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
  function ident(v) { return typeof v === "string" && v.length > 0 && v.length <= 80 && !/[\u0000-\u001f\u007f-\u009f\s]/.test(v.replace(/ /g, "")) ? v : null; }

  function tuile(t) {
    t = objet(t);
    var id = ident(t.id), nom = texte(t.nom, 60);
    if (!id || !nom || TYPES.indexOf(t.type) < 0) return null;
    var c = Array.isArray(t.couleur) && t.couleur.length === 3 && t.couleur.every(function (x) { return nombre(x, 0, 255) !== null; }) ? t.couleur.map(Math.round) : null;
    var b = objet(t.blanc), mini = nombre(b.min, 1000, 12000), maxi = nombre(b.max, 1000, 12000);
    var blanc = mini !== null && maxi !== null && mini < maxi ? { k: nombre(b.k, mini, maxi), min: mini, max: maxi } : null;
    return {
      id: id, type: t.type, nom: nom, piece: texte(t.piece, 40) || null, actif: t.actif === true,
      valeur: nombre(t.valeur, t.type === "thermo" ? -60 : 0, t.type === "thermo" ? 80 : 100), texte: texte(t.texte, 40), commandable: t.commandable === true,
      couleur: c, blanc: blanc, sait: QUOI.filter(function (q) { return liste(t.sait, 8).indexOf(q) >= 0; }), depuis: nombre(t.depuis, 0, 4102444800000)
    };
  }
  function tuiles(l, vus) {
    var r = [];
    liste(l, 40).forEach(function (t) { t = tuile(t); if (t && !vus[t.id]) { vus[t.id] = true; r.push(t); } });
    return r;
  }
  function alarme(a) {
    if (!a || typeof a !== "object") return null;
    return { etat: ETATS_ALARME.indexOf(a.etat) >= 0 ? a.etat : "inconnue", mode: MODES.indexOf(a.mode) >= 0 ? a.mode : null,
      modes: MODES.filter(function (m) { return liste(a.modes, 8).indexOf(m) >= 0; }), desarmable: a.desarmable === true };
  }
  function vue(v) {
    if (!v || typeof v !== "object") return null;
    var vus = {}, s = objet(v.securite), ids = {};
    return {
      pieces: liste(v.pieces, 30).map(function (p) { p = objet(p); var nom = texte(p.nom, 40); return nom ? { nom: nom, temperature: nombre(p.temperature, -60, 100), tuiles: tuiles(p.tuiles, vus) } : null; }).filter(Boolean),
      ailleurs: tuiles(v.ailleurs, vus),
      securite: { alarme: alarme(s.alarme), serrures: liste(s.serrures, 6).map(function (x) { x = objet(x); var nom = texte(x.nom, 60); return nom ? { nom: nom, etat: ETATS_SERRURE.indexOf(x.etat) >= 0 ? x.etat : "inconnue" } : null; }).filter(Boolean) },
      ambiances: liste(v.ambiances, 20).map(function (a) { a = objet(a); var id = ident(a.id), nom = texte(a.nom, 60); if (!id || !nom || ids[id]) return null; ids[id] = true; return { id: id, nom: nom, piece: texte(a.piece, 40) || null }; }).filter(Boolean),
      dehors: nombre(v.dehors, -90, 70), jour: v.jour === true
    };
  }

  // Le plan : seulement des nombres bornés et des noms ; tout va au moteur après ce tri. Une forme douteuse : pas de plan.
  function n(v) { return nombre(v, -50, 4000); }
  function rect(r) { return Array.isArray(r) && r.length === 4 && r.every(function (x) { return n(x) !== null; }) && r[2] > r[0] && r[3] > r[1] ? r.slice() : null; }
  function plan(p) {
    if (!p || typeof p !== "object" || p.v !== 1) return null;
    var cadre = rect(p.cadre), hauteur = nombre(p.hauteur, 40, 300), faux = false;
    if (!cadre || hauteur === null || cadre[2] - cadre[0] < 300 || cadre[2] - cadre[0] > 1800 || cadre[3] - cadre[1] < 300 || cadre[3] - cadre[1] > 1800) return null;
    function rects(l, maxi) { if (l === undefined) return []; if (!Array.isArray(l) || l.length > maxi) { faux = true; return []; } return l.map(function (r) { r = rect(r); if (!r) faux = true; return r; }); }
    var r = { v: 1, cadre: cadre, hauteur: hauteur, murs: rects(p.murs, 80), ombres: rects(p.ombres, 20), meubles: [], pieces: [], emplacements: {} };
    if (p.fenetre !== undefined) { r.fenetre = rect(p.fenetre); if (!r.fenetre) faux = true; }
    if (p.plante !== undefined) { if (Array.isArray(p.plante) && p.plante.length === 2 && n(p.plante[0]) !== null && n(p.plante[1]) !== null) r.plante = p.plante.slice(); else faux = true; }
    if (!Array.isArray(p.meubles) || p.meubles.length > 60) return null;
    p.meubles.forEach(function (m) {
      m = objet(m);
      var boites = Array.isArray(m.boites) && m.boites.length >= 1 && m.boites.length <= 20 ? m.boites.map(function (b) {
        return Array.isArray(b) && b.length === 7 && rect(b.slice(0, 4)) && nombre(b[4], 0, 400) !== null && nombre(b[5], 0, 400) !== null && b[5] > b[4] && nombre(b[6], .1, 3) !== null ? b.slice() : null;
      }) : [null];
      if (boites.indexOf(null) >= 0 || !texte(m.nom, 40)) faux = true;
      r.meubles.push({ nom: texte(m.nom, 40), fixe: m.fixe === true, boites: boites });
    });
    if (p.pieces !== undefined) {
      if (!Array.isArray(p.pieces) || p.pieces.length > 30) return null;
      p.pieces.forEach(function (q) { q = objet(q); var b = rect(q.boite), nom = texte(q.nom, 40); if (!b || !nom) faux = true; else r.pieces.push({ nom: nom, boite: b }); });
    }
    var e = objet(p.emplacements), cles = Object.keys(e);
    if (cles.length > 121) return null;
    cles.forEach(function (k) {
      var q = objet(e[k]), x = n(q.x), y = n(q.y), z = nombre(q.z, 0, 400);
      if (!ENTITE.test(k) || k.length > 120 || x === null || y === null || z === null || x < cadre[0] || x > cadre[2] || y < cadre[1] || y > cadre[3]) faux = true;
      else r.emplacements[k] = { x: x, y: y, z: z };
    });
    return faux ? null : r;
  }
  function appareils(l) {
    var vus = {};
    return liste(l, 121).map(function (a) { a = objet(a); var id = ident(a.id), nom = texte(a.nom, 60); if (!id || !ENTITE.test(id) || !nom || vus[id] || TYPES.concat(["voix"]).indexOf(a.type) < 0) return null; vus[id] = true; return { id: id, nom: nom, type: a.type }; }).filter(Boolean);
  }

  // ----- la fabrique d'éléments : jamais de HTML écrit en texte -----
  function el(balise, classe, contenu) {
    var e = document.createElement(balise);
    if (classe) e.className = classe;
    if (contenu !== undefined && contenu !== null) e.textContent = String(contenu);
    for (var i = 3; i < arguments.length; i++) if (arguments[i]) e.appendChild(arguments[i]);
    return e;
  }
  function vider(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }
  // Les pictogrammes : des tracés écrits ici (24 × 24, au trait), jamais reçus.
  var TRACES = {
    lampe: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.500 1-2A6 6 0 0 0 12 3z",
    volet: "M4 4h16v16H4zM4 8h16M4 12h16M4 16h16",
    prise: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 10v3M15 10v3",
    son: "M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM12 11a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 6.500v.010",
    thermo: "M12 3a2 2 0 0 0-2 2v9.300a4 4 0 1 0 4 0V5a2 2 0 0 0-2-2zM12 17v-6",
    ventilateur: "M12 12c0-4 1-7 3-7s3 3 0 5-3 2-3 2zm0 0c4 0 7 1 7 3s-3 3-5 0-2-3-2-3zm0 0c0 4-1 7-3 7s-3-3 0-5 3-2 3-2zm0 0c-4 0-7-1-7-3s3-3 5 0 2 3 2 3z",
    humidificateur: "M12 3c3 4 5 6.500 5 9.500a5 5 0 0 1-10 0C7 9.500 9 7 12 3z",
    aspirateur: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
    voix: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    lune: "M20 14.500A8 8 0 0 1 9.500 4a8 8 0 1 0 10.500 10.500z",
    ambiance: "M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800z",
    maison: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
    alerte: "M12 4l9 16H3zM12 10v5M12 17.500v.010",
    cadenas: "M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z",
    soleil: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19",
    placer: "M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3",
    aide: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM9.800 9.500a2.300 2.300 0 1 1 3.300 2.100c-.700.400-1.100.900-1.100 1.700M12 16.500v.010"
  };
  function icone(nom) {
    var NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ic");
    p.setAttribute("d", TRACES[Object.prototype.hasOwnProperty.call(TRACES, nom) ? nom : "voix"]);
    s.appendChild(p);
    return s;
  }
  function degres(v) { return v === null || v === undefined ? "–" : (Math.round(v * 10) / 10).toFixed(1).replace(".", ",") + "°"; }
  function heure(ms) { if (typeof ms !== "number") return ""; var d = new Date(ms); return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }
  function sansAccent(s) { return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }

  window.IgorDonnees = { vue: vue, plan: plan, tuile: tuile, alarme: alarme, appareils: appareils, el: el, vider: vider, icone: icone, degres: degres, heure: heure, sansAccent: sansAccent, PALETTE: PALETTE, TYPES: TYPES, MODES: MODES };
})();
