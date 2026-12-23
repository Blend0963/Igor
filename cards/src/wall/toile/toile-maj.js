  // ----- l'écran « Mises à jour » du mur (0.94.0, croquis 136, planche 4) -----
  // Ce qui peut être mis à jour : Home Assistant et ses modules, Igor, les conteneurs (par Portainer, réglé par
  // l'utilisateur dans les Réglages d'Igor). Le site les liste (GET /toile/maj → { lignes: [{ id, genre, nom, de, a,
  // etat: dispo | en_cours | fait | erreur, progression? }], total }) et les installe (POST /toile/maj/installer { id },
  // POST /toile/maj/tout : modules, conteneurs, puis Home Assistant et Igor en dernier). Sans la clé, le site répond
  // 403 : « Mettez la clé pour les mises à jour ». L'écran se relit toutes les 3 s tant qu'il est ouvert ; quand
  // Home Assistant redémarre (il ne répond plus pendant une mise à jour en cours), il le dit et revient seul.
  // Il se range dans « Tout » (toile-onglets.js : la ligne « Mises à jour » avec son nombre) ; une notification qui
  // porte `ouvrir: "maj"` l'ouvre (toile-notifications.js). Tout texte passe par textContent.
  var TOILE_MAJ_MS = 3000;
  var TOILE_MAJ_GROUPES = [["ha", "Home Assistant", ["ha", "module"]], ["igor", "Igor", ["igor"]], ["conteneurs", "Conteneurs (Portainer)", ["conteneur"]]];
  var TOILE_MAJ_DETAIL = { ha: "Home Assistant", module: "module", igor: "son image", conteneur: "conteneur" };
  var TOILE_MAJ_ICONES = { ha: "maison", module: "memoire", igor: "maj", conteneur: "homelab" };
  var TOILE_MAJ_CSS = [
    // La matière (croquis 175, déduite de l'accueil : non dessinée) : chaque genre est une carte en relief, son titre
    // une étiquette, ses lignes séparées d'un filet ; « Mettre à jour » est une pilule en relief, « Tout mettre à jour »
    // l'action principale (ambre plein), « en cours » une pastille teintée de sarcelle.
    ".maj-mur { height: 100%; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; padding: 36px 40px 96px; display: flex; flex-direction: column; gap: 28px; }",
    ".maj-mur .m-haut { display: flex; align-items: center; gap: 20px; min-height: 80px; }",
    ".maj-mur .m-nombre { flex: 1; min-width: 0; font-size: 34px; }",
    ".maj-mur button.tout-maj { height: 80px; padding: 0 30px; border-radius: 40px; font-size: 26px; font-weight: 600; " + MATIERE.principal + " }",
    ".maj-mur .m-groupe { padding: 26px 32px 10px; " + MATIERE.carte + " }",
    ".maj-mur .m-groupe h3 { margin: 0 0 8px; font-size: 19px; " + MATIERE.etiquette + " }",
    ".maj-mur .m-ligne { display: flex; align-items: center; gap: 20px; min-height: 104px; padding: 10px 0; border-top: 1px solid var(--t-line); }",
    ".maj-mur .m-groupe h3 + .m-ligne { border-top: 0; }",
    ".maj-mur .m-ligne > svg { flex: none; width: 36px; height: 36px; fill: var(--t-dim); }",
    ".maj-mur .m-nom { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }",
    ".maj-mur .m-nom b { font-size: 30px; font-weight: 500; overflow-wrap: anywhere; }",
    ".maj-mur .m-nom span { font-size: 22px; color: var(--t-dim); overflow-wrap: anywhere; } .maj-mur .m-nom span i { font-style: normal; color: var(--t-green); }",
    ".maj-mur .m-nom .m-err { color: var(--t-amber); }",
    ".maj-mur .m-ligne button, .maj-mur .m-ligne .m-etat { flex: none; height: 80px; min-width: 200px; padding: 0 26px; border-radius: 40px; font-size: 26px; display: inline-flex; align-items: center; justify-content: center; white-space: nowrap; }",
    ".maj-mur .m-ligne button { font-weight: 500; " + MATIERE.pilule + " }",
    ".maj-mur .m-ligne .m-etat { --c: var(--t-c-sarcelle); " + MATIERE.actif + " }",
    ".maj-mur .m-ligne .m-etat.fait { color: var(--t-green); border-color: transparent; background: transparent; }",
    ".maj-mur .m-dit { color: var(--t-dim); font-size: 24px; line-height: 1.35; } .maj-mur .m-dit.err { color: var(--t-amber); }",
    ".maj-mur .m-vide, .maj-mur .m-cle { color: var(--t-dim); font-size: 30px; padding: 40px 6px; line-height: 1.35; }",
    ".grille-tout button.ligne-maj { grid-column: 1 / -1; display: flex; align-items: center; gap: 20px; min-height: 104px; padding: 0 32px; font-size: 30px; text-align: left; " + MATIERE.tuile + " color: var(--t-fg); }",
    ".grille-tout button.ligne-maj svg { width: 40px; height: 40px; fill: var(--t-dim); flex: none; }",
    ".grille-tout button.ligne-maj span { flex: 1; }",
    ".grille-tout button.ligne-maj b { flex: none; min-width: 52px; height: 52px; padding: 0 14px; border-radius: 26px; background: var(--t-red); color: #fff; font-family: var(--t-num); font-size: 26px; font-weight: 600; line-height: 52px; text-align: center; }",
    ".grille-tout button.ligne-maj b.zero { background: transparent; color: var(--t-dim); font-weight: 400; }"
  ].join("\n");
  function toileMajPourcent(l) {
    var p = Number(l && l.progression);
    return isFinite(p) ? Math.max(0, Math.min(100, Math.round(p <= 1 && p > 0 ? p * 100 : p))) : null;
  }
  // Ce qui attend encore (« dispo » ou « en cours ») : le nombre dit dans « Tout » et en tête de l'écran.
  function toileMajNombre(j) {
    var t = j && Number(j.total);
    if (isFinite(t) && t >= 0) return Math.round(t);
    return j && Array.isArray(j.lignes) ? j.lignes.filter(function (l) { return l && (l.etat === "dispo" || l.etat === "en_cours"); }).length : 0;
  }
  // Dessine l'écran dans `corps` (le corps de la grande fenêtre de l'onglet) et le relit tant qu'il est à l'écran.
  function toileMajDessiner(corps, toile) {
    var racine = el("div", "maj-mur", corps);
    var derniere = null, minuterie = null, enCours = false, message = "", messageErr = false;
    function api() { return toile.api; }
    function arreter() { if (minuterie) { clearInterval(minuterie); minuterie = null; } }
    function dessiner(j, redemarre) {
      racine.replaceChildren();
      var lignes = j && Array.isArray(j.lignes) ? j.lignes.filter(function (l) { return l && typeof l.id === "string"; }).slice(0, 80) : [];
      var haut = el("div", "m-haut", racine);
      var n = toileMajNombre(j);
      el("div", "m-nombre", haut, n === 0 ? "Tout est à jour" : n + (n > 1 ? " mises à jour" : " mise à jour"));
      var dispo = lignes.filter(function (l) { return l.etat === "dispo" || l.etat === "erreur"; });
      var aTout = el("button", "tout-maj", haut, "Tout mettre à jour"); aTout.type = "button";
      aTout.hidden = !dispo.length || lignes.some(function (l) { return l.etat === "en_cours"; });
      aTout.addEventListener("click", function () { aTout.disabled = true; lancer("/toile/maj/tout", {}); });
      if (redemarre) el("div", "m-dit", racine, "Home Assistant redémarre… cet écran revient tout seul.");
      if (message) el("div", "m-dit" + (messageErr ? " err" : ""), racine, message);
      if (!lignes.length) el("div", "m-vide", racine, "Rien à mettre à jour pour l'instant.");
      TOILE_MAJ_GROUPES.forEach(function (g) {
        var siennes = lignes.filter(function (l) { return g[2].indexOf(l.genre) >= 0; });
        if (!siennes.length) return;
        var c = el("section", "m-groupe", racine);
        c.dataset.groupe = g[0];
        el("h3", "", c, g[1]);
        siennes.forEach(function (l) {
          var r = el("div", "m-ligne", c);
          r.dataset.id = l.id; r.dataset.etat = String(l.etat || "");
          ongletsSvg(TOILE_MAJ_ICONES[l.genre] || "maj", r);
          var nom = el("div", "m-nom", r);
          el("b", "", nom, String(l.nom || l.id).slice(0, 80));
          var s = el("span", "", nom);
          if (l.de) s.appendChild(document.createTextNode(String(l.de).slice(0, 40) + " → "));
          if (l.a) el("i", "", s, String(l.a).slice(0, 40));
          s.appendChild(document.createTextNode(" · " + (TOILE_MAJ_DETAIL[l.genre] || "")));
          if (l.etat === "en_cours") { var p = toileMajPourcent(l); el("span", "m-etat", r, "en cours" + (p == null ? "" : " · " + p + " %")); }
          else if (l.etat === "fait") el("span", "m-etat fait", r, "✓ à jour");
          else {
            var b = el("button", "", r, l.etat === "erreur" ? "Réessayer" : "Mettre à jour"); b.type = "button";
            if (l.etat === "erreur") el("span", "m-err", nom, "La mise à jour a échoué");
            b.addEventListener("click", function () { b.disabled = true; lancer("/toile/maj/installer", { id: l.id }); });
          }
        });
      });
    }
    function dire(t, err) { message = t || ""; messageErr = !!err; }
    function lancer(chemin, corpsPost) {
      toile.poster(api() + chemin, corpsPost).then(function (x) {
        if (x.status === 403) { dire("Mettez la clé pour les mises à jour.", true); if (derniere) dessiner(derniere); return; }
        if (!x.ok) { dire("La mise à jour n'a pas démarré.", true); if (derniere) dessiner(derniere); return; }
        dire("");
        relire();
      }, function () { dire("La maison ne répond pas.", true); if (derniere) dessiner(derniere); });
    }
    function relire() {
      if (!racine.isConnected) { arreter(); return; }
      if (enCours) return;
      enCours = true;
      toile.demander_(api() + "/toile/maj").then(function (x) {
        if (x.status === 403) { arreter(); racine.replaceChildren(); el("div", "m-cle", racine, "Mettez la clé pour les mises à jour."); return null; }
        if (!x.ok) throw new Error("maj");
        return x.json();
      }).then(function (j) {
        enCours = false;
        if (!j || typeof j !== "object" || !racine.isConnected) return;
        derniere = j;
        dessiner(j, false);
        if (!minuterie) minuterie = setInterval(relire, TOILE_MAJ_MS);
      }, function () {
        enCours = false;
        if (!racine.isConnected) { arreter(); return; }
        // Pendant une mise à jour de Home Assistant, ne plus répondre est normal : le dire, et réessayer seul.
        if (derniere && Array.isArray(derniere.lignes) && derniere.lignes.some(function (l) { return l && l.etat === "en_cours"; })) {
          dessiner(derniere, true);
          if (!minuterie) minuterie = setInterval(relire, TOILE_MAJ_MS);
          return;
        }
        arreter();
        racine.replaceChildren();
        toilePanne(racine, function () { relire(); }, "Les mises à jour ne répondent pas");
      });
    }
    el("div", "m-vide", racine, "Lecture des mises à jour…");
    relire();
  }
  // Le nombre de « Tout » : la ligne « Mises à jour » (toile-onglets.js) ; `fin(nombre | null)` (null : pas permis ici).
  function toileMajNombreLire(toile, fin) {
    toile.demander_(toile.api + "/toile/maj").then(function (x) { return x.ok ? x.json() : null; }).then(function (j) {
      fin(j && typeof j === "object" ? toileMajNombre(j) : null);
    }, function () { /* hors ligne : la ligne garde son dernier état */ });
  }
