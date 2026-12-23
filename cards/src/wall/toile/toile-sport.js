  // ----- la page Sport du mur (croquis 193) : une séance sur son vrai relief -----
  // Les séances viennent de la montre, par l'API du propriétaire (clé présente : GET /moi/montre/seances) ; le relief et le
  // tracé d'une séance de GET /moi/montre/seance/<id>/relief (site/montre-relief.ts). Rien n'est inventé : une mesure que la
  // montre n'a pas donnée n'est pas montrée ; une séance sans GPS le dit ; un relief qui ne répond pas laisse le tracé.
  // La page complète du site (carte, photos, GPX, renommer, effacer, records, activités détectées) s'ouvre par « Tout voir ».
  var TOILE_SPORT_ALLURE = { course: 1, trail: 1 }, TOILE_SPORT_MARCHE = { randonnee: 1, marche: 1 };
  var TOILE_SPORT_SOURCE = "Relief : Mapzen, Terrain Tiles. Europe : Copernicus et Union européenne, EU-DEM ; Autriche © offene Daten Österreichs, DGM ; Norvège © Kartverket ; Royaume-Uni © Environment Agency 2015 ; ailleurs : 3DEP, SRTM et GMTED2010 (U.S. Geological Survey), ETOPO1 (NOAA), ArcticDEM (DigitalGlobe, NSF), Canada (licence ouverte), INEGI 2016, © Geoscience Australia 2017, © LINZ 2011.";
  var TOILE_SPORT_CSS = [
    ".sp-chiffres { position: absolute; left: 48px; right: 48px; top: 150px; z-index: 2; display: flex; align-items: center; gap: 64px; white-space: nowrap; pointer-events: none; } .sp-chiffres .num { font-size: 86px; letter-spacing: 0; } .sp-chiffres .dim { font-size: 27px; }",
    ".sp-dit { position: absolute; left: 48px; right: 48px; top: 0; bottom: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; text-align: center; font-size: 27px; line-height: 1.4; color: #a29c92; pointer-events: none; } .sp-dit[hidden] { display: none; } .sp-dit.haut-scene { bottom: auto; flex-direction: row; min-height: 72px; } .sp-dit button { pointer-events: auto; flex: none; }",
    ".sp-profil svg { display: block; width: 100%; height: 150px; touch-action: pan-y; cursor: pointer; } .sp-profil .sp-lit { display: flex; justify-content: space-between; margin-top: 10px; font-size: 23px; line-height: 28px; color: #a29c92; }",
    ".sport-mur .li { width: 100%; padding: 0; text-align: left; color: inherit; font: inherit; background: transparent; border: 0; border-radius: 0; box-shadow: none; } .sport-mur .li.choisi { background: rgba(255,255,255,.05); border-radius: 24px; margin: 0 -14px; padding: 0 14px; width: calc(100% + 28px); }",
    ".sport-mur .sp-plus { margin-top: 18px; } .sport-mur .sp-note { padding: 0 6px; font-size: 20px; line-height: 1.4; color: #a29c92; }"
  ].join("\n");
  function toileSportVirgule(v, n) { return v.toLocaleString("fr-FR", { minimumFractionDigits: n, maximumFractionDigits: n }); }
  // 3:12 (heures et minutes) au-delà d'une heure ; 44:10 (minutes et secondes) en dessous.
  function toileSportDuree(s) { s = Math.round(s); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? h + ":" + (m < 10 ? "0" : "") + m : m + ":" + (x < 10 ? "0" : "") + x; }
  // « Dimanche » cette semaine, sinon « 12 décembre » (et l'année, si ce n'est pas celle-ci).
  function toileSportJour(ms) {
    var d = new Date(ms), n = new Date(), j = Math.round((new Date(n).setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 86400000);
    if (j === 0) return "aujourd'hui";
    if (j === 1) return "hier";
    return d.toLocaleDateString("fr-FR", j > 0 && j < 7 ? { weekday: "long" } : d.getFullYear() === n.getFullYear() ? { day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" });
  }
  function toileSportNombre(v) { return typeof v === "number" && isFinite(v) && v > 0 ? v : null; }
  // [valeur, mot] : l'allure d'un coureur, celle d'un nageur, la vitesse des autres ; null sans distance.
  function toileSportAllure(s) {
    var m = toileSportNombre(s.distanceM), t = toileSportNombre(s.dureeS);
    if (!m || !t || m < 50) return null;
    if (TOILE_SPORT_ALLURE[s.sport]) return [toileSportDuree(t / m * 1000) + " /km", "allure"];
    if (s.sport === "natation") return [toileSportDuree(t / m * 100) + " /100 m", "allure"];
    return [toileSportVirgule(m / t * 3.6, 1) + " km/h", TOILE_SPORT_MARCHE[s.sport] ? "allure" : "vitesse moyenne"];
  }
  // Ouvre la page dans `corps` ; `choix.seance` : une séance précise. Rend ce qui la referme (le dessin 3D rend sa mémoire).
  function toileSportPage(corps, toile, choix) {
    var page = toileObjet(corps, "Sport", 1100, "40,110,120"), noms = {}, seances = [], suite = null, choisie = null, scene = null, tour = 0, fini = false, sans3d = false, avecRelief = false;
    page.el.classList.add("sport-mur");
    var chiffres = el("div", "sp-chiffres", page.haut), trou = el("div", "trou", page.haut), dit = el("div", "sp-dit", trou);
    var profil = toileObjetCarte(page.bas, "Glissez pour suivre le parcours", "sp-profil"), dessin = el("div", "", profil), lit = el("div", "sp-lit", profil), litKm = el("span", "sp-km", lit), litAlt = el("span", "sp-alt", lit);
    var g3 = el("div", "g3", page.bas), avant = toileObjetCarte(page.bas, "Avant", "sp-avant"), liste = toileObjetCarte(page.suite, "Toutes les séances", "sp-liste"), note = el("p", "sp-note", page.suite);
    page.etat.textContent = "Lecture du carnet…"; profil.hidden = avant.hidden = liste.hidden = true;
    function nom(s) { return String(s.nom || noms[s.activite] || noms[s.sport] || "Activité").slice(0, 60); }
    function demander(chemin, ms) {
      return toile.demander_(toile.api + "/moi/montre" + chemin, null, ms).then(function (x) {
        if (x.ok) return x.json();
        var e = new Error("sport"); e.dit = x.status === 403 ? "Le carnet de sport s'ouvre clé présente seulement" : x.status === 503 ? "Le carnet de la montre n'est pas réglé" : ""; throw e;
      });
    }
    function dire(t, relief, reessayer) {
      dit.replaceChildren(); dit.hidden = !t; dit.classList.toggle("haut-scene", !!relief);
      if (!t) return;
      el("span", "", dit, t);
      if (reessayer) { var b = el("button", "pil", dit, "Réessayer"); b.type = "button"; b.addEventListener("click", reessayer); }
    }
    function chiffre(v, u) { var d = el("div", "", chiffres); el("span", "num", d, v); if (u) { d.appendChild(document.createTextNode(" ")); el("span", "dim", d, u); } }
    function tuile(icone, titre, sous, c, f) {
      var t = f ? toileObjetTuile(g3, icone, titre, sous, c, "on", f).el : el("div", "tuile on", g3);
      if (f) return t;
      t.style.setProperty("--c", c); toileTrait(icone, t);
      var tb = el("div", "tb", t); el("b", "", tb, titre); el("i", "", tb, sous);
      return t;
    }
    function ligne(parent, s) {
      var km = toileSportNombre(s.distanceM), l = toileObjetLigne(parent, { icone: "chrono", c: "79,200,189", titre: nom(s), sous: toileSportJour(s.debut) + (km ? " · " + toileSportVirgule(km / 1000, 1) + " km" : ""), valeur: toileSportNombre(s.dureeS) ? toileSportDuree(s.dureeS) : "" }).el;
      var b = document.createElement("button"); b.type = "button"; b.className = l.className; b.style.cssText = l.style.cssText; b.dataset.seance = s.id;
      while (l.firstChild) b.appendChild(l.firstChild);
      l.replaceWith(b);
      if (choisie && s.id === choisie.id) { b.classList.add("choisi"); b.setAttribute("aria-current", "true"); }
      b.addEventListener("click", function () { ouvrir(s); corps.scrollTo({ top: 0, behavior: mouvementReduit() ? "auto" : "smooth" }); });
    }
    function vider(c) { while (c.children.length > 1) c.lastChild.remove(); }
    function lister() {
      vider(avant); vider(liste);
      var i = seances.indexOf(choisie), p = seances[i + 1];
      avant.hidden = !p; if (p) ligne(avant, p);
      liste.hidden = seances.length < 2; seances.forEach(function (s) { ligne(liste, s); });
      if (suite == null) return;
      var b = el("button", "pil sp-plus", liste, "Séances plus anciennes"); b.type = "button";
      b.addEventListener("click", function () { b.disabled = true; demander("/seances?n=20&avant=" + suite).then(ajouter).then(lister, function () { b.disabled = false; b.textContent = "Le carnet ne répond pas : réessayer"; }); });
    }
    function ajouter(j) {
      (j && Array.isArray(j.seances) ? j.seances : []).forEach(function (s) { if (s && typeof s.id === "string" && toileSportNombre(s.debut)) seances.push(s); });
      suite = j && toileSportNombre(j.suite);
    }
    // Une séance : ses chiffres tout de suite, son relief dès qu'il arrive.
    function ouvrir(s) {
      choisie = s;
      var j = toileSportJour(s.debut), km = toileSportNombre(s.distanceM), al = toileSportAllure(s), dp = toileSportNombre(s.dPlus);
      page.etat.textContent = j.charAt(0).toUpperCase() + j.slice(1) + " · " + nom(s);
      chiffres.replaceChildren(); g3.replaceChildren();
      if (km) chiffre(toileSportVirgule(km / 1000, 1), "km");
      if (toileSportNombre(s.dureeS)) chiffre(toileSportDuree(s.dureeS), s.dureeS < 3600 ? "min" : "");
      if (dp) chiffre(toileNombre(Math.round(dp)), "m D+");
      if (toileSportNombre(s.poulsMoy)) tuile("coeur", String(Math.round(s.poulsMoy)), "cœur moyen", "214,110,170");
      if (al) tuile("mesure", al[0], al[1], "79,200,189");
      tuile("boussole", "Tout voir", s.gps ? "carte, photos, GPX" : "mesures, photos", OBJET_VERT, function () { window.igorMur.ouvrirOnglet("sport", { complet: true, seance: s.id }); });
      lister(); relief(s);
    }
    function etatScene() {
      if (!scene || trou.classList.contains("sp-vide")) return;
      if (!scene.moteur || sans3d) dire("Cet écran ne peut pas dessiner le relief : voici le tracé, à plat.", true);
      else if (!avecRelief) dire("Le relief ne répond pas : voici le tracé seul.", true, function () { relief(choisie); });
      else dire("");
    }
    function sansScene(oui) { page.el.classList.toggle("sans-scene", oui); }
    function relief(s) {
      var t = ++tour;
      profil.hidden = true; note.textContent = "";
      trou.classList.add("sp-vide");
      if (!s.gps) { sansScene(true); dire("Séance sans GPS : ni tracé ni relief, seulement les chiffres de la montre."); return; }
      sansScene(false); dire("Le relief arrive…");
      demander("/seance/" + encodeURIComponent(s.id) + "/relief", 25000).then(function (d) {
        if (fini || t !== tour) return;
        if (!d || !Array.isArray(d.trace) || d.trace.length < 2) { sansScene(true); dire("Séance sans GPS : ni tracé ni relief, seulement les chiffres de la montre."); return; }
        trou.classList.remove("sp-vide");
        if (!scene) scene = toileSportScene(trou, function (oui) { sans3d = oui; etatScene(); });
        var H = scene.montrer(d);
        avecRelief = !!d.relief; etatScene();
        note.textContent = d.relief ? (H.fois > 1.05 ? "Hauteurs du relief grossies " + toileSportVirgule(H.fois, 1) + " fois. " : "") + (d.cadre && d.cadre.tourne ? "L'est est au fond. " : "Le nord est au fond. ") + TOILE_SPORT_SOURCE : "";
        suivre(d, H);
      }).catch(function (e) { if (fini || t !== tour) return; sansScene(true); dire(e && e.dit || "Le parcours ne répond pas : voici les chiffres.", false, function () { relief(s); }); });
    }
    // Le profil : l'altitude de la montre ; si elle n'en a pas donné, celle du relief sous le tracé (dite telle).
    function suivre(d, H) {
      var n = d.trace.length, deMontre = d.trace.some(function (p) { return p[3] != null; });
      var A = d.trace.map(function (p) { if (deMontre) return p[3]; var x = toileSportPoint(p); return H.a(x[0], x[1]); }), vraies = A.filter(function (a) { return a != null; });
      var min = Math.min.apply(null, vraies), e = Math.max(20, Math.max.apply(null, vraies) - min), X = function (i) { return i * 924 / (n - 1); }, Y = function (a) { return a == null ? 130 : 130 - (a - min) / e * 105; }, bouts = [], b = null;
      A.forEach(function (a, i) { if (a == null) { b = null; return; } if (!b) bouts.push(b = []); b.push([X(i), Y(a)]); });
      if (!vraies.length) bouts = [[[0, 130], [924, 130]]];
      dessin.replaceChildren();
      var s = toileObjetSvg(dessin, "", "0 0 924 150", bouts.map(function (b) {
        var l = b.map(function (p) { return p[0].toFixed(1) + " " + p[1].toFixed(1); }).join("L");
        return (vraies.length ? '<path d="M' + b[0][0].toFixed(1) + " 150L" + l + "L" + b[b.length - 1][0].toFixed(1) + ' 150Z" fill="rgba(79,200,189,.2)"/>' : "") + '<path d="M' + l + '" fill="none" stroke="rgb(79,200,189)" stroke-width="4" stroke-linejoin="round"/>';
      }).join("") + '<circle r="13" fill="#ece7de"/>'), rond = s.querySelector("circle");
      s.setAttribute("role", "slider"); s.setAttribute("aria-label", "Suivre le parcours"); s.setAttribute("aria-valuemin", "0"); s.setAttribute("aria-valuemax", "100");
      function aller(v) {
        var i = Math.round(v * (n - 1)), a = A[i];
        rond.setAttribute("cx", Math.max(13, Math.min(911, X(i)))); rond.setAttribute("cy", Y(a));
        litKm.textContent = "km " + toileSportVirgule(d.trace[i][2], 1); litAlt.textContent = a == null ? "" : toileNombre(Math.round(a)) + (deMontre ? " m d'altitude" : " m d'altitude (relief)");
        s.setAttribute("aria-valuenow", String(Math.round(v * 100))); s.setAttribute("aria-valuetext", litKm.textContent + (a == null ? "" : ", " + litAlt.textContent));
        scene.placer(i);
      }
      toileGlisser(s, aller);
      profil.hidden = false; aller(.18);
    }
    function lire() {
      toilePanneOter(page.bas);
      // Les noms français des activités : le catalogue des pages du site ; sans lui, « Activité ».
      var catalogue = toile.demander_(toile.base + "/onglets/activites.json").then(function (x) { return x.ok ? x.json() : null; }).then(function (c) { (c && Array.isArray(c.types) ? c.types : []).forEach(function (t) { noms[t.cle] = t.nom; }); }).catch(function () { /* sans noms */ });
      Promise.all([demander("/seances?n=20"), catalogue]).then(function (l) {
        if (fini) return;
        seances = []; ajouter(l[0]);
        if (!seances.length) { page.etat.textContent = ""; dire("Aucune séance dans le carnet : elles arrivent de la montre, par le téléphone."); return; }
        ouvrir(seances.filter(function (s) { return choix && s.id === choix.seance; })[0] || seances[0]);
      }).catch(function (e) { if (fini) return; page.etat.textContent = ""; toilePanne(page.bas, lire, e && e.dit || "Le carnet de sport ne répond pas"); });
    }
    lire();
    return function () { fini = true; if (scene) scene.detruire(); scene = null; };
  }
