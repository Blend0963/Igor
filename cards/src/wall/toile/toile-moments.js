  // ----- « En ce moment » : les cartes de l'accueil composé du mur (tâche 12) -----
  // Trois cartes au plus (la sonnette en tête), puis « et N autres ». Chaque bouton répond au site
  // (`POST /toile/moment/repondre {id, choix}`) ; le site décide de la suite : rien, un écran à ouvrir
  // (`ouvrir`), ou une action lourde, qui garde son second toucher (la même confirmation que /pieces/agir).
  // Aucune commande ni aucun identifiant de la maison ici : des identifiants opaques et des jetons.
  var TOILE_MOMENTS_MAX = 3;
  var TOILE_MOMENTS_CSS = [
    ".moments { margin-bottom: 20px; } .moments .t { color: var(--t-dim); font-size: 22px; letter-spacing: 0.04em; text-transform: uppercase; margin-bottom: 12px; }",
    ".moment { display: flex; flex-direction: column; gap: 14px; background: var(--t-card); border: 1px solid var(--t-line); border-radius: 24px; padding: 22px 26px; margin-bottom: 14px; }",
    ".moment .tete { display: flex; align-items: center; gap: 18px; } .moment .ico { flex: 0 0 56px; width: 56px; height: 56px; display: grid; place-items: center; border-radius: 28px; background: var(--t-card2); color: var(--t-fg); } .moment .ico svg { width: 30px; height: 30px; fill: currentColor; }",
    ".moment .texte { flex: 1; min-width: 0; } .moment .titre { font-size: 32px; font-weight: 500; line-height: 1.15; } .moment .sous { color: var(--t-dim); font-size: 24px; margin-top: 4px; }",
    ".moment[data-genre='sonnette'] .ico, .moment[data-genre='alerte'] .ico { background: var(--t-red); color: #fff; } .moment[data-genre='fin'] .ico, .moment[data-genre='bientot'] .ico { color: var(--t-amber); }",
    ".moment .tete.ouvrable { cursor: pointer; min-height: 72px; }",
    ".moment .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; } .moment .actions button { height: 72px; min-width: 140px; padding: 0 28px; font-size: 26px; border-radius: 18px; background: var(--t-card2); color: var(--t-fg); }",
    ".moment .actions button.oui { background: var(--t-red); color: #fff; }",
    ".moments .autres { height: 72px; padding: 0 28px; font-size: 26px; border-radius: 36px; background: var(--t-card); color: var(--t-dim); }",
    ".moments .tous { margin-top: 14px; }",
    ".sonnette-voile { position: absolute; left: 24px; right: 24px; top: 60px; z-index: 260; } .sonnette-voile .moments { margin: 0; } .sonnette-voile .moment { box-shadow: 0 8px 40px rgba(0,0,0,0.5); }"
  ].join("\n");
  var TOILE_MOMENTS_ICONES = {
    sonnette: "M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1z",
    alerte: "M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z",
    fin: "M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z",
    bientot: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 11h-5v-2h3V6h2z",
    proposition: "M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z",
    en_cours: "M8 5v14l11-7z",
    epingle: "M16 9V4h1V2H7v2h1v5l-2 3v2h5v7h2v-7h5v-2z"
  };
  function toileMomentsValides(liste) {
    var t = Date.now();
    return (Array.isArray(liste) ? liste : []).filter(function (m) {
      return m && typeof m === "object" && typeof m.id === "string" && typeof m.titre === "string" && m.titre.trim() && !(typeof m.jusqua === "number" && m.jusqua < t);
    }).map(function (m, i) { return { m: m, i: i }; }).sort(function (a, b) {
      return (b.m.genre === "sonnette") - (a.m.genre === "sonnette") || a.i - b.i;
    }).map(function (x) { return x.m; });
  }
  // `o` : moments, autres, repondre(id, choix) → Promise<{status, corps}>, ouvrir(cible), agir(jeton, ligne, etat, confirme)
  // → Promise<bool>, confirmer(question) → Promise<bool>, tous() → Promise<moments[]>, apres() (relire l'accueil).
  function toileMomentsCarte(parent, m, o) {
    var carte = el("article", "moment", parent);
    carte.dataset.genre = String(m.genre || "");
    var tete = el("div", "tete", carte);
    var ico = el("div", "ico", tete);
    ico.innerHTML = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='" + (TOILE_MOMENTS_ICONES[m.genre] || TOILE_MOMENTS_ICONES.proposition) + "'/></svg>";
    var tx = el("div", "texte", tete);
    el("div", "titre", tx, String(m.titre).slice(0, 120));
    if (typeof m.sous_titre === "string" && m.sous_titre.trim()) el("div", "sous", tx, m.sous_titre.slice(0, 160));
    // « Tout est un bouton, avec un sens » : toucher la carte (hors boutons) ouvre ce qui la concerne : ce qui joue →
    // la Musique ; sinon son bouton « Voir » (la fiche), s'il en a un. Jamais une action : seulement voir.
    function ouvrirCarte() {
      if (m.genre === "en_cours") {
        // L'onglet Musique du mur (toile-onglets.js : verrou vérifié, le reste fermé) ; à défaut, l'écran Musique seul.
        var mur = window.igorMur;
        if (mur && typeof mur.ouvrirOnglet === "function") { if (mur.ouvrirOnglet("musique")) return true; }
        else if (window.IgorToileMusique && window.IgorToileMusique.ouvrir) { window.IgorToileMusique.ouvrir(); return true; }
      }
      var voir = [].filter.call(carte.querySelectorAll(".actions button"), function (b) { return /^voir\b/i.test(b.textContent.trim()) && !b.disabled; })[0];
      if (voir) { voir.click(); return true; }
      return false;
    }
    var ouvrable = m.genre === "en_cours" || (Array.isArray(m.boutons) && m.boutons.some(function (b) { return b && /^voir\b/i.test(String(b.libelle || "").trim()); }));
    if (ouvrable) {
      tete.classList.add("ouvrable"); tete.setAttribute("role", "button"); tete.tabIndex = 0;
      tete.addEventListener("click", ouvrirCarte);
      tete.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); ouvrirCarte(); } });
    }
    var boutons = (Array.isArray(m.boutons) ? m.boutons : []).filter(function (b) { return b && typeof b.libelle === "string" && b.libelle.trim(); }).slice(0, 3);
    if (!boutons.length) return carte;
    var actions = el("div", "actions", carte);
    var etat = el("span", "p-etat", actions);
    var minuterie = null;
    function dire(t, err, ms) { clearTimeout(minuterie); etat.textContent = t; etat.className = "p-etat" + (err ? " err" : ""); if (ms) minuterie = setTimeout(function () { etat.textContent = ""; }, ms); }
    var tous = [];
    function libres(oui) { tous.forEach(function (b) { b.disabled = !oui; }); }
    function fini() { carte.remove(); if (o.apres) o.apres(); }
    function reponse(r) {
      var c = r && r.corps || {};
      if (r && r.status === 409) { dire("Déjà en cours", false, 3000); libres(true); return; }
      if (r && r.status === 200 && c.ok) { if (c.ouvrir && o.ouvrir) o.ouvrir(c.ouvrir); fini(); return; }
      if (r && r.status === 200 && c.ok === false && typeof c.confirmer === "string" && typeof c.jeton === "string") {
        // Le second toucher : la même confirmation que ailleurs, puis /pieces/agir avec le jeton et le nonce.
        Promise.resolve(o.confirmer(c.confirmer)).then(function (oui) {
          if (!oui) { dire("Rien n'a été fait.", false, 3000); libres(true); return; }
          return o.agir(c.jeton, actions, etat, typeof c.nonce === "string" ? c.nonce : true).then(function (fait) { if (fait) fini(); else libres(true); });
        });
        return;
      }
      dire(r && r.status === 404 ? "Ce moment n'est plus là." : "Impossible pour l'instant.", true, 4000);
      libres(true);
      if (r && r.status === 404 && o.apres) setTimeout(o.apres, 1500);
    }
    boutons.forEach(function (b, i) {
      var n = el("button", b.choix === "oui" ? "oui" : "", actions, b.libelle.slice(0, 40)); n.type = "button";
      actions.insertBefore(n, etat);
      tous.push(n);
      n.addEventListener("click", function () {
        libres(false); dire("…", false, 0);
        if (typeof b.jeton === "string" && !b.choix) { o.agir(b.jeton, actions, etat, false).then(function (fait) { if (fait) fini(); else libres(true); }); return; }
        o.repondre(m.id, b.choix || "oui").then(reponse, function () { dire("Impossible pour l'instant.", true, 4000); libres(true); });
      });
    });
    return carte;
  }
  function toileMoments(parent, o) {
    parent.replaceChildren();
    var liste = toileMomentsValides(o.moments);
    parent.hidden = !liste.length;
    if (!liste.length) return;
    el("div", "t", parent, "En ce moment");
    liste.slice(0, TOILE_MOMENTS_MAX).forEach(function (m) { toileMomentsCarte(parent, m, o); });
    var n = (Number(o.autres) || 0) + Math.max(0, liste.length - TOILE_MOMENTS_MAX);
    if (n <= 0 || !o.tous) return;
    var b = el("button", "autres", parent, "et " + n + (n > 1 ? " autres" : " autre")); b.type = "button";
    var panneau = el("div", "tous", parent); panneau.hidden = true;
    b.addEventListener("click", function () {
      if (!panneau.hidden) { panneau.hidden = true; return; }
      panneau.hidden = false;
      Promise.resolve(o.tous()).then(function (l) {
        panneau.replaceChildren();
        l = toileMomentsValides(l);
        if (!l.length) { el("div", "vide", panneau, "Rien de plus à montrer."); return; }
        l.forEach(function (m) { toileMomentsCarte(panneau, m, o); });
      }, function () { panneau.replaceChildren(); el("div", "vide", panneau, "La liste ne répond pas."); });
    });
  }
  // La sonnette passe devant tout, même la conversation : un voile au-dessus de la toile, au-dessus de la barre.
  function toileMomentsSonnette(parent, o) {
    var v = el("div", "sonnette-voile", parent); v.hidden = true;
    var zone = el("div", "moments", v);
    return {
      el: v,
      montrer: function (moments) {
        var s = toileMomentsValides(moments).filter(function (m) { return m.genre === "sonnette"; }).slice(0, 1);
        if (!s.length) { v.hidden = true; zone.replaceChildren(); return; }
        // Déjà montrée : on ne la redessine pas sous le doigt.
        if (!v.hidden && zone.dataset.id === s[0].id) return;
        zone.dataset.id = s[0].id;
        toileMoments(zone, Object.assign({}, o, { moments: s, autres: 0, tous: null, apres: function () { v.hidden = true; zone.replaceChildren(); delete zone.dataset.id; } }));
        v.hidden = false;
      },
      cacher: function () { v.hidden = true; zone.replaceChildren(); delete zone.dataset.id; }
    };
  }
  // POST /toile/moment/repondre : {status, corps}, jamais une exception pour un statut (un 409 se dit sur la carte).
  function toileMomentsRepondre(toile, id, choix) {
    return toile.poster(toile.api + "/toile/moment/repondre", { id: id, choix: choix }).then(function (x) {
      return x.json().catch(function () { return {}; }).then(function (corps) { return { status: x.status, corps: corps }; });
    });
  }
  // « fiche » : la fenêtre modulable de la toile (`toile.ouvrirFiche(ref)`, équipe B) ; à défaut, la fiche lue
  // (GET /toile/fiche?ref=) est montrée comme une réponse, par le chemin des plans.
  function toileMomentsFiche(toile, ref) {
    if (typeof toile.ouvrirFiche === "function") { toile.ouvrirFiche(ref); return; }
    toile.demander_(toile.api + "/toile/fiche?ref=" + encodeURIComponent(ref)).then(function (x) { return x.ok ? x.json() : null; }).then(function (j) {
      var piece = j && (j.piece || (j.pieces && j.pieces[0]));
      if (!piece) return;
      toile.ecarte = null;
      toile.afficherPlan({ v: 1, phrase: "", pieces: [piece], suite: [], niveau: 1, raison: "fiche" }, null);
      toile.garde = Date.now() + 60000;
      toile.montrerMode("toile");
    }).catch(function () {});
  }
