  // ----- le son de la maison sur la toile -----
  // Un bouton « Son » dans la barre du bas, toujours au doigt hors du verrou et de l'alarme,
  // montré seulement quand le site propose /son à ce mur (son rôle a `son`, le son est réglé ;
  // relu au plus toutes les minutes, et toutes les 5 s quand le panneau est ouvert). Le panneau :
  // le volume général (−, +, la glissière), Muet, et la télé quand sa boucle est là.
  // Un volume part quand la glissière est lâchée, ou à chaque −/+ (5 points).
  var TOILE_SON_CSS = [
    // La barre garde « Demander à Igor » au milieu, avec « Accueil » et « Son » à gauche.
    ".barre { grid-template-columns: auto 1fr auto; } .barre .demande { justify-self: center; }",
    ".barre .gauche { justify-self: start; display: flex; align-items: center; gap: 14px; }",
    ".barre .son { display: inline-flex; align-items: center; gap: 10px; height: 80px; padding: 0 24px 0 18px; font-size: 27px; background: var(--t-card2); border-radius: 40px; }",
    ".barre .son svg { width: 32px; height: 32px; fill: currentColor; }",
    ".barre .son.muet { color: var(--t-amber); }",
    ".panneau-son { position: absolute; left: 24px; right: 24px; bottom: calc(var(--barre-h) + 12px); z-index: 140; background: var(--t-card); border: 1px solid var(--t-line); border-radius: 24px; padding: 24px 28px; display: flex; flex-direction: column; gap: 22px; animation: fondu 0.2s both; }",
    ".panneau-son .t { display: flex; align-items: baseline; justify-content: space-between; font-size: 30px; }",
    ".panneau-son .t .etat { color: var(--t-dim); font-size: 24px; }",
    ".panneau-son .ligne { display: grid; grid-template-columns: 120px 88px 1fr 88px 110px; align-items: center; gap: 16px; }",
    ".panneau-son .nom { font-size: 26px; color: var(--t-dim); }",
    ".panneau-son .ligne button { height: 88px; font-size: 40px; }",
    ".panneau-son .val { font-family: var(--t-num); font-size: 32px; text-align: right; }",
    ".panneau-son input { width: 100%; height: 64px; accent-color: var(--t-red); }",
    ".panneau-son .bas { display: flex; gap: 16px; justify-content: space-between; }",
    ".panneau-son .bas button { font-size: 28px; padding: 0 34px; height: 80px; border-radius: 40px; }",
    ".panneau-son .bas .muet.on { background: var(--t-amber); color: #131211; }",
    ".panneau-son .ligne.off { opacity: 0.4; }"
  ].join("\n");
  var TOILE_HP = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z'/></svg>";

  // `api` : la base de l'API du mur ; `demander(chemin, init)` et `poster(chemin, corps)` : ceux de la toile.
  function toileSonMaison(parent, gauche, o) {
    var bouton = el("button", "son", gauche);
    bouton.type = "button";
    bouton.innerHTML = TOILE_HP;
    el("span", "", bouton, "Son");
    bouton.setAttribute("aria-label", "Son de la maison");
    bouton.hidden = true;
    var p = el("div", "panneau-son", parent);
    p.hidden = true;
    // Écrans du mur (B1) : l'emplacement du mini-lecteur, que l'équipe B2 remplit (vide et caché d'ici là).
    var miniLecteur = el("div", "mini-lecteur", p);
    miniLecteur.hidden = true;
    var t = el("div", "t", p);
    el("span", "", t, "Son de la maison");
    var etatTx = el("span", "etat", t, "");
    function ligne(nom, cible) {
      var l = el("div", "ligne", p);
      el("span", "nom", l, nom);
      var moins = el("button", "", l, "−"); moins.type = "button"; moins.setAttribute("aria-label", nom + " moins fort");
      var r = el("input", "", l); r.type = "range"; r.min = 0; r.max = 100; r.step = 1; r.setAttribute("aria-label", "Volume " + nom);
      var plus = el("button", "", l, "+"); plus.type = "button"; plus.setAttribute("aria-label", nom + " plus fort");
      var v = el("span", "val", l, "—");
      var x = { l: l, r: r, v: v, bouge: false, valeur: null };
      var regler = function (n) {
        n = Math.max(0, Math.min(100, Math.round(n)));
        x.valeur = n; r.value = n; v.textContent = n + " %";
        envoyer("volume", { cible: cible, volume: n });
      };
      moins.addEventListener("click", function () { if (x.valeur != null) regler(x.valeur - 5); });
      plus.addEventListener("click", function () { if (x.valeur != null) regler(x.valeur + 5); });
      r.addEventListener("input", function () { x.bouge = true; v.textContent = r.value + " %"; });
      r.addEventListener("change", function () { x.bouge = false; regler(Number(r.value)); });
      return x;
    }
    var gen = ligne("Maison", "general");
    var tele = ligne("Télé", "tele");
    var bas = el("div", "bas", p);
    var muet = el("button", "muet", bas, "Muet"); muet.type = "button";
    var fermer = el("button", "", bas, "Fermer"); fermer.type = "button";
    var etat = null, vuA = 0, ouvert = false;

    function dessiner(e) {
      etat = e;
      bouton.hidden = false;
      bouton.classList.toggle("muet", !!e.general.muet);
      [[gen, e.general.volume], [tele, e.tele.volume]].forEach(function (c) {
        var n = typeof c[1] === "number" ? c[1] : null;
        c[0].l.hidden = c[0] === tele && n == null;
        if (c[0].bouge || n == null) return;
        c[0].valeur = n; c[0].r.value = n; c[0].v.textContent = n + " %";
      });
      muet.classList.toggle("on", !!e.general.muet);
      muet.textContent = e.general.muet ? "Remettre le son" : "Muet";
      var dit = [];
      if (e.general.sortie === "casque") dit.push("casque");
      if (e.bluetooth && e.bluetooth.appareil) dit.push(e.bluetooth.appareil);
      etatTx.textContent = dit.join(" · ");
    }
    function lire(force) {
      if (!force && !ouvert && Date.now() - vuA < 60000) return;
      vuA = Date.now();
      o.demander(o.api() + "/son").then(function (x) {
        if (x.ok) return x.json();
        // Pas proposé à ce mur (ancien site, rôle sans `son`, son non réglé, verrouillé) : pas de bouton.
        if (x.status !== 502) { bouton.hidden = true; fermerPanneau(); return null; }
        etatTx.textContent = "Son de la maison injoignable";
        return null;
      }).then(function (e) { if (e && e.general && e.tele) dessiner(e); }).catch(function () {});
    }
    function envoyer(quoi, corps) {
      o.poster(o.api() + "/son/" + quoi, corps).then(function (x) { return x.ok ? x.json() : null; }).then(function (e) {
        if (e && e.general && e.tele) dessiner(e); else { etatTx.textContent = "Le réglage n'est pas passé"; lire(true); }
      }).catch(function () { etatTx.textContent = "Le réglage n'est pas passé"; });
    }
    function fermerPanneau() { ouvert = false; p.hidden = true; }
    bouton.addEventListener("click", function () {
      if (ouvert) { fermerPanneau(); return; }
      o.avantOuvrir();
      ouvert = true; p.hidden = false;
      if (etat) dessiner(etat);
      lire(true);
    });
    muet.addEventListener("click", function () { if (etat) envoyer("muet", { muet: !etat.general.muet }); });
    fermer.addEventListener("click", fermerPanneau);
    return {
      lire: function () { lire(false); },
      fermer: fermerPanneau,
      // B2 : le panneau, où toile-b2.js pose le mini-lecteur de musique.
      panneau: p,
      // Verrou ou alarme : rien du son ne reste, le bouton se remontre à la prochaine lecture permise.
      oublier: function () { fermerPanneau(); bouton.hidden = true; etat = null; vuA = 0; }
    };
  }
