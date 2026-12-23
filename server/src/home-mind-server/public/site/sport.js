/*
 * La page « Sport » du site (croquis 84, panneau 9 : la séance en grand écran) : les séances de la montre
 * à gauche (la semaine, la liste, les records), la séance choisie à droite : le tracé sur la carte d'Igor
 * (Mapbox quand igor-geo donne son jeton public, sinon un tracé dessiné ici), coloré selon l'effort,
 * l'allure, la pente, l'altitude ou la cadence ; les chiffres, les courbes avec un curseur commun qui
 * fait bouger le point sur la carte, le temps par zone, les tours, les portions refaites ; l'export FIT
 * et GPX ; l'effacement. Chaque séance porte son type (nom français et pictogramme dessiné pour Igor,
 * catalogue /site/activites.json par activites.js) ; à part et plus discrètes, les activités que la montre
 * a détectées seule (rien n'a été lancé), sous « Détecté par la montre ».
 * La montre complète (0.79.0) : D-, température du capteur, Training Effect, VO2max et récupération de la
 * séance, puissance (moyenne, max et courbe), longueurs, étapes d'un multisport et recharge solaire.
 * La carte Sport (croquis 95, 0.79.0) : la carte est dans sport-carte.js (Mapbox seul, relief 3D, fonds,
 * bornes, photos, « Tous mes passages »), ses calculs dans sport-calculs.js ; ici, le profil relié à la carte
 * dans les deux sens, la couleur selon la mesure (le défaut selon le sport, le choix retenu par sport), les
 * portions de la sortie (chaque kilomètre, les montées de plus de 30 m) et les photos (voir, retirer).
 * Routes : /site/api/montre/* (site/app-montre.ts, montre-photos.ts, montre-passages.ts), /site/geo/mapbox (la carte).
 * Tout le texte passe par textContent ; aucun HTML n'est fabriqué à partir d'une réponse.
 */
