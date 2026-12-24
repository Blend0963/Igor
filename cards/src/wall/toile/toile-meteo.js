  // ----- La météo détaillée du mur (onglet « Météo », L4) -----
  // Reprise de l'écran Météo de l'application Android (MeteoEcran, Ciel, PhraseMeteo), sur le contrat du site
  // `GET /meteo?lieu=maison` (site/meteo/contrat.ts), lu par l'API du propriétaire du mur (/moi, clé présente).
  // Croquis 193 : la température de l'heure choisie et la course du soleil ; dessous, vigilance, pluie des deux heures, jours ;
  // plus bas, prochaines heures, qualité de l'air, pollens, mesures (dont le ressenti), sources. Rien que des nœuds et du texte (textContent) : aucune donnée du serveur ne passe par innerHTML.
  // Les pictogrammes du ciel : la famille au trait du mur (toile-traits.js), comme la carte météo de l'accueil.
  // Les conditions de Home Assistant (weather.*) vers les mêmes pictogrammes que les codes WMO.
  var METEO_MUR_HA = { "sunny": "soleil", "clear-night": "lune", "partlycloudy": "peu", "cloudy": "nuage", "fog": "brouillard", "rainy": "pluie", "pouring": "forte",
    "lightning": "orage", "lightning-rainy": "orage", "snowy": "neige", "snowy-rainy": "neige", "hail": "grele", "windy": "vent", "windy-variant": "vent", "exceptional": "alerte" };
  var TOILE_METEO_CSS = [
    // La matière (croquis 175, déduite de la carte météo de l'accueil : non dessinée) : le ciel et chaque rubrique
    // sont des cartes en relief, leur titre une étiquette, les mesures des tuiles, les échelles des creux fins. Une
    // vigilance est un verre teinté de sa couleur. Les marges de 40 px laissent la place des ombres.
    ".meteo-mur { font-size: 24px; }",
    // Le haut du croquis 193 : la température en grand, l'heure choisie et son ciel, le pictogramme, la course du soleil.
    ".meteo-mur .ob-ciel { position: absolute; left: 48px; right: 48px; top: 170px; display: flex; align-items: center; justify-content: space-between; } .meteo-mur .ob-ciel .g { flex: 1; min-width: 0; } .meteo-mur .ob-deg { font-size: 210px; line-height: 1; letter-spacing: -.04em; } .meteo-mur .ob-dit { font-size: 31px; line-height: 40px; margin-top: 14px; } .meteo-mur .ob-ciel > svg.i-t { flex: none; width: 210px; height: 210px; color: rgb(108,182,230); }",
    ".meteo-mur .m-phrase { font: 400 25px/34px var(--t-font); color: #a29c92; margin: 4px 0 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".meteo-mur .course { position: absolute; left: 48px; top: 500px; width: 984px; height: 470px; overflow: visible; touch-action: pan-y; } .meteo-mur .course text { font-family: var(--t-font); font-size: 24px; fill: #a29c92; }",
    ".meteo-mur .m-carte svg.i-t { color: var(--t-amber); } .meteo-mur .m-carte svg.i-t.gris { color: rgb(108,182,230); }",
    ".meteo-mur .m-carte { padding: 24px 30px; display: flex; flex-direction: column; gap: 10px; " + MATIERE.carte + " }",
    ".meteo-mur .m-carte h3 { margin: 0; font-size: 18px; " + MATIERE.etiquette + " }",
    // L'orange d'une vigilance est sa couleur officielle (une donnée, pas une teinte du thème).
    ".meteo-mur .m-vig { " + MATIERE.verre + " border-radius: var(--t-r-carte); } .meteo-mur .m-vig.jaune { --c: var(--t-c-ambre); } .meteo-mur .m-vig.orange { --c: 232,131,58; } .meteo-mur .m-vig.rouge { --c: var(--t-c-rouge); }",
    ".meteo-mur .m-vig b { font-size: 28px; } .meteo-mur .m-petit { color: var(--t-dim); font-size: 21px; }",
    ".meteo-mur .m-barres { display: flex; align-items: flex-end; gap: 7px; height: 96px; }",
    ".meteo-mur .m-barres i { flex: 1; background: rgba(108,182,230,.2); border-radius: 6px; min-height: 5px; } .meteo-mur .m-barres i.p { background: rgba(108,182,230,.85); }",
    ".meteo-mur .m-legende { display: flex; justify-content: space-between; color: #a29c92; font-size: 21px; margin-top: 2px; }",
    ".meteo-mur .m-heures { display: grid; grid-template-columns: repeat(6, 1fr); gap: 14px 8px; }",
    ".meteo-mur .m-heure { display: flex; flex-direction: column; align-items: center; gap: 6px; } .meteo-mur .m-heure svg.i-t { font-size: 42px; }",
    ".meteo-mur .m-heure .h { color: var(--t-dim); font-size: 20px; } .meteo-mur .m-heure .t { font-size: 28px; " + MATIERE.num + " font-weight: 400; } .meteo-mur .m-heure .pp { color: var(--t-blue); font-size: 19px; min-height: 23px; }",
    ".meteo-mur .m-jours { gap: 0; } .meteo-mur .m-jours h3 { margin-bottom: 10px; } .meteo-mur .m-jour { display: flex; align-items: center; gap: 24px; height: 74px; font-size: 26px; }",
    ".meteo-mur .m-jour .j { width: 150px; } .meteo-mur .m-jour svg.i-t { width: 32px; height: 32px; } .meteo-mur .m-jour .pp { width: 62px; color: var(--t-blue); font-size: 21px; }",
    ".meteo-mur .m-jour .mn { width: 60px; color: #a29c92; text-align: right; " + MATIERE.num + " } .meteo-mur .m-jour .mx { width: 60px; " + MATIERE.num + " }",
    ".meteo-mur .m-echelle { position: relative; flex: 1; height: 14px; border-radius: 7px; background: #171717; } .meteo-mur .m-echelle i { position: absolute; top: 0; bottom: 0; border-radius: 7px; background: linear-gradient(90deg,#6cb6e6,#e2a94a); }",
    ".meteo-mur .m-segs { display: flex; gap: 6px; } .meteo-mur .m-segs i { flex: 1; height: 12px; border-radius: 6px; " + MATIERE.creuxFin + " }",
    ".meteo-mur .m-pollen { display: grid; grid-template-columns: 200px 1fr 160px; align-items: center; gap: 16px; }",
    ".meteo-mur .m-minis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }",
    ".meteo-mur .m-mini { padding: 18px 22px; display: flex; flex-direction: column; gap: 4px; min-width: 0; " + MATIERE.tuile + " }",
    ".meteo-mur .m-mini span { color: var(--t-dim); font-size: 19px; } .meteo-mur .m-mini b { font-size: 30px; font-weight: 500; font-family: var(--t-num); } .meteo-mur .m-mini small { color: var(--t-dim); font-size: 19px; }",
    ".meteo-mur .m-sources { color: var(--t-mute); font-size: 19px; }"
  ].join("\n");
  var METEO_MUR_AIR = ["Bon", "Assez bon", "Moyen", "Mauvais", "Très mauvais", "Extrêmement mauvais"];
  var METEO_MUR_AIR_COULEURS = ["#7fc79a", "#7fc79a", "#e2a94a", "#e8833a", "#e0372f", "#a070d0"];
  var METEO_MUR_POLLENS = { graminees: "Graminées", bouleau: "Bouleau", aulne: "Aulne", armoise: "Armoise", olivier: "Olivier", ambroisie: "Ambroisie" };
  var METEO_MUR_NIVEAUX = ["", "faible", "moyen", "élevé", "très élevé"];
  var METEO_MUR_JOURS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
  function meteoMurNombre(v) { return typeof v === "number" && isFinite(v) ? v : null; }
  function meteoMurDeg(v) { var n = meteoMurNombre(v); return n == null ? "–" : Math.round(n) + "°"; }
  // Le ciel en mots (codes WMO, comme Ciel.texte de l'application).
  function meteoMurCiel(code, jour) {
    var c = Number(code);
    if (c === 0) return jour === false ? "Ciel clair" : "Ensoleillé";
    var t = { 1: "Peu nuageux", 2: "Partiellement nuageux", 3: "Couvert", 45: "Brouillard", 48: "Brouillard", 51: "Bruine", 53: "Bruine", 55: "Bruine",
      56: "Bruine verglaçante", 57: "Bruine verglaçante", 61: "Pluie faible", 63: "Pluie", 65: "Forte pluie", 66: "Pluie verglaçante", 67: "Pluie verglaçante",
      71: "Neige faible", 73: "Neige", 75: "Forte neige", 77: "Grains de neige", 80: "Averses faibles", 81: "Averses", 82: "Fortes averses",
      85: "Averses de neige", 86: "Averses de neige", 95: "Orage", 96: "Orage et grêle", 99: "Orage et grêle" };
    return t[c] || "";
  }
  // `code` : un code WMO (contrat météo d'Igor) ou une condition de Home Assistant (« partlycloudy »…). Le pictogramme
  // au trait de la carte météo de l'accueil (toile-meteo-carte.js), bleu quand il tombe quelque chose.
  function meteoMurIcone(code, jour, parent) {
    var k = METEO_TRAITS[meteoDouxCiel(code, jour)] || "nuage", s = toileTrait(k, parent);
    if (k === "pluie" || k === "neige" || k === "orage" || k === "grele") s.classList.add("eau");
    if (k !== "soleil") s.classList.add("gris");
    return s;
  }
  function meteoMurHeure(ms) { var d = new Date(ms); return isFinite(d.getTime()) ? d.getHours() + " h" : ""; }
  function meteoMurHeureMin(v) {
    if (typeof v === "number") { var d = new Date(v); return isFinite(d.getTime()) ? String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0") : ""; }
    var m = /(\d{2}):(\d{2})/.exec(String(v || ""));
    return m ? m[1] + ":" + m[2] : "";
  }
  // La phrase d'en haut, dans l'ordre de PhraseMeteo : vigilance forte, pluie, vigilance jaune, gel, rafales, UV, sinon le calme.
  function meteoMurPhrase(m, maintenant) {
    var now = typeof maintenant === "number" ? maintenant : Date.now();
    var vig = m.vigilance, risques = vig && Array.isArray(vig.risques) ? vig.risques.map(function (r) { return String(r && r.nom || ""); }).filter(Boolean) : [];
    var dirVig = function () { return "Vigilance " + vig.couleur + (risques.length ? " : " + risques.join(", ") : "") + "."; };
    if (vig && (vig.couleur === "orange" || vig.couleur === "rouge")) return dirVig();
    var pl = Array.isArray(m.pluie15) ? m.pluie15 : [];
    if (pl.length && meteoMurNombre(pl[0].mm) >= 0.1 && meteoMurNombre(pl[0].t) <= now + 15 * 60000) return "Il pleut en ce moment.";
    for (var i = 0; i < pl.length; i++) {
      if (meteoMurNombre(pl[i].mm) >= 0.1) {
        var min = Math.max(0, Math.round((Number(pl[i].t) - now) / 60000 / 5) * 5);
        return min < 5 ? "Pluie imminente." : "Pluie dans " + min + " min.";
      }
    }
    if (vig && vig.couleur === "jaune") return dirVig();
    var heures = (Array.isArray(m.heures) ? m.heures : []).filter(function (h) { return Number(h.t) >= now - 3600000 && Number(h.t) <= now + 12 * 3600000 && meteoMurNombre(h.temp) != null; });
    var froid = heures.reduce(function (a, h) { return !a || h.temp < a.temp ? h : a; }, null);
    if (froid && froid.temp <= 0) {
      var hh = new Date(Number(froid.t)).getHours();
      return "Gelée " + (hh >= 18 || hh < 6 ? "cette nuit" : "ce matin") + ", jusqu'à " + Math.round(froid.temp) + "°.";
    }
    var auj = Array.isArray(m.jours) && m.jours[0] ? m.jours[0] : {};
    var raf = Math.max(meteoMurNombre(m.maintenant && m.maintenant.rafalesKmh) || 0, meteoMurNombre(auj.rafalesMax) || 0);
    if (raf >= 70) return "Rafales jusqu'à " + Math.round(raf) + " km/h.";
    var uv = Math.max(meteoMurNombre(m.maintenant && m.maintenant.uv) || 0, meteoMurNombre(auj.uvMax) || 0);
    if (uv >= 6 && new Date(now).getHours() < 16) return "UV forts aujourd'hui : protégez-vous.";
    var air = m.air && meteoMurNombre(m.air.indice);
    return "Pas de pluie prévue." + (air >= 4 ? " Air mauvais : limitez l'effort dehors." : "");
  }
  function meteoMurCarte(parent, titre, cls) {
    var c = el("section", "m-carte" + (cls ? " " + cls : ""), parent);
    if (titre) el("h3", "", c, titre);
    return c;
  }
  function meteoMurSegments(parent, n, plein, couleur) {
    var s = el("div", "m-segs", parent);
    for (var i = 0; i < n; i++) { var x = el("i", "", s); if (i < plein) x.style.background = couleur; }
    return s;
  }
  // La course du soleil (croquis 193) : le doigt choisit une heure, la page dit la sienne. L'axe va de 0 h à 23 h ; une heure
  // déjà passée est celle de demain. Seules les heures données par la météo se choisissent. L'horizon est placé pour que le
  // soleil le croise à ses vraies heures de lever et de coucher.
  function meteoMurCourse(page, m, mt, auj, now) {
    var c = el("div", "ob-ciel", page.haut), g = el("div", "g", c);
    var deg = el("div", "ob-deg num", g), dit = el("div", "ob-dit", g);
    el("div", "m-phrase", g, meteoMurPhrase(m, now));
    var icone = null, ici = new Date(now), h0 = ici.getHours();
    var enH = function (v, defaut) { var x = /^(\d{2}):(\d{2})$/.exec(meteoMurHeureMin(v)); return x ? Number(x[1]) + Number(x[2]) / 60 : defaut; };
    var lever = enH(auj.lever, null), coucher = enH(auj.coucher, null), connu = lever != null && coucher != null && coucher > lever;
    var midi = connu ? (lever + coucher) / 2 : 12.75;
    var X = function (h) { return h / 23 * 984; }, Y = function (h) { return 205 - 180 * Math.cos((h - midi) / 24 * 2 * Math.PI); };
    var trace = "M" + Array.from({ length: 93 }, function (_, i) { return X(i / 4).toFixed(1) + " " + Y(i / 4).toFixed(1); }).join("L");
    var pc = function (h) { return Math.max(0, Math.min(1, h / 23)).toFixed(3); };
    var s = toileObjetSvg(page.haut, "course", "0 0 984 470", '<defs><linearGradient id="course-g" x1="0" x2="1"><stop offset="0" stop-color="#3b5a80"/><stop offset="' + pc(connu ? lever : 7.36) + '" stop-color="#e2a94a"/><stop offset="' + pc(midi) + '" stop-color="#ffe0a0"/><stop offset="' + pc(connu ? coucher : 16.56) + '" stop-color="#e07a4a"/><stop offset="1" stop-color="#3b4a80"/></linearGradient><radialGradient id="course-h"><stop offset="0" stop-color="#ffd890" stop-opacity=".6"/><stop offset="1" stop-color="#ffd890" stop-opacity="0"/></radialGradient></defs>'
      + (connu ? '<path d="M0 ' + Y(lever).toFixed(1) + 'H984" stroke="rgba(255,255,255,.08)" stroke-width="2"/>' : "")
      + '<path d="' + trace + '" fill="none" stroke="#141414" stroke-width="26" stroke-linecap="round"/><path d="' + trace + '" fill="none" stroke="url(#course-g)" stroke-width="10" stroke-linecap="round"/>'
      + [2, 6, 10, 14, 18, 22].map(function (h) { return '<text x="' + X(h).toFixed(1) + '" y="440" text-anchor="middle">' + h + " h</text>"; }).join("")
      + '<circle class="halo" r="74" fill="url(#course-h)"/><circle class="astre" r="29" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>');
    s.setAttribute("role", "slider"); s.setAttribute("aria-label", "L'heure"); s.setAttribute("aria-valuemin", "0"); s.setAttribute("aria-valuemax", "23");
    // Les vraies heures, rangées par heure du jour (la première qui vient).
    var par = {};
    (Array.isArray(m.heures) ? m.heures : []).forEach(function (h) {
      var d = new Date(Number(h && h.t));
      if (isNaN(d.getTime()) || meteoMurNombre(h.temp) == null || Number(h.t) < now - 3600000 || Number(h.t) >= now + 86400000) return;
      if (!par[d.getHours()]) par[d.getHours()] = { h: h, demain: d.getDate() !== ici.getDate() };
    });
    var montree = null;
    function montrer(k) {
      if (k === montree) return;
      var x = k === h0 ? { h: { temp: mt.temp, code: mt.code, jour: mt.jour, pluieProba: par[h0] && par[h0].h.pluieProba } } : par[k];
      if (!x) return;
      montree = k;
      var jour = typeof x.h.jour === "boolean" ? x.h.jour : connu && k >= lever && k <= coucher, pluie = meteoMurNombre(x.h.pluieProba), mots = meteoMurCiel(x.h.code, jour);
      deg.textContent = meteoMurDeg(x.h.temp);
      dit.textContent = (x.demain ? "demain " : "") + k + " h" + (mots ? " · " + mots.charAt(0).toLowerCase() + mots.slice(1) : "") + (pluie >= 20 ? ", pluie " + Math.round(pluie) + " %" : "");
      if (icone) icone.remove();
      // Croquis : dès 20 % de risque, un ciel couvert ou nuageux prend le nuage de pluie.
      icone = meteoMurIcone(pluie >= 20 && x.h.code <= 48 ? 61 : x.h.code, jour, c);
      s.querySelectorAll("circle").forEach(function (n) { n.setAttribute("cx", X(k).toFixed(1)); n.setAttribute("cy", Y(k).toFixed(1)); });
      s.querySelector(".astre").setAttribute("fill", jour ? "#ffe2a8" : "#b9c8e8");
      page.teinter(jour ? "185,130,60" : icone.classList.contains("eau") || pluie >= 20 ? "58,96,132" : "50,60,110");
      s.setAttribute("aria-valuenow", String(k)); s.setAttribute("aria-valuetext", dit.textContent);
    }
    montrer(h0);
    toileGlisser(s, function (v) { montrer(Math.round(v * 23)); });
  }
  // Dessine toute la météo dans `corps` (vidé d'abord). `m` : la réponse du site, relue prudemment.
  function meteoMurDessiner(corps, m, maintenant) {
    var now = typeof maintenant === "number" ? maintenant : Date.now();
    corps.replaceChildren();
    var page = toileObjet(corps, "Météo", 1010, "58,96,132"), w = page.bas;
    page.el.classList.add("meteo-mur");
    var mt = m.maintenant || {};
    var auj = Array.isArray(m.jours) && m.jours[0] ? m.jours[0] : {};
    page.etat.textContent = m.lieu && m.lieu.nom && !/^maison$/i.test(m.lieu.nom) ? String(m.lieu.nom).slice(0, 40) : "À la maison";
    meteoMurCourse(page, m, mt, auj, now);
    // Vigilance (rien si verte).
    var vig = m.vigilance;
    if (vig && ["jaune", "orange", "rouge"].indexOf(vig.couleur) >= 0) {
      var v = meteoMurCarte(w, null, "m-vig " + vig.couleur);
      var risques = Array.isArray(vig.risques) ? vig.risques : [];
      var forts = risques.filter(function (r) { return r && r.couleur === vig.couleur; }), autres = risques.filter(function (r) { return r && r.couleur !== vig.couleur && r.couleur !== "verte"; });
      el("b", "", v, "Vigilance " + vig.couleur + (forts.length ? " · " + forts.map(function (r) { return String(r.nom || ""); }).join(", ") : "") + (vig.fin ? " jusqu'à " + meteoMurHeureMin(vig.fin) : ""));
      if (autres.length) el("span", "m-petit", v, "Aussi : " + autres.map(function (r) { return String(r.nom || "") + " (" + r.couleur + ")"; }).join(", "));
      el("span", "m-petit", v, vig.source === "ha" ? "Source : Home Assistant" : "Source : Météo-France");
    }
    // Pluie, deux heures (quarts d'heure).
    var pl = Array.isArray(m.pluie15) ? m.pluie15.slice(0, 8) : [];
    if (pl.length) {
      var p = meteoMurCarte(w, pl.length > 4 ? "Dans les deux heures" : "Dans l'heure", "pluie-h");
      var barres = el("div", "m-barres", p);
      pl.forEach(function (q) {
        var mm = Math.max(0, meteoMurNombre(q.mm) || 0), b = el("i", mm >= 0.1 ? "p" : "", barres);
        b.dataset.h = String(Math.round(Math.min(mm / 2, 1) * 100));
        b.style.height = b.dataset.h + "%";
        b.title = toileNombre(Math.round(mm * 10) / 10) + " mm";
      });
      mouvementBarres(barres);
      var lg = el("div", "m-legende", p), arrive = pl.filter(function (q) { return meteoMurNombre(q.mm) >= 0.1; })[0], dans = arrive ? Math.max(0, Math.round((Number(arrive.t) - now) / 300000) * 5) : 0;
      el("span", "", lg, "maintenant");
      el("span", "", lg, !arrive ? "pas de pluie prévue" : dans < 5 ? "il pleut" : "pluie dans " + dans + " min");
      el("span", "", lg, pl.length > 4 ? "+ 2 h" : "+ 1 h");
    }
    // Les jours, sur une échelle commune.
    var js = (Array.isArray(m.jours) ? m.jours : []).slice(0, 10).filter(function (j) { return meteoMurNombre(j.min) != null && meteoMurNombre(j.max) != null; });
    if (js.length) {
      var jc = meteoMurCarte(w, "Les prochains jours", "m-jours");
      var bas = Math.min.apply(null, js.map(function (j) { return j.min; })), haut = Math.max.apply(null, js.map(function (j) { return j.max; })), e = Math.max(1, haut - bas);
      var aujd = new Date(now), cle = function (d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
      var demain = new Date(now + 86400000);
      js.forEach(function (j) {
        var l = el("div", "m-jour", jc), date = String(j.date || "");
        var nom = date === cle(aujd) ? "Aujourd'hui" : date === cle(demain) ? "Demain" : (function () { var d = new Date(date + "T12:00:00"); return isFinite(d.getTime()) ? METEO_MUR_JOURS[d.getDay()] : date; })();
        el("span", "j", l, nom);
        meteoMurIcone(j.code, true, l);
        if (js.some(function (x) { return meteoMurNombre(x.pluieProba) >= 40; })) el("span", "pp", l, meteoMurNombre(j.pluieProba) >= 40 ? Math.round(j.pluieProba) + " %" : "");
        el("span", "mn", l, meteoMurDeg(j.min));
        var ech = el("div", "m-echelle", l), i = el("i", "", ech);
        i.style.left = Math.round((j.min - bas) / e * 100) + "%";
        i.style.width = Math.max(3, Math.round((j.max - j.min) / e * 100)) + "%";
        el("span", "mx", l, meteoMurDeg(j.max));
      });
    }
    // Le reste, plus bas sur la page.
    w = page.suite;
    // Prochaines heures (12).
    var hs = (Array.isArray(m.heures) ? m.heures : []).filter(function (h) { return Number(h.t) >= now - 3600000; }).slice(0, 12);
    if (hs.length) {
      var hc = meteoMurCarte(w, "Prochaines heures"), grille = el("div", "m-heures", hc);
      hs.forEach(function (h) {
        var x = el("div", "m-heure", grille);
        el("span", "h", x, meteoMurHeure(Number(h.t)));
        meteoMurIcone(h.code, h.jour, x);
        el("span", "t", x, meteoMurDeg(h.temp));
        el("span", "pp", x, meteoMurNombre(h.pluieProba) >= 20 ? Math.round(h.pluieProba) + " %" : "");
      });
    }
    // Qualité de l'air.
    var air = m.air, ind = air && meteoMurNombre(air.indice);
    if (ind >= 1 && ind <= 6) {
      var ac = meteoMurCarte(w, "Qualité de l'air"), n = Math.round(ind);
      var lab = METEO_MUR_AIR[n - 1] + " · " + n + "/6";
      el("b", "", ac, lab);
      meteoMurSegments(ac, 6, n, METEO_MUR_AIR_COULEURS[n - 1]);
      var dom = air.dominant ? String(air.dominant).slice(0, 20) : "";
      el("span", "m-petit", ac, n < 3 ? "Rien à signaler." : (dom ? "À cause de : " + dom + ". " : "") + (n >= 4 ? "Limitez l'effort dehors." : ""));
    }
    // Pollens.
    var pol = Array.isArray(m.pollens) ? m.pollens.filter(function (x) { return x && METEO_MUR_POLLENS[x.nom]; }) : [];
    if (pol.length) {
      var pc = meteoMurCarte(w, "Pollens");
      pol.filter(function (x) { return x.niveau > 0; }).sort(function (a, b) { return b.niveau - a.niveau; }).forEach(function (x) {
        var r = el("div", "m-pollen", pc), nv = Math.max(1, Math.min(4, Math.round(x.niveau)));
        el("span", "", r, METEO_MUR_POLLENS[x.nom]);
        meteoMurSegments(r, 4, nv, nv >= 3 ? "#e8833a" : "#e2a94a");
        el("span", "m-petit", r, METEO_MUR_NIVEAUX[nv]);
      });
      var zero = pol.filter(function (x) { return !(x.niveau > 0); }).map(function (x) { return METEO_MUR_POLLENS[x.nom]; });
      if (zero.length) el("span", "m-petit", pc, zero.join(", ") + " : rien aujourd'hui");
    }
    // Les mesures.
    var minis = el("div", "m-minis", w);
    var mini = function (titre, valeur, detail) {
      if (!valeur) return;
      var x = el("div", "m-mini", minis);
      el("span", "", x, titre); el("b", "", x, valeur); if (detail) el("small", "", x, detail);
    };
    mini("Ressenti", meteoMurNombre(mt.ressentie) == null ? "" : meteoMurDeg(mt.ressentie), meteoMurNombre(auj.max) == null ? "" : "max " + meteoMurDeg(auj.max) + " · min " + meteoMurDeg(auj.min));
    var uv = meteoMurNombre(mt.uv);
    mini("UV", uv == null ? "" : String(Math.round(uv)), uv == null ? "" : uv < 3 ? "faible" : uv < 6 ? "modéré" : uv < 8 ? "élevé" : uv < 11 ? "très élevé" : "extrême");
    mini("Vent", meteoMurNombre(mt.ventKmh) == null ? "" : Math.round(mt.ventKmh) + " km/h", meteoMurNombre(mt.rafalesKmh) == null ? "" : "rafales " + Math.round(mt.rafalesKmh));
    mini("Humidité", meteoMurNombre(mt.humidite) == null ? "" : Math.round(mt.humidite) + " %", "");
    mini("Pression", meteoMurNombre(mt.pression) == null ? "" : Math.round(mt.pression) + " hPa", "");
    var lev = meteoMurHeureMin(auj.lever), cou = meteoMurHeureMin(auj.coucher);
    mini("Soleil", lev && cou ? lev + " · " + cou : "", lev && cou ? "lever · coucher" : "");
    var vis = meteoMurNombre(mt.visibiliteM);
    mini("Visibilité", vis == null ? "" : (vis >= 10000 ? "10+ km" : toileNombre(Math.round(vis / 100) / 10) + " km"), "");
    var src = Array.isArray(m.sources) ? m.sources.map(function (s) { return String(s).slice(0, 30); }).filter(Boolean) : [];
    var age = meteoMurNombre(m.t) == null ? null : Math.max(0, Math.round((now - m.t) / 60000));
    el("p", "m-sources", w, (src.length ? "Sources : " + src.join(", ") : "") + (age == null ? "" : (src.length ? " · " : "") + (age < 1 ? "lu à l'instant" : "lu il y a " + age + " min")));
    return page.el;
  }
  // Lit la météo de la maison par l'API du propriétaire (/moi) et la dessine ; en panne, un bandeau « Réessayer ».
  function toileMeteoDetail(corps, toile) {
    var faute = function (t) { var e = new Error(t); e.igor = true; return e; };
    var lire = function () {
      corps.replaceChildren();
      toileObjet(corps, "Météo", 1010, "58,96,132").etat.textContent = "Lecture de la météo…";
      toile.demander_(toile.api + "/moi/meteo?lieu=maison").then(function (x) {
        if (x.status === 403) throw faute("La météo détaillée s'ouvre clé présente seulement");
        if (x.status === 404) throw faute("La position de la maison n'est pas connue");
        if (!x.ok) throw faute("La météo ne répond pas");
        return x.json();
      }).then(function (m) {
        if (!m || typeof m !== "object" || !m.maintenant) throw faute("La météo ne répond pas");
        if (corps.isConnected) meteoMurDessiner(corps, m);
      }).catch(function (e) {
        corps.replaceChildren();
        toilePanne(toileObjet(corps, "Météo", 180, "58,96,132").bas, lire, e && e.igor ? e.message : "La météo ne répond pas");
      });
    };
    lire();
  }
