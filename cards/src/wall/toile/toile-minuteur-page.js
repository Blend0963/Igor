  // ----- la page Minuteur (croquis 193) : un cadran que le doigt tourne -----
  // De 1 à 60 minutes, d'un tour de doigt ; trois durées toutes prêtes ; « Lancer » ajoute au magasin des minuteurs
  // (toile-minuteurs.js, huit au plus). « En cours » : chacun, ce qui reste, une minute de plus, arrêter. Les cartes de
  // l'accueil (toile-minuteur-carte.js) montrent les mêmes. Un minuteur sonne à sa fin, où que l'on soit sur le mur.
  var TOILE_MINUTEUR_PRETS = [["Pâtes", 9], ["Thé", 4], ["Four", 25]];
  var TOILE_MINUTEUR_PAGE_CSS = [
    ".cadran { position: absolute; left: 140px; top: 190px; width: 800px; height: 800px; touch-action: none; cursor: pointer; } .cadran text { font-family: var(--t-font); font-size: 32px; fill: #a29c92; } .cadran .ob-min { font: 300 170px var(--t-num); fill: #ece7de; letter-spacing: -.04em; } .cadran .tour { stroke: #e2a94a; }",
    ".ob .prets { display: flex; justify-content: center; gap: 18px; flex-wrap: wrap; } .ob .prets .pil.choisi { " + MATIERE.choisi + " }",
    ".en-cours .li.fini .va { color: var(--t-amber); }"
  ].join("\n");
  function toileMinuteurPage(corps) {
    var page = toileObjet(corps, "Minuteur", 1030, "160,110,46"), minutes = 12, nom = "", dit = 0;
    var point = function (m, r) { var a = m / 60 * 2 * Math.PI - Math.PI / 2; return [(Math.cos(a) * r).toFixed(2), (Math.sin(a) * r).toFixed(2)]; }, traits = "";
    for (var i = 0; i < 60; i++) traits += '<path d="M' + point(i, 352) + "L" + point(i, i % 5 ? 340 : 328) + '" stroke-width="' + (i % 5 ? 3 : 6) + '" stroke-linecap="round"/>';
    var s = toileObjetSvg(page.haut, "cadran", "-400 -400 800 800", '<defs><radialGradient id="cadran-g" cx=".4" cy=".3"><stop offset="0" stop-color="#3b3b3b"/><stop offset="1" stop-color="#262626"/></radialGradient><filter id="cadran-o" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="20" stdDeviation="24" flood-opacity=".6"/></filter></defs>'
      + '<circle r="372" fill="#171717"/><g class="traits">' + traits + '</g><path class="tour" fill="none" stroke-width="20" stroke-linecap="round"/><circle r="262" fill="url(#cadran-g)" filter="url(#cadran-o)"/><circle class="bout" r="30" fill="#f4efe6"/><text class="ob-min" y="44" text-anchor="middle"></text><text class="unite" y="112" text-anchor="middle"></text>');
    s.setAttribute("role", "slider"); s.setAttribute("aria-label", "Durée du minuteur"); s.setAttribute("aria-valuemin", "1"); s.setAttribute("aria-valuemax", "60");
    var tr = s.querySelectorAll(".traits path"), tour = s.querySelector(".tour"), bout = s.querySelector(".bout"), tMin = s.querySelector(".ob-min"), tUn = s.querySelector(".unite");
    function regler(m, n) {
      minutes = m; nom = n || "";
      var p = point(m, 300);
      tr.forEach(function (t, k) { t.setAttribute("stroke", k < m ? "#e2a94a" : "#5a564f"); });
      tour.setAttribute("d", "M0 -300A300 300 0 " + (m > 30 ? 1 : 0) + " 1 " + (m >= 60 ? "-.1 -300" : p.join(" ")));
      bout.setAttribute("cx", p[0]); bout.setAttribute("cy", p[1]);
      tMin.textContent = String(m); tUn.textContent = m > 1 ? "minutes" : "minute";
      s.setAttribute("aria-valuenow", String(m)); s.setAttribute("aria-valuetext", m + " minutes");
      prets.querySelectorAll(".pil").forEach(function (b) { b.classList.toggle("choisi", !!nom && b.dataset.nom === nom); });
    }
    var prets = el("div", "prets", page.bas);
    TOILE_MINUTEUR_PRETS.forEach(function (x) { var b = el("button", "pil", prets, x[0] + " " + x[1] + " min"); b.type = "button"; b.dataset.nom = x[0]; b.addEventListener("click", function () { regler(x[1], x[0]); }); });
    var go = el("button", "go", page.bas, "Lancer"); go.type = "button";
    go.addEventListener("click", function () {
      if (!toileMinuteursAjouter(minutes, nom || null)) { page.etat.textContent = "Huit minuteurs au plus"; page.etat.classList.add("err"); dit = Date.now(); }
      dessiner();
    });
    toileGlisser(s, function (v, e, b) {
      var a = Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2) + Math.PI / 2;
      regler(Math.round(((a + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI) * 60) || 60);
    });
    // Les minuteurs en cours : une ligne chacun, tenue à jour (elle ne se reconstruit pas à chaque seconde).
    var cours = toileObjetCarte(page.bas, "En cours", "en-cours"), lignes = {};
    function creer(id) {
      var l = toileObjetLigne(cours, { icone: "sablier", c: OBJET_AMBRE, titre: "", sous: " ", valeur: "" });
      var plus = el("button", "pil plus", l.el, "+ 1 min"), croix = el("button", "cercle arret", l.el); plus.type = croix.type = "button"; toileTrait("croix", croix);
      plus.addEventListener("click", function () { toileMinuteurPlus(id); dessiner(); });
      croix.addEventListener("click", function () { toileMinuteursRetirer(id); dessiner(); });
      l.plus = plus; l.croix = croix;
      return l;
    }
    function dessiner() {
      var t = Date.now(), vus = {}, tous = toileMinuteursTic();
      if (dit && t - dit > 5000) { dit = 0; page.etat.textContent = ""; page.etat.classList.remove("err"); }
      cours.hidden = !tous.length;
      tous.forEach(function (m) {
        var l = lignes[m.id] || (lignes[m.id] = creer(m.id)), fini = m.pause == null && m.fin <= t, n = toileMinuteurNom(m);
        vus[m.id] = true;
        l.el.classList.toggle("fini", fini);
        l.titre.textContent = n; l.sous.textContent = fini ? "terminé" : (m.pause != null ? "en pause · " : "") + "sur " + toileMinuteurSur(m.duree);
        l.valeur.textContent = toileMinuteurDit(toileMinuteurReste(m));
        l.croix.setAttribute("aria-label", (fini ? "Fermer le minuteur " : "Arrêter le minuteur ") + m.nom); l.plus.setAttribute("aria-label", "Une minute de plus : " + m.nom);
      });
      Object.keys(lignes).forEach(function (id) { if (!vus[id]) { lignes[id].el.remove(); delete lignes[id]; } });
    }
    regler(12); dessiner();
    var tic = setInterval(function () { if (!page.el.isConnected) { clearInterval(tic); return; } dessiner(); }, 1000);
  }
