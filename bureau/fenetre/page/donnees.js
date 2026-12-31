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
      securite: { alarme: alarme(s.alarme), serrures: liste(s.serrures, 6).map(function (x) { x = objet(x); var nom = texte(x.nom, 60); return nom ? { id: texte(x.id, 14), commandable: x.commandable === true && !!x.id, nom: nom, etat: ETATS_SERRURE.indexOf(x.etat) >= 0 ? x.etat : "inconnue" } : null; }).filter(Boolean) },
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

  // ----- les onglets « Sécurité » et « Son » : le même second tri -----
  var GENRES = ["mouvement", "ouverture", "fumee", "gaz", "monoxyde", "eau"], AN_2100 = 4102444800000, LECTEUR = /^media_player\.[a-z0-9_]{1,100}$/;
  function parmi(v, l, sinon) { return l.indexOf(v) >= 0 ? v : sinon; }
  function securite(s) {
    s = objet(s);
    var c = s.camera && typeof s.camera === "object" ? s.camera : null, positions = c ? liste(c.positions, 6).filter(function (p) { return texte(p, 40) !== "" && texte(p, 40) === p; }) : [];
    return {
      alarme: alarme(s.alarme), depuis: nombre(s.depuis, 0, AN_2100),
      camera: c ? { nom: texte(c.nom, 40) || "Caméra", positions: positions, position: parmi(c.position, positions, null), masquee: typeof c.masquee === "boolean" ? c.masquee : null } : null,
      detecteurs: liste(s.detecteurs, 12).map(objet).filter(function (d) { return GENRES.indexOf(d.genre) >= 0; }).map(function (d) { return { genre: d.genre, nom: texte(d.nom, 40) || "Détecteur", etat: parmi(d.etat, ["detecte", "calme"], "indisponible"), depuis: nombre(d.depuis, 0, AN_2100) }; }),
      journal: liste(s.journal, 30).map(objet).filter(function (x) { return nombre(x.a, 0, AN_2100) !== null && (["armee", "desarmee", "declenchee"].indexOf(x.quoi) >= 0 || x.quoi === "detecte" && GENRES.indexOf(x.genre) >= 0); }).map(function (x) { return { quoi: x.quoi, a: x.a, genre: x.genre, nom: texte(x.nom, 40) || "Détecteur" }; })
    };
  }
  function enceinte(e) {
    e = objet(e);
    if (typeof e.lecteur !== "string" || !LECTEUR.test(e.lecteur)) return null;
    return { lecteur: e.lecteur, nom: texte(e.nom, 60) || "Enceinte", etat: parmi(e.etat, ["lecture", "pause", "arret"], "indisponible"), titre: texte(e.titre, 120), artiste: texte(e.artiste, 120), album: texte(e.album, 120),
      duree: nombre(e.duree, 0, 360000), position: nombre(e.position, 0, 360000), volume: nombre(e.volume, 0, 100), pochette: typeof e.pochette === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(e.pochette) ? e.pochette : null,
      groupe: liste(e.groupe, 20).filter(function (x) { return typeof x === "string" && LECTEUR.test(x); }) };
  }
  function musique(m) { m = objet(m); return { etat: enceinte(m.etat), lecteurs: liste(m.lecteurs, 20).map(enceinte).filter(Boolean), favori: m.favori === true }; }
  function elements(l) {
    return liste(l, 30).map(objet).filter(function (x) { return texte(x.nom, 120) && typeof x.uri === "string" && x.uri.length <= 300 && ["playlist", "album", "radio", "track", "artist"].indexOf(x.type) >= 0; })
      .map(function (x) { return { uri: x.uri, type: x.type, nom: texte(x.nom, 120), artiste: texte(x.artiste, 120), image: typeof x.image === "string" && /^[A-Za-z0-9_-]{16}$/.test(x.image) ? x.image : null }; });
  }
  function son(s) {
    s = objet(s); var b = objet(s.bluetooth);
    return { muet: s.muet === true, tele: nombre(s.tele, 0, 100), igor: nombre(s.igor, 0, 100), bluetooth: { actif: b.actif === true, appareils: liste(b.appareils, 12).map(objet).filter(function (x) { return typeof x.mac === "string" && /^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$/.test(x.mac) && texte(x.nom, 60); })
      .map(function (x) { return { mac: x.mac, nom: texte(x.nom, 60), connecte: x.connecte === true, batterie: nombre(x.batterie, 0, 100) }; }) } };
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
    maison: "M4 11l8-6.5 8 6.5v8.5h-5.5v-5.5h-5v5.5H4z",
    lieu: "M12 21c4.5-4.6 6.8-8 6.8-11a6.8 6.8 0 0 0-13.6 0c0 3 2.3 6.4 6.8 11zM9.6 10a2.4 2.4 0 1 0 4.8 0a2.4 2.4 0 1 0-4.8 0z",
    mobile: "M9 2.5h6a2.5 2.5 0 0 1 2.5 2.5v14a2.5 2.5 0 0 1 -2.5 2.5h-6a2.5 2.5 0 0 1 -2.5 -2.5v-14a2.5 2.5 0 0 1 2.5 -2.5zM11 18.5h2",
    bulle: "M4 5.5h16v10.5h-9.5l-4 3.5v-3.5h-2.5z",
    agenda: "M7 5.5h10a3 3 0 0 1 3 3v8.5a3 3 0 0 1 -3 3h-10a3 3 0 0 1 -3 -3v-8.5a3 3 0 0 1 3 -3zM4 10h16M8.5 3.5v4M15.5 3.5v4",
    notes: "M6 3.5h8.5l4 4v13h-12.5zM14 3.5v4.5h4.5M9 12h6.5M9 16h4.5",
    cloche: "M6 16.5c1-1.3 1.3-2.8 1.3-5.3a4.7 4.7 0 0 1 9.4 0c0 2.5.3 4 1.3 5.3zM10.3 19.5a2 2 0 0 0 3.4 0",
    courbe: "M4 4v16h16M7.5 15l4-5 3 3 5-6.5",
    journal: "M6.5 4.5h11a2.5 2.5 0 0 1 2.5 2.5v10a2.5 2.5 0 0 1 -2.5 2.5h-11a2.5 2.5 0 0 1 -2.5 -2.5v-10a2.5 2.5 0 0 1 2.5 -2.5zM8 9h8M8 12.5h8M8 16h5",
    souvenir: "M4 12a8 8 0 1 0 16 0a8 8 0 1 0 -16 0zM12 8v4.5l3 1.5",
    serveur: "M5.5 4h13a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1 -1.5 1.5h-13a1.5 1.5 0 0 1 -1.5 -1.5v-4a1.5 1.5 0 0 1 1.5 -1.5zM5.5 13h13a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1 -1.5 1.5h-13a1.5 1.5 0 0 1 -1.5 -1.5v-4a1.5 1.5 0 0 1 1.5 -1.5zM7.5 7.5h.01M7.5 16.5h.01M11 7.5h5.5M11 16.5h5.5",
    euro: "M17.5 6.5a7 7 0 1 0 0 11M4 10.5h9M4 13.5h9",
    reglages: "M4 8h9M17 8h3M4 16h3M11 16h9M13 8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0zM7 16a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z",
    lampe: "M9.2 17.5h5.6M10.2 20.5h3.6M8.9 14.6a6 6 0 1 1 6.2 0c-.6.5-.9 1.2-.9 1.9H9.8c0-.7-.3-1.4-.9-1.9z",
    volet: "M6 3.5h12a2 2 0 0 1 2 2v13a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-13a2 2 0 0 1 2 -2zM4 8h16M4 12h16M4 16h16",
    thermo: "M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z",
    lune: "M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z",
    soleil: "M8.2 12a3.8 3.8 0 1 0 7.6 0a3.8 3.8 0 1 0 -7.6 0zM12 3.5v1.6M12 18.9v1.6M3.5 12h1.6M18.9 12h1.6M6 6l1.1 1.1M16.9 16.9L18 18M18 6l-1.1 1.1M7.1 16.9L6 18",
    ecran: "M6 5h12a2.5 2.5 0 0 1 2.5 2.5v6.5a2.5 2.5 0 0 1 -2.5 2.5h-12a2.5 2.5 0 0 1 -2.5 -2.5v-6.5a2.5 2.5 0 0 1 2.5 -2.5zM9 20h6",
    bouclier: "M12 3.5l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9v-5z",
    cadenas: "M8.5 10.5h7a3 3 0 0 1 3 3v3.5a3 3 0 0 1 -3 3h-7a3 3 0 0 1 -3 -3v-3.5a3 3 0 0 1 3 -3zM8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5",
    prise: "M12 3.8v7.7M7.3 6.8a7.3 7.3 0 1 0 9.4 0",
    musique: "M4 18a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0zM15 16a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0zM9 18V6l11-2v12",
    son: "M9 2.5h6a3 3 0 0 1 3 3v13a3 3 0 0 1 -3 3h-6a3 3 0 0 1 -3 -3v-13a3 3 0 0 1 3 -3zM8.8 14.5a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0 -6.4 0zM12 6.8h.01",
    ventilateur: "M12 12c0-4 1-7 3-7s3 3 0 5-3 2-3 2zm0 0c4 0 7 1 7 3s-3 3-5 0-2-3-2-3zm0 0c0 4-1 7-3 7s-3-3 0-5 3-2 3-2zm0 0c-4 0-7-1-7-3s3-3 5 0 2 3 2 3z",
    humidificateur: "M12 3c3 4 5 6.500 5 9.500a5 5 0 0 1-10 0C7 9.500 9 7 12 3z",
    aspirateur: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
    voix: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    ambiance: "M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800z",
    alerte: "M12 4l9 16H3zM12 10v5M12 17.500v.010",
    jouer: "M8 5.5v13l10.500-6.500z", pause: "M8.500 5.500v13M15.500 5.500v13", suivant: "M6 6v12l8.500-6zM18 6v12", precedent: "M18 6v12l-8.500-6zM6 6v12",
    camera: "M3.500 7.500h11v9h-11zM14.500 11l6-3v8l-6-3z", bluetooth: "M7.500 7.500l9 9-4.500 4.500V3l4.500 4.500-9 9", loupe: "M4.500 10.500a6 6 0 1 0 12 0a6 6 0 1 0 -12 0zM15 15l5 5",
    coeur: "M12 20s-7.500-4.600-7.500-10A4.200 4.200 0 0 1 12 7.400 4.200 4.200 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10z", porte: "M6 20.500v-17h12v17M3.500 20.500h17M14.500 12h.010",
    mouvement: "M11.200 4.800a1.800 1.800 0 1 0 3.600 0a1.800 1.800 0 1 0 -3.600 0zM9 21l2.500-6-2-2.500 1.500-5 3.500 2.500h3M12 13l3 3v5M7 11.500l2-3 2-1",
    oeil: "M3 12s3.500-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6zM9.500 12a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0 -5 0z", oeilbarre: "M3 12s3.500-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6zM4 20L20 4",
    placer: "M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"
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
  // L'état d'un appareil, dans les mots du bureau : un mot, une majuscule (« Éteinte », « Ouvert », « 70 % »).
  function etat(t) { if (t.texte === "indisponible") return "Hors ligne"; return t.texte ? t.texte.charAt(0).toUpperCase() + t.texte.slice(1) : ""; }
  // Pendant que l'ordre part : où va l'appareil (« Ouverture… »), sans rien affirmer de plus.
  function enCours(t, vers) { return t.type === "volet" ? (vers ? "Ouverture…" : "Fermeture…") : vers ? "Allumage…" : "Extinction…"; }
  function sansAccent(s) { return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }

  window.IgorDonnees = { vue: vue, plan: plan, tuile: tuile, alarme: alarme, securite: securite, musique: musique, elements: elements, son: son, appareils: appareils, el: el, vider: vider, icone: icone, degres: degres, etat: etat, enCours: enCours, heure: heure, sansAccent: sansAccent, PALETTE: PALETTE, TYPES: TYPES, MODES: MODES };
})();
