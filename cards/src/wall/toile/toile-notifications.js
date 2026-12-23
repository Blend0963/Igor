  // ----- les notifications sur le mur (lot L8 du « mur complet ») -----
  // Une cloche dans la barre du bas, à gauche de « Demander à Igor », montrée seulement quand le site sert
  // /notifications à ce mur (clé dans son réceptacle : clé retirée, le site répond 403 et la cloche disparaît).
  // Sa pastille dit le nombre de non lues (plus récentes que la dernière ouverture du panneau, gardée par le
  // navigateur du mur). Une notification nouvelle fait osciller la cloche, sans son. Le panneau, au-dessus de la
  // barre : les notifications regroupées par source (Maison = Home Assistant, Igor, Autres), les plus récentes
  // d'abord, l'heure, le titre et le texte (gras, listes et lignes ; tout en nœuds texte, jamais d'innerHTML) ;
  // toucher une notification qui porte une note ou un rendez-vous ouvre l'onglet Notes ou Agenda, sinon la déplie ;
  // « Effacer » sur chacune, « Tout effacer » avec un second toucher. Le site ne donne que des jetons opaques.
  // Relu toutes les 30 s (par la boucle de lecture de la toile), toutes les 5 s quand le panneau est ouvert.
  var NOTIFS_RELIRE_MS = 30000;
  var NOTIFS_VU = "igor-mur-notifications-vu";
  var NOTIFS_CLOCHE = "M21,19V20H3V19L5,17V11C5,7.9 7.03,5.17 10,4.29C10,4.19 10,4.1 10,4A2,2 0 0,1 12,2A2,2 0 0,1 14,4C14,4.1 14,4.19 14,4.29C16.97,5.17 19,7.9 19,11V17L21,19M14,21A2,2 0 0,1 12,23A2,2 0 0,1 10,21";
  var NOTIFS_SOURCES = [["maison", "Maison", "Home Assistant"], ["igor", "Igor", ""], ["autres", "Autres", "envoyées par l'extérieur"]];
  var TOILE_NOTIFS_CSS = [
    MDR_CSS(".panneau-notifs .n-x"),
    ".barre > .gauche > button.cloche { position: relative; }",
    ".barre > .gauche > button.cloche svg { transform-origin: 50% 8%; }",
    ".barre > .gauche > button.cloche.sonne svg { animation: cloche-sonne 1.1s ease-in-out 2; }",
    "@keyframes cloche-sonne { 0%, 100% { transform: rotate(0); } 15% { transform: rotate(14deg); } 30% { transform: rotate(-12deg); } 45% { transform: rotate(8deg); } 60% { transform: rotate(-5deg); } 75% { transform: rotate(2deg); } }",
    // La pastille : la pièce commune `compteur`, teintée de rouge (une notification non lue), chiffres blancs.
    ".cloche .pastille { position: absolute; top: 10px; right: 12px; min-width: 32px; height: 32px; padding: 0 8px; border-radius: 16px; font-size: 19px; line-height: 32px; --c: var(--t-c-rouge); " + MATIERE.compteur + " color: #fff; }",
    ".cloche .pastille[hidden] { display: none; }",
    // La pastille est un « span » du bouton : la règle de la barre qui cache les libellés (0.90.5) la cachait aussi.
    ".barre > .gauche > button.cloche > .pastille:not([hidden]) { display: block; box-shadow: 0 0 0 3px var(--t-creux); }",
    ".panneau-notifs { position: absolute; left: 24px; right: 24px; bottom: calc(var(--barre-h) + 12px); max-height: calc(100% - var(--barre-h) - 140px); z-index: 140; display: flex; flex-direction: column;",
    // La matière (croquis 175, mur B) : le panneau est une plaque en relief ; les notifications y sont des lignes à plat,
    // séparées par un filet (rien en relief dans la liste qui défile : aucune ombre rognée).
    "  overflow: hidden; animation: fondu 0.2s both; " + MATIERE.panneau + " }",
    ".panneau-notifs .n-tete { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 14px; padding: 20px 20px 16px 30px; border-bottom: 1px solid var(--t-line); }",
    ".panneau-notifs .n-titre { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 14px; font-size: 34px; font-weight: 500; }",
    ".panneau-notifs .n-titre svg { width: 40px; height: 40px; fill: currentColor; flex: none; }",
    ".panneau-notifs .n-tete button { flex: none; height: 72px; min-height: 72px; display: flex; align-items: center; justify-content: center; text-align: center; line-height: 1.1; padding: 0 28px; border-radius: 36px; font-size: 25px; " + MATIERE.pilule + " }",
    ".panneau-notifs .n-tete .tout-effacer.confirmer { font-weight: 600; font-size: 22px; padding: 0 20px; " + MATIERE.principal + " }",
    ".panneau-notifs .n-liste { flex: 1 1 auto; min-height: 0; overflow-y: auto; touch-action: pan-y; padding: 8px 20px 20px; }",
    ".panneau-notifs .n-sec { display: flex; align-items: baseline; gap: 12px; padding: 26px 10px 10px; font-size: 19px; " + MATIERE.etiquette + " }",
    ".panneau-notifs .n-sec i { font-style: normal; letter-spacing: 0; text-transform: none; color: var(--t-mute); }",
    ".panneau-notifs .n-sec b { margin-left: auto; font-family: var(--t-num); font-weight: 500; color: var(--t-mute); letter-spacing: 0; }",
    ".panneau-notifs .n { display: flex; align-items: flex-start; gap: 16px; margin: 0; padding: 18px 12px 18px 20px; background: transparent; border-left: 5px solid transparent; }",
    ".panneau-notifs .n + .n { " + MATIERE.filet + " }",
    ".panneau-notifs .n.nouvelle { border-left-color: var(--t-red); }",
    ".panneau-notifs .n .n-corps { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; text-align: left; background: transparent; padding: 0; min-height: 64px; border-radius: 0; }",
    ".panneau-notifs .n .n-haut { display: flex; align-items: baseline; gap: 14px; }",
    ".panneau-notifs .n .n-h { flex: none; font-family: var(--t-num); font-size: 22px; color: var(--t-mute); }",
    ".panneau-notifs .n .n-t { flex: 1; min-width: 0; font-size: 27px; font-weight: 500; overflow-wrap: anywhere; }",
    ".panneau-notifs .n .n-va { flex: none; font-size: 21px; color: var(--t-blue); }",
    ".panneau-notifs .n .n-x { font-size: 24px; line-height: 1.35; color: var(--t-dim); overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }",
    ".panneau-notifs .n.ouverte .n-x { display: block; -webkit-line-clamp: none; }",
    ".panneau-notifs .n .n-img { display: block; max-width: 100%; max-height: 420px; margin-top: 10px; border-radius: 18px; object-fit: contain; align-self: flex-start; background: var(--t-creux); }",
    ".panneau-notifs .n .n-x strong { color: var(--t-fg); font-weight: 600; }",
    ".panneau-notifs .n .effacer { flex: none; align-self: center; min-height: 64px; min-width: 64px; padding: 0 22px; border-radius: 32px; font-size: 22px; " + MATIERE.puce + " }",
    ".panneau-notifs .n .effacer.rate { " + MATIERE.actif + " }",
    ".panneau-notifs .n.n-tel .n-bloc { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; }",
    ".panneau-notifs .n.n-tel.lu { opacity: 0.6; }",
    ".panneau-notifs .n-gestes { display: flex; align-items: center; justify-content: flex-end; gap: 12px; }",
    ".panneau-notifs .n-gestes button, .panneau-notifs .n-rep button { min-height: 64px; min-width: 64px; padding: 0 24px; border-radius: 32px; font-size: 22px; " + MATIERE.puce + " color: var(--t-fg); }",
    ".panneau-notifs .n-dit { flex: 1; font-size: 21px; color: var(--t-dim); } .panneau-notifs .n-dit.rate { color: var(--t-amber); }",
    ".panneau-notifs .n-rep { display: flex; gap: 10px; align-items: stretch; }",
    ".panneau-notifs .n-rep textarea { flex: 1; min-height: 72px; resize: none; font: inherit; font-size: 24px; padding: 14px 20px; border-radius: var(--t-r-bloc); outline: 0; box-sizing: border-box; " + MATIERE.champ + " }",
    ".panneau-notifs .n-rep .envoyer { " + MATIERE.principal + " }",
    ".panneau-notifs .n-vide { padding: 40px 10px; text-align: center; color: var(--t-mute); font-size: 28px; }",
    ".panneau-notifs .n-panne { margin: 10px 0 0; padding: 14px 20px; border-radius: 18px; border: 1px solid var(--t-line); color: var(--t-dim); font-size: 22px; }",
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
    bouton.innerHTML = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='" + NOTIFS_CLOCHE + "'/></svg>";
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
    titre.innerHTML = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='" + NOTIFS_CLOCHE + "'/></svg>";
    el("span", "", titre, "Notifications");
    var toutEff = el("button", "tout-effacer", tete, "Tout effacer"); toutEff.type = "button";
    var fermer = el("button", "fermer", tete, "Fermer"); fermer.type = "button";
    var liste = el("div", "n-liste", p);
    var etat = null, vuA = 0, ouvert = false, plusRecente = 0, confirmer = null, enCours = false, vuOuverture = 0, redaction = false, repondus = {};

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
    function dessinerPanneau() {
      liste.replaceChildren();
      var ns = etat ? etat.notifications : [];
      toutEff.hidden = !ns.length;
      var vu = vuOuverture;
      NOTIFS_SOURCES.forEach(function (s) {
        var siennes = ns.filter(function (n) { return n.source === s[0]; });
        if (!siennes.length) return;
        var sec = el("div", "n-sec", liste, s[1]);
        sec.dataset.source = s[0];
        if (s[2]) el("i", "", sec, s[2]);
        el("b", "", sec, String(siennes.length));
        siennes.forEach(function (n) {
          var l = el("div", "n" + (n.a > vu ? " nouvelle" : ""), liste);
          l.dataset.source = s[0];
          var corps = el("button", "n-corps", l); corps.type = "button";
          var haut = el("div", "n-haut", corps);
          el("span", "n-h", haut, notifsHeure(n.a));
          el("span", "n-t", haut, n.titre || "");
          var va = notifsOuvre(n);
          if (va) el("span", "n-va", haut, va === "notes" ? "Ouvrir la note ›" : va === "agenda" ? "Ouvrir l'agenda ›" : "Ouvrir les mises à jour ›");
          if (n.texte) notifsTexte(el("div", "n-x", corps), n.texte);
          notifsImages(corps, n, o.api());
          corps.addEventListener("click", function () {
            if (va) { fermerPanneau(); o.ouvrirOnglet(va); return; }
            l.classList.toggle("ouverte");
          });
          var x = el("button", "effacer", l, "Effacer"); x.type = "button";
          x.setAttribute("aria-label", "Effacer « " + String(n.titre || "").slice(0, 60) + " »");
          x.addEventListener("click", function () { effacer(n, x, l); });
        });
      });
      // Les notifications du téléphone du propriétaire (clé posée) : « Répondre » (quand l'application le permet) et
      // « Marquer lu », par le téléphone (mur/telephone-routes.ts) ; jamais effacées d'ici.
      var tel = etat && etat.telephone;
      if (tel && tel.liste.length) {
        var st = el("div", "n-sec", liste, "Téléphone");
        st.dataset.source = "telephone";
        el("i", "", st, tel.nonLus ? tel.nonLus + " non lu" + (tel.nonLus > 1 ? "s" : "") : "");
        el("b", "", st, String(tel.liste.length));
        tel.liste.forEach(function (m) {
          var lt = el("div", "n n-tel" + (m.lu ? " lu" : ""), liste);
          lt.dataset.source = "telephone";
          var bloc = el("div", "n-bloc", lt);
          var ct = el("button", "n-corps", bloc); ct.type = "button";
          var ht = el("div", "n-haut", ct);
          el("span", "n-h", ht, notifsHeure(m.a));
          el("span", "n-t", ht, String(m.app || "") + (m.de ? " · " + m.de : ""));
          if (m.texte) el("div", "n-x", ct, String(m.texte));
          ct.addEventListener("click", function () { lt.classList.toggle("ouverte"); });
          if (typeof m.id !== "string") return;
          var gestes = el("div", "n-gestes", bloc);
          var dit = el("span", "n-dit", gestes, repondus[m.id] ? "Réponse envoyée" : "");
          if (m.repondre === true) {
            var rep = el("button", "repondre", gestes, "Répondre"); rep.type = "button";
            rep.addEventListener("click", function () { ouvrirReponse(m, bloc, dit); });
          }
          if (!m.lu) {
            var lu = el("button", "marquer-lu", gestes, "Marquer lu"); lu.type = "button";
            lu.addEventListener("click", function () {
              lu.disabled = true;
              gesteTel("/telephone/message/lu", { id: m.id }, dit, function () { m.lu = true; lt.classList.add("lu"); lu.remove(); dit.textContent = "Lu"; }, function () { lu.disabled = false; });
            });
          }
        });
      }
      if (!ns.length && !(tel && tel.liste.length)) el("div", "n-vide", liste, "Aucune notification.");
      if (etat && etat.maison === "injoignable") el("div", "n-panne", liste, "Home Assistant ne répond pas : ses notifications manquent ici.");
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
      vuOuverture = notifsVu();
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
