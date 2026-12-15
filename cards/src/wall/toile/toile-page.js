  // ----- la pastille de la page ouverte (0.94.0, croquis 136, planche 1) -----
  // Le mur n'a plus de lecteur : une page demandée s'ouvre sur l'ordinateur du mur, dans une fenêtre d'Igor.
  // Tant qu'une page est ouverte, une pastille turquoise de la barre propose trois gestes :
  //  - Résumer : le résumé d'Igor (POST /toile/page/resumer), montré comme une réponse ;
  //  - au téléphone : l'envoi existant (POST /toile/page/telephone) ;
  //  - × : ferme la fenêtre (POST /toile/pages/fermer).
  // L'état se lit par GET /toile/pages/etat → { ouverte, url?, site? } : à l'ouverture (toile-b2.js appelle `relire`),
  // au retour du verrou, puis toutes les 3 s seulement pendant que la page est ouverte. Pendant ce temps « Maison »
  // se replie dans la barre et « Tout » reste un rond, pour faire la place. Aucun texte du serveur ne passe par innerHTML.
  var TOILE_PAGE_MS = 3000;
  var TOILE_PAGE_TEL = "M17 1H7a2 2 0 0 0-2 2v18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V3a2 2 0 0 0-2-2zm0 17H7V5h10zm-5 4a1 1 0 1 1 0-2 1 1 0 0 1 0 2z";
  var TOILE_PAGE_CSS = [
    ".barre > .gauche > .page-pastille { flex: none; display: inline-flex; align-items: center; gap: 6px; height: 88px; padding: 0 8px; border-radius: 44px; border: 2px solid rgba(79, 200, 189, 0.55); background: rgba(79, 200, 189, 0.1); }",
    ".barre > .gauche > .page-pastille[hidden] { display: none; }",
    ".barre > .gauche > .page-pastille button { display: inline-flex; align-items: center; justify-content: center; height: 70px; min-height: 70px; min-width: 70px; padding: 0 24px; border-radius: 35px; background: rgba(79, 200, 189, 0.18); color: var(--t-teal); font-size: 24px; line-height: 1.1; white-space: nowrap; }",
    ".barre > .gauche > .page-pastille button.rond { width: 70px; padding: 0; }",
    ".barre > .gauche > .page-pastille button svg { width: 30px; height: 30px; fill: currentColor; }",
    ".barre > .gauche > .page-pastille button[disabled] { opacity: 0.6; }",
    // « Maison » se replie, « Tout » reste un rond (déjà le cas : les pilules de gauche sont des icônes seules).
    ".barre.avec-page > .gauche > .maison { display: none; }",
    ".barre .page-dit { position: absolute; left: 16px; bottom: calc(100% + 14px); max-width: 70%; padding: 14px 26px; font-size: 26px; line-height: 1.25; color: var(--t-fg); background: var(--t-card); border: 2px solid var(--t-teal); border-radius: 28px; }",
    ".barre .page-dit.err { color: var(--t-amber); border-color: var(--t-amber); }"
  ].join("\n");
  // `toile` : la toile ; `barre` : ce que rend toileBarre (la barre, sa rangée de gauche).
  function toilePage(toile, barre) {
    var cap = el("div", "page-pastille", barre.gauche);
    cap.hidden = true;
    cap.setAttribute("role", "group");
    var resumer = el("button", "resumer", cap, "Résumer"); resumer.type = "button";
    var tel = el("button", "rond telephone", cap); tel.type = "button";
    tel.innerHTML = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='" + TOILE_PAGE_TEL + "'/></svg>";
    tel.setAttribute("aria-label", "Envoyer la page au téléphone"); tel.title = "Au téléphone";
    var fermer = el("button", "rond fermer-page", cap, "×"); fermer.type = "button";
    fermer.setAttribute("aria-label", "Fermer la page"); fermer.title = "Fermer la page"; fermer.style.fontSize = "38px";
    var dit = el("div", "page-dit", barre.el); dit.hidden = true;
    var ouverte = false, url = "", site = "", minuterie = null, finDit = null, lu = 0, occupe = false;
    function api() { return toile.api; }
    function dire(texte, err) {
      clearTimeout(finDit);
      if (!texte) { dit.hidden = true; return; }
      dit.textContent = String(texte).slice(0, 200);
      dit.className = "page-dit" + (err ? " err" : "");
      dit.hidden = false;
      finDit = setTimeout(function () { dit.hidden = true; }, 5000);
    }
    function appliquer(j) {
      var o = !!(j && j.ouverte === true && typeof j.url === "string" && j.url);
      ouverte = o;
      url = o ? j.url : ""; site = o && typeof j.site === "string" ? j.site.slice(0, 80) : "";
      cap.hidden = !o;
      barre.el.classList.toggle("avec-page", o);
      cap.setAttribute("aria-label", o ? "Page ouverte : " + (site || "sur l'ordinateur") : "Page ouverte");
      cap.title = site;
      if (o && !minuterie) minuterie = setInterval(function () { relire(); }, TOILE_PAGE_MS);
      if (!o && minuterie) { clearInterval(minuterie); minuterie = null; }
    }
    function relire() {
      lu = Date.now();
      toile.demander_(api() + "/toile/pages/etat").then(function (x) {
        if (x.ok) return x.json().catch(function () { return null; });
        // Refusé ou inconnu : pas de page à montrer. Une panne passagère garde l'état d'avant.
        return x.status === 401 || x.status === 403 || x.status === 404 ? { ouverte: false } : undefined;
      }).then(function (j) { if (j !== undefined) appliquer(j); }, function () { /* hors ligne : l'état d'avant */ });
    }
    function erreur(x, j) {
      var e = j && j.error;
      return e === "plafond" ? "Assez de résumés pour aujourd'hui." : e === "non_reglee" ? "Le résumé n'est pas réglé." : e === "privee" ? "Cette adresse est privée : elle ne part pas au téléphone." : "";
    }
    resumer.addEventListener("click", function () {
      if (!ouverte || occupe) return;
      occupe = true; resumer.disabled = true; resumer.textContent = "Igor résume…";
      var u = url, s = site;
      var fin = function () { occupe = false; resumer.disabled = false; resumer.textContent = "Résumer"; };
      toile.poster(api() + "/toile/page/resumer", { url: u }, null, 60000).then(function (x) {
        return x.json().catch(function () { return {}; }).then(function (j) { return { ok: x.ok, j: j && typeof j === "object" ? j : {} }; });
      }).then(function (r) {
        fin();
        var t = typeof r.j.resume === "string" ? r.j.resume.trim() : "";
        if (!r.ok || !t) { dire(erreur(r.ok, r.j) || "Le résumé n'a pas pu se faire.", true); return; }
        // Montré comme une réponse d'Igor : la phrase, par le même chemin que les plans du site.
        toile.ecarte = null;
        toile.afficherPlan({ v: 1, phrase: t.slice(0, 1500), pieces: [], suite: [], niveau: 1, raison: "résumé d'une page" }, s ? "Résumer la page de " + s : "Résumer la page");
        toile.garde = Date.now() + 60000;
        toile.montrerMode("toile");
      }, function () { fin(); dire("Le résumé n'a pas pu se faire.", true); });
    });
    tel.addEventListener("click", function () {
      if (!ouverte) return;
      toile.poster(api() + "/toile/page/telephone", { url: url }).then(function (x) {
        return x.json().catch(function () { return {}; }).then(function (j) { return { ok: x.ok, j: j && typeof j === "object" ? j : {} }; });
      }).then(function (r) {
        if (r.ok && r.j.envoye) dire("Envoyée au téléphone.");
        else dire(r.ok ? "Aucun téléphone joignable." : (erreur(false, r.j) || "L'envoi n'est pas passé."), true);
      }, function () { dire("L'envoi n'est pas passé.", true); });
    });
    fermer.addEventListener("click", function () {
      if (!ouverte) return;
      appliquer({ ouverte: false });
      toile.poster(api() + "/toile/pages/fermer", {}).then(function () { relire(); }, function () { dire("La page ne s'est pas fermée.", true); relire(); });
    });
    return {
      dire: dire,
      relire: relire,
      ouverte: function () { return ouverte; },
      // Verrou ou alarme : rien de la page ne reste à l'écran, et l'on ne relit plus.
      oublier: function () { appliquer(null); dire(""); },
      // Une relecture à la sortie du verrou, au plus toutes les 10 s.
      reveiller: function () { if (Date.now() - lu > 10000) relire(); }
    };
  }
