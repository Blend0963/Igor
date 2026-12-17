  // ----- le son de la maison sur la toile -----
  // Un bouton « Son » dans la barre du bas, toujours au doigt hors du verrou et de l'alarme,
  // montré seulement quand le site propose /son à ce mur (son rôle a `son`, le son est réglé ;
  // relu au plus toutes les minutes, et toutes les 5 s quand le panneau est ouvert). Le panneau :
  // le volume général (−, +, la glissière), Muet, et la télé quand sa boucle est là.
  // 0.90.1 : « Volume » ouvre une petite fenêtre, une barre verticale à tirer par source (Maison, Télé, et le lecteur qui joue) ;
  // le volume part à la fin du geste. Plus de − / +.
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
    ".panneau-son .cols { display: flex; flex-direction: column; gap: 14px; }",
    ".panneau-son .col { min-height: 72px; display: flex; flex-direction: row; align-items: center; gap: 20px; }",
    // 0.94.1 : une source sans son reste visible, grisée (on sait toujours où elle est).
    ".panneau-son .col.eteinte { opacity: .4; pointer-events: none; }",
    ".panneau-son .col[hidden] { display: none; }",
    ".panneau-son .nom { font-size: 26px; color: var(--t-fg); flex: 0 0 190px; order: 0; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".panneau-son .val { order: 2; flex: 0 0 96px; text-align: right; font-family: var(--t-num); font-size: 32px; color: var(--t-dim); }",
    ".panneau-son .glisse { position: relative; order: 1; flex: 1; height: 64px; border-radius: 32px; background: var(--t-card2); overflow: hidden; touch-action: none; }",
    ".panneau-son .glisse .rempli { position: absolute; left: 0; top: 0; bottom: 0; background: var(--t-red); opacity: 0.9; }",
    ".panneau-son .bas { display: flex; gap: 16px; justify-content: space-between; }",
    ".panneau-son .bas button { font-size: 28px; padding: 0 34px; height: 80px; border-radius: 40px; }",
    ".panneau-son .bas .muet.on { background: var(--t-amber); color: #131211; }",
    ".panneau-son .ligne.off { opacity: 0.4; }",
    // Le casque (17 déc. 2026) : les casques appairés, « Connecter », puis Casque / Enceintes et Déconnecter.
    ".panneau-son .casques { display: flex; flex-direction: column; gap: 12px; }",
    ".panneau-son .casques[hidden] { display: none; }",
    ".panneau-son .casques .ligne-c { display: flex; align-items: center; gap: 14px; min-height: 72px; }",
    ".panneau-son .casques .nom-c { flex: 1; font-size: 26px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".panneau-son .casques .nom-c.on { color: var(--t-amber); }",
    ".panneau-son .casques button { font-size: 24px; padding: 0 26px; height: 64px; border-radius: 32px; }"
  ].join("\n");
  var TOILE_HP = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z'/></svg>";

  // `api` : la base de l'API du mur ; `demander(chemin, init)` et `poster(chemin, corps)` : ceux de la toile.
  function toileSonMaison(parent, gauche, o) {
    var bouton = el("button", "son", gauche);
    bouton.type = "button";
    bouton.innerHTML = TOILE_HP;
    el("span", "", bouton, "Volume");
    bouton.setAttribute("aria-label", "Volume");
    bouton.hidden = true;
    var p = el("div", "panneau-son", parent);
    p.hidden = true;
    // Écrans du mur (B1) : l'emplacement du mini-lecteur, que l'équipe B2 remplit (vide et caché d'ici là).
    var miniLecteur = el("div", "mini-lecteur", p);
    miniLecteur.hidden = true;
    var t = el("div", "t", p);
    el("span", "", t, "Son de la maison");
    var etatTx = el("span", "etat", t, "");
    var cols = el("div", "cols", p);
    // Une colonne : une barre à tirer (0–100). L'envoi se fait à la fin du geste ; `envoi(n)` pose le volume.
    function colonne(nom, envoi) {
      var c = el("div", "col", cols);
      var v = el("span", "val", c, "—");
      var g = el("div", "glisse", c), plein = el("div", "rempli", g);
      var nomEl = el("span", "nom", c, nom);
      g.setAttribute("role", "slider"); g.setAttribute("aria-valuemin", "0"); g.setAttribute("aria-valuemax", "100"); g.setAttribute("aria-label", "Volume " + nom);
      var x = { l: c, v: v, g: g, nom: nomEl, bouge: false, valeur: null };
      function montrer(n) { plein.style.width = n + "%"; v.textContent = n + " %"; g.setAttribute("aria-valuenow", String(n)); }
      x.poser = function (n) { x.valeur = n; montrer(n); };
      function depuis(e) { var r = g.getBoundingClientRect(); return Math.max(0, Math.min(100, Math.round(100 * (e.clientX - r.left) / (r.width || 1)))); }
      var en = 0;
      g.addEventListener("pointerdown", function (e) { x.bouge = true; en = depuis(e); try { g.setPointerCapture(e.pointerId); } catch (_) {} montrer(en); });
      g.addEventListener("pointermove", function (e) { if (x.bouge) { en = depuis(e); montrer(en); } });
      g.addEventListener("pointerup", function (e) { if (!x.bouge) return; x.bouge = false; en = depuis(e); x.valeur = en; montrer(en); envoi(en); });
      g.addEventListener("pointercancel", function () { x.bouge = false; if (x.valeur != null) montrer(x.valeur); });
      return x;
    }
    // 0.94.1 : plus de barre « Maison » (le volume général se règle une fois, le maximum sur les enceintes) :
    // une barre par source, toujours là, grisée quand elle ne joue pas : Télé, puis Musique.
    var tele = colonne("Télé", function (n) { envoyer("volume", { cible: "tele", volume: n }); });
    var joue = null;
    var colJoue = colonne("Musique", function (n) {
      if (!joue) return;
      o.poster(o.api() + "/toile/musique/commande", { commande: "volume", valeur: n, lecteur: joue.lecteur }).catch(function () {});
    });
    function eteindre(c) { c.l.classList.add("eteinte"); c.v.textContent = "—"; }
    eteindre(colJoue);
    // La voix d'Igor seule (le volume de chacune de ses phrases sur la machine du son) ; cachée avec un igor-sound d'avant.
    var colIgor = colonne("Igor", function (n) { envoyer("volume", { cible: "igor", volume: n }); });
    colIgor.l.hidden = true;
    function lireJoue() {
      if (!ouvert) return;
      o.demander(o.api() + "/toile/musique").then(function (x) { return x.ok ? x.json() : null; }).then(function (j) {
        var e = j && j.etat;
        if (!e || e.etat !== "lecture") { joue = null; colJoue.nom.textContent = "Musique"; eteindre(colJoue); return; }
        joue = { lecteur: j.lecteur || e.lecteur };
        colJoue.l.classList.remove("eteinte");
        colJoue.nom.textContent = piecesNomLecteur(e.nom || "Musique");
        if (!colJoue.bouge && typeof e.volume === "number") colJoue.poser(Math.round(e.volume));
      }).catch(function () {});
    }
    // Les casques Bluetooth : montrés seulement par un igor-sound qui les liste.
    var casques = el("div", "casques", p);
    casques.hidden = true;
    function bt(action, appareil) {
      etatTx.textContent = action === "connecter" ? "Connexion du casque…" : "";
      envoyer("bluetooth", appareil ? { action: action, appareil: appareil } : { action: action });
    }
    function dessinerCasques(e) {
      var liste = e.bluetooth && e.bluetooth.appareils;
      casques.hidden = !Array.isArray(liste) || !liste.length;
      while (casques.firstChild) casques.removeChild(casques.firstChild);
      if (casques.hidden) return;
      var branche = liste.some(function (a) { return a.connecte; });
      liste.forEach(function (a) {
        var l = el("div", "ligne-c", casques);
        el("span", "nom-c" + (a.connecte ? " on" : ""), l, a.nom);
        if (a.connecte) {
          var vers = e.general.sortie === "casque" ? "enceintes" : "casque";
          var b1 = el("button", "vers-" + vers, l, vers === "casque" ? "Son dans le casque" : "Son sur les enceintes"); b1.type = "button";
          b1.addEventListener("click", function () { bt(vers); });
          var b2 = el("button", "deconnecter", l, "Déconnecter"); b2.type = "button";
          b2.addEventListener("click", function () { bt("deconnecter"); });
        } else if (!branche) {
          var b3 = el("button", "connecter", l, "Connecter"); b3.type = "button";
          b3.addEventListener("click", function () { bt("connecter", a.mac); });
        }
      });
    }
    var bas = el("div", "bas", p);
    var muet = el("button", "muet", bas, "Muet"); muet.type = "button";
    var fermer = el("button", "", bas, "Fermer"); fermer.type = "button";
    var etat = null, vuA = 0, ouvert = false;
    document.defaultView && window.addEventListener("igor-mur-volume", function () { if (!ouvert) bouton.click(); });

    function dessiner(e) {
      etat = e;
      bouton.hidden = false;
      bouton.classList.toggle("muet", !!e.general.muet);
      var n = e.tele && typeof e.tele.volume === "number" ? e.tele.volume : null;
      if (n == null) eteindre(tele);
      else { tele.l.classList.remove("eteinte"); if (!tele.bouge) tele.poser(n); }
      var ni = e.igor && typeof e.igor.volume === "number" ? e.igor.volume : null;
      colIgor.l.hidden = ni == null;
      if (ni != null && !colIgor.bouge) colIgor.poser(ni);
      muet.classList.toggle("on", !!e.general.muet);
      muet.textContent = e.general.muet ? "Remettre le son" : "Muet";
      var dit = [];
      if (e.general.sortie === "casque") dit.push("casque");
      if (e.bluetooth && e.bluetooth.appareil) dit.push(e.bluetooth.appareil);
      etatTx.textContent = dit.join(" · ");
      dessinerCasques(e);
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
      lire(true); lireJoue();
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