(function () {
  "use strict";
  var C = window.Coeur, A = window.Activites, el = C.el, ico = C.ico, bouton = C.bouton;
  var SVG = "http://www.w3.org/2000/svg";
  var ONGLETS = [["sante", "Santé", "/site/sante"], ["sport", "Sport", "/site/sport"]];
  var SPORTS = { course: ["Course", "run"], trail: ["Trail", "run"], marche: ["Marche", "walk"], randonnee: ["Randonnée", "hiking"], velo: ["Vélo", "bike"], vtt: ["VTT", "bike"], natation: ["Natation", "swim"], salle: ["Salle", "dumbbell"], autre: ["Activité", "pulse"] };
  // Les catégories d'une séance (site/montre-etiquettes.ts) : une liste courte et fixe.
  var CATEGORIES = [["course", "Course"], ["velo", "Vélo"], ["randonnee", "Randonnée"], ["marche", "Marche"], ["natation", "Natation"], ["musculation", "Musculation"], ["autre", "Autre"]];
  var Z = ["#5aa9d6", "#7fb58f", "#e2c84a", "#e2a94a", "#e0372f"];
  var K = window.SportCalculs, SC = window.SportCarte;
  var METEO = { sunny: "ensoleillé", "clear-night": "nuit claire", partlycloudy: "éclaircies", cloudy: "nuageux", fog: "brouillard", rainy: "pluie", pouring: "forte pluie", snowy: "neige", "snowy-rainy": "pluie et neige", lightning: "orage", "lightning-rainy": "orage" };

  var c = C.cadre("sport", "Sport", ONGLETS);
  var etat = { seances: [], suite: null, records: [], choisie: null, s: null, mesure: "allure", photos: [], portion: null, detections: [] };
  /** Les activités détectées par la montre montrées : les 14 derniers jours. */
  var DETECTIONS_JOURS = 14;

  function sportDe(s) { return SPORTS[s] || SPORTS.autre; }
  function nomCategorie(k) { for (var i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i][0] === k) return CATEGORIES[i][1]; return "Autre"; }
  /** Le titre d'une séance : le nom choisi, sinon le nom de son type (« Squash », « Tactique »…). */
  function titreDe(s) { return s.nom || A.type(s).nom; }
  /** Le nom du profil de la montre, quand il dit autre chose que le type (un profil personnalisé). */
  function profilEnPlus(s) { return s.nomProfil && s.nomProfil.toLowerCase() !== A.type(s).nom.toLowerCase() && s.nomProfil !== s.nom ? s.nomProfil : null; }
  /** La catégorie, quand elle apprend quelque chose de plus que le titre (ni « Autre », ni le même mot). */
  function categorieEnPlus(s) { var n = nomCategorie(s.categorie); return (s.categorie === "autre" && !s.nom) || titreDe(s).toLowerCase().indexOf(n.toLowerCase()) === 0 ? null : n; }
  function dateIso(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function km(m) { return m == null ? "—" : (m / 1000).toLocaleString("fr-FR", { maximumFractionDigits: m < 10000 ? 2 : 1 }); }
  function hms(s) { if (s == null) return "—"; s = Math.round(s); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); }
  function allure(sKm) { return sKm == null || !isFinite(sKm) ? "—" : Math.floor(sKm / 60) + ":" + String(Math.round(sKm % 60)).padStart(2, "0"); }
  function hm(s) { var m = Math.round(s / 60); return Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0"); }
  function lundi() { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); }

  function charger(plus) {
    var q = "/montre/seances?n=50" + (plus && etat.suite ? "&avant=" + etat.suite : "");
    return C.api("GET", q).then(function (r) {
      var lues = (r.seances || []).filter(function (s) { return !A.sante(s); });
      etat.seances = plus ? etat.seances.concat(lues) : lues;
      etat.suite = r.suite; etat.records = r.records || [];
      // Au mur, on part de la liste des séances (la fiche s'ouvre au toucher, en plein écran) ; ailleurs, la plus récente.
      if (!etat.choisie && etat.seances.length && !MUR) return ouvrir(etat.seances[0].id);
      dessiner();
      // Le mur ouvre la fiche de la séance qu'il montrait (« Tout voir » de sa page Sport : #seance=<id>).
      var m = MUR && !plus && /^#seance=([a-z0-9_-]{1,80})$/.exec(window.location.hash);
      if (m) return ouvrir(m[1]);
    }, function (e) { C.echec(c, e); });
  }
  /** Au mur (page servie sous les onglets du mur) : la liste, ou la fiche en plein écran avec « Retour ». */
  var MUR = document.documentElement.classList.contains("mur");
  if (MUR) document.documentElement.classList.add("fiches");
  function fiche(ouverte) { if (!MUR) return; document.documentElement.toggleAttribute("data-fiche", ouverte); window.scrollTo(0, 0); }
  function ouvrir(id) {
    etat.choisie = id; fiche(true);
    return C.api("GET", "/montre/seance/" + encodeURIComponent(id)).then(function (s) {
      s = K.preparer(s);
      return chargerPhotos(s).then(function (photos) {
        if (etat.choisie !== id) return;
        etat.s = s; etat.mesure = mesureDe(s); etat.portion = null; etat.photos = photos;
        dessiner();
      });
    }, function (e) { C.toast(e.message); });
  }
  function chargerPhotos(s) {
    return C.api("GET", "/montre/seance/" + encodeURIComponent(s.id) + "/photos").then(function (r) { return r.photos || []; }, function () { return []; });
  }
  function stockage() { try { return window.localStorage; } catch (e) { return null; } }
  /** La mesure qui colore le tracé : celle retenue pour ce sport, sinon celle du sport, sinon la première disponible. */
  function mesureDe(s) {
    var m = K.mesureRetenue(s.sport, stockage());
    if (K.disponible(s, m)) return m;
    for (var i = 0; i < K.MESURES.length; i++) if (K.disponible(s, K.MESURES[i][0])) return K.MESURES[i][0];
    return m;
  }

  /* ---- le curseur commun : le profil, les courbes et la carte ---- */
  var curseurs = [], laCarte = null, curProfil = null, portionProfil = null, ancienne = null;
  function montrer(i) { curseurs.forEach(function (cb) { cb(i); }); if (laCarte) laCarte.curseur(i); }

  /* ---- les courbes, avec le curseur commun ---- */
  function courbes(parent, s) {
    var f = s.flux, idx = s._idx, T = f.t[f.t.length - 1] || 1;
    var defs = [
      ["Allure", "min/km", s._allure, "#5aa9d6", function (v) { return allure(v); }, true],
      ["Pouls", "bpm", f.bpm, "#e0372f", function (v) { return Math.round(v); }],
      ["Altitude", "m", f.alt, "#9a948a", function (v) { return Math.round(v); }],
      ["Cadence", s.sport === "velo" || s.sport === "vtt" ? "tr/min" : "pas/min", f.cadence, "#7fb58f", function (v) { return Math.round(v); }],
      ["Puissance", "W", f.puissance, "#e2a94a", function (v) { return Math.round(v); }],
    ];
    defs.forEach(function (d) {
      var vals = d[2]; if (!vals || vals.length !== f.t.length || !vals.some(function (v) { return v != null; })) return;
      var q = K.quantiles(vals); if (!q) return;
      var lo = q[0], hi = q[1]; if (hi - lo < 1e-6) { hi += 1; lo -= 1; } var marge = (hi - lo) * 0.15; lo -= marge; hi += marge;
      var g = el("div", "graphe", parent), gt = el("div", "gt", g); el("span", "", gt, d[0] + " · " + d[1]); var val = el("b", "", gt, "");
      var W = 600, H = 110, inv = d[5];
      var sv = document.createElementNS(SVG, "svg"); sv.setAttribute("viewBox", "0 0 " + W + " " + H); sv.setAttribute("class", "c"); sv.setAttribute("preserveAspectRatio", "none"); sv.setAttribute("role", "img"); sv.setAttribute("aria-label", d[0]); g.appendChild(sv);
      var Y = function (v) { var y = (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo); return (inv ? y : 1 - y) * (H - 8) + 4; };
      var path = "", ouvert = false;
      idx.forEach(function (i) { var v = vals[i]; if (v == null) { ouvert = false; return; } path += (ouvert ? "L" : "M") + (f.t[i] / T * W).toFixed(1) + "," + Y(v).toFixed(1); ouvert = true; });
      var a = document.createElementNS(SVG, "path"); a.setAttribute("d", path); a.setAttribute("fill", "none"); a.setAttribute("stroke", d[3]); a.setAttribute("stroke-width", "1.6"); a.setAttribute("stroke-linejoin", "round"); sv.appendChild(a);
      var ligne = document.createElementNS(SVG, "line"); ligne.setAttribute("class", "curseur"); ligne.setAttribute("y1", 0); ligne.setAttribute("y2", H); ligne.style.display = "none"; sv.appendChild(ligne);
      function bouger(ev) {
        var r = sv.getBoundingClientRect(), x = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) / r.width;
        montrer(K.chercher(f.t, Math.max(0, Math.min(1, x)) * T));
      }
      sv.addEventListener("mousemove", bouger); sv.addEventListener("touchmove", function (e) { bouger(e); e.preventDefault(); }, { passive: false });
      sv.addEventListener("mouseleave", function () { montrer(null); });
      curseurs.push(function (i) {
        if (i == null) { ligne.style.display = "none"; val.textContent = ""; return; }
        ligne.style.display = ""; var x = (f.t[i] / T * W).toFixed(1); ligne.setAttribute("x1", x); ligne.setAttribute("x2", x);
        val.textContent = vals[i] == null ? "—" : d[4](vals[i]) + " " + d[1] + " · " + hms(f.t[i]) + " · " + km(s._d[i]) + " km";
      });
    });
  }

  /* ---- l'export GPX (fabriqué ici, depuis le flux) ---- */
  function xml(t) { return String(t).replace(/[<>&'"]/g, function (ch) { return { "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[ch]; }); }
  function gpx(s) {
    var f = s.flux, l = ['<?xml version="1.0" encoding="UTF-8"?>', '<gpx version="1.1" creator="Igor" xmlns="http://www.topografix.com/GPX/1/1">', "<trk><name>" + xml(titreDe(s) + " " + C.jourCourt(s.debut)) + "</name><trkseg>"];
    for (var i = 0; i < f.t.length; i++) {
      if (f.lat[i] == null || f.lon[i] == null) continue;
      l.push('<trkpt lat="' + Number(f.lat[i]).toFixed(7) + '" lon="' + Number(f.lon[i]).toFixed(7) + '">' + (f.alt[i] != null ? "<ele>" + Number(f.alt[i]).toFixed(1) + "</ele>" : "") + "<time>" + new Date(s.debut + f.t[i] * 1000).toISOString() + "</time></trkpt>");
    }
    l.push("</trkseg></trk></gpx>");
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([l.join("\n")], { type: "application/gpx+xml" })); a.download = s.id + ".gpx";
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /** Renommer une séance et la ranger dans une catégorie (demande 9) : gardés par le site, revus par le téléphone. */
  function renommer(s) {
    C.dialogue(function (b, fermer) {
      el("h3", "", b, "Renommer la séance");
      el("p", "", b, sportDe(s.sport)[0] + " du " + C.dateLongue(s.debut) + ". Laissez le nom vide pour reprendre celui du sport.");
      var nom = el("input", null, b); nom.type = "text"; nom.maxLength = 60; nom.value = s.nom || ""; nom.placeholder = sportDe(s.sport)[0];
      nom.setAttribute("aria-label", "Nom de la séance");
      var sel = el("select", null, b); sel.setAttribute("aria-label", "Catégorie");
      CATEGORIES.forEach(function (k) { var o = el("option", null, sel, k[1]); o.value = k[0]; if (k[0] === s.categorie) o.selected = true; });
      var err = el("div", "erreur", b), pied = el("div", "dfoot", b);
      bouton("Annuler", "", pied, null, fermer);
      bouton("Garder", "", pied, "check", function () {
        var v = nom.value.replace(/\s+/g, " ").trim();
        C.api("POST", "/montre/seance/" + encodeURIComponent(s.id) + "/nom", { nom: v || null, categorie: sel.value }).then(function (r) {
          fermer();
          etat.seances.forEach(function (x) { if (x.id === s.id) { x.nom = r.nom; x.categorie = r.categorie; } });
          if (etat.s && etat.s.id === s.id) { etat.s.nom = r.nom; etat.s.categorie = r.categorie; }
          dessiner();
        }, function (e) { err.textContent = e.message; });
      });
      nom.focus();
    });
  }

  function effacer(s) {
    C.dialogue(function (b, fermer) {
      el("h3", "", b, "Effacer cette séance ?");
      el("p", "", b, titreDe(s) + " du " + C.dateLongue(s.debut) + " : la séance et son fichier FIT sont effacés du site d'Igor, sans retour.");
      var err = el("div", "erreur", b), pied = el("div", "dfoot", b);
      bouton("Annuler", "", pied, null, fermer);
      bouton("Effacer", "red", pied, "delete-outline", function () {
        C.api("DELETE", "/montre/seance/" + encodeURIComponent(s.id)).then(function () {
          fermer(); C.toast("Séance effacée."); etat.choisie = null; etat.s = null; fiche(false); charger();
        }, function (e) { err.textContent = e.message; });
      });
    });
  }

  /* ---- la colonne de gauche ---- */
  function mini(parent, s) {
    var sv = document.createElementNS(SVG, "svg"); sv.setAttribute("viewBox", "0 0 34 34"); sv.setAttribute("class", "mini"); sv.setAttribute("aria-hidden", "true"); parent.appendChild(sv);
    var a = s.apercu || [];
    if (a.length < 2) { var g = A.picto(s, 22); g.setAttribute("x", 6); g.setAttribute("y", 6); g.style.color = "#9a948a"; sv.appendChild(g); return; }
    var la = a.map(function (p) { return p[0]; }), lo = a.map(function (p) { return p[1]; });
    var a0 = Math.min.apply(null, la), a1 = Math.max.apply(null, la), o0 = Math.min.apply(null, lo), o1 = Math.max.apply(null, lo), k = Math.cos(a0 * Math.PI / 180);
    var e = 28 / Math.max((o1 - o0) * k, a1 - a0, 1e-6);
    var d = a.map(function (p, i) { return (i ? "L" : "M") + (17 + (p[1] - (o0 + o1) / 2) * k * e).toFixed(1) + "," + (17 - (p[0] - (a0 + a1) / 2) * e).toFixed(1); }).join("");
    var path = document.createElementNS(SVG, "path"); path.setAttribute("d", d); path.setAttribute("fill", "none"); path.setAttribute("stroke", "#e2a94a"); path.setAttribute("stroke-width", "2"); path.setAttribute("stroke-linecap", "round"); path.setAttribute("stroke-linejoin", "round"); sv.appendChild(path);
  }
  function gauche() {
    C.vider(c.tri); C.vider(c.pied);
    var l0 = lundi(), sem = etat.seances.filter(function (s) { return s.debut >= l0; });
    var b = el("div", "semaine-b", c.tri); el("div", "lb", b, "Cette semaine");
    var v = el("div", "vals", b);
    var x = el("span", "", v, km(sem.reduce(function (t, s) { return t + (s.distanceM || 0); }, 0))); el("small", "", x, "km");
    el("span", "", v, hm(sem.reduce(function (t, s) { return t + s.dureeS; }, 0)));
    el("div", "lb", b, sem.length ? sem.length + (sem.length > 1 ? " séances" : " séance") : "aucune séance depuis lundi");
    x = el("span", "", v, "+" + C.nombre(sem.reduce(function (t, s) { return t + (s.dPlus || 0); }, 0))); el("small", "", x, "m");
    C.section(c.tri, "Séances");
    etat.seances.forEach(function (s) {
      var on = s.id === etat.choisie;
      var bt = bouton("", "seance-l" + (on ? " on" : ""), c.tri, null, function () { ouvrir(s.id); });
      if (on) bt.setAttribute("aria-current", "true");
      mini(bt, s);
      var m = el("span", "m", bt); el("span", "t", m, titreDe(s)); el("span", "s", m, (categorieEnPlus(s) ? categorieEnPlus(s) + " · " : "") + C.quand(s.debut) + " · " + hms(s.dureeS) + (s.allureMoyS && s.gps ? " · " + allure(s.allureMoyS) + "/km" : ""));
      var kk = el("span", "km", bt, s.distanceM != null ? km(s.distanceM) : String(Math.round(s.dureeS / 60))); el("small", "mute", kk, s.distanceM != null ? " km" : " min");
    });
    if (etat.suite) bouton("Séances plus anciennes", "lien", c.tri, "chevron-right", function () { charger(true); }).style.margin = "8px 10px";
    detectees();
    // Les records du mot « autre » mêlent des activités sans rapport (tactique, jeux…) : pas de record pour eux.
    var rs = etat.records.filter(function (r) { return r.sport !== "autre" && (r.temps["5000"] || r.distanceM); }).slice(0, 3);
    if (rs.length) {
      var t = el("div", "", c.pied); ico("trophy-outline", 13, t); t.appendChild(document.createTextNode(" Records"));
      rs.forEach(function (r) {
        var p = [sportDe(r.sport)[0]];
        if (r.temps["5000"]) p.push("5 km " + hms(r.temps["5000"].valeur));
        if (r.temps["10000"]) p.push("10 km " + hms(r.temps["10000"].valeur));
        if (r.distanceM) p.push("plus longue " + km(r.distanceM.valeur) + " km");
        el("div", "who", c.pied, p.join(" · "));
      });
    }
  }

  /* ---- détecté par la montre : à part, plus discret, rien n'a été lancé ---- */
  function chargerDetections() {
    var a = new Date(), de = new Date(); de.setDate(de.getDate() - (DETECTIONS_JOURS - 1));
    return C.api("GET", "/montre/detections?de=" + dateIso(de) + "&a=" + dateIso(a)).then(function (r) {
      etat.detections = (r.detections || []).slice().reverse();
    }, function () { etat.detections = []; });
  }
  function detectees() {
    if (!etat.detections.length) return;
    var sec = C.section(c.tri, "Détecté par la montre"); sec.title = "Activités que la montre a remarquées seule, sans séance lancée";
    var box = el("div", "detectees", c.tri);
    etat.detections.slice(0, 12).forEach(function (d) {
      var l = el("div", "detectee", box);
      A.picto(d.type, 16, l);
      el("span", "t", l, A.type(d.type).nom + " · " + Math.round(d.dureeS / 60) + " min");
      el("span", "s", l, C.quand(d.debut));
    });
    if (etat.detections.length > 12) el("div", "detectee s", box, "et " + (etat.detections.length - 12) + " de plus");
  }

  /* ---- la séance ---- */
  function droite() {
    C.vider(c.chips); C.vider(c.actions); C.vider(c.contenu);
    // La carte d'avant est fermée (Mapbox garde sinon son contexte WebGL).
    if (ancienne && ancienne._carte) { try { ancienne._carte.remove(); } catch (e) { /* rien */ } ancienne._carte = null; }
    curseurs = []; laCarte = null; curProfil = null; portionProfil = null; ancienne = etat.s;
    var s = etat.s;
    if (!s) {
      c.titre.textContent = "Sport";
      var v = el("div", "vide", c.contenu); C.oeil(36, v);
      el("h3", "", v, "Aucune séance pour l'instant");
      el("div", "", v, "Les séances enregistrées par la montre arrivent ici par l'application Igor du téléphone.");
      return;
    }
    c.titre.textContent = titreDe(s) + (s.distanceM != null ? " · " + km(s.distanceM) + " km" : " · " + hms(s.dureeS));
    C.chip(c.chips, C.dateLongue(s.debut), "", "calendar-month-outline");
    var ty = C.chip(c.chips, A.type(s).nom); ty.insertBefore(A.picto(s, 13), ty.firstChild);
    var pr = profilEnPlus(s); if (pr) C.chip(c.chips, "profil « " + pr + " »", "");
    if (categorieEnPlus(s) && categorieEnPlus(s).toLowerCase() !== A.type(s).nom.toLowerCase()) C.chip(c.chips, categorieEnPlus(s), "", sportDe(s.sport)[1]);
    if (s.meteo) C.chip(c.chips, (s.meteo.temp != null ? Math.round(s.meteo.temp) + " °C" : "") + (s.meteo.condition ? (s.meteo.temp != null ? " · " : "") + (METEO[s.meteo.condition] || s.meteo.condition) : "") + (s.meteo.vent != null ? " · vent " + Math.round(s.meteo.vent) + " km/h" : ""), "", "weather-partly-cloudy");
    if (!s.gps) C.chip(c.chips, "sans GPS", "amb");
    if (s.solaireIntensite != null) C.chip(c.chips, "soleil " + Math.round(s.solaireIntensite) + " %" + (s.gainBatterieS ? " · " + batterieGagnee(s.gainBatterieS) + " de batterie gagnées" : ""), "", "lightning-bolt-outline");
    if (s.fitId) { var a = el("a", "", c.actions); a.href = "/site/api/montre/fit/" + encodeURIComponent(s.fitId); a.download = s.fitId + ".fit"; var bf = bouton("FIT", "", a, "download-outline"); bf.tabIndex = -1; a.title = "Exporter le fichier FIT"; }
    if (s.gps) bouton("GPX", "", c.actions, "download-outline", function () { gpx(s); }).title = "Exporter en GPX";
    bouton("Renommer", "", c.actions, "pencil-outline", function () { renommer(s); }).title = "Renommer la séance et choisir sa catégorie";
    bouton("", "ib", c.actions, "delete-outline", function () { effacer(s); }).setAttribute("aria-label", "Effacer la séance");

    var g = el("div", "seance-g", c.contenu);
    var gch = el("div", "", g), dr = el("div", "", g);
    laCarte = SC.carte(gch, s, {
      classeur: K.classeur(s, etat.mesure), survol: montrer, bulle: function (i) { return bulle(s, i); },
      photos: etat.photos.map(function (ph) { return { photo: ph, place: K.placerPhoto(ph, s) }; }).filter(function (x) { return x.place; }),
      urlPhoto: function (ph) { return urlPhoto(s, ph); }, ouvrirPhoto: function (ph) { voirPhoto(s, ph); },
      chargerPassages: function () {
        return C.api("GET", "/montre/passages?sport=" + encodeURIComponent(s.activite || A.type(s).cle) + "&jours=3650").then(function (r) { return r.traces || []; });
      },
    });
    curseurs.push(function (i) { if (curProfil) curProfil(i); });
    profil(el("div", "", gch), s);
    photosSortie(gch, s);
    var ch = el("div", "chiffres", dr);
    function chiffre(lb, v, u) { var d = el("div", "", ch); el("div", "lb", d, lb); var x = el("div", "v", d, v); if (u) el("small", "", x, u); }
    chiffre("distance", km(s.distanceM), "km"); chiffre("temps", hms(s.dureeS)); chiffre("pouls moyen", s.poulsMoy != null ? String(s.poulsMoy) : "—", "bpm"); chiffre("dénivelé", s.dPlus != null ? "+" + Math.round(s.dPlus) : "—", "m");
    chiffre("allure", allure(s.allureMoyS), "/km"); chiffre("pouls max", s.poulsMax != null ? String(s.poulsMax) : "—", "bpm"); chiffre("cadence", s.cadenceMoy != null ? String(s.cadenceMoy) : "—"); chiffre("calories", s.calories != null ? C.nombre(s.calories) : "—", "kcal");
    if (s.dMoins != null) chiffre("descente", "−" + Math.round(s.dMoins), "m");
    var tc = capteurTemp(s.flux);
    if (tc) chiffre("température", String(tc.moy), "°C");
    if (s.puissanceMoy != null) chiffre("puissance moy.", String(s.puissanceMoy), "W");
    if (s.puissanceMax != null) chiffre("puissance max", String(s.puissanceMax), "W");
    if (s.longueurs != null) chiffre("longueurs", C.nombre(s.longueurs));
    mesuresMontre(dr, s);
    courbes(dr, s);
    var tz = s.zonesS || [], tot = tz.reduce(function (t, x) { return t + x; }, 0);
    if (tot > 0) {
      var gz = el("div", "graphe", dr), gt = el("div", "gt", gz); el("span", "", gt, "Temps par zone"); el("b", "", gt, "max " + s.zonesMax + " bpm");
      var zs = el("div", "zones", gz);
      ["repos", "léger", "modéré", "intense", "max"].forEach(function (nom, i) {
        var z = el("div", "z", zs); el("span", "", z, nom); var bb = el("span", "b", z); bb.style.background = Z[i]; bb.style.width = Math.max(1, tz[i] / tot * 100) + "%"; el("span", "r", z, hms(tz[i]));
      });
    }
    if (s.tours && s.tours.length > 1) {
      var tr = el("div", "tours", dr); el("span", "", tr, "Tours : ");
      s.tours.slice(0, 40).forEach(function (t, i) { if (i) tr.appendChild(document.createTextNode(" · ")); el("b", "", tr, t.distanceM ? allure(t.dureeS / t.distanceM * 1000) : hms(t.dureeS)); });
    }
    etapes(dr, s);
    portionsSortie(dr, s);
    if (s.portions && s.portions.length) {
      C.section(dr, "Portions refaites", "map-marker-path");
      s.portions.slice(0, 8).forEach(function (p) {
        var mien = p.passages.filter(function (x) { return x.seance === s.id; })[0], meilleur = p.meilleur.seance === s.id;
        var l = el("div", "ligne", dr); l.style.cursor = "default";
        var ic = el("span", "ico", l); ico(meilleur ? "trophy-outline" : "map-marker-path", 18, ic); if (meilleur) ic.style.color = "var(--amber)";
        var m = el("div", "m", l); el("div", "t", m, "Portion de " + C.nombre(p.longueurM) + " m · " + p.passages.length + " passages");
        el("div", "s", m, (mien ? "aujourd'hui " + hms(mien.tempsS) + " · " : "") + (meilleur ? "votre meilleur passage" : "meilleur " + hms(p.meilleur.tempsS)));
      });
    }
  }

  /* ---- la montre complète (0.79.0) ---- */
  function batterieGagnee(sec) { var m = Math.round(sec / 60); return m >= 60 ? Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") : m + " min"; }
  /** La température du capteur de la montre pendant la séance : moyenne, min et max ; null sans mesure. */
  function capteurTemp(f) {
    var v = (f.temp || []).filter(function (x) { return x != null && isFinite(x); });
    if (!v.length) return null;
    var tot = v.reduce(function (a, b) { return a + b; }, 0);
    return { moy: Math.round(tot / v.length), min: Math.round(Math.min.apply(null, v)), max: Math.round(Math.max.apply(null, v)) };
  }
  var TE = ["aucun effet", "récupération", "entretien", "progrès", "net progrès", "surcharge"];
  function libelleTe(v) { return TE[Math.max(0, Math.min(5, Math.floor(v)))]; }
  /** Ce que la montre a calculé pour la séance : Training Effect, VO2max, récupération. */
  function mesuresMontre(parent, s) {
    if ([s.teAerobie, s.teAnaerobie, s.vo2max, s.recuperationH].every(function (v) { return v == null; })) return;
    var ch = el("div", "chiffres", parent);
    function chiffre(lb, v, u, sous) { var d = el("div", "", ch); el("div", "lb", d, lb); var x = el("div", "v", d, v); if (u) el("small", "", x, u); if (sous) el("div", "lb", d, sous); }
    if (s.teAerobie != null) chiffre("effet aérobie", s.teAerobie.toLocaleString("fr-FR", { maximumFractionDigits: 1 }), "/5", libelleTe(s.teAerobie));
    if (s.teAnaerobie != null) chiffre("effet anaérobie", s.teAnaerobie.toLocaleString("fr-FR", { maximumFractionDigits: 1 }), "/5", libelleTe(s.teAnaerobie));
    if (s.vo2max != null) chiffre("VO2max", String(Math.round(s.vo2max)));
    if (s.recuperationH != null) chiffre("récupération", String(s.recuperationH), "h");
  }
  /** Les étapes d'un multisport, dans l'ordre : type, durée, distance, pouls. */
  function etapes(parent, s) {
    if (!s.etapes || !s.etapes.length) return;
    C.section(parent, "Étapes", "map-marker-path");
    s.etapes.forEach(function (e, i) {
      var l = el("div", "ligne", parent); l.style.cursor = "default";
      var ic = el("span", "ico", l); A.picto(e, 18, ic);
      var m = el("div", "m", l); el("div", "t", m, (i + 1) + ". " + A.type(e).nom);
      el("div", "s", m, [hms(e.dureeS), e.distanceM != null ? km(e.distanceM) + " km" : "", e.poulsMoy != null ? e.poulsMoy + " bpm" : ""].filter(Boolean).join(" · "));
    });
  }

  /* ---- la carte Sport (croquis 95) : la bulle, le profil, les portions, les photos ---- */
  function virg(x) { return String(x).replace(".", ","); }
  function velo(s) { return s.sport === "velo" || s.sport === "vtt"; }
  /** Ce que dit la bulle de la carte au point i : « km 3,6 · 5:49/km · 146 bpm · 868 m ». */
  function bulle(s, i) {
    var f = s.flux, p = ["km " + km(s._d[i])];
    if (velo(s) && s._vitesse[i] != null) p.push(virg(s._vitesse[i].toFixed(1)) + " km/h");
    else if (s._allure[i] != null) p.push(allure(s._allure[i]) + "/km");
    if (f.bpm && f.bpm[i] != null) p.push(Math.round(f.bpm[i]) + " bpm");
    if (f.puissance && f.puissance[i] != null) p.push(Math.round(f.puissance[i]) + " W");
    if (f.alt && f.alt[i] != null) p.push(Math.round(f.alt[i]) + " m");
    return p.join(" · ");
  }
  /** Une valeur de la mesure, pour les bouts de l'échelle. */
  function valeurMesure(m, v) {
    if (m === "allure") return allure(-v) + "/km";
    if (m === "pouls") return Math.round(v) + " bpm";
    if (m === "altitude") return Math.round(v) + " m";
    if (m === "vitesse") return virg(v.toFixed(1)) + " km/h";
    if (m === "puissance") return Math.round(v) + " W";
    return virg(Math.round(v)) + " %";
  }

  /**
   * Le profil sous la carte : l'altitude (sinon la mesure) le long de la distance, rempli des couleurs de la
   * mesure ; le choix de la mesure (retenu par sport) ; passer dessus place le repère sur la carte et le
   * curseur des courbes, passer sur le tracé place le curseur ici.
   */
  function profil(boite, s) {
    C.vider(boite);
    var p = el("div", "profil", boite), tete = el("div", "pt", p);
    var seg = el("div", "seg", tete); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Couleur du tracé");
    K.MESURES.forEach(function (m) {
      if (!K.disponible(s, m[0])) return;
      var b = bouton(m[1], etat.mesure === m[0] ? "on" : "", seg, null, function () {
        etat.mesure = m[0]; K.retenir(s.sport, m[0], stockage());
        if (laCarte) laCarte.couleur(K.classeur(s, m[0]));
        profil(boite, s);
      });
      b.setAttribute("aria-pressed", String(etat.mesure === m[0]));
    });
    var vals = K.valeurs(s, etat.mesure), q = etat.mesure === "pente" ? null : K.quantiles(vals), cl = K.classeur(s, etat.mesure);
    var ech = el("div", "echelle num", tete);
    el("span", "", ech, q ? valeurMesure(etat.mesure, q[0]) : K.LEGENDES[etat.mesure][0]);
    var grad = el("i", "", ech); grad.style.background = "linear-gradient(90deg, " + K.COULEURS.join(", ") + ")";
    el("span", "", ech, q ? valeurMesure(etat.mesure, q[1]) : K.LEGENDES[etat.mesure][1]);

    var f = s.flux, n = f.t.length, idx = s._idx;
    var alt = f.alt && f.alt.length === n && f.alt.some(function (v) { return v != null; }) ? f.alt : null;
    var haut = alt || (vals.some(function (v) { return v != null && isFinite(v); }) ? vals : null);
    if (!haut || n < 2) { el("div", "sans-profil", p, "Pas de profil pour cette séance."); return; }
    var parDist = s._d[n - 1] > 50, X0 = parDist ? s._d : f.t, x0 = X0[0], tot = X0[n - 1] - x0 || 1;
    var hv = idx.map(function (i) { return haut[i]; }).filter(function (v) { return v != null && isFinite(v); });
    var lo = Math.min.apply(null, hv), hi = Math.max.apply(null, hv); if (hi - lo < 10) { hi += 5; lo -= 5; } var marge = (hi - lo) * 0.12; lo -= marge; hi += marge;
    var W = 1000, H = 150;
    var X = function (i) { return (X0[i] - x0) / tot * W; }, Y = function (v) { return H - (v - lo) / (hi - lo) * H; };
    var zone = el("div", "pz", p);
    function nn(tag, attrs, parent) { var x = document.createElementNS(SVG, tag); for (var a in attrs) x.setAttribute(a, attrs[a]); if (parent) parent.appendChild(x); return x; }
    var sv = nn("svg", { viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", role: "img", "aria-label": "Profil de la séance, coloré selon " + etat.mesure }, zone);
    var defs = nn("defs", {}, sv), lg = nn("linearGradient", { id: "igor-profil", x1: "0", x2: "1", y1: "0", y2: "0" }, defs);
    var pas = Math.max(1, Math.ceil(idx.length / 240));
    for (var k = 0; k < idx.length; k += pas) nn("stop", { offset: ((X0[idx[k]] - x0) / tot).toFixed(4), "stop-color": K.couleur(cl(idx[k])) }, lg);
    var bande = nn("rect", { y: 0, height: H, fill: "#ece7de", "fill-opacity": 0.12 }, sv); bande.style.display = "none";
    var dArea = "", dLigne = "", premier = null, dernier = null;
    idx.forEach(function (i) {
      var v = haut[i]; if (v == null || !isFinite(v)) return;
      var pt = X(i).toFixed(1) + "," + Y(v).toFixed(1);
      dLigne += (dLigne ? "L" : "M") + pt; dArea += (dArea ? "L" : "M") + pt;
      if (premier == null) premier = X(i); dernier = X(i);
    });
    nn("path", { d: dArea + "L" + dernier.toFixed(1) + "," + H + "L" + premier.toFixed(1) + "," + H + "Z", fill: "url(#igor-profil)", "fill-opacity": 0.7 }, sv);
    nn("path", { d: dLigne, fill: "none", stroke: "#ece7de", "stroke-width": 1.5, "vector-effect": "non-scaling-stroke" }, sv);
    var ligne = nn("line", { class: "curseur", y1: 0, y2: H, "vector-effect": "non-scaling-stroke" }, sv); ligne.style.display = "none";
    var point = el("span", "pdot", zone); point.hidden = true;
    var axe = el("div", "axe num", p);
    if (parDist) K.bornes(s).forEach(function (b) { var t = el("span", "", axe, String(b.km)); t.style.left = (X(b.i) / W * 100) + "%"; });
    el("span", "unite", axe, parDist ? "km" : "temps");
    function bouger(ev) {
      var r = sv.getBoundingClientRect(), x = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) / r.width;
      montrer(K.chercher(X0, x0 + Math.max(0, Math.min(1, x)) * tot));
    }
    sv.addEventListener("mousemove", bouger);
    sv.addEventListener("touchmove", function (e) { bouger(e); e.preventDefault(); }, { passive: false });
    curProfil = function (i) {
      if (i == null || haut[i] == null) { ligne.style.display = "none"; point.hidden = true; return; }
      var x = X(i); ligne.style.display = ""; ligne.setAttribute("x1", x); ligne.setAttribute("x2", x);
      point.hidden = false; point.style.left = (x / W * 100) + "%"; point.style.top = (Y(haut[i]) / H * 100) + "%";
    };
    portionProfil = function (pp) {
      if (!pp) { bande.style.display = "none"; return; }
      bande.style.display = ""; bande.setAttribute("x", X(pp[0])); bande.setAttribute("width", Math.max(2, X(pp[1]) - X(pp[0])));
    };
    portionProfil(etat.portion);
  }

  /** Les portions de la sortie : les montées de plus de 30 m, puis chaque kilomètre ; toucher en met une en avant. */
  function portionsSortie(parent, s) {
    if (!s._gps) return;
    var mt = K.montees(s), kms = K.portionsKm(s).slice(0, 100);
    if (!mt.length && kms.length < 2) return;
    C.section(parent, "Portions de la sortie", "map-marker-path");
    var liste = el("div", "portions", parent), lignes = [];
    function ligne(titre, sous, valeur, de, a) {
      var b = bouton("", "portion", liste, null, function () {
        var deja = etat.portion && etat.portion[0] === de && etat.portion[1] === a;
        etat.portion = deja ? null : [de, a];
        lignes.forEach(function (x) { var on = !!etat.portion && x.de === de && x.a === a; x.b.classList.toggle("on", on); x.b.setAttribute("aria-pressed", String(on)); });
        if (laCarte) laCarte.portion(etat.portion ? de : null, a);
        if (portionProfil) portionProfil(etat.portion);
      });
      b.setAttribute("aria-pressed", "false");
      var m = el("span", "m", b); el("span", "t", m, titre); if (sous) el("span", "s", m, sous);
      el("span", "v num", b, valeur);
      lignes.push({ b: b, de: de, a: a });
    }
    mt.forEach(function (x) {
      ligne("Montée · km " + km(s._d[x.de]) + " à " + km(s._d[x.a]), "+" + x.gain + " m" + (x.penteMoy != null ? " · " + virg((Math.round(x.penteMoy * 10) / 10).toFixed(1)) + " %" : ""), hms(x.dureeS), x.de, x.a);
    });
    kms.forEach(function (x) {
      var rythme = x.allureS == null ? hms(x.dureeS) : velo(s) ? virg((3600 / x.allureS).toFixed(1)) + " km/h" : allure(x.allureS) + "/km";
      ligne("km " + x.km, x.dPlus ? "+" + x.dPlus + " m" : "", rythme, x.de, x.a);
    });
  }

  function urlPhoto(s, ph) { return "/site/api/montre/seance/" + encodeURIComponent(s.id) + "/photo/" + encodeURIComponent(ph.id); }
  /** Les photos de la sortie, en vignettes sous le profil (aussi celles qui n'ont pas de place sur le tracé). */
  function photosSortie(parent, s) {
    if (!etat.photos.length) return;
    C.section(parent, "Photos de la sortie", "image-outline");
    var box = el("div", "photos", parent);
    etat.photos.forEach(function (ph) {
      var b = bouton("", "vignette", box, null, function () { voirPhoto(s, ph); });
      b.setAttribute("aria-label", "Voir la photo");
      var im = el("img", "", b); im.alt = ""; im.loading = "lazy"; im.src = urlPhoto(s, ph);
    });
  }
  /** Une photo en grand, avec « Retirer » (elle est effacée du site d'Igor). */
  function voirPhoto(s, ph) {
    C.dialogue(function (b, fermer) {
      b.classList.add("photo-d");
      el("h3", "", b, "Photo de la sortie");
      var im = el("img", "photo-grande", b); im.alt = "Photo de la sortie"; im.src = urlPhoto(s, ph);
      var pl = K.placerPhoto(ph, s);
      el("p", "", b, pl && pl.i >= 0 ? (pl.parHeure ? "Placée à l'heure de la prise, au km " : "Prise au km ") + km(s._d[pl.i]) + "." : pl ? "Placée à sa position." : "Sans position ni heure : elle n'est pas placée sur la carte.");
      var err = el("div", "erreur", b), pied = el("div", "dfoot", b);
      bouton("Fermer", "", pied, null, fermer);
      bouton("Retirer", "red", pied, "delete-outline", function () {
        C.api("DELETE", "/montre/seance/" + encodeURIComponent(s.id) + "/photo/" + encodeURIComponent(ph.id)).then(function () {
          fermer(); C.toast("Photo retirée.");
          etat.photos = etat.photos.filter(function (x) { return x.id !== ph.id; });
          droite();
        }, function (e) { err.textContent = e.message; });
      }).title = "Retirer cette photo : elle est effacée du site d'Igor";
    });
  }

  function dessiner() {
    gauche(); droite();
    if (MUR && !c.titre.parentNode.parentNode.querySelector(".retour-liste")) {
      var mh = c.titre.parentNode.parentNode;
      mh.insertBefore(bouton("Retour", "retour-liste", null, "arrow-left", function () { fiche(false); }), mh.firstChild);
    }
  }
  Promise.all([A.pret, chargerDetections()]).then(function () { return charger(); }).then(function () { if (!etat.seances.length) dessiner(); });
})();
