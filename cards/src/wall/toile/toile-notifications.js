  // ----- les notifications sur le mur (lot L8 du « mur complet ») -----
  // Une cloche dans la barre du bas, à gauche de « Demander à Igor », montrée seulement quand le site sert
  // /notifications à ce mur (clé dans son réceptacle : clé retirée, le site répond 403 et la cloche disparaît).
  // Sa pastille dit le nombre de non lues (plus récentes que la dernière ouverture de la page, gardée par le
  // navigateur du mur). Une notification nouvelle fait osciller la cloche, sans son. Elle ouvre une page entière
  // (croquis 193) : la dernière en grand, avec son image si elle en a une ; dessous, les autres jour par jour. Le texte
  // garde son gras, ses listes et ses lignes (tout en nœuds texte, jamais d'innerHTML). Toucher une ligne la déplie :
  // sa source, « Ouvrir la note » (l'agenda, les mises à jour), « Répondre », « Effacer ». « Tout effacer » demande un
  // second toucher. Le site ne donne que des jetons opaques.
  // Relu toutes les 30 s (par la boucle de lecture de la toile), toutes les 5 s quand la page est ouverte.
  var NOTIFS_RELIRE_MS = 30000;
  var NOTIFS_VU = "igor-mur-notifications-vu";
  var NOTIFS_SOURCES = { maison: "Home Assistant", igor: "Igor", autres: "Envoyée par l'extérieur", telephone: "Téléphone" };
  // En grand, la source suit l'heure quand elle n'est pas évidente (ni Igor, ni le téléphone, dont l'application est dans le titre).
  var NOTIFS_DEPUIS = { maison: "Home Assistant", autres: "envoyée par l'extérieur" };
  var NOTIFS_OUVRE = { notes: "Ouvrir la note", agenda: "Ouvrir l'agenda", maj: "Ouvrir les mises à jour" };
  // Le pictogramme et sa couleur disent ce que c'est : un rendez-vous, une note, une mise à jour, un rappel, une chose
  // finie ; sinon, d'où ça vient.
  function notifsTrait(n) {
    var va = n.ouvre, t = n.titre || "";
    if (va) return { agenda: ["agenda", OBJET_BLEU], notes: ["notes"], maj: ["arrivee"] }[va];
    if (/^rappel/i.test(t)) return ["cloche", OBJET_AMBRE];
    if (/termin|fini/i.test(t)) return ["coche", OBJET_VERT];
    return { maison: ["maison", LECTURE_SARC], igor: ["etincelle"], telephone: ["mobile", OBJET_VERT] }[n.source] || ["cloche"];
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
    // Une ligne : celle des pages, qui se déplie.
    ".panneau-notifs .n + .n { box-shadow: 0 -1px rgba(255,255,255,.055); } .panneau-notifs .n .n-corps { width: 100%; height: auto; padding: 14px 0; border: 0; border-radius: 18px; background: transparent; box-shadow: none; text-align: left; } .panneau-notifs .n .n-h { align-self: center; }",
    ".panneau-notifs .n .n-x { font-size: 22px; line-height: 30px; color: #a29c92; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; } .panneau-notifs .n .n-x strong { color: var(--t-fg); font-weight: 600; }",
    ".panneau-notifs .n.ouverte .n-x, .panneau-notifs .n.grande .n-x { display: block; } .panneau-notifs .n.ouverte .n-t { white-space: normal; overflow-wrap: anywhere; }",
    ".panneau-notifs .n .n-img { display: block; max-width: 100%; max-height: 420px; margin-top: 14px; border-radius: 18px; object-fit: contain; background: var(--t-creux); } .panneau-notifs .n:not(.ouverte):not(.grande) .n-img { display: none; }",
    ".panneau-notifs .n.n-tel.lu > .n-corps { opacity: .6; }",
    ".panneau-notifs .n:not(.grande) > .n-gestes { display: none; padding: 4px 0 20px 80px; } .panneau-notifs .n.ouverte > .n-gestes { display: flex; } .panneau-notifs .n-gestes { display: flex; align-items: center; flex-wrap: wrap; gap: 16px; } .panneau-notifs .n-gestes .rate { color: var(--t-amber); }",
    ".panneau-notifs .n-dit { flex: 1; font-size: 21px; color: #a29c92; } .panneau-notifs .n-dit.rate { color: var(--t-amber); }",
    // La dernière, en grand : l'image à gauche si la notification en porte une ; « Revoir » la montre entière.
    ".panneau-notifs .grande { display: flex; gap: 44px; align-items: center; } .panneau-notifs .grande .le-mots { flex: 1; min-width: 0; } .panneau-notifs .grande .n-x { font-size: 27px; line-height: 1.45; color: #c9c3b8; max-height: 400px; overflow: hidden; } .panneau-notifs .grande .n-gestes { margin-top: 34px; } .panneau-notifs .grande .n-dit { flex: 0 1 auto; } .panneau-notifs .grande .n-dit:empty { display: none; }",
    ".panneau-notifs .grande .n-cadre { flex: none; width: 250px; height: 340px; border-radius: 30px; overflow: hidden; } .panneau-notifs .grande .n-cadre:empty { display: none; } .panneau-notifs .grande .n-cadre .n-img { width: 100%; height: 100%; max-height: none; margin: 0; border-radius: 0; object-fit: cover; } .panneau-notifs .grande .n-cadre .n-img ~ .n-img { display: none; }",
    ".panneau-notifs .grande.agrandie { flex-direction: column; align-items: stretch; } .panneau-notifs .grande.agrandie .n-cadre { width: 100%; height: auto; } .panneau-notifs .grande.agrandie .n-cadre .n-img, .panneau-notifs .grande.agrandie .n-cadre .n-img ~ .n-img { display: block; height: auto; max-height: 900px; object-fit: contain; }",
    ".panneau-notifs .n-rep { display: flex; gap: 14px; margin: 14px 0 20px; align-items: stretch; } .panneau-notifs .grande .n-rep { flex-wrap: wrap; } .panneau-notifs .n-rep textarea { flex: 1; min-width: 300px; min-height: 72px; resize: none; font: 400 25px var(--t-font); padding: 18px 26px; border-radius: 36px; outline: 0; box-sizing: border-box; " + MATIERE.champ + " }",
    ".panneau-notifs .n-panne { padding: 24px 30px; border-radius: 32px; color: #a29c92; font-size: 24px; line-height: 1.4; " + MATIERE.creux + " }",
    "@media (prefers-reduced-motion: reduce) { .barre > .gauche > button.cloche.sonne svg { animation: none; } }"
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
    var page = toilePageMur(parent, "panneau-notifs", "Notifications", function () { return redaction && p.querySelector(".n-rep"); }), p = page.racine;
    var toutEff = lecturePil(page.etat, "Tout effacer", toutEffacer, "tout-effacer");
    var etat = null, vuA = 0, ouvert = false, plusRecente = 0, confirmer = null, enCours = false, vuOuverture = 0, redaction = false, repondus = {}, dessine = "", depliees = {}, dater = null;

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
      toutEff.firstChild.textContent = "Tout effacer";
    }
    function geste(parent, cls, texte, f) { return lecturePil(parent, texte, f, cls); }
    /** Une notification ; `n` : { source, a, titre, texte, ouvre, nouvelle, images }. En grand, ou une ligne de `parent`. Rend l'élément, sa rangée de gestes et l'endroit où dire la suite. */
    function poser(parent, n, cle, cls, grande) {
      var l = el("div", (grande ? "ca feuille grande n" : "n") + (n.nouvelle ? " nouvelle" : "") + cls + (!grande && depliees[cle] ? " ouverte" : ""), parent), gestes;
      l.dataset.source = n.source;
      if (grande) {
        var cadre = el("div", "n-cadre", l), m = el("div", "le-mots", l), quand = el("time", "le-sur n-h", m);
        dater = function () { quand.textContent = recentsIlYa(n.a).replace(/^(Il y a )1 min$/, "$1une minute").replace(/ min$/, " minutes") + (NOTIFS_DEPUIS[n.source] ? " · " + NOTIFS_DEPUIS[n.source] : ""); }; dater();
        el("div", "le-titre n-t", m, n.titre || "");
        if (n.texte) notifsTexte(el("div", "n-x", m), n.texte);
        gestes = el("div", "n-gestes", m);
        notifsImages(cadre, n, o.api());
        return { el: l, mots: m, gestes: gestes, cadre: cadre, dit: el("span", "n-dit", gestes, "") };
      }
      var corps = el("button", "li n-corps", l), k = notifsTrait(n); corps.type = "button";
      if (k[1]) l.style.setProperty("--c", k[1]);
      toileTrait(k[0], el("span", "ic", corps));
      var q = el("span", "tx", corps);
      el("b", "n-t", q, n.titre || "");
      if (n.texte) notifsTexte(el("div", "n-x", q), n.texte);
      notifsImages(q, n, o.api());
      el("time", "va n-h", corps, hhmm(new Date(n.a)));
      corps.setAttribute("aria-expanded", depliees[cle] ? "true" : "false");
      corps.addEventListener("click", function () {
        depliees[cle] = l.classList.toggle("ouverte");
        corps.setAttribute("aria-expanded", depliees[cle] ? "true" : "false");
      });
      gestes = el("div", "n-gestes", l);
      return { el: l, mots: l, gestes: gestes, dit: el("span", "n-dit", gestes, NOTIFS_SOURCES[n.source] || NOTIFS_SOURCES.autres) };
    }
    function dessinerPanneau() {
      var ns = etat ? etat.notifications : [], tel = etat && etat.telephone;
      // Rien de neuf depuis le dernier dessin : la liste reste (un doigt posé garde son bouton, le défilement sa place) ; seul « Il y a… » avance.
      var vu = vuOuverture, cle = JSON.stringify([ns, tel, etat && etat.maison, vu, repondus, new Date().toDateString()]);
      if (cle === dessine && page.haut.firstChild) { if (dater) dater(); return; }
      dessine = cle; dater = null;
      page.haut.replaceChildren(); page.bas.replaceChildren();
      toutEff.hidden = !ns.length;
      var toutes = ns.map(function (n) { return { a: n.a, n: n }; });
      // Les notifications du téléphone du propriétaire (clé posée) : « Répondre » (quand l'application le permet) et
      // « Marquer lu », par le téléphone (mur/telephone-routes.ts) ; jamais effacées d'ici.
      if (tel) tel.liste.forEach(function (m) { toutes.push({ a: m.a, m: m }); });
      toutes.sort(function (x, y) { return y.a - x.a; });
      var jour = null, carte = null;
      toutes.forEach(function (x, i) {
        var e = lectureEcart(x.a), j = e >= 0 ? "Aujourd'hui" : lectureMaj(lectureQuand(x.a)), ou = i ? null : lectureGros(page);
        if (i) { if (j !== jour) { jour = j; carte = toileObjetCarte(page.bas, j); } ou = carte; }
        if (x.m) poserTel(ou, x.m, !i); else poserMaison(ou, x.n, !i, vu);
      });
      if (!toutes.length) lectureRien(page, "Aucune notification.");
      if (etat && etat.maison === "injoignable") el("div", "n-panne", page.bas, "Home Assistant ne répond pas : ses notifications manquent ici.");
    }
    function poserMaison(parent, n, grande, vu) {
      var va = notifsOuvre(n), l = poser(parent, { source: NOTIFS_SOURCES[n.source] ? n.source : "autres", a: n.a, titre: n.titre, texte: n.texte, images: n.images, ouvre: va, nouvelle: n.a > vu }, n.a + "|" + n.titre, "", grande);
      var ote = function () { geste(l.gestes, "effacer" + (grande ? " fort" : ""), grande ? "C'est vu" : "Effacer", function (b) { effacer(n, b); }).setAttribute("aria-label", (grande ? "C'est vu : effacer « " : "Effacer « ") + String(n.titre || "").slice(0, 60) + " »"); };
      if (grande) ote();
      if (va) geste(l.gestes, "n-va", NOTIFS_OUVRE[va], function () { fermerPanneau(); o.ouvrirOnglet(va); });
      if (!grande) { ote(); return; }
      // « Revoir » : seulement pour une image qui est là (l'image qui ne se charge pas l'emporte avec elle).
      if (l.cadre.firstChild) {
        var revoir = geste(l.gestes, "revoir", "Revoir", function () { revoir.firstChild.textContent = l.el.classList.toggle("agrandie") ? "Réduire" : "Revoir"; });
        l.cadre.addEventListener("error", function () { setTimeout(function () { if (!l.cadre.firstChild) { l.el.classList.remove("agrandie"); revoir.remove(); } }, 0); }, true);
      }
    }
    function poserTel(parent, m, grande) {
      var l = poser(parent, { source: "telephone", a: m.a, titre: String(m.app || "") + (m.de ? " · " + m.de : ""), texte: m.texte ? String(m.texte) : "" }, "t" + m.a + "|" + m.id, " n-tel" + (m.lu ? " lu" : ""), grande);
      if (typeof m.id !== "string") return;
      if (repondus[m.id]) l.dit.textContent = "Réponse envoyée";
      if (m.repondre === true) geste(l.gestes, "repondre" + (grande ? " fort" : ""), "Répondre", function () { ouvrirReponse(m, l.mots, l.dit); });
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
      var envoyer = lecturePil(z, "Envoyer", go, "fort envoyer");
      lecturePil(z, "Annuler", fin);
      function fin() {
        z.remove(); redaction = false;
        var k = bloc.getRootNode && bloc.getRootNode().querySelector ? bloc.getRootNode().querySelector("igor-clavier") : null;
        if (k && !k.hidden && k.champ === champ && typeof k.fermer === "function") k.fermer();
        page.placer();
      }
      function go() {
        var t = String(champ.value || "").trim();
        if (!t) return;
        envoyer.disabled = true;
        gesteTel("/telephone/message/repondre", { id: m.id, texte: t }, dit, function () { fin(); repondus[m.id] = true; dit.classList.remove("rate"); dit.textContent = "Réponse envoyée"; }, function () { envoyer.disabled = false; });
      }
      champ.addEventListener("valider", go);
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
    function effacer(n, x) {
      x.disabled = true;
      o.poster(o.api() + "/notifications/effacer", { jeton: n.jeton }).then(function (r) {
        if (r && (r.ok || r.status === 404)) {
          if (etat) etat.notifications = etat.notifications.filter(function (m) { return m !== n; });
          dessinerPanneau(); dessinerBouton();
          lire(true);
          return;
        }
        x.disabled = false; x.classList.add("rate"); x.firstChild.textContent = "Pas effacée";
      }).catch(function () { x.disabled = false; x.classList.add("rate"); x.firstChild.textContent = "Pas effacée"; });
    }
    function toutEffacer() {
      if (!etat || !etat.notifications.length) return;
      if (!confirmer) {
        toutEff.classList.add("confirmer");
        toutEff.firstChild.textContent = "Toucher encore pour tout effacer";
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
    }
    function ouvrir() {
      o.avantOuvrir();
      ouvert = true; p.hidden = false; p.scrollTop = 0;
      vuOuverture = notifsVu(); depliees = {}; dessine = "";
      if (etat) notifsMarquerVu(plusRecente);
      dessinerPanneau(); dessinerBouton();
      lire(true);
    }
    function fermerPanneau() {
      if (!ouvert) return;
      ouvert = false; p.hidden = true; redaction = false; page.placer();
      remettreConfirmer();
      dessinerBouton();
    }
    function oublier() {
      fermerPanneau();
      bouton.hidden = true; pastille.hidden = true;
      etat = null; vuA = 0; plusRecente = 0;
      dessine = ""; dater = null; depliees = {};
      page.haut.replaceChildren(); page.bas.replaceChildren();
    }
    bouton.addEventListener("click", function () { if (ouvert) fermerPanneau(); else ouvrir(); });
    return {
      bouton: bouton,
      panneau: p,
      lire: function (force) { lire(!!force); },
      fermer: fermerPanneau,
      // Une réponse d'Igor arrive : la page s'efface devant elle, sauf si l'on est en train d'écrire.
      ceder: function () { if (!redaction) fermerPanneau(); },
      // Verrou ou alarme : rien des notifications ne reste à l'écran.
      oublier: oublier
    };
  }
