  // ----- les notifications sur le mur (lot L8 du « mur complet ») -----
  // Une cloche dans la barre du bas, à gauche de « Demander à Igor », montrée seulement quand le site sert
  // /notifications à ce mur (clé dans son réceptacle : clé retirée, le site répond 403 et la cloche disparaît).
  // Sa pastille dit le nombre de non lues (plus récentes que la dernière ouverture du panneau, gardée par le
  // navigateur du mur). Une notification nouvelle fait osciller la cloche, sans son. Le panneau, au-dessus de la
  // barre, est celui du croquis 175 (planche B) : une seule liste, les plus récentes d'abord ; un pictogramme au trait,
  // le titre, le texte (gras, listes et lignes ; tout en nœuds texte, jamais d'innerHTML), l'heure à droite. Toucher une
  // ligne la déplie : sa source, « Ouvrir la note » (l'agenda, les mises à jour), « Répondre », « Effacer ». « Tout
  // effacer » demande un second toucher. Le site ne donne que des jetons opaques.
  // Relu toutes les 30 s (par la boucle de lecture de la toile), toutes les 5 s quand le panneau est ouvert.
  var NOTIFS_RELIRE_MS = 30000;
  var NOTIFS_VU = "igor-mur-notifications-vu";
  var NOTIFS_SOURCES = { maison: "Home Assistant", igor: "Igor", autres: "Envoyée par l'extérieur", telephone: "Téléphone" };
  var NOTIFS_OUVRE = { notes: "Ouvrir la note", agenda: "Ouvrir l'agenda", maj: "Ouvrir les mises à jour" };
  // Le pictogramme dit ce que c'est : un rendez-vous, une note, une chose finie, une mise à jour ; sinon, d'où ça vient.
  function notifsTrait(n) {
    var va = notifsOuvre(n);
    if (va) return { agenda: "agenda", notes: "pages", maj: "recents" }[va];
    if (/termin|fini/i.test(n.titre || "")) return "coche";
    return { maison: "maison", igor: "etincelle", telephone: "mobile" }[n.source] || "cloche";
  }
  var TOILE_NOTIFS_CSS = [
    MDR_CSS(".panneau-notifs .n-x"),
    ".barre > .gauche > button.cloche { position: relative; }",
    ".barre > .gauche > button.cloche svg { transform-origin: 50% 8%; }",
    ".barre > .gauche > button.cloche.sonne svg { animation: cloche-sonne 1.1s ease-in-out 2; }",
    "@keyframes cloche-sonne { 0%, 100% { transform: rotate(0); } 15% { transform: rotate(14deg); } 30% { transform: rotate(-12deg); } 45% { transform: rotate(8deg); } 60% { transform: rotate(-5deg); } 75% { transform: rotate(2deg); } }",
    // La pastille : la pièce commune `compteur`, teintée de rouge (une notification non lue), chiffres blancs.
    ".cloche .pastille { position: absolute; top: 6px; right: 4px; min-width: 32px; height: 32px; padding: 0 8px; border-radius: 16px; font-size: 19px; line-height: 32px; --c: var(--t-c-rouge); " + MATIERE.compteur + " color: #fff; }",
    ".cloche .pastille[hidden] { display: none; }",
    // La pastille est un « span » du bouton : la règle de la barre qui cache les libellés (0.90.5) la cachait aussi.
    ".barre > .gauche > button.cloche > .pastille:not([hidden]) { display: block; box-shadow: 0 0 0 3px var(--t-creux); }",
    ".panneau-notifs { position: absolute; left: 24px; right: 24px; bottom: calc(var(--barre-h) + 12px); max-height: calc(100% - var(--barre-h) - 140px); z-index: 140; display: flex; flex-direction: column;",
    // La matière (croquis 175, mur B) : le panneau est une plaque en relief ; les notifications y sont des lignes à plat,
    // séparées par un filet (rien en relief dans la liste qui défile : aucune ombre rognée).
    "  overflow: hidden; animation: fondu 0.2s both; " + MATIERE.panneau + " padding: 28px 0 10px; }",
    ".panneau-notifs .n-tete { flex: none; display: flex; align-items: center; gap: 12px; min-height: 26px; padding: 0 32px; }",
    ".panneau-notifs .n-titre { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; font-size: 19px; line-height: 23px; " + MATIERE.etiquette + " } .panneau-notifs .n-titre svg { font-size: 26px; color: var(--t-mute); }",
    // « Tout effacer » et la croix : discrets comme au croquis, touchés sur 64 px.
    ".panneau-notifs .n-tete button { flex: none; height: 64px; margin: -19px 0; padding: 0 12px; background: transparent; border: 0; box-shadow: none; border-radius: 32px; font: 400 21px var(--t-font); letter-spacing: .04em; color: var(--t-dim); } .panneau-notifs .n-tete .fermer { width: 64px; padding: 0; margin-right: -20px; display: grid; place-items: center; font-size: 26px; } .panneau-notifs .n-tete .tout-effacer.confirmer { color: var(--t-amber); font-weight: 500; }",
    ".panneau-notifs .n-liste { flex: 1 1 auto; min-height: 0; overflow-y: auto; touch-action: pan-y; padding: 0 32px; }",
    ".panneau-notifs .n { padding: 18px 0; } .panneau-notifs .n + .n { " + MATIERE.filet + " }",
    ".panneau-notifs .n .n-corps { width: 100%; height: auto; min-height: 64px; display: flex; gap: 18px; align-items: flex-start; text-align: left; background: transparent; border: 0; box-shadow: none; padding: 0; border-radius: 0; }",
    ".panneau-notifs .n .n-corps > svg { flex: none; font-size: 30px; margin-top: 4px; color: var(--t-dim); } .panneau-notifs .n.nouvelle .n-corps > svg { color: var(--t-fg); }",
    ".panneau-notifs .n .n-q { flex: 1; min-width: 0; display: block; }",
    ".panneau-notifs .n .n-t { display: block; font: 500 25px/30px var(--t-font); color: var(--t-fg); overflow-wrap: anywhere; }",
    ".panneau-notifs .n .n-h { flex: none; font: 400 20px/24px var(--t-num); color: var(--t-mute); }",
    ".panneau-notifs .n .n-x { font-size: 22px; line-height: 32px; color: var(--t-dim); overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }",
    ".panneau-notifs .n.ouverte .n-x { display: block; -webkit-line-clamp: none; }",
    ".panneau-notifs .n .n-img { display: block; max-width: 100%; max-height: 420px; margin-top: 10px; border-radius: 18px; object-fit: contain; background: var(--t-creux); }",
    ".panneau-notifs .n .n-x strong { color: var(--t-fg); font-weight: 600; }",
    ".panneau-notifs .n.n-tel.lu > .n-corps { opacity: 0.6; }",
    ".panneau-notifs .n-gestes { display: none; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 12px; padding: 14px 0 4px 48px; } .panneau-notifs .n.ouverte .n-gestes { display: flex; }",
    ".panneau-notifs .n-gestes button, .panneau-notifs .n-rep button { min-height: 64px; min-width: 64px; padding: 0 24px; border-radius: 32px; font: 500 22px var(--t-font); " + MATIERE.puce + " color: var(--t-fg); } .panneau-notifs .n-gestes .effacer.rate { " + MATIERE.actif + " }",
    ".panneau-notifs .n-dit { flex: 1; font-size: 21px; color: var(--t-mute); } .panneau-notifs .n-dit.rate { color: var(--t-amber); }",
    ".panneau-notifs .n-rep { display: flex; gap: 10px; margin-top: 14px; align-items: stretch; }",
    ".panneau-notifs .n-rep textarea { flex: 1; min-height: 72px; resize: none; font: inherit; font-size: 24px; padding: 14px 20px; border-radius: var(--t-r-bloc); outline: 0; box-sizing: border-box; " + MATIERE.champ + " }",
    ".panneau-notifs .n-rep .envoyer { " + MATIERE.principal + " }",
    ".panneau-notifs .n-vide { padding: 40px 10px; text-align: center; color: var(--t-mute); font-size: 28px; }",
    ".panneau-notifs .n-panne { margin: 10px 0 14px; padding: 14px 20px; border-radius: 18px; border: 1px solid var(--t-line); color: var(--t-dim); font-size: 22px; }",
    "@media (prefers-reduced-motion: reduce) { .barre > .gauche > button.cloche.sonne svg, .panneau-notifs { animation: none; } }"
  ].join("\n");

  // Le texte d'une notification : le rendu Markdown commun (shared/markdown-dom.js : nœuds DOM seulement, aucun lien
  // ouvert, aucune image chargée), après le nettoyage du cœur (adresses internes, liens relatifs, suites masquées).
  function notifsTexte(parent, texte) { mdrRendre(parent, String(texte || ""), { liens: false, max: 2000 }); }
  function notifsHeure(a) {
    if (typeof a !== "number" || !isFinite(a) || a <= 0) return "";
    var d = new Date(a);
    return d.toDateString() === new Date().toDateString() ? hhmm(d) : pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + " " + hhmm(d);
  }
  // Ce que la notification ouvre quand on la touche : une note, l'agenda, ou (0.94.0) l'écran des mises à jour (`ouvrir: "maj"`).
  function notifsOuvre(n) {
    var v = n && (n.ouvrir || n.ouvre);
    return v === "notes" || v === "agenda" || v === "maj" ? v : "";
  }
  // Les images d'une notification (0.94.0) : `images: [{ id }]`, servies par le site (jamais une adresse extérieure) ;
  // une image qui ne se charge pas disparaît.
  function notifsImages(parent, n, api) {
    var l = n && Array.isArray(n.images) ? n.images.slice(0, 3) : [];
    l.forEach(function (x) {
      if (!x || typeof x.id !== "string" || !x.id) return;
      var i = el("img", "n-img", parent);
      i.alt = String(n.titre || "Image de la notification").slice(0, 120);
      i.loading = "lazy";
      i.src = api + "/toile/notifications/image/" + encodeURIComponent(x.id);
      i.addEventListener("error", function () { i.remove(); });
    });
  }
  function notifsVu() { try { return Number(window.localStorage.getItem(NOTIFS_VU)) || 0; } catch (e) { return 0; } }
  function notifsMarquerVu(a) { try { if (a > notifsVu()) window.localStorage.setItem(NOTIFS_VU, String(a)); } catch (e) { /* pas de stockage */ } }

  // `gauche` : la rangée de gauche de la barre ; o : { api(), demander(chemin, init), poster(chemin, corps), avantOuvrir(), ouvrirOnglet(id) }.
  function toileCloche(parent, gauche, o) {
    var bouton = el("button", "cloche", gauche);
    bouton.type = "button";
    bouton.innerHTML = toileTraitSvg("cloche");
    var pastille = el("span", "pastille", bouton);
    pastille.hidden = true;
    bouton.setAttribute("aria-label", "Notifications");
    bouton.hidden = true;
    var p = el("div", "panneau-notifs", parent);
    p.hidden = true;
    p.setAttribute("role", "dialog");
    p.setAttribute("aria-label", "Notifications");
    var tete = el("div", "n-tete", p);
    var titre = el("div", "n-titre", tete);
    titre.innerHTML = toileTraitSvg("cloche");
    el("span", "", titre, "Notifications");
    var toutEff = el("button", "tout-effacer", tete, "Tout effacer"); toutEff.type = "button";
    var fermer = el("button", "fermer", tete); fermer.type = "button"; fermer.setAttribute("aria-label", "Fermer"); toileTrait("croix", fermer);
    var liste = el("div", "n-liste", p);
    var etat = null, vuA = 0, ouvert = false, plusRecente = 0, confirmer = null, enCours = false, vuOuverture = 0, redaction = false, repondus = {}, dessine = "", depliees = {};

    function nonLues() {
      var vu = notifsVu();
      return etat ? etat.notifications.filter(function (n) { return n.a > vu; }).length : 0;
    }
    function dessinerBouton() {
      var n = ouvert ? 0 : nonLues();
      pastille.hidden = !n;
      pastille.textContent = n > 9 ? "9+" : String(n);
      bouton.setAttribute("aria-label", n ? "Notifications, " + n + " non lue" + (n > 1 ? "s" : "") : "Notifications");
      bouton.classList.toggle("ouverte", ouvert);
    }
    function sonner() {
      bouton.classList.remove("sonne");
      void bouton.offsetWidth;
      bouton.classList.add("sonne");
      setTimeout(function () { bouton.classList.remove("sonne"); }, 2400);
    }
    function remettreConfirmer() {
      clearTimeout(confirmer); confirmer = null;
      toutEff.classList.remove("confirmer");
      toutEff.textContent = "Tout effacer";
    }
    function geste(parent, cls, texte, f) { var b = el("button", cls, parent, texte); b.type = "button"; b.addEventListener("click", function () { f(b); }); return b; }
    /** Une ligne du croquis ; `n` : { source, a, titre, texte, nouvelle, images }. Rend la ligne et sa rangée de gestes (dépliée). */
    function ligne(n, cle, cls) {
      var l = el("div", "n" + (n.nouvelle ? " nouvelle" : "") + cls + (depliees[cle] ? " ouverte" : ""), liste);
      l.dataset.source = n.source;
      var corps = el("button", "n-corps", l); corps.type = "button";
      toileTrait(notifsTrait(n), corps);
      var q = el("span", "n-q", corps);
      el("b", "n-t", q, n.titre || "");
      if (n.texte) notifsTexte(el("div", "n-x", q), n.texte);
      notifsImages(q, n, o.api());
      el("time", "n-h", corps, notifsHeure(n.a));
      corps.setAttribute("aria-expanded", depliees[cle] ? "true" : "false");
      corps.addEventListener("click", function () {
        depliees[cle] = l.classList.toggle("ouverte");
        corps.setAttribute("aria-expanded", depliees[cle] ? "true" : "false");
      });
      var gestes = el("div", "n-gestes", l);
      return { el: l, gestes: gestes, dit: el("span", "n-dit", gestes, NOTIFS_SOURCES[n.source] || NOTIFS_SOURCES.autres) };
    }
    function dessinerPanneau() {
      var ns = etat ? etat.notifications : [], tel = etat && etat.telephone;
      // Rien de neuf depuis le dernier dessin : la liste reste (un doigt posé garde son bouton, le défilement sa place).
      var vu = vuOuverture, cle = JSON.stringify([ns, tel, etat && etat.maison, vu, repondus]);
      if (cle === dessine && liste.firstChild) return;
      dessine = cle;
      liste.replaceChildren();
      toutEff.hidden = !ns.length;
      var toutes = ns.map(function (n) { return { a: n.a, n: n }; });
      // Les notifications du téléphone du propriétaire (clé posée) : « Répondre » (quand l'application le permet) et
      // « Marquer lu », par le téléphone (mur/telephone-routes.ts) ; jamais effacées d'ici.
      if (tel) tel.liste.forEach(function (m) { toutes.push({ a: m.a, m: m }); });
      toutes.sort(function (x, y) { return y.a - x.a; });
      toutes.forEach(function (x) {
        if (x.m) { ligneTel(x.m); return; }
        var n = x.n, va = notifsOuvre(n);
        var l = ligne({ source: NOTIFS_SOURCES[n.source] ? n.source : "autres", a: n.a, titre: n.titre, texte: n.texte, images: n.images, ouvre: va, nouvelle: n.a > vu }, n.a + "|" + n.titre, "");
        if (va) geste(l.gestes, "n-va", NOTIFS_OUVRE[va], function () { fermerPanneau(); o.ouvrirOnglet(va); });
        geste(l.gestes, "effacer", "Effacer", function (b) { effacer(n, b, l.el); }).setAttribute("aria-label", "Effacer « " + String(n.titre || "").slice(0, 60) + " »");
      });
      if (!toutes.length) el("div", "n-vide", liste, "Aucune notification.");
      if (etat && etat.maison === "injoignable") el("div", "n-panne", liste, "Home Assistant ne répond pas : ses notifications manquent ici.");
    }
    function ligneTel(m) {
      var l = ligne({ source: "telephone", a: m.a, titre: String(m.app || "") + (m.de ? " · " + m.de : ""), texte: m.texte ? String(m.texte) : "" }, "t" + m.a + "|" + m.id, " n-tel" + (m.lu ? " lu" : ""));
      if (typeof m.id !== "string") return;
      if (repondus[m.id]) l.dit.textContent = "Réponse envoyée";
      if (m.repondre === true) geste(l.gestes, "repondre", "Répondre", function () { ouvrirReponse(m, l.el, l.dit); });
      if (!m.lu) geste(l.gestes, "marquer-lu", "Marquer lu", function (lu) {
        lu.disabled = true;
        gesteTel("/telephone/message/lu", { id: m.id }, l.dit, function () { m.lu = true; l.el.classList.add("lu"); lu.remove(); l.dit.textContent = "Lu"; }, function () { lu.disabled = false; });
      });
    }
    /** Un geste vers le téléphone du propriétaire ; `dit` reçoit le message d'échec. */
    function gesteTel(chemin, corps, dit, fait, rate) {
      o.poster(o.api() + chemin, corps).then(function (r) {
        return r.json().catch(function () { return null; }).then(function (j) {
          if (r.ok && j && j.ok) { fait(); return; }
          dit.textContent = typeof telMessage === "function" ? telMessage(r.status, j) : "Pas passé.";
          dit.classList.add("rate");
          if (rate) rate();
        });
      }).catch(function () { dit.textContent = "Le mur ne joint plus la maison."; dit.classList.add("rate"); if (rate) rate(); });
    }
    /** « Répondre » : un champ au clavier du mur et « Envoyer » ; le panneau ne se redessine pas pendant la saisie. */
    function ouvrirReponse(m, bloc, dit) {
      if (bloc.querySelector(".n-rep")) return;
      redaction = true;
      var z = el("div", "n-rep", bloc);
      z.setAttribute("data-clavier-zone", "");
      var champ = el("textarea", "", z);
      champ.setAttribute("inputmode", "none"); champ.setAttribute("rows", "2"); champ.setAttribute("maxlength", "500");
      champ.setAttribute("aria-label", "Votre réponse");
      champ.placeholder = "Votre réponse";
      champ.addEventListener("pointerdown", function () { if (typeof ouvrirClavier === "function") ouvrirClavier(champ); });
      var envoyer = el("button", "envoyer", z, "Envoyer"); envoyer.type = "button";
      var annuler = el("button", "", z, "Annuler"); annuler.type = "button";
      function fin() {
        z.remove(); redaction = false;
        var k = bloc.getRootNode && bloc.getRootNode().querySelector ? bloc.getRootNode().querySelector("igor-clavier") : null;
        if (k && !k.hidden && k.champ === champ && typeof k.fermer === "function") k.fermer();
        placerPanneau();
      }
      function go() {
        var t = String(champ.value || "").trim();
        if (!t) return;
        envoyer.disabled = true;
        gesteTel("/telephone/message/repondre", { id: m.id, texte: t }, dit, function () { fin(); repondus[m.id] = true; dit.classList.remove("rate"); dit.textContent = "Réponse envoyée"; }, function () { envoyer.disabled = false; });
      }
      champ.addEventListener("valider", go);
      envoyer.addEventListener("click", go);
      annuler.addEventListener("click", fin);
      if (typeof ouvrirClavier === "function") ouvrirClavier(champ);
    }
    function recevoir(j) {
      var ns = Array.isArray(j.notifications) ? j.notifications.filter(function (n) { return n && typeof n.jeton === "string" && typeof n.a === "number"; }) : [];
      var max = ns.reduce(function (m, n) { return Math.max(m, n.a); }, 0);
      // Une notification plus récente que tout ce qu'a vu cette page (pas au premier chargement) : la cloche oscille.
      if (etat && max > plusRecente && max > notifsVu()) sonner();
      plusRecente = Math.max(plusRecente, max);
      var t = j.telephone && Array.isArray(j.telephone.liste) ? j.telephone : null;
      // « Marquer lu » d'ici : gardé tant que le téléphone redonne le même message.
      var lus = {};
      if (etat && etat.telephone) etat.telephone.liste.forEach(function (m) { if (m.lu && m.id) lus[m.id] = true; });
      etat = { notifications: ns, maison: j.maison, telephone: t ? { nonLus: Number(t.nonLus) || 0, liste: t.liste.filter(function (m) { return m && typeof m.a === "number"; }).map(function (m) { return lus[m.id] ? Object.assign({}, m, { lu: true }) : m; }) } : null };
      bouton.hidden = false;
      if (ouvert) { notifsMarquerVu(max); if (!enCours && !redaction) dessinerPanneau(); }
      dessinerBouton();
    }
    function lire(force) {
      if (!force && Date.now() - vuA < (ouvert ? 5000 : NOTIFS_RELIRE_MS)) return;
      vuA = Date.now();
      o.demander(o.api() + "/notifications").then(function (x) {
        if (x.ok) return x.json();
        // Clé retirée, ancien site, mur sans droit : pas de cloche.
        if (x.status === 403 || x.status === 404) oublier();
        return null;
      }).then(function (j) { if (j && typeof j === "object") recevoir(j); }).catch(function () {});
    }
    function effacer(n, x, l) {
      x.disabled = true;
      o.poster(o.api() + "/notifications/effacer", { jeton: n.jeton }).then(function (r) {
        if (r && (r.ok || r.status === 404)) {
          if (etat) etat.notifications = etat.notifications.filter(function (m) { return m !== n; });
          l.remove();
          dessinerPanneau(); dessinerBouton();
          lire(true);
          return;
        }
        x.disabled = false; x.classList.add("rate"); x.textContent = "Pas effacée";
      }).catch(function () { x.disabled = false; x.classList.add("rate"); x.textContent = "Pas effacée"; });
    }
    toutEff.addEventListener("click", function () {
      if (!etat || !etat.notifications.length) return;
      if (!confirmer) {
        toutEff.classList.add("confirmer");
        toutEff.textContent = "Toucher encore pour tout effacer";
        confirmer = setTimeout(remettreConfirmer, 4000);
        return;
      }
      remettreConfirmer();
      var jetons = etat.notifications.map(function (m) { return m.jeton; }).slice(0, 50);
      enCours = true;
      o.poster(o.api() + "/notifications/tout-effacer", { jetons: jetons }).then(function (r) {
        enCours = false;
        if (r && r.ok) { etat.notifications = []; dessinerPanneau(); dessinerBouton(); }
        lire(true);
      }).catch(function () { enCours = false; lire(true); });
    });
    function ouvrir() {
      o.avantOuvrir();
      ouvert = true; p.hidden = false;
      vuOuverture = notifsVu(); depliees = {}; dessine = "";
      if (etat) notifsMarquerVu(plusRecente);
      dessinerPanneau(); dessinerBouton();
      lire(true);
    }
    /** Le clavier du mur (collé en bas) se pose sur la barre : le panneau monte au-dessus de lui, ses boutons restent à portée. */
    function placerPanneau() {
      var k = parent.querySelector ? parent.querySelector("igor-clavier") : null;
      var h = redaction && k && !k.hidden && !k.flottant ? Math.round(k.getBoundingClientRect().height) : 0;
      p.style.bottom = h ? "calc(var(--barre-h) + " + (h + 12) + "px)" : "";
      p.style.maxHeight = h ? "calc(100% - var(--barre-h) - " + (h + 140) + "px)" : "";
      var z = h ? p.querySelector(".n-rep") : null;
      if (z && z.scrollIntoView) z.scrollIntoView({ block: "nearest" });
    }
    parent.addEventListener("clavier-change", function () { if (ouvert) { placerPanneau(); setTimeout(placerPanneau, 280); } });
    function fermerPanneau() {
      if (!ouvert) return;
      ouvert = false; p.hidden = true; redaction = false; placerPanneau();
      remettreConfirmer();
      dessinerBouton();
    }
    function oublier() {
      fermerPanneau();
      bouton.hidden = true; pastille.hidden = true;
      etat = null; vuA = 0; plusRecente = 0;
      liste.replaceChildren();
    }
    bouton.addEventListener("click", function () { if (ouvert) fermerPanneau(); else ouvrir(); });
    fermer.addEventListener("click", fermerPanneau);
    return {
      bouton: bouton,
      panneau: p,
      lire: function (force) { lire(!!force); },
      fermer: fermerPanneau,
      // Verrou ou alarme : rien des notifications ne reste à l'écran.
      oublier: oublier
    };
  }
