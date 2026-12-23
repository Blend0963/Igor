  // ----- l'encart « Actualités » de l'accueil du mur (chantier « IA locale », lot 1, 0.91.0) -----
  // GET /toile/actualites (clé présente) : un onglet par thème des flux réglés dans « Réglages d'Igor › Sources »
  // (par défaut : les dépêches de l'AFP, France Info, le sport), six titres au plus chacun, du plus récent au plus
  // ancien, avec l'heure. Relu toutes les 10 minutes (la boucle de lecture de l'accueil). Le mur ne reçoit aucun
  // lien et n'en ouvre aucun : ce sont des titres. Tout texte passe par el() (textContent), jamais par innerHTML.
  // Rien à montrer, clé retirée ou route absente : la carte reste cachée ; le site en panne : le bandeau commun « Réessayer ».
  var TOILE_ACTUALITES_MS = 600000;
  var TOILE_ACTUALITES_CSS = [
    // La matière (croquis 175) : les thèmes sont un segment en creux, le thème choisi son bouton voilé de clair.
    ".accueil .actualites .onglets { display: flex; gap: 6px; margin: 0 0 12px; padding: 6px; border-radius: 40px; " + MATIERE.segment + " }",
    ".accueil .actualites .onglets button { flex: 1 1 0; min-width: 0; min-height: 64px; padding: 0 12px; border-radius: 32px; font-size: 25px; background: transparent; border: 0; box-shadow: none; color: var(--t-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".accueil .actualites .onglets button.choisi { font-weight: 600; " + MATIERE.segmentChoisi + " }",
    ".accueil .actualites .actu { display: flex; align-items: baseline; gap: 18px; padding: 12px 0; }",
    ".accueil .actualites .actu + .actu { border-top: 1px solid var(--t-line); }",
    ".accueil .actualites .actu .h { flex: none; min-width: 84px; font-family: var(--t-num); font-size: 24px; color: var(--t-amber); }",
    ".accueil .actualites .actu .tt { flex: 1; min-width: 0; font-size: 28px; line-height: 1.3; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }",
    ".accueil .actualites .pied { color: var(--t-mute); font-size: 20px; margin-top: 8px; }"
  ].join("\n");
  function toileActualites(parent, toile) {
    var carte = el("div", "carte actualites", parent);
    carte.hidden = true;
    el("div", "t", carte, "Actualités");
    var corps = el("div", "", carte);
    var themes = [], choisi = 0, glisser = mouvementSelecteur();
    function relire() {
      toile.demander_(toile.api + "/toile/actualites").then(function (x) {
        // Clé retirée (403) ou cœur plus ancien sans cette route (404) : rien à montrer, pas une panne.
        if (x.status === 403 || x.status === 404) return null;
        if (!x.ok) throw new Error(String(x.status));
        return x.json();
      }).then(function (j) {
        var ts = j && Array.isArray(j.themes) ? j.themes.filter(function (t) { return t && typeof t.nom === "string" && Array.isArray(t.titres) && t.titres.length; }) : [];
        var id = themes[choisi] && themes[choisi].id;
        themes = ts;
        // L'onglet ouvert reste celui qu'on lisait quand le thème existe encore.
        choisi = Math.max(0, themes.map(function (t) { return t.id; }).indexOf(id));
        carte.hidden = !themes.length;
        dessiner();
      }).catch(function () {
        corps.replaceChildren();
        carte.hidden = false;
        toilePanne(corps, relire, "Les actualités ne répondent pas");
      });
    }
    function dessiner() {
      corps.replaceChildren();
      if (!themes.length) return;
      var onglets = el("div", "onglets", corps);
      themes.forEach(function (t, i) {
        var b = el("button", i === choisi ? "choisi" : "", onglets, String(t.nom).slice(0, 30)); b.type = "button";
        b.setAttribute("aria-pressed", i === choisi ? "true" : "false");
        b.addEventListener("click", function () { choisi = i; dessiner(); });
      });
      glisser(onglets, onglets.children[choisi], choisi);
      var t = themes[choisi] || themes[0];
      t.titres.slice(0, 6).forEach(function (a) {
        var l = el("div", "actu", corps);
        var d = a.quand ? new Date(a.quand) : null;
        el("span", "h", l, d && isFinite(d.getTime()) ? hhmm(d) : "");
        el("span", "tt", l, String(a.titre || "").slice(0, 300));
      });
      var sources = [];
      t.titres.forEach(function (a) { if (a.source && sources.indexOf(a.source) < 0) sources.push(String(a.source).slice(0, 60)); });
      if (sources.length) el("div", "pied", corps, sources.join(" · "));
    }
    return {
      lire: relire,
      oublier: function () { corps.replaceChildren(); carte.hidden = true; themes = []; choisi = 0; }
    };
  }
