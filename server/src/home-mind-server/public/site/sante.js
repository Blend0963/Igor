/*
 * La page « Santé » du site (croquis 84, la montre) : la journée (cœur, énergie, stress, pas, oxygène),
 * le sommeil (phases, les 7 dernières nuits), la semaine (pas, repos, charge, objectifs) et les réglages
 * de la montre. Le carnet est celui de la personne connectée ; les mesures viennent de la montre par le
 * téléphone. Routes : /site/api/montre/* (site/app-montre.ts). Tout le texte passe par textContent.
 * La montre complète (0.79.0) : sous la journée, l'activité (distance, montée, minutes d'intensité,
 * température, respiration, calories), la forme mesurée par la montre (VO2max, charge, récupération, VFC
 * de la nuit) et un bloc « Montre » (batterie, recharge solaire, dernière synchronisation, micrologiciel,
 * fichiers bruts gardés), lu par GET /montre/etat.
 */
(function () {
  "use strict";
  var C = window.Coeur, A = window.Activites, el = C.el, ico = C.ico, bouton = C.bouton;
  var SVG = "http://www.w3.org/2000/svg";
  var ONGLETS = [["sante", "Santé", "/site/sante"], ["sport", "Sport", "/site/sport"]];
  var STATUTS_VFC = { equilibre: "équilibrée", desequilibre: "déséquilibrée", bas: "basse", faible: "faible", aucun: "pas encore de statut" };
  var PHASES = { Profond: ["Profond", "var(--bleu)", 3], Leger: ["Léger", "#8cc6e6", 2], Paradoxal: ["Paradoxal", "var(--violet)", 1], Eveil: ["Éveil", "var(--amber)", 0] };

  var c = C.cadre("sante", "Santé", ONGLETS);
  var etat = { vue: "jour", r: null, reglages: null, nuit: 0 };

  function iso(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function aujourdhui() { return iso(new Date()); }
  function avant(date, n) { var d = new Date(date + "T12:00:00"); d.setDate(d.getDate() - n); return iso(d); }
  function duree(min) { if (min == null) return "—"; var h = Math.floor(min / 60), m = Math.round(min % 60); return h ? h + " h " + String(m).padStart(2, "0") : m + " min"; }
  function nb(v, s) { return v == null ? "—" : C.nombre(v) + (s || ""); }
  function jourNom(date) { var d = new Date(date + "T12:00:00"); return C.JOURS[d.getDay()]; }

  function charger() {
    var a = aujourdhui();
    // Les activités détectées seules par la montre et les aperçus santé : à part, jamais bloquants.
    var det = C.api("GET", "/montre/detections?de=" + avant(a, 6) + "&a=" + a).then(null, function () { return { detections: [], apercus: [] }; });
    // L'état de la montre : à part, jamais bloquant (un site d'avant ne l'a pas).
    var mo = C.api("GET", "/montre/etat").then(null, function () { return { etat: null, bruts: 0 }; });
    return Promise.all([C.api("GET", "/montre/resume?de=" + avant(a, 6) + "&a=" + a), C.api("GET", "/montre/reglages"), det, A.pret, mo]).then(function (x) {
      etat.r = x[0]; etat.reglages = x[1]; etat.det = x[2]; etat.montre = x[4] || { etat: null, bruts: 0 }; etat.nuit = Math.max(0, (x[0].nuits || []).length - 1); dessiner();
    }, function (e) { C.echec(c, e); });
  }

  /* ---- une courbe : des points {x (ms), y}, une couleur, l'aire dessous si demandé ---- */
  function courbe(parent, titre, valeur, points, opts) {
    opts = opts || {};
    var g = el("div", "graphe", parent);
    var gt = el("div", "gt", g); el("span", "", gt, titre); el("b", "", gt, valeur || "");
    var W = 600, H = 140, P = 4;
    var s = document.createElementNS(SVG, "svg"); s.setAttribute("viewBox", "0 0 " + W + " " + H); s.setAttribute("class", "c"); s.setAttribute("role", "img"); s.setAttribute("aria-label", titre);
    s.setAttribute("preserveAspectRatio", "none");
    g.appendChild(s);
    var pts = points.filter(function (p) { return p.y != null && isFinite(p.y); });
    if (pts.length < 2) { el("div", "note", g, "Pas assez de mesures."); return g; }
    var x0 = opts.x0 != null ? opts.x0 : pts[0].x, x1 = opts.x1 != null ? opts.x1 : pts[pts.length - 1].x;
    var ys = pts.map(function (p) { return p.y; });
    var y0 = opts.min != null ? opts.min : Math.min.apply(null, ys), y1 = opts.max != null ? opts.max : Math.max.apply(null, ys);
    if (y1 - y0 < 1e-6) { y1 += 1; y0 -= 1; }
    var X = function (x) { return P + (x - x0) / Math.max(1, x1 - x0) * (W - 2 * P); };
    var Y = function (y) { return H - P - (y - y0) / (y1 - y0) * (H - 2 * P); };
    for (var k = 1; k < 4; k++) { var l = document.createElementNS(SVG, "line"); l.setAttribute("class", "grille"); l.setAttribute("x1", 0); l.setAttribute("x2", W); l.setAttribute("y1", k * H / 4); l.setAttribute("y2", k * H / 4); s.appendChild(l); }
    // Un trou de plus de 20 min dans les mesures coupe la courbe (la montre n'était pas portée).
    var d = "", prec = null;
    pts.forEach(function (p) { d += (prec && p.x - prec.x < 20 * 60000 ? "L" : "M") + X(p.x).toFixed(1) + "," + Y(p.y).toFixed(1); prec = p; });
    if (opts.aire) {
      var a = document.createElementNS(SVG, "path");
      a.setAttribute("d", d + "L" + X(pts[pts.length - 1].x).toFixed(1) + "," + H + "L" + X(pts[0].x).toFixed(1) + "," + H + "Z");
      a.setAttribute("fill", opts.couleur); a.setAttribute("opacity", "0.16"); s.appendChild(a);
    }
    var ligne = document.createElementNS(SVG, "path");
    ligne.setAttribute("d", d); ligne.setAttribute("fill", "none"); ligne.setAttribute("stroke", opts.couleur); ligne.setAttribute("stroke-width", "1.8"); ligne.setAttribute("stroke-linejoin", "round");
    s.appendChild(ligne);
    var bas = el("div", "gt", g); el("span", "mute", bas, opts.de || ""); el("span", "mute", bas, opts.a || "");
    return g;
  }

  /* ---- des barres, une par jour ---- */
  function barres(parent, titre, valeur, jours, couleur, objectif) {
    var g = el("div", "graphe", parent);
    var gt = el("div", "gt", g); el("span", "", gt, titre); el("b", "", gt, valeur || "");
    var W = 600, H = 130, n = jours.length, bw = W / n;
    var max = Math.max.apply(null, jours.map(function (j) { return j.v || 0; }).concat([objectif || 0, 1]));
    var s = document.createElementNS(SVG, "svg"); s.setAttribute("viewBox", "0 0 " + W + " " + H); s.setAttribute("class", "b"); s.setAttribute("preserveAspectRatio", "none"); s.setAttribute("role", "img"); s.setAttribute("aria-label", titre); g.appendChild(s);
    var noms = el("div", "noms", g);
    jours.forEach(function (j, i) {
      var h = (j.v || 0) / max * (H - 6);
      var r = document.createElementNS(SVG, "rect");
      r.setAttribute("x", (i * bw + bw * 0.2).toFixed(1)); r.setAttribute("width", (bw * 0.6).toFixed(1)); r.setAttribute("y", (H - h).toFixed(1)); r.setAttribute("height", Math.max(h, j.v ? 2 : 0).toFixed(1)); r.setAttribute("rx", 4);
      r.setAttribute("fill", j.on ? "var(--fg)" : couleur); s.appendChild(r);
      el("span", j.on ? "on" : "", noms, j.lb);
    });
    if (objectif) {
      var y = H - objectif / max * (H - 6);
      var l = document.createElementNS(SVG, "line"); l.setAttribute("class", "curseur"); l.setAttribute("x1", 0); l.setAttribute("x2", W); l.setAttribute("y1", y); l.setAttribute("y2", y); s.appendChild(l);
    }
    return g;
  }

  function tuile(parent, lb, v, unite, s, jauge) {
    var t = el("div", "tuile", parent);
    el("div", "lb", t, lb);
    var vv = el("div", "v", t, v); if (unite) el("small", "", vv, unite);
    if (s) el("div", "s", t, s);
    if (jauge) { var j = el("div", "jauge", t); var b = el("span", "", j); b.style.width = Math.max(0, Math.min(100, jauge[0])) + "%"; b.style.background = jauge[1]; }
    return t;
  }

  function dernierJour() { var js = etat.r.jours || []; return js.length ? js[js.length - 1] : null; }

  function vueJour() {
    var j = dernierJour(), nuits = etat.r.nuits || [], n = nuits.length ? nuits[nuits.length - 1] : null, obj = etat.r.objectifs || {};
    if (!j && !n) return vide();
    var ts = el("div", "tuiles sante", c.contenu);
    var t1 = tuile(ts, "Cœur au repos", nb(j && j.repos), "bpm", j && j.bpmMin != null ? "min " + j.bpmMin + " · max " + j.bpmMax : "");
    var bat = el("span", "coeur-bat", t1.querySelector(".lb")); bat.appendChild(document.createTextNode(" ")); ico("heart-outline", 13, bat);
    var pas = obj.pas;
    tuile(ts, "Pas", nb(j && j.pas), "", pas ? "objectif " + C.nombre(pas.objectif) : "", pas ? [pas.fait / pas.objectif * 100, "var(--green)"] : null);
    tuile(ts, "Énergie du corps", nb(j && j.energieFin), "/100", j && j.energieMax != null ? "de " + j.energieMax + " à " + j.energieMin : "", j && j.energieFin != null ? [j.energieFin, "var(--green)"] : null);
    tuile(ts, "Stress", nb(j && j.stressMoy != null ? Math.round(j.stressMoy) : null), "", j && j.stressMoy != null ? (j.stressMoy < 26 ? "bas" : j.stressMoy < 51 ? "moyen" : "élevé") : "");
    tuile(ts, "Oxygène", nb(j && j.spo2Moy != null ? Math.round(j.spo2Moy) : null), "%", j && j.spo2Min != null ? "min " + j.spo2Min + " %" : "");
    tuile(ts, "Nuit dernière", n ? duree(n.dureeMin) : "—", "", n ? (n.score != null ? "score " + n.score + " · " : "") + "profond " + duree(n.profondMin) : "");
    if (!j) return;
    var de = new Date(j.date + "T00:00:00").getTime(), a = de + 86400000;
    var pts = j.points || [];
    var opts = function (coul, extra) { var o = { couleur: coul, x0: de, x1: a, de: "0 h", a: "24 h" }; for (var k in extra) o[k] = extra[k]; return o; };
    courbe(c.contenu, "Pouls · " + (j.date === aujourdhui() ? "aujourd'hui" : C.jourCourt(de)), j.bpmMoy != null ? "moyenne " + Math.round(j.bpmMoy) + " bpm" : "", pts.map(function (p) { return { x: p.t, y: p.bpm }; }), opts("var(--red)", { aire: true }));
    var deux = el("div", "deux", c.contenu);
    courbe(deux, "Énergie du corps", "", pts.map(function (p) { return { x: p.t, y: p.energie }; }), opts("var(--green)", { min: 0, max: 100, aire: true }));
    courbe(deux, "Stress", "", pts.map(function (p) { return { x: p.t, y: p.stress }; }), opts("var(--amber)", { min: 0, max: 100 }));
    detecteDuJour(de, a);
    activiteDuJour(j);
    formeMontre();
    blocMontre(j);
    el("div", "note", c.contenu, "Les mesures viennent de la montre, par le téléphone, à chaque synchronisation. Elles restent dans votre carnet d'Igor : rien ne part ailleurs.");
  }

  /** Le dernier jour de la semaine qui porte cette mesure de la montre (la forme arrive parfois un autre jour). */
  function dernierAvec(cle) {
    var js = etat.r.jours || [];
    for (var i = js.length - 1; i >= 0; i--) if (js[i][cle] != null) return js[i];
    return null;
  }
  function km(m) { return (m / 1000).toLocaleString("fr-FR", { maximumFractionDigits: m < 10000 ? 2 : 1 }); }

  /** Les cumuls du jour, la température de la montre, la respiration et les calories. */
  function activiteDuJour(j) {
    var intensite = j.minutesModerees != null || j.minutesSoutenues != null ? (j.minutesModerees || 0) + (j.minutesSoutenues || 0) : null;
    var rien = [j.distanceM, j.montee, intensite, j.tempMin, j.respirationMoy, j.calories].every(function (v) { return v == null; });
    if (rien) return;
    C.section(c.contenu, "Activité du jour", "walk");
    var ts = el("div", "tuiles sante", c.contenu);
    if (j.distanceM != null) tuile(ts, "Distance", km(j.distanceM), "km");
    if (j.montee != null || j.descente != null) tuile(ts, "Montée", nb(j.montee != null ? Math.round(j.montee) : null), "m", j.descente != null ? "descente " + C.nombre(Math.round(j.descente)) + " m" : "");
    if (intensite != null) tuile(ts, "Minutes d'intensité", C.nombre(intensite), "min", "modérées " + (j.minutesModerees || 0) + " · soutenues " + (j.minutesSoutenues || 0));
    if (j.tempMin != null || j.tempMax != null) tuile(ts, "Température de la montre", nb(j.tempMax != null ? Math.round(j.tempMax) : null), "°C", j.tempMin != null ? "min " + Math.round(j.tempMin) + " °C" : "");
    if (j.respirationMoy != null) tuile(ts, "Respiration", C.nombre(Math.round(j.respirationMoy * 10) / 10), "/min", "moyenne du jour");
    if (j.calories != null) tuile(ts, "Calories", C.nombre(j.calories), "kcal", "dépense du jour");
  }

  /** Ce que la montre calcule elle-même : VO2max, charge, récupération, et la VFC de la nuit. */
  function formeMontre() {
    var jf = dernierAvec("forme"), jv = dernierAvec("vfc");
    var f = jf ? jf.forme : null, v = jv ? jv.vfc : null;
    if (!f && !v) return;
    C.section(c.contenu, "Forme, selon la montre", "pulse");
    var ts = el("div", "tuiles sante", c.contenu);
    var quand = function (jx) { return jx && jx.date !== aujourdhui() ? "au " + C.jourCourt(new Date(jx.date + "T12:00:00").getTime()) : ""; };
    if (f && (f.vo2max != null || f.vo2maxVelo != null)) {
      tuile(ts, "VO2max", nb(f.vo2max != null ? Math.round(f.vo2max) : null), "", [f.vo2maxVelo != null ? "vélo " + Math.round(f.vo2maxVelo) : "", f.ageForme != null ? "âge physique " + f.ageForme + " ans" : "", quand(jf)].filter(Boolean).join(" · "));
    }
    if (f && (f.chargeAigue != null || f.chargeChronique != null)) tuile(ts, "Charge d'entraînement", nb(f.chargeAigue), "", f.chargeChronique != null ? "sur la durée " + C.nombre(f.chargeChronique) : "");
    if (f && f.recuperationH != null) tuile(ts, "Récupération", f.recuperationH ? f.recuperationH + " h" : "faite", "", f.recuperationH ? "avant un nouvel effort intense" : "", null);
    if (v && (v.moyenneNuitMs != null || v.statut)) {
      var base = v.baseBasseMs != null && v.baseHauteMs != null ? "habituel " + v.baseBasseMs + " à " + v.baseHauteMs + " ms" : "";
      tuile(ts, "VFC de la nuit", nb(v.moyenneNuitMs), "ms", [v.statut ? STATUTS_VFC[v.statut] || "" : "", base, quand(jv)].filter(Boolean).join(" · "));
    }
  }

  /** La montre elle-même : batterie, recharge solaire du jour, dernière synchronisation, micrologiciel. */
  function blocMontre(j) {
    var m = etat.montre || {}, e = m.etat, sol = j && j.solaireMoy != null;
    if (!e && !sol && !m.bruts) return;
    C.section(c.contenu, "Montre", "cellphone");
    var ts = el("div", "tuiles sante", c.contenu);
    if (e && e.batterie != null) tuile(ts, "Batterie", String(e.batterie), "%", e.enCharge ? "en charge" : e.enCharge === false ? "sur batterie" : "", [e.batterie, e.batterie < 20 ? "var(--red)" : "var(--green)"]);
    else if (e && e.enCharge) tuile(ts, "Batterie", "—", "", "en charge");
    if (sol) tuile(ts, "Recharge solaire", C.nombre(Math.round(j.solaireMoy)), "%", j.solaireGainS != null ? "≈ " + duree(j.solaireGainS / 60) + " de batterie gagnées aujourd'hui" : "intensité moyenne du jour");
    if (e && e.derniereSynchro != null) tuile(ts, "Dernière synchronisation", C.quand(e.derniereSynchro), "");
    if (e && (e.micrologiciel || e.nom)) tuile(ts, "Micrologiciel", e.micrologiciel || "—", "", e.nom || "");
    if (m.bruts) tuile(ts, "Fichiers bruts gardés", C.nombre(m.bruts), "", "gardés tels quels, 2 ans");
  }

  /** Ce jour-là, à part et discret : ce que la montre a remarqué seule, et les aperçus santé lancés. */
  function detecteDuJour(de, a) {
    var d = etat.det || {}, dans = function (x) { return x.debut >= de && x.debut < a; };
    var dets = (d.detections || []).filter(dans), aps = (d.apercus || []).filter(dans);
    if (!dets.length && !aps.length) return;
    var box = el("div", "detectees", c.contenu);
    var sec = C.section(box, "Détecté par la montre"); sec.title = "Remarqué par la montre seule, sans séance lancée";
    aps.forEach(function (x) {
      var l = el("div", "detectee", box); A.picto("apercu_sante", 16, l);
      el("span", "t", l, A.type("apercu_sante").nom + (x.poulsMoy != null ? " · pouls " + x.poulsMoy + " bpm" : ""));
      el("span", "s", l, C.heure(new Date(x.debut)));
    });
    dets.forEach(function (x) {
      var l = el("div", "detectee", box); A.picto(x.type, 16, l);
      el("span", "t", l, A.type(x.type).nom + " · " + Math.round(x.dureeS / 60) + " min");
      el("span", "s", l, C.heure(new Date(x.debut)));
    });
  }

  function vueSommeil() {
    var nuits = etat.r.nuits || [];
    if (!nuits.length) return vide("Aucune nuit pour l'instant.");
    etat.nuit = Math.min(etat.nuit, nuits.length - 1);
    var n = nuits[etat.nuit];
    var seg = el("div", "seg", c.contenu); seg.style.marginBottom = "10px";
    nuits.forEach(function (x, i) {
      var b = bouton(jourNom(iso(new Date(x.fin))) + " " + C.jourCourt(x.fin), i === etat.nuit ? "on" : "", seg, null, function () { etat.nuit = i; dessiner(); });
      if (i === etat.nuit) b.setAttribute("aria-pressed", "true");
    });
    var ts = el("div", "tuiles sante", c.contenu);
    tuile(ts, "Durée", duree(n.dureeMin), "", C.heure(new Date(n.debut)) + " → " + C.heure(new Date(n.fin)));
    tuile(ts, "Score", nb(n.score), n.score != null ? "/100" : "");
    tuile(ts, "Profond", duree(n.profondMin)); tuile(ts, "Léger", duree(n.legerMin)); tuile(ts, "Paradoxal", duree(n.paradoxalMin)); tuile(ts, "Éveil", duree(n.eveilMin));
    // Les phases : une rangée par sorte, du profond (en bas) à l'éveil (en haut).
    var g = el("div", "graphe", c.contenu);
    var gt = el("div", "gt", g); el("span", "", gt, "Phases de la nuit"); el("b", "", gt, duree(n.dureeMin));
    var W = 600, H = 120, row = H / 4;
    var s = document.createElementNS(SVG, "svg"); s.setAttribute("viewBox", "0 0 " + W + " " + H); s.setAttribute("class", "b"); s.setAttribute("preserveAspectRatio", "none"); s.setAttribute("role", "img"); s.setAttribute("aria-label", "Phases de la nuit"); g.appendChild(s);
    var span = Math.max(1, n.fin - n.debut);
    (n.phases || []).forEach(function (p) {
      var ph = PHASES[p.type]; if (!ph) return;
      var r = document.createElementNS(SVG, "rect");
      r.setAttribute("x", ((p.debut - n.debut) / span * W).toFixed(1)); r.setAttribute("width", Math.max(1, (p.fin - p.debut) / span * W).toFixed(1));
      r.setAttribute("y", (ph[2] * row + 3).toFixed(1)); r.setAttribute("height", (row - 6).toFixed(1)); r.setAttribute("rx", 3); r.setAttribute("fill", ph[1]);
      s.appendChild(r);
    });
    var hh = el("div", "gt", g); el("span", "mute", hh, C.heure(new Date(n.debut))); el("span", "mute", hh, C.heure(new Date(n.fin)));
    var lg = el("div", "legende", g);
    ["Profond", "Leger", "Paradoxal", "Eveil"].forEach(function (k) { var sp = el("span", "", lg, PHASES[k][0]); sp.style.setProperty("--c", PHASES[k][1]); });
    var sem = etat.r.semaine || [];
    barres(c.contenu, "7 dernières nuits", "", sem.map(function (j) { return { v: j.sommeilMin, lb: jourNom(j.date), on: j.date === iso(new Date(n.fin)) }; }), "var(--bleu)");
  }

  function vueSemaine() {
    var sem = etat.r.semaine || [], ch = etat.r.charge || {}, obj = etat.r.objectifs || {};
    if (!sem.some(function (j) { return j.pas != null || j.repos != null || j.sommeilMin != null; })) return vide();
    var ts = el("div", "tuiles sante", c.contenu);
    var pasT = sem.reduce(function (s, j) { return s + (j.pas || 0); }, 0);
    tuile(ts, "Pas · 7 jours", C.nombre(pasT), "", "≈ " + C.nombre(pasT / 7) + " par jour");
    tuile(ts, "Charge · 7 jours", nb(ch.j7), "", ch.ratio != null ? (ch.ratio > 1.3 ? "plus que d'habitude" : ch.ratio < 0.8 ? "moins que d'habitude" : "comme d'habitude") + " (28 j : " + C.nombre(ch.j28 || 0) + ")" : "");
    if (obj.kmSemaine) tuile(ts, "Objectif de la semaine", C.nombre(obj.kmSemaine.fait), "km", "sur " + C.nombre(obj.kmSemaine.objectif) + " km", [obj.kmSemaine.fait / obj.kmSemaine.objectif * 100, "var(--green)"]);
    barres(c.contenu, "Pas par jour", "", sem.map(function (j) { return { v: j.pas, lb: jourNom(j.date) }; }), "var(--green)", obj.pas && obj.pas.objectif);
    var deux = el("div", "deux", c.contenu);
    barres(deux, "Cœur au repos", "bpm", sem.map(function (j) { return { v: j.repos, lb: jourNom(j.date) }; }), "var(--red)");
    barres(deux, "Sommeil", "", sem.map(function (j) { return { v: j.sommeilMin, lb: jourNom(j.date) }; }), "var(--bleu)");
  }

  function vide(texte) {
    var v = el("div", "vide", c.contenu);
    C.oeil(36, v);
    el("h3", "", v, texte || "Aucune mesure de la montre pour l'instant");
    el("div", "", v, "L'application Igor du téléphone envoie les mesures de la montre à chaque synchronisation. Elles apparaîtront ici.");
  }

  function reglages() {
    var r = etat.reglages || {};
    C.dialogue(function (b, fermer) {
      el("h3", "", b, "Réglages de la montre");
      el("p", "", b, "Les seuils d'alerte du cœur (le téléphone prévient), le maximum des zones et vos objectifs. Laissez vide pour ne rien fixer.");
      var champs = {};
      function champ(cle, lb, min, max, facultatif) {
        el("label", "l", b, lb);
        var i = el("input", "num", b); i.type = "number"; i.min = min; i.max = max; i.step = cle === "objectifKmSemaine" ? "0.5" : "1";
        i.value = r[cle] != null ? r[cle] : ""; champs[cle] = [i, facultatif];
      }
      champ("seuilHaut", "Pouls au repos au-dessus de (bpm)", 60, 220);
      champ("seuilBas", "Pouls au repos en dessous de (bpm)", 25, 80);
      champ("minutes", "Pendant (minutes)", 1, 120);
      champ("zonesMax", "Pouls maximum des zones (bpm ; vide : estimé)", 100, 230, true);
      champ("objectifPas", "Objectif de pas par jour", 500, 100000, true);
      champ("objectifKmSemaine", "Objectif de kilomètres par semaine", 1, 1000, true);
      var lab = el("label", "coche", b), mur = el("input", "", lab); mur.type = "checkbox"; mur.checked = r.murRetour === true;
      el("span", "", lab, "Montrer le tracé de la sortie sur la tablette du mur en rentrant");
      el("p", "", b, "Le tracé seul, sans aucun chiffre, pendant 5 minutes.");
      var err = el("div", "erreur", b);
      var pied = el("div", "dfoot", b);
      bouton("Tout effacer…", "no", pied, "delete-outline", function () { fermer(); effacerTout(); });
      bouton("Annuler", "", pied, null, fermer);
      bouton("Enregistrer", "go", pied, "check", function () {
        var corps = {};
        for (var k in champs) {
          var v = champs[k][0].value.trim();
          if (v === "") { if (champs[k][1] && r[k] != null) corps[k] = null; continue; }
          corps[k] = Number(v);
        }
        corps.murRetour = mur.checked;
        C.api("POST", "/montre/reglages", corps).then(function (x) { etat.reglages = x; fermer(); C.toast("Réglages enregistrés."); charger(); }, function (e) { err.textContent = e.message; });
      });
    });
  }

  function effacerTout() {
    C.dialogue(function (b, fermer) {
      el("h3", "", b, "Effacer tout le carnet de la montre ?");
      el("p", "", b, "Vos journées, vos nuits, vos séances et leurs fichiers FIT sont effacés du site d'Igor, sans retour. La montre et le téléphone ne sont pas touchés.");
      var err = el("div", "erreur", b);
      var pied = el("div", "dfoot", b);
      bouton("Annuler", "", pied, null, fermer);
      bouton("Tout effacer", "red", pied, "delete-outline", function () {
        C.api("POST", "/montre/effacer-tout", { confirmer: true }).then(function () { fermer(); C.toast("Le carnet est effacé."); charger(); }, function (e) { err.textContent = e.message; });
      });
    });
  }

  function dessiner() {
    C.vider(c.tri); C.vider(c.pied); C.vider(c.chips); C.vider(c.actions); C.vider(c.contenu);
    var choisir = function (v) { return function () { etat.vue = v; dessiner(); }; };
    C.filtre(c.tri, "Aujourd'hui", "heart-outline", null, etat.vue === "jour", choisir("jour"));
    C.filtre(c.tri, "Sommeil", "bed-outline", (etat.r.nuits || []).length || null, etat.vue === "sommeil", choisir("sommeil"));
    C.filtre(c.tri, "La semaine", "chart-bar", null, etat.vue === "semaine", choisir("semaine"));
    C.section(c.tri, "La montre");
    C.filtre(c.tri, "Réglages", "cog-outline", null, false, reglages);
    var a = el("div", "", c.pied); ico("lock-outline", 13, a); a.appendChild(document.createTextNode(" votre carnet : vous seul le voyez"));
    var b = el("div", "", c.pied); ico("cellphone", 13, b); b.appendChild(document.createTextNode(" envoyé par le téléphone, jamais par la montre"));
    c.titre.textContent = etat.vue === "sommeil" ? "Sommeil" : etat.vue === "semaine" ? "La semaine" : "Aujourd'hui";
    var j = dernierJour();
    if (j && j.points && j.points.length) C.chip(c.chips, "dernière mesure " + C.quand(j.points[j.points.length - 1].t), "", "clock-outline");
    else C.chip(c.chips, "pas encore de mesure", "amb");
    if (etat.vue === "sommeil") vueSommeil(); else if (etat.vue === "semaine") vueSemaine(); else vueJour();
  }

  charger();
})();
