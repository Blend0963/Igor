  // ===== la vitre : ce qui passe par-dessus floute ce qui est derrière (croquis 168, règle F et performance P) =====
  // Une seule vitre pour tout le mur : quand une fenêtre (le son, les notifications, un dialogue) ou la zone d'Igor passe
  // par-dessus, le contenu du mur est flouté comme UNE couche (`filter: blur` sur les grands blocs, jamais deux flous
  // empilés) et voilé de noir. Restent nets : la fenêtre et le bouton qui l'a ouverte (allumé). Un toucher en dehors
  // ferme la fenêtre sans rien déclencher dessous. Une fenêtre ouverte sur une autre fait passer la première derrière la
  // vitre (voile 50 %). La zone d'Igor laisse passer les touchers (un toucher ailleurs ne l'arrête pas, croquis 165).
  // Le bandeau discret (verre dépoli, `.bandeau-verre`) ne floute pas le mur.
  // Paliers, choisis tout seuls (la médiane des images pendant les premières ouvertures, au-delà de 20 ms on descend
  // d'un palier et le mur s'en souvient) : 1 flou animé ; 2 flou posé d'un coup, seul le voile est animé ; 3 voile
  // seul (60 %), sans flou. L'instantané pré-flouté du croquis (palier 3 du croquis) n'est pas construit.
  // Mouvement réduit : des fondus de 150 ms, sans recul ni flou animé.
  var VITRE_NIVEAUX = {
    fenetre: { flou: 14, voile: 0.35, echelle: 0.985, entree: 240, sortie: 180 },
    igor: { flou: 16, voile: 0.4, echelle: 0.98, entree: 420, sortie: 400 },
    discussion: { flou: 8, voile: 0.22, echelle: 0.99, entree: 420, sortie: 400 }
  };
  var VITRE_PALIER_CLE = "igor-mur-vitre-palier";
  // Les réglages d'une ouverture : `niveau` (fenetre, igor, discussion), `palier` (1 à 3), `reduit` (mouvement réduit),
  // `empile` (une fenêtre déjà ouverte passe derrière).
  function vitreReglages(niveau, palier, reduit, empile) {
    var n = VITRE_NIVEAUX[niveau] || VITRE_NIVEAUX.fenetre;
    var r = { flou: n.flou, voile: empile ? 0.5 : n.voile, echelle: n.echelle, entree: n.entree, sortie: n.sortie, flouAnime: palier === 1 };
    if (palier >= 3) { r.flou = 0; r.voile = 0.6; r.echelle = 1; }
    if (reduit) { r.entree = 150; r.sortie = 150; r.echelle = 1; r.flouAnime = false; }
    return r;
  }
  // Le palier à garder : celui qui est sauvé (s'il existe), un cran plus bas si la médiane des images dépasse 20 ms.
  function vitrePalier(sauve, mediane) {
    var p = sauve === 1 || sauve === 2 || sauve === 3 ? sauve : 1;
    if (typeof mediane === "number" && mediane > 20) p = Math.min(3, p + 1);
    return p;
  }
  // Un ressort amorti (ζ, ω) en courbe CSS `linear()` (croquis 168, planche P) ; dépasse d'environ 4 % pour ζ 0,72.
  function vitreRessort(dureeMs, z, w) {
    var p = [];
    for (var i = 0; i <= 24; i++) {
      var k = i / 24, t = k * dureeMs / 1000, wd = w * Math.sqrt(1 - z * z);
      var v = k >= 1 ? 1 : 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w / wd) * Math.sin(wd * t));
      p.push(i === 24 ? "1" : v.toFixed(3));
    }
    return "linear(" + p.join(", ") + ")";
  }
  var VITRE_SORTIE = "cubic-bezier(.2,.8,.2,1)", VITRE_ENTREE = "cubic-bezier(.4,0,1,1)";
  var TOILE_VITRE_CSS = [
    ":host { --vitre-flou: 0px; --vitre-echelle: 1; --vitre-d: 240ms; --vitre-c: " + VITRE_SORTIE + "; }",
    ".vitre-floue { filter: blur(var(--vitre-flou)); transform: scale(var(--vitre-echelle)); transform-origin: 50% 45%; transition: filter var(--vitre-d) var(--vitre-c), transform var(--vitre-d) var(--vitre-c); will-change: filter, transform; pointer-events: none; }",
    ":host([data-vitre-pose]) .vitre-floue { transition: transform var(--vitre-d) var(--vitre-c); }",
    ".vitre-voile { position: absolute; inset: 0; z-index: 136; background: #08090a; opacity: 0; transition: opacity var(--vitre-d) var(--vitre-c); }",
    ".vitre-voile.passe { pointer-events: none; }",
    // La barre : ses boutons passent derrière la vitre, sauf celui qui a ouvert la fenêtre (net, allumé).
    ".barre.vitre-barre > .gauche > button:not(.vitre-ancre), .barre.vitre-barre > .demande:not(.vitre-ancre) { filter: blur(6px); opacity: 0.65; transition: filter var(--vitre-d), opacity var(--vitre-d); }",
    ":host([data-vitre-pose]) .barre.vitre-barre > .gauche > button:not(.vitre-ancre) { transition: opacity var(--vitre-d); }",
    ".barre .vitre-ancre { background: var(--t-card2); color: var(--t-fg); border: 2px solid var(--t-fg) !important; }",
    // Une fenêtre sort de son bouton en ressort (≈ 360 ms, ζ 0,78, ω 18) ; sans bouton, du centre.
    ".vitre-sort { animation: vitre-sort 360ms " + vitreRessort(360, 0.78, 18) + " both; }",
    "@keyframes vitre-sort { from { opacity: 0; transform: translateY(40px) scale(0.86); } 40% { opacity: 1; } }",
    // Le bandeau discret : verre fumé, le mur ne bouge pas.
    // Matière 175 : le verre flottant commun, dense, qui se lit sans flou (plus de `backdrop-filter` ici).
    ".bandeau-verre { " + MATIERE.flottant + " }",
    // Le verre fumé et flouté des panneaux qui flottent (demande du 23 décembre) : le son, les notifications, le téléphone,
    // le bandeau d'appel et les réglages d'un appareil. Derrière le son et les notifications, la vitre floute déjà le mur : leur
    // fond est seulement translucide (jamais deux flous empilés). Les autres portent leur flou. Au dernier palier
    // (`data-verre=plein`) ou sans flou possible, tous gardent leur fond opaque.
    ".panneau-son, .panneau-notifs, .panneau-tel { border-color: var(--t-line); box-shadow: var(--t-ombre-verre); }",
    ":host([data-vitre]:not([data-verre=plein])) :is(.panneau-son, .panneau-notifs) { background: var(--t-verre), rgba(24,24,24,.5); }",
    "@supports (backdrop-filter: blur(1px)) { :host(:not([data-verre=plein])) :is(.bandeau-appel, .panneau-tel) { background: var(--t-verre), rgba(24,24,24,.6); " + MATIERE.flou + " }",
    // La page du téléphone couvre la grande heure de l'accueil : plus fumée, pour que son titre se lise.
    "  :host(:not([data-verre=plein])) .panneau-tel { background: var(--t-verre), rgba(24,24,24,.76); }",
    "  :host(:not([data-verre=plein])) .opt-feuille { background: var(--t-verre), rgba(20,20,20,.5); " + MATIERE.flou + " }",
    // Sous la feuille, un voile plus léger : le verre laisse deviner les couleurs de l'écran.
    "  :host(:not([data-verre=plein])) .opt-fond { --t-voile: rgba(8,9,10,.42); } }",
    // La confirmation d'une action lourde (toile-ecrans.js) : la vitre la voile déjà, son propre fond s'efface.
    ":host([data-vitre]) .confirmer-voile { background: transparent; } .confirmer-voile .confirmer { animation: vitre-sort 360ms " + vitreRessort(360, 0.78, 18) + " both; }",
    "@media (prefers-reduced-motion: reduce) { .vitre-sort { animation: fondu 150ms both; } .vitre-floue { transition: none; } }"
  ].join("\n");
  // `r` : la racine du mur ; `hote` : l'élément <igor-toile> (variables CSS) ; `barre` : la barre du bas (son élément).
  function toileVitre(r, hote, barre) {
    var voile = el("div", "vitre-voile", r); voile.hidden = true;
    var pile = [], floues = [], palier = 1, mesures = 0, tFin = null;
    try { palier = vitrePalier(Number(window.localStorage.getItem(VITRE_PALIER_CLE)) || null, null); } catch (e) { /* pas de stockage */ }
    // Le verre de la barre et de la zone d'Igor : au dernier palier (le flou coûte trop), un fond presque opaque.
    function verre() { if (palier >= 3) hote.dataset.verre = "plein"; else delete hote.dataset.verre; }
    verre();
    function reduit() { try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }
    // Mesure les images pendant les trois premières ouvertures ; trop lentes : un palier plus bas, retenu.
    function mesurer(duree) {
      if (mesures >= 3 || palier >= 3 || typeof requestAnimationFrame !== "function") return;
      mesures++;
      var t = [], avant = performance.now(), fin = avant + duree;
      (function image(now) {
        t.push(now - avant); avant = now;
        if (now < fin) { requestAnimationFrame(image); return; }
        if (t.length < 6) return;
        t.sort(function (a, b) { return a - b; });
        var p = vitrePalier(palier, t[Math.floor(t.length / 2)]);
        if (p !== palier) { palier = p; verre(); try { window.localStorage.setItem(VITRE_PALIER_CLE, String(p)); } catch (e) { /* pas de stockage */ } }
      })(avant);
    }
    function nets() {
      var n = [voile];
      pile.forEach(function (x, i) { if (i === pile.length - 1) n = n.concat(x.nets); });
      return n;
    }
    function poser() {
      clearTimeout(tFin);
      floues.forEach(function (x) { x.classList.remove("vitre-floue"); });
      floues = [];
      if (barre) { barre.classList.remove("vitre-barre"); barre.querySelectorAll(".vitre-ancre").forEach(function (b) { b.classList.remove("vitre-ancre"); }); }
      var haut = pile[pile.length - 1];
      if (!haut) {
        var s = vitreReglages("fenetre", palier, reduit(), false);
        hote.style.setProperty("--vitre-d", s.sortie + "ms"); hote.style.setProperty("--vitre-c", VITRE_ENTREE);
        voile.style.opacity = "0";
        hote.style.setProperty("--vitre-flou", "0px"); hote.style.setProperty("--vitre-echelle", "1");
        tFin = setTimeout(function () { if (!pile.length) { voile.hidden = true; delete hote.dataset.vitre; delete hote.dataset.vitrePose; } }, s.sortie);
        return;
      }
      var reg = vitreReglages(haut.niveau, palier, reduit(), pile.length > 1);
      var garder = nets();
      Array.prototype.forEach.call(r.children, function (c) {
        if (c.localName === "style" || c === barre || garder.indexOf(c) >= 0 || c.hidden) return;
        c.classList.add("vitre-floue"); floues.push(c);
      });
      // Les fenêtres d'en dessous passent derrière la vitre.
      pile.slice(0, -1).forEach(function (x) { x.nets.forEach(function (c) { if (c.parentNode === r && floues.indexOf(c) < 0) { c.classList.add("vitre-floue"); floues.push(c); } }); });
      if (barre && haut.barre !== "cache") {
        barre.classList.add("vitre-barre");
        if (haut.ancre) haut.ancre.classList.add("vitre-ancre");
      }
      hote.dataset.vitre = haut.niveau;
      if (reg.flouAnime) delete hote.dataset.vitrePose; else hote.dataset.vitrePose = "";
      hote.style.setProperty("--vitre-d", reg.entree + "ms"); hote.style.setProperty("--vitre-c", VITRE_SORTIE);
      voile.classList.toggle("passe", !!haut.passe);
      if (voile.hidden) { voile.hidden = false; voile.style.opacity = "0"; void voile.offsetWidth; }
      voile.style.opacity = String(reg.voile);
      hote.style.setProperty("--vitre-flou", reg.flou + "px");
      hote.style.setProperty("--vitre-echelle", String(reg.echelle));
      if (reg.flouAnime) mesurer(reg.entree);
    }
    // Un toucher sur le voile (hors de la fenêtre) ferme la fenêtre du dessus, sans rien déclencher dessous.
    voile.addEventListener("click", function (e) {
      e.stopPropagation();
      var haut = pile[pile.length - 1];
      if (haut && !haut.passe && haut.fermer) haut.fermer();
    });
    var api = {
      // `cle` : qui ouvre (un objet ou un nom) ; o : { niveau, nets: [éléments nets], ancre, fermer(), barre: "cache", passe }.
      ouvrir: function (cle, o) {
        o = o || {};
        api.fermer(cle, true);
        pile.push({ cle: cle, niveau: o.niveau || "fenetre", nets: (o.nets || []).filter(Boolean), ancre: o.ancre || null, fermer: o.fermer || null, barre: o.barre || null, passe: !!o.passe });
        poser();
      },
      fermer: function (cle, sansPoser) {
        var i = pile.findIndex(function (x) { return x.cle === cle; });
        if (i < 0) return;
        pile.splice(i, 1);
        if (!sansPoser) poser();
      },
      // Une fenêtre qui s'ouvre et se ferme par son attribut `hidden` (le son, les notifications).
      suivre: function (fenetre, o) {
        var ouverte = false;
        function voir() {
          var oui = !fenetre.hidden && fenetre.isConnected;
          if (oui === ouverte) return;
          ouverte = oui;
          if (oui) { fenetre.classList.remove("vitre-sort"); void fenetre.offsetWidth; fenetre.classList.add("vitre-sort"); api.ouvrir(fenetre, Object.assign({ nets: [fenetre] }, o)); }
          else api.fermer(fenetre);
        }
        new MutationObserver(voir).observe(fenetre, { attributes: true, attributeFilter: ["hidden"] });
        voir();
      },
      // Les dialogues posés à la racine (la confirmation d'une action lourde…) : vitre tant qu'ils sont là.
      suivreDialogues: function (classe, o) {
        new MutationObserver(function (ms) {
          ms.forEach(function (m) {
            Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.classList && n.classList.contains(classe)) api.ouvrir(n, Object.assign({ nets: [n] }, o)); });
            Array.prototype.forEach.call(m.removedNodes, function (n) { if (n.classList && n.classList.contains(classe)) api.fermer(n); });
          });
        }).observe(r, { childList: true });
      },
      ouverte: function () { return pile.length > 0; },
      palier: function () { return palier; },
      // Verrou, alarme : plus rien par-dessus.
      oublier: function () { pile = []; poser(); }
    };
    return api;
  }
