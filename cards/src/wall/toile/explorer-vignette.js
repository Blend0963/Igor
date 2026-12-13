  // ----- la vignette d'un lieu (comme l'application : la fiche courte) -----
  // Toucher un lieu (ou un appui long sur la carte) n'ouvre plus la grande fiche : une petite vignette avec le
  // nom, la catégorie, la distance, l'avis court d'Igor, les prix d'une station, et les gestes (Itinéraire, Au
  // téléphone, Wikipédia, Site web quand le lieu en a un, Plus). « Plus » ouvre la fiche complète de toujours.
  function exVignette(f, p, ctx, point) {
    if (f.parentNode) f.parentNode.classList.add("vig");
    var m = ctx.maison(), d = m ? exDistance(m, p) : null;
    var genre = point ? "" : p.libelle || (exEstStation(p) ? "Station-service" : "") || p.sub || p.kind || "";
    var coord = point ? exCoordonnees(p) : "";
    var sous = exTete(f, "lieu", point ? (p.adresse || "Ce point") : p.name,
      point ? (p.adresse ? coord : "Recherche de l'adresse…") : genre,
      function () { ctx.fermer(); }, ctx, null, point ? null : p);
    var titre = f.querySelector(".tete .n");
    if (m) el("div", "puces", f).appendChild(document.createTextNode("Maison · " + exCap(m, p) + " · " + exMetres(d)));
    if (point) ctx.carte.epingler(p);
    var avis = el("div", "avis", f); avis.hidden = true;
    toileOeil(avis); var avisTx = el("span", "", avis);
    if (!point && exEstStation(p)) {
      var prix = el("div", "prix", f); el("div", "np", prix, "Lecture des prix…");
      exPrixStation(ctx.geo, p).then(function (x) {
        if (!f.isConnected) return;
        prix.replaceChildren();
        if (!x) { el("div", "np", prix, "Les prix ne répondent pas."); return; }
        exDessinerPrix(prix, x);
      }, function () { if (f.isConnected) { prix.replaceChildren(); el("div", "np", prix, "Les prix ne répondent pas."); } });
    }
    var actions = el("div", "actions", f);
    exBouton(actions, point ? "Itinéraire jusqu'ici" : "Itinéraire", "prem", function () { ctx.itineraire(p); });
    var etat = el("div", "etat", f);
    if (ctx.envoiPermis()) exBouton(actions, "Au téléphone", "", function (b) {
      b.disabled = true;
      ctx.envoyer({ lat: p.lat, lon: p.lon, nom: String(p.name || "Lieu").slice(0, 60) }).then(function (t) { etat.textContent = t; b.disabled = false; });
    });
    var bWiki = exBouton(actions, "Wikipédia", "", function () {
      if (!bWiki.__w) return;
      ctx.ouvrirTexte(bWiki.__w.titre, bWiki.__w.extrait + "\n\nSource : Wikipédia" + (bWiki.__w.repli ? " (pas en français)" : ""));
    });
    bWiki.hidden = true;
    var bSite = exBouton(actions, "Site web", "", function () { if (bSite.__url) ctx.ouvrirSite(bSite.__url).then(function (t) { etat.textContent = t; }); });
    bSite.hidden = true;
    exBouton(actions, "Plus", "", function () { p.complet = true; ctx.plusFiche(); });
    if (!point) {
      ctx.geo.fiche(p).then(function (t) {
        if (!f.isConnected) return;
        if (ctx.avis) ctx.avis(p, t || {}).then(function (mot) { if (f.isConnected && mot) { avisTx.textContent = mot.length > 160 ? mot.slice(0, 157) + "…" : mot; avis.hidden = false; } });
        if (t && /^https?:\/\//i.test(t.site || "")) { bSite.__url = t.site; bSite.hidden = false; }
        if (ctx.geo.wiki) ctx.geo.wiki(p, t || {}).then(function (w) { if (f.isConnected && w) { bWiki.__w = w; bWiki.hidden = false; } });
      });
      return;
    }
    if (p.adresse !== undefined) { if (!p.adresse) sous.textContent = coord; return; }
    exAdresse(ctx.geo, p).then(function (a) {
      p.adresse = a || "";
      if (a) p.name = a;
      if (!f.isConnected) return;
      if (a) { titre.textContent = a; sous.textContent = coord; } else sous.textContent = coord;
    });
  }
