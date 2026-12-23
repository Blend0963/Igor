  // ----- le téléphone du propriétaire sur la toile (0.90.6, la maison en kit mains-libres) -----
  // Un bouton « Téléphone » dans la barre (icône seule, comme les autres), montré seulement quand le site sert
  // /telephone à ce mur et que le propriétaire du mur a un téléphone qui appelle (clé posée : clé retirée, le site
  // répond 403 et tout disparaît). Sa page : trois onglets, Composer (clavier 0-9 * # +, effacer, Appeler), Contacts
  // (recherche au clavier du mur ; un toucher sur un numéro appelle) et Récents (le journal des appels ; un toucher
  // rappelle). Un appel lancé d'ici part en haut-parleur sur le téléphone : le son reste sur le téléphone.
  // Le bandeau d'appel, en haut de la toile : quand le téléphone sonne (qui appelle, Décrocher, Refuser) ou pendant
  // l'appel (qui, la durée, Raccrocher). L'état est relu toutes les 2 s tant que la toile est visible.
  // Tout ce qui vient du site reste du texte (nœuds texte, jamais d'innerHTML).
  var TEL_LIRE_MS = 2000;
  var TEL_ICONE = "M6.62,10.79C8.06,13.62 10.38,15.94 13.21,17.38L15.41,15.18C15.69,14.9 16.08,14.82 16.43,14.93C17.55,15.3 18.75,15.5 20,15.5A1,1 0 0,1 21,16.5V20A1,1 0 0,1 20,21A17,17 0 0,1 3,4A1,1 0 0,1 4,3H7.5A1,1 0 0,1 8.5,4C8.5,5.25 8.7,6.45 9.07,7.57C9.18,7.92 9.1,8.31 8.82,8.59L6.62,10.79Z";
  var TEL_TOUCHES = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
  var TEL_TYPES = { entrant: "Entrant", sortant: "Sortant", manque: "Manqué", refuse: "Refusé" };
  var TEL_ERREURS = {
    hors_ligne: "Le téléphone ne répond pas : il est hors ligne.",
    delai: "Le téléphone n'a pas répondu à temps.",
    refuse: "Le téléphone a refusé : l'autorisation est peut-être coupée dans l'application.",
    introuvable: "Introuvable sur le téléphone.",
    invalide: "Ce numéro ne peut pas être appelé d'ici.",
    limite: "Trop de demandes à la suite : réessayez dans une minute.",
    pas_de_reponse: "Cette application ne permet pas de répondre d'ici.",
    "pas de téléphone": "Aucun téléphone n'est relié à ce mur."
  };
  var TOILE_TEL_CSS = [
    // Le bouton ouvert : le rond en relief de la barre (toile-barre.js, matière 175).
    ".barre > .gauche > button.telephone.sonne { background: var(--t-green); color: var(--t-choisi-fg); }",
    // Le bandeau d'appel : en haut de la toile, au-dessus des écrans et des panneaux, jamais sur la barre.
    // La matière (croquis 175, déduite des panneaux de la barre : non dessinée) : le bandeau flotte par-dessus tout
    // écran, c'est un verre flottant dense (liseré vert tant que le téléphone sonne) ; « Refuser » et « Raccrocher »
    // sont des actions à risque (rouge plein), « Décrocher » reste vert.
    ".bandeau-appel { position: absolute; left: 24px; right: 24px; top: 24px; z-index: 175; display: flex; align-items: center; gap: 18px; padding: 18px 20px 18px 28px;",
    "  border-radius: var(--t-r-carte); animation: fondu 0.2s both; " + MATIERE.flottant + " }",
    ".bandeau-appel[hidden] { display: none; }",
    // Pendant un appel, l'écran d'un onglet et la grille « Tout » commencent sous le bandeau (il finit à 150 px) : leur en-tête
    // et leur croix restent atteignables. Rien d'autre ne bouge.
    ":host([data-appel]) .onglet-mur { padding-top: 162px; } :host([data-appel]) .grille-tout { padding-top: 172px; }",
    // De même le Homelab, et les écrans Musique, Bureau et Pages (leur en-tête défile avec eux).
    ":host([data-appel]) .homelab { padding-top: 172px; } :host([data-appel]) .ecran-b2 { padding-top: 144px; }",
    ".bandeau-appel.sonne { border-color: rgba(var(--t-c-vert), .6); }",
    ".bandeau-appel > svg { flex: none; width: 48px; height: 48px; fill: var(--t-green); }",
    ".bandeau-appel.sonne > svg { animation: tel-sonne 1s ease-in-out infinite; }",
    "@keyframes tel-sonne { 0%, 100% { transform: rotate(0); } 20% { transform: rotate(-14deg); } 40% { transform: rotate(12deg); } 60% { transform: rotate(-8deg); } }",
    ".bandeau-appel .b-txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }",
    ".bandeau-appel .b-qui { font-size: 34px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".bandeau-appel .b-sous { font-size: 22px; color: var(--t-dim); }",
    ".bandeau-appel .b-duree { font-size: 30px; color: var(--t-green); " + MATIERE.num + " font-weight: 400; }",
    ".bandeau-appel button { flex: none; height: 88px; min-width: 88px; padding: 0 30px; border-radius: 44px; font-size: 26px; font-weight: 600; }",
    ".bandeau-appel .decrocher { background: var(--t-green); border: 1px solid transparent; box-shadow: none; color: var(--t-choisi-fg); }",
    ".bandeau-appel .refuser, .bandeau-appel .raccrocher { " + MATIERE.danger + " }",
    // La page du téléphone : au-dessus de la barre, comme le panneau des notifications.
    ".panneau-tel { position: absolute; left: 24px; right: 24px; bottom: calc(var(--barre-h) + 12px); height: calc(100% - var(--barre-h) - 160px); max-height: 1500px; z-index: 140; display: flex; flex-direction: column;",
    // La page : une plaque en relief (opaque : elle est posée sur un écran dense). Ses onglets sont un segment en
    // creux, l'afficheur un creux, les touches des boutons en relief, « Appeler » l'action principale (ambre plein) ;
    // les contacts et les appels sont des lignes à plat séparées d'un filet (rien en relief dans ce qui défile).
    "  overflow: hidden; animation: fondu 0.2s both; " + MATIERE.panneau + " }",
    ".panneau-tel .t-tete { flex: none; display: flex; align-items: center; gap: 14px; padding: 20px 20px 16px 30px; border-bottom: 1px solid var(--t-line); }",
    ".panneau-tel .t-titre { flex: 1; display: flex; align-items: center; gap: 14px; font-size: 34px; font-weight: 500; }",
    ".panneau-tel .t-titre svg { width: 40px; height: 40px; fill: currentColor; }",
    ".panneau-tel .t-joint { font-size: 22px; color: var(--t-dim); }",
    ".panneau-tel .t-joint.non { color: var(--t-amber); }",
    ".panneau-tel .t-tete button { height: 72px; padding: 0 28px; border-radius: 36px; font-size: 25px; font-weight: 500; " + MATIERE.pilule + " }",
    ".panneau-tel .t-onglets { flex: none; display: flex; gap: 6px; margin: 20px 28px 0; padding: 6px; border-radius: 40px; " + MATIERE.segment + " }",
    ".panneau-tel .t-onglets button { flex: 1; height: 68px; border-radius: 34px; font-size: 26px; font-weight: 500; background: transparent; border: 0; box-shadow: none; color: var(--t-dim); }",
    ".panneau-tel .t-onglets button.on { " + MATIERE.segmentChoisi + " }",
    ".panneau-tel .t-corps { flex: 1; min-height: 0; overflow-y: auto; touch-action: pan-y; padding: 24px 28px 28px; display: flex; flex-direction: column; gap: 20px; " + toileFonduDeux("22px", "28px") + " }",
    ".panneau-tel .t-msg { flex: none; min-height: 34px; padding: 0 30px 14px; font-size: 23px; color: var(--t-dim); }",
    ".panneau-tel .t-msg.err { color: var(--t-amber); }",
    ".panneau-tel .t-num { min-height: 96px; display: flex; align-items: center; justify-content: center; font-family: var(--t-num); font-size: 58px; letter-spacing: 0.04em; border-radius: var(--t-r-bloc); overflow-wrap: anywhere; text-align: center; padding: 0 20px; " + MATIERE.creux + " }",
    ".panneau-tel .t-num.vide { color: var(--t-mute); font-family: var(--t-font); font-size: 28px; letter-spacing: 0; }",
    ".panneau-tel .t-clavier { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }",
    ".panneau-tel .t-clavier button { height: 112px; border-radius: var(--t-r-bloc); font-family: var(--t-num); font-size: 48px; " + MATIERE.bouton + " }",
    ".panneau-tel .t-clavier button.mot { font-family: var(--t-font); font-size: 27px; }",
    ".panneau-tel .t-clavier button.appeler { font-family: var(--t-font); font-size: 30px; font-weight: 600; " + MATIERE.principal + " }",
    ".panneau-tel .t-clavier button:disabled { opacity: 0.4; }",
    ".panneau-tel .t-cherche { display: flex; gap: 16px; align-items: stretch; }",
    ".panneau-tel .t-cherche textarea { flex: 1; min-height: 80px; resize: none; font: inherit; font-size: 28px; padding: 18px 26px; border-radius: var(--t-r-bloc); outline: 0; box-sizing: border-box; " + MATIERE.champ + " } .panneau-tel .t-cherche textarea::placeholder { color: var(--t-mute); }",
    ".panneau-tel .t-cherche button { flex: none; min-height: 80px; padding: 0 30px; border-radius: var(--t-r-bloc); font-size: 26px; font-weight: 600; " + MATIERE.principal + " }",
    ".panneau-tel .t-ligne { display: flex; align-items: center; gap: 16px; padding: 18px 6px; background: transparent; } .panneau-tel .t-ligne + .t-ligne { " + MATIERE.filet + " }",
    ".panneau-tel .t-ligne .t-nom { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; font-size: 28px; font-weight: 500; overflow-wrap: anywhere; }",
    ".panneau-tel .t-ligne .t-nom small { font-size: 21px; font-weight: 400; color: var(--t-dim); }",
    ".panneau-tel .t-ligne .t-nums { display: flex; flex-wrap: wrap; gap: 10px; justify-content: flex-end; }",
    ".panneau-tel .t-ligne button { min-height: 72px; min-width: 72px; padding: 0 22px; border-radius: 36px; font-size: 23px; font-family: var(--t-num); " + MATIERE.puce + " color: var(--t-fg); }",
    ".panneau-tel .t-ligne.manque .t-nom small { color: var(--t-red); }",
    ".panneau-tel .t-vide { padding: 40px 10px; text-align: center; color: var(--t-mute); font-size: 27px; }",
    "@media (prefers-reduced-motion: reduce) { .bandeau-appel, .bandeau-appel.sonne > svg, .panneau-tel { animation: none; } }"
  ].join("\n");

  function telSvg() { return "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='" + TEL_ICONE + "'/></svg>"; }
  /** La durée d'un appel : « 4:07 », « 1:02:09 ». */
  function telDuree(ms) {
    var s = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return (h ? h + ":" + pad(m) : String(m)) + ":" + pad(r);
  }
  function telQui(a) { return (a && (a.nom || a.numero)) || "Numéro inconnu"; }
  function telMessage(status, j) {
    var e = j && (j.erreur || j.error);
    if (e && TEL_ERREURS[e]) return TEL_ERREURS[e];
    if (status === 403) return "La clé n'est pas posée : le téléphone n'est pas joignable d'ici.";
    if (status === 429) return TEL_ERREURS.limite;
    return "Le téléphone n'a pas pu le faire.";
  }

  // o : { api(), demander(chemin, init), poster(chemin, corps), avantOuvrir(), actif() }.
  function toileTelephone(parent, gauche, o) {
    var bouton = el("button", "telephone", gauche);
    bouton.type = "button";
    bouton.innerHTML = telSvg();
    el("span", "", bouton, "Téléphone");
    bouton.setAttribute("aria-label", "Téléphone");
    bouton.title = "Téléphone";
    bouton.hidden = true;

    // Le bandeau d'appel.
    var bandeau = el("div", "bandeau-appel", parent);
    bandeau.hidden = true;
    bandeau.setAttribute("role", "status");
    // Le bandeau visible se dit sur la toile (`data-appel`) : l'écran d'un onglet descend sous lui, son en-tête
    // (« Météo · Fermer ») reste au doigt pendant l'appel.
    function montrerBandeau(oui) {
      bandeau.hidden = !oui;
      var hote = parent.host || (parent.getRootNode && parent.getRootNode().host);
      if (!hote) return;
      if (oui) hote.dataset.appel = "1"; else delete hote.dataset.appel;
    }
    bandeau.innerHTML = telSvg();
    var bTxt = el("div", "b-txt", bandeau);
    var bQui = el("div", "b-qui", bTxt);
    var bSous = el("div", "b-sous", bTxt);
    var bDuree = el("div", "b-duree", bandeau);
    var bDecrocher = el("button", "decrocher", bandeau, "Décrocher"); bDecrocher.type = "button";
    var bRefuser = el("button", "refuser", bandeau, "Refuser"); bRefuser.type = "button";
    var bRaccrocher = el("button", "raccrocher", bandeau, "Raccrocher"); bRaccrocher.type = "button";

    // La page.
    var p = el("div", "panneau-tel", parent);
    p.hidden = true;
    p.setAttribute("role", "dialog");
    p.setAttribute("aria-label", "Téléphone");
    var tete = el("div", "t-tete", p);
    var titre = el("div", "t-titre", tete);
    titre.innerHTML = telSvg();
    el("span", "", titre, "Téléphone");
    var joint = el("span", "t-joint", tete, "");
    var fermer = el("button", "fermer", tete, "Fermer"); fermer.type = "button";
    var ongl = el("div", "t-onglets", p);
    var corps = el("div", "t-corps", p);
    var msg = el("div", "t-msg", p, "");
    var onglets = {};
    [["composer", "Composer"], ["contacts", "Contacts"], ["recents", "Récents"]].forEach(function (x) {
      var b = el("button", "", ongl, x[1]); b.type = "button"; b.dataset.onglet = x[0];
      b.addEventListener("click", function () { montrer(x[0]); });
      onglets[x[0]] = b;
    });

    var etat = null, ouvert = false, courant = "composer", numero = "", lectureEnCours = false, horloge = null, minuterie = null;

    function dire(t, err) { msg.textContent = t || ""; msg.className = "t-msg" + (err ? " err" : ""); }
    function api(chemin) { return o.api() + "/telephone" + chemin; }
    /** Un geste : la réponse du site lue ; `fait(j)` si c'est passé, sinon le message d'erreur. */
    function geste(chemin, corpsGeste, fait) {
      return o.poster(api(chemin), corpsGeste || {}).then(function (r) {
        return r.json().catch(function () { return null; }).then(function (j) {
          if (r.ok && j && j.ok) { if (fait) fait(j); return true; }
          dire(telMessage(r.status, j), true);
          return false;
        });
      }).catch(function () { dire("Le mur ne joint plus la maison.", true); return false; });
    }
    function appeler(n) {
      n = String(n || "").trim();
      if (!n) return;
      dire("Appel de " + n + " sur le téléphone, en haut-parleur…");
      geste("/appeler", { numero: n }, function () { dire("Appel lancé sur le téléphone, en haut-parleur."); lire(true); });
    }

    // ----- Composer -----
    function composer() {
      var aff = el("div", "t-num", corps);
      aff.setAttribute("aria-live", "polite");
      var grille = el("div", "t-clavier", corps);
      var appel = null;
      function maj() {
        aff.textContent = numero || "Composez un numéro";
        aff.classList.toggle("vide", !numero);
        if (appel) appel.disabled = !numero;
      }
      function touche(t, classe, action) {
        var b = el("button", classe || "", grille, t); b.type = "button";
        b.addEventListener("click", action);
        return b;
      }
      TEL_TOUCHES.forEach(function (t) { touche(t, "", function () { if (numero.length < 30) { numero += t; maj(); } }).setAttribute("aria-label", t); });
      touche("+", "", function () { if (numero.length < 30) { numero += "+"; maj(); } }).setAttribute("aria-label", "plus");
      touche("Effacer", "mot effacer", function () { numero = numero.slice(0, -1); maj(); });
      appel = touche("Appeler", "appeler", function () { appeler(numero); });
      maj();
    }

    // ----- Contacts -----
    var contactsQ = "", contactsListe = null;
    function contacts() {
      var s = el("div", "t-cherche", corps);
      s.setAttribute("data-clavier-zone", "");
      var champ = el("textarea", "", s);
      champ.setAttribute("inputmode", "none"); champ.setAttribute("rows", "1"); champ.setAttribute("maxlength", "60");
      champ.setAttribute("aria-label", "Chercher un contact");
      champ.placeholder = "Chercher un contact";
      champ.value = contactsQ;
      champ.addEventListener("pointerdown", function () { if (typeof ouvrirClavier === "function") ouvrirClavier(champ); });
      var liste = el("div", "", corps);
      liste.style.display = "flex"; liste.style.flexDirection = "column"; liste.style.gap = "12px";
      function dessiner() {
        liste.replaceChildren();
        if (contactsListe == null) { el("div", "t-vide", liste, "Tapez un nom, puis « Chercher »."); return; }
        if (!contactsListe.length) { el("div", "t-vide", liste, "Aucun contact trouvé."); return; }
        contactsListe.forEach(function (c) {
          var l = el("div", "t-ligne", liste);
          el("div", "t-nom", l, String(c.nom || ""));
          var nums = el("div", "t-nums", l);
          (Array.isArray(c.numeros) ? c.numeros : []).forEach(function (n) {
            var b = el("button", "", nums, String(n.numero || "") + (n.type ? " · " + n.type : "")); b.type = "button";
            b.setAttribute("aria-label", "Appeler " + (c.nom || "") + (n.type ? ", " + n.type : ""));
            b.addEventListener("click", function () { appeler(n.numero); });
          });
        });
      }
      function chercher() {
        var q = String(champ.value || "").trim().slice(0, 60);
        if (!q) return;
        contactsQ = q;
        dire("Recherche sur le téléphone…");
        o.demander(api("/contacts?q=" + encodeURIComponent(q))).then(function (r) {
          return r.json().catch(function () { return null; }).then(function (j) {
            if (r.ok && j && Array.isArray(j.contacts)) { contactsListe = j.contacts; dire(""); dessiner(); return; }
            dire(telMessage(r.status, j), true);
          });
        }).catch(function () { dire("Le mur ne joint plus la maison.", true); });
      }
      champ.addEventListener("valider", chercher);
      var go = el("button", "", s, "Chercher"); go.type = "button";
      go.addEventListener("click", chercher);
      dessiner();
    }

    // ----- Récents -----
    function recents() {
      var liste = el("div", "", corps);
      liste.style.display = "flex"; liste.style.flexDirection = "column"; liste.style.gap = "12px";
      el("div", "t-vide", liste, "Lecture du journal du téléphone…");
      o.demander(api("/journal")).then(function (r) {
        return r.json().catch(function () { return null; }).then(function (j) {
          if (courant !== "recents" || !liste.isConnected) return;
          liste.replaceChildren();
          if (!(r.ok && j && Array.isArray(j.appels))) { el("div", "t-vide", liste, telMessage(r.status, j)); return; }
          if (!j.appels.length) { el("div", "t-vide", liste, "Aucun appel récent."); return; }
          j.appels.forEach(function (a) {
            var l = el("div", "t-ligne " + (TEL_TYPES[a.type] ? a.type : ""), liste);
            var nom = el("div", "t-nom", l, String(a.nom || a.numero || "Numéro inconnu"));
            el("small", "", nom, [TEL_TYPES[a.type] || "", notifsHeure(a.at), a.duree_s ? telDuree(a.duree_s * 1000) : ""].filter(Boolean).join(" · "));
            if (a.numero && /\d/.test(a.numero)) {
              var b = el("button", "", el("div", "t-nums", l), "Rappeler"); b.type = "button";
              b.addEventListener("click", function () { appeler(a.numero); });
            }
          });
        });
      }).catch(function () { liste.replaceChildren(); el("div", "t-vide", liste, "Le mur ne joint plus la maison."); });
    }

    var glisser = mouvementSelecteur();
    function montrer(quoi) {
      courant = quoi;
      Object.keys(onglets).forEach(function (k) { onglets[k].classList.toggle("on", k === quoi); });
      glisser(ongl, onglets[quoi], quoi);
      corps.replaceChildren();
      dire("");
      if (quoi === "contacts") contacts(); else if (quoi === "recents") recents(); else composer();
    }

    // ----- le bandeau -----
    function dessinerBandeau() {
      var t = etat;
      var a = t && t.appel;
      var en = a && (a.etat === "sonne" || a.etat === "en_cours");
      bouton.classList.toggle("sonne", !!(a && a.etat === "sonne"));
      if (!en) {
        montrerBandeau(false);
        if (horloge) { clearInterval(horloge); horloge = null; }
        return;
      }
      montrerBandeau(true);
      var sonne = a.etat === "sonne";
      bandeau.classList.toggle("sonne", sonne);
      bandeau.classList.toggle("en-cours", !sonne);
      bQui.textContent = sonne ? "Appel de " + telQui(a) : telQui(a);
      var ig = t.igor || {};
      bSous.textContent = sonne ? (ig.attend ? "Répondez « oui », « non » ou « laisse sonner »" : "Le téléphone sonne") : (ig.muet ? "En haut-parleur sur le téléphone · Igor se tait" : "En haut-parleur sur le téléphone");
      bDecrocher.hidden = !sonne; bRefuser.hidden = !sonne; bRaccrocher.hidden = sonne;
      bDuree.hidden = sonne;
      var tic = function () { bDuree.textContent = typeof a.depuis === "number" ? telDuree(Date.now() - a.depuis) : ""; };
      tic();
      if (!sonne && !horloge) horloge = setInterval(function () { if (etat && etat.appel && etat.appel.etat === "en_cours") { a = etat.appel; tic(); } }, 1000);
      if (sonne && horloge) { clearInterval(horloge); horloge = null; }
    }
    function gesteBandeau(b, chemin) {
      b.disabled = true;
      geste(chemin, {}, function () { lire(true); }).then(function () { b.disabled = false; });
    }
    bDecrocher.addEventListener("click", function () { gesteBandeau(bDecrocher, "/repondre"); });
    bRefuser.addEventListener("click", function () { gesteBandeau(bRefuser, "/raccrocher"); });
    bRaccrocher.addEventListener("click", function () { gesteBandeau(bRaccrocher, "/raccrocher"); });

    // ----- la lecture -----
    function recevoir(j) {
      var t = j && j.telephone;
      if (!t || typeof t !== "object") { oublier(); return; }
      var c = t.capacites || {};
      etat = { joignable: !!t.joignable, capacites: c, appel: t.appel && typeof t.appel === "object" ? t.appel : { etat: "aucun" }, igor: t.igor || {} };
      bouton.hidden = !(c.appels || c.contacts || c.journal);
      joint.textContent = etat.joignable ? "joignable" : "hors ligne";
      joint.classList.toggle("non", !etat.joignable);
      dessinerBandeau();
    }
    function lire(force) {
      if (lectureEnCours || (!force && (!o.actif() || document.hidden))) return;
      lectureEnCours = true;
      o.demander(api("")).then(function (r) {
        if (r.ok) return r.json();
        // Clé retirée, ancien site, mur sans droit : rien du téléphone.
        if (r.status === 403 || r.status === 404) oublier();
        return null;
      }).then(function (j) { if (j && typeof j === "object") recevoir(j); }).catch(function () {}).finally(function () { lectureEnCours = false; });
    }
    function ouvrir() {
      o.avantOuvrir();
      ouvert = true; p.hidden = false;
      bouton.classList.add("ouverte");
      montrer(courant);
      lire(true);
    }
    function fermerPanneau() {
      if (!ouvert) return;
      ouvert = false; p.hidden = true;
      bouton.classList.remove("ouverte");
    }
    function oublier() {
      fermerPanneau();
      bouton.hidden = true; montrerBandeau(false);
      if (horloge) { clearInterval(horloge); horloge = null; }
      etat = null; numero = ""; contactsQ = ""; contactsListe = null;
      corps.replaceChildren();
    }
    bouton.addEventListener("click", function () { if (ouvert) fermerPanneau(); else ouvrir(); });
    fermer.addEventListener("click", fermerPanneau);
    minuterie = setInterval(function () { lire(false); }, TEL_LIRE_MS);
    return {
      bouton: bouton,
      bandeau: bandeau,
      panneau: p,
      lire: function (force) { lire(!!force); },
      fermer: fermerPanneau,
      // Verrou ou alarme : rien du téléphone ne reste à l'écran.
      oublier: oublier,
      arreter: function () { clearInterval(minuterie); oublier(); }
    };
  }
