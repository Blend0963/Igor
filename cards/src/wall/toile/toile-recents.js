  // ----- les Récents du mur (croquis 126) -----
  // Les compositions des 7 derniers jours (GET /toile/recents), qui montent par-dessous l'accueil. Chacune :
  // « Rouvrir » (le plan gardé, les données relues, sans rappeler Mistral), « Épingler » (vers l'accueil),
  // « Refaire avec Igor » (la même question, un nouveau tour), « Oublier ». Un appui long épingle aussi.
  var TOILE_RECENTS_CSS = [
    ".tiroir .tete { display: flex; align-items: center; justify-content: space-between; margin-bottom: 18px; }",
    ".tiroir .rec { background: var(--t-card); border: 1px solid var(--t-line); border-radius: 22px; padding: 18px 22px; margin-bottom: 16px; }",
    ".tiroir .rec .q { font-size: 30px; } .tiroir .rec .s { color: var(--t-dim); font-size: 22px; margin: 6px 0 12px; }",
    ".tiroir .rec .bt { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }",
    ".tiroir .rec.epingle { border-color: var(--t-amber); }"
  ].join("\n");
  var TOILE_TYPES_NOMS = { meteo: "météo", vignette: "carte", explorer: "carte", passages: "passages", appareils: "appareils", tableau: "tableau", minuteur: "minuteur", calculatrice: "calcul", texte: "texte", recette: "recette", "graphique-valeurs": "graphique" };
  function toileRecents(tiroir, toile, nav) {
    var tete = el("div", "tete", tiroir);
    el("h2", "", tete, "Récents");
    var f = el("button", "g fermer-recents", tete, "Fermer"); f.type = "button";
    f.addEventListener("click", function () { nav.fermer(); });
    var liste = el("div", "liste", tiroir);
    function geste(chemin, corps) { return toile.poster(toile.api + chemin, corps).then(function (x) { return x.status; }).catch(function () { return 0; }); }
    function dessiner(l) {
      liste.replaceChildren();
      if (!l.length) { el("div", "vide", liste, "Rien depuis 7 jours."); return; }
      l.forEach(function (r) {
        var c = el("div", "rec" + (r.epingle ? " epingle" : ""), liste);
        c.dataset.id = r.id;
        el("div", "q", c, r.question || r.phrase || "Composition");
        var d = new Date(r.a);
        el("div", "s", c, TOILE_JOURS[d.getDay()] + " " + hhmm(d) + " · " + r.pieces.map(function (p) { return p.titre || TOILE_TYPES_NOMS[p.type] || p.type; }).join(", "));
        var bt = el("div", "bt", c);
        var etat;
        var b1 = el("button", "g rouge", bt, "Rouvrir"); b1.type = "button";
        b1.addEventListener("click", function () { toileRouvrir(toile, r.id, etat); });
        var b2 = el("button", "g" + (r.epingle ? " on" : ""), bt, r.epingle ? "Désépingler" : "Épingler"); b2.type = "button";
        var epingler = function () { geste("/toile/recents/epingle", { id: r.id, oui: !r.epingle }).then(function (s) { if (s === 409) { etat.textContent = "6 épingles au plus."; etat.className = "p-etat err"; } else lire(); }); };
        b2.addEventListener("click", epingler);
        if (r.question) {
          var b3 = el("button", "g", bt, "Refaire avec Igor"); b3.type = "button";
          b3.addEventListener("click", function () { nav.fermer(); toile.envoyerQuestion(r.question); });
        }
        var b4 = el("button", "g", bt, "Oublier"); b4.type = "button";
        b4.addEventListener("click", function () { geste("/toile/recents/oublier", { id: r.id }).then(lire); });
        etat = el("span", "p-etat", bt);
        var long = null;
        c.addEventListener("pointerdown", function (e) { if (e.target === c || e.target.parentNode === c) long = setTimeout(epingler, 600); });
        ["pointerup", "pointerleave", "pointercancel"].forEach(function (n) { c.addEventListener(n, function () { clearTimeout(long); }); });
      });
    }
    function lire() {
      toile.demander_(toile.api + "/toile/recents").then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).then(function (j) {
        toilePanneOter(liste);
        if (j && Array.isArray(j.recents)) dessiner(j.recents);
      }).catch(function () { toilePanne(liste, lire); });
    }
    return {
      lire: lire,
      ouvert: function () { return tiroir.classList.contains("ouvert"); },
      oublier: function () { liste.replaceChildren(); }
    };
  }
