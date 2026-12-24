  // ----- le son de la maison sur la toile (croquis 193 : une page autour de la maquette) -----
  // Un bouton « Son » dans la barre du bas, montré seulement quand le site propose /son à ce mur (son rôle a `son`, le son
  // est réglé ; relu au plus toutes les minutes, et toutes les 5 s quand la page est ouverte). La page : la maquette, qui ne
  // montre que ce qui fait du bruit, puis une glissière par source (Musique, Télé, Igor), le casque, « Tout couper », la
  // musique ; plus bas, les casques Bluetooth. Un volume ne part qu'au lâcher du doigt ; ouvrir la page ne change rien, et
  // un geste que le navigateur reprend pour défiler non plus. Le son coupé ne revient que d'un toucher.
  var TOILE_SON_CSS = [
    ".barre { grid-template-columns: auto 1fr auto; } .barre .demande { justify-self: center; }",
    ".barre .gauche { justify-self: start; display: flex; align-items: center; gap: 0; }",
    ".barre .son { display: inline-flex; align-items: center; gap: 10px; height: 80px; padding: 0 24px 0 18px; font-size: 27px; border-radius: 40px; }",
    ".barre .son.muet { color: var(--t-amber); }",
    ".pan.son .trou { top: 180px; height: 800px; } .panneau-son[hidden] { display: none; }",
    // Une source : son pictogramme, son nom et ce qu'elle joue, sa valeur, sa glissière.
    ".panneau-son .col { display: flex; align-items: center; gap: 26px; height: 118px; } .panneau-son .col[hidden] { display: none; } .panneau-son .col > .corps { flex: 1; min-width: 0; }",
    ".panneau-son .col .tete-s { display: flex; align-items: baseline; gap: 16px; font-size: 26px; } .panneau-son .col .sous-s { flex: 1; min-width: 0; font-size: 21px; color: #a29c92; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .panneau-son .col .val { " + MATIERE.num + " } .panneau-son .col .cur { margin-top: 14px; }",
    // Une source sans son reste visible, grisée (on sait toujours où elle est).
    ".panneau-son .col.eteinte { opacity: .4; pointer-events: none; } .panneau-son .col.eteinte .cur i { visibility: hidden; }",
    // Ce qui joue fait des ronds sur la maquette, trois fois à l'arrivée sur la page, puis plus rien ne bouge.
    ".plan[data-vue=son] .puce.on::after { content: ''; position: absolute; inset: -2px; border-radius: 50%; border: 3px solid rgb(var(--c)); opacity: 0; animation: son-onde 2.4s ease-out 3; } @keyframes son-onde { from { transform: scale(1); opacity: .7; } to { transform: scale(3); opacity: 0; } }",
    "@media (prefers-reduced-motion: reduce) { .plan[data-vue=son] .puce.on::after { animation: none; } }",
    // Le casque (17 déc. 2026) : les casques appairés, « Connecter », puis Casque / Enceintes et Déconnecter.
    ".panneau-son .casques { display: flex; flex-direction: column; gap: 12px; }",
    ".panneau-son .casques[hidden] { display: none; }",
    ".panneau-son .casques .ligne-c { display: flex; align-items: center; gap: 14px; min-height: 72px; }",
    ".panneau-son .casques .nom-c { flex: 1; font-size: 26px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".panneau-son .casques .nom-c.on { color: var(--t-amber); }",
    ".panneau-son .casques button { font-size: 24px; padding: 0 26px; height: 64px; border-radius: 32px; " + MATIERE.pilule + " }",
    // L'appli Bluetooth (18 déc. 2026) : rechercher, appairer, oublier, qualité musique.
    ".panneau-son .casques .tete-c { display: flex; align-items: center; gap: 14px; font-size: 24px; color: var(--t-dim); }",
    ".panneau-son .casques .tete-c .titre-c { flex: 1; }",
    ".panneau-son .casques .qualite { font-size: 22px; padding: 6px 16px; border-radius: 20px; border: 1px solid currentColor; }",
    ".panneau-son .casques .qualite.tel { color: var(--t-amber); }",
    ".panneau-son .casques .sous-c { font-size: 22px; color: var(--t-dim); }",
    ".panneau-son .casques .bat { font-size: 22px; color: var(--t-dim); }",
    ".panneau-son .casques button.oublier.confirmer { " + MATIERE.actif + " }"
  ].join("\n");
  var TOILE_HP = toileTraitSvg("son");

  // `api` : la base de l'API du mur ; `demander(chemin, init)` et `poster(chemin, corps)` : ceux de la toile ;
  // `ouvrirPage()` : le mur passe sur la page Son ; `fermerPage()` : il revient à l'accueil.
  function toileSonMaison(gauche, o) {
    var bouton = el("button", "son", gauche);
    bouton.type = "button";
    bouton.innerHTML = TOILE_HP;
    el("span", "", bouton, "Volume");
    bouton.setAttribute("aria-label", "Volume");
    bouton.hidden = true;
    var pan = o.pan, page = toileObjet(pan, "Son", 1000);
    var trou = el("div", "trou", page.haut);
    var etatTx = page.etat;
    var p = el("div", "ob-bas panneau-son", page.bas);
    p.hidden = true;
    var cols = toileObjetCarte(p, "", "cols"); cols.firstChild.remove();
    function colonne(icone, c, nom, sous, envoi) {
      var l = el("div", "col", cols);
      l.style.setProperty("--c", c);
      var ic = el("span", "ic", l);
      if (icone) toileTrait(icone, ic); else toileOeil(ic, false);
      var corps = el("div", "corps", l), t = el("div", "tete-s", corps);
      el("span", "nom", t, nom);
      var x = { l: l, sous: el("span", "sous-s", t, sous || ""), v: el("span", "val", t, "—") };
      x.cur = toileCurseur(corps, "Volume " + nom, c, {
        sur: function (v) { x.v.textContent = String(Math.round(v * 100)); },
        fin: function (v) { x.v.textContent = String(Math.round(v * 100)); envoi(Math.round(v * 100)); },
        rendu: function () { if (x.cur.valeur != null) x.v.textContent = String(Math.round(x.cur.valeur * 100)); }
      });
      x.g = x.cur.el; x.g.classList.add("glisse");
      x.poser = function (n) { if (x.cur.tient()) return; x.cur.poser(n / 100); x.v.textContent = String(n); x.g.setAttribute("aria-valuetext", n + " %"); };
      return x;
    }
    var joue = null;
    var colJoue = colonne("note", OBJET_VIOLET, "Musique", "", function (n) {
      if (!joue) return;
      o.poster(o.api() + "/toile/musique/commande", { commande: "volume", valeur: n, lecteur: joue.lecteur }).then(function (x) { if (!x.ok) rater(); }).catch(rater);
    });
    var tele = colonne("film", OBJET_BLEU, "Télé", "", function (n) { envoyer("volume", { cible: "tele", volume: n }); });
    // La voix d'Igor seule (le volume de chacune de ses phrases sur la machine du son) ; cachée avec un igor-sound d'avant.
    var colIgor = colonne(null, OBJET_ROUGE, "Igor", "sa voix", function (n) { envoyer("volume", { cible: "igor", volume: n }); });
    colIgor.l.hidden = true;
    function eteindre(c) { c.l.classList.add("eteinte"); c.v.textContent = "—"; }
    eteindre(colJoue); eteindre(tele);
    function lireJoue() {
      if (!ouvert) return;
      o.demander(o.api() + "/toile/musique").then(function (x) { return x.ok ? x.json() : null; }).then(function (j) {
        var e = j && j.etat, joueT = !!e && e.etat === "lecture";
        tMus.el.classList.toggle("on", joueT);
        if (!joueT) { joue = null; colJoue.sous.textContent = ""; colJoue.g.setAttribute("aria-label", "Volume Musique"); eteindre(colJoue); return; }
        joue = { lecteur: j.lecteur || e.lecteur };
        colJoue.sous.textContent = [piecesTexte(e.titre || "", 80), piecesTexte(e.artiste || "", 60)].filter(Boolean).join(" · ");
        colJoue.g.setAttribute("aria-label", "Volume Musique" + (e.nom ? " : " + piecesNomLecteur(e.nom) : ""));
        if (typeof e.volume === "number") { colJoue.l.classList.remove("eteinte"); colJoue.poser(Math.round(e.volume)); } else eteindre(colJoue);
      }).catch(function () {});
    }
    var tuiles = el("div", "g3", p);
    var tCasque = toileObjetTuile(tuiles, "mobile", "Casque", "aucun", OBJET_AMBRE, "casque", function () { toileObjetVoir(casques); });
    var tMuet = toileObjetTuile(tuiles, "pause", "Tout couper", "toute la maison", OBJET_AMBRE, "muet", function () { if (etat) envoyer("muet", { muet: !etat.general.muet }); });
    var tMus = toileObjetTuile(tuiles, "note", "Musique", "ouvrir", OBJET_VIOLET, "musique", function () { if (window.IgorToileMusique) window.IgorToileMusique.ouvrir(); });
    // Les casques Bluetooth : montrés seulement par un igor-sound qui les liste.
    var suite = el("div", "panneau-son", page.suite); suite.hidden = true;
    var casques = el("section", "ca casques", suite);
    casques.hidden = true;
    var ATTENTE = { connecter: "Connexion…", appairer: "Appairage… (jusqu'à 40 s)", oublier: "Oubli…", rechercher: "Recherche…", musique: "Qualité musique…" };
    function bt(action, appareil) {
      etatTx.textContent = ATTENTE[action] || "";
      envoyer("bluetooth", appareil ? { action: action, appareil: appareil } : { action: action });
    }
    function btn(l, cls, texte, f) { var b = el("button", cls, l, texte); b.type = "button"; b.addEventListener("click", f); return b; }
    function barres(signal) { return signal >= -60 ? "▮▮▮" : signal >= -75 ? "▮▮▯" : "▮▯▯"; }
    var suivi = null;
    function dessinerCasques(e) {
      var b = e.bluetooth || {};
      var liste = Array.isArray(b.appareils) ? b.appareils : [];
      var appli = typeof b.adaptateur === "boolean";   // un igor-sound qui a l'appli Bluetooth
      casques.hidden = appli ? false : !liste.length;
      while (casques.firstChild) casques.removeChild(casques.firstChild);
      if (suivi) { clearTimeout(suivi); suivi = null; }
      if (casques.hidden) return;
      if (appli) {
        var tete = el("div", "tete-c", casques);
        el("span", "titre-c", tete, "Bluetooth");
        if (b.adaptateur === false) {
          el("div", "sous-c", casques, "Adaptateur des casques à régler sur la machine du son");
          return;
        }
        if (b.qualite && b.qualite.profil === "telephone") {
          el("span", "qualite tel", tete, "Qualité téléphone");
          btn(tete, "musique", "Repasser en qualité musique", function () { bt("musique"); });
        } else if (b.qualite && b.qualite.profil === "musique") {
          el("span", "qualite", tete, "Musique" + (b.qualite.codec ? " · " + b.qualite.codec : ""));
        }
        var r = btn(tete, "rechercher", b.recherche ? "Recherche…" : "Rechercher", function () { bt("rechercher"); });
        r.disabled = !!b.recherche;
        // Pendant la recherche, la liste se relit toutes les 3 s.
        if (b.recherche && ouvert) suivi = setTimeout(function () { suivi = null; lire(true); }, 3000);
      }
      var branche = liste.some(function (a) { return a.connecte; });
      liste.forEach(function (a) {
        var l = el("div", "ligne-c", casques);
        el("span", "nom-c" + (a.connecte ? " on" : ""), l, a.nom);
        if (typeof a.batterie === "number") el("span", "bat", l, a.batterie + " %");
        if (a.connecte) {
          var vers = e.general.sortie === "casque" ? "enceintes" : "casque";
          btn(l, "vers-" + vers, vers === "casque" ? "Son dans le casque" : "Son sur les enceintes", function () { bt(vers); });
          btn(l, "deconnecter", "Déconnecter", function () { bt("deconnecter", appli ? a.mac : null); });
        } else {
          if (!branche) btn(l, "connecter", "Connecter", function () { bt("connecter", a.mac); });
          if (appli) {
            // Oublier : un second appui confirme (3 s).
            var o2 = btn(l, "oublier", "Oublier", function () {
              if (o2.classList.contains("confirmer")) { bt("oublier", a.mac); return; }
              o2.classList.add("confirmer"); o2.textContent = "Oublier ?";
              setTimeout(function () { o2.classList.remove("confirmer"); o2.textContent = "Oublier"; }, 3000);
            });
          }
        }
      });
      if (!appli) return;
      if (!liste.length) el("div", "sous-c", casques, "Aucun casque appairé : touchez « Rechercher », et mettez le casque en mode appairage.");
      var trouves = Array.isArray(b.trouves) ? b.trouves : [];
      if (trouves.length) el("div", "sous-c", casques, "À proximité");
      trouves.forEach(function (t) {
        var l = el("div", "ligne-c trouve", casques);
        el("span", "nom-c", l, t.nom);
        el("span", "bat", l, barres(t.signal));
        btn(l, "appairer", "Appairer", function () { bt("appairer", t.mac); });
      });
      if (b.recherche && !trouves.length) el("div", "sous-c", casques, "Mettez le casque en mode appairage…");
    }
    var etat = null, vuA = 0, ouvert = false, releve = null, dit = 0;
    window.addEventListener("igor-mur-volume", function () { if (!ouvert && !bouton.hidden) o.ouvrirPage(); });

    function etatDire(t, err) { etatTx.textContent = t; etatTx.classList.toggle("err", !!err); if (err) dit = Date.now(); }
    function rater() { etatDire("Le réglage n'est pas passé", true); }
    function dessiner(e) {
      etat = e;
      bouton.hidden = false;
      bouton.classList.toggle("muet", !!e.general.muet);
      var n = e.tele && typeof e.tele.volume === "number" ? e.tele.volume : null, b = e.bluetooth || {}, auCasque = e.general.sortie === "casque";
      if (n == null) eteindre(tele); else { tele.l.classList.remove("eteinte"); tele.poser(n); }
      tele.sous.textContent = auCasque ? "dans le casque" : (Array.isArray(b.appareils) && b.appareils.length) ? "au casque possible" : "";
      var ni = e.igor && typeof e.igor.volume === "number" ? e.igor.volume : null;
      colIgor.l.hidden = ni == null;
      if (ni != null) colIgor.poser(ni);
      var muet = !!e.general.muet;
      tMuet.el.classList.toggle("on", muet); tMuet.el.setAttribute("aria-pressed", muet ? "true" : "false");
      tMuet.titre.textContent = muet ? "Remettre le son" : "Tout couper"; tMuet.sous.textContent = muet ? "le son est coupé" : "toute la maison";
      tCasque.el.classList.toggle("on", auCasque); tCasque.sous.textContent = b.appareil ? piecesTexte(b.appareil, 40) : "aucun";
      // Un réglage refusé reste dit six secondes.
      if (Date.now() - dit > 6000) etatDire(muet ? "Son coupé" : auCasque ? "Dans le casque" : "Toute la maison");
      dessinerCasques(e);
      tCasque.el.hidden = casques.hidden;
    }
    function lire(force) {
      if (!force && !ouvert && Date.now() - vuA < 60000) return;
      vuA = Date.now();
      o.demander(o.api() + "/son").then(function (x) {
        if (x.ok) return x.json();
        // Pas proposé à ce mur (ancien site, rôle sans `son`, son non réglé, verrouillé) : pas de bouton, pas de page.
        if (x.status !== 502) { bouton.hidden = true; if (ouvert) o.fermerPage(); return null; }
        etatDire("Son de la maison injoignable", true);
        return null;
      }).then(function (e) { if (e && e.general && e.tele) dessiner(e); }).catch(function () {});
    }
    function envoyer(quoi, corps) {
      o.poster(o.api() + "/son/" + quoi, corps).then(function (x) { return x.ok ? x.json() : null; }).then(function (e) {
        if (e && e.general && e.tele) dessiner(e); else { rater(); lire(true); }
      }).catch(rater);
    }
    bouton.addEventListener("click", function () { if (ouvert) o.fermerPage(); else o.ouvrirPage(); });
    function cacher() { ouvert = false; p.hidden = suite.hidden = true; clearInterval(releve); if (suivi) { clearTimeout(suivi); suivi = null; } }
    return {
      trou: trou,
      lire: function () { lire(false); },
      // La page s'ouvre (toile-ecrans.js) : le son et ce qui joue sont lus, puis relus toutes les 5 s (le son, par la toile).
      montrer: function () {
        if (ouvert) return;
        ouvert = true; pan.scrollTop = 0; p.hidden = suite.hidden = false; dit = 0;
        etatDire("Toute la maison");
        if (etat) dessiner(etat);
        lire(true); lireJoue();
        clearInterval(releve); releve = setInterval(function () { if (document.hidden) return; lireJoue(); }, 5000);
      },
      cacher: cacher,
      permis: function () { return !bouton.hidden; },
      // Verrou ou alarme : rien du son ne reste, le bouton se remontre à la prochaine lecture permise.
      oublier: function () { cacher(); bouton.hidden = true; etat = null; vuA = 0; }
    };
  }
