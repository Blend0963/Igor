  // ----- le téléphone du propriétaire sur la toile (0.90.6, la maison en kit mains-libres) -----
  // Un bouton « Téléphone » dans la barre (icône seule, comme les autres), montré seulement quand le site sert
  // /telephone à ce mur et que le propriétaire du mur a un téléphone qui appelle (clé posée : clé retirée, le site
  // répond 403 et tout disparaît). Sa page entière (croquis 193) : le clavier (0-9 * #, « + » et l'effacement de part et
  // d'autre du numéro), « Appeler », les contacts (la recherche au clavier du mur, et sans recherche ceux que l'on a au
  // téléphone au moins deux fois dans le journal), puis les appels récents. Le combiné vert d'une ligne appelle. Un appel
  // lancé d'ici part en haut-parleur sur le téléphone : le son reste sur le téléphone.
  // Le bandeau d'appel, en haut de la toile : quand le téléphone sonne (qui appelle, Décrocher, Refuser) ou pendant
  // l'appel (qui, la durée, Raccrocher). L'état est relu toutes les 2 s tant que la toile est visible.
  // Tout ce qui vient du site reste du texte (nœuds texte, jamais d'innerHTML).
  var TEL_LIRE_MS = 2000;
  var TEL_TOUCHES = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
  var TEL_TYPES = { entrant: ["Appel reçu", OBJET_VERT], sortant: ["Appel passé"], manque: ["Appel manqué", OBJET_BAISSE], refuse: ["Appel refusé", OBJET_BAISSE] };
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
    ":host([data-appel]) .homelab { padding-top: 172px; } :host([data-appel]) :is(.ecran-b2, .page-mur) { padding-top: 144px; } :host([data-appel]) .ecrans .pan:is(.son, .reveil) { padding-top: 144px; }",
    ".bandeau-appel.sonne { border-color: rgba(var(--t-c-vert), .6); }",
    ".bandeau-appel > svg { flex: none; font-size: 48px; color: var(--t-green); }",
    ".bandeau-appel.sonne > svg { animation: tel-sonne 1s ease-in-out infinite; }",
    "@keyframes tel-sonne { 0%, 100% { transform: rotate(0); } 20% { transform: rotate(-14deg); } 40% { transform: rotate(12deg); } 60% { transform: rotate(-8deg); } }",
    ".bandeau-appel .b-txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }",
    ".bandeau-appel .b-qui { font-size: 34px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".bandeau-appel .b-sous { font-size: 22px; color: var(--t-dim); }",
    ".bandeau-appel .b-duree { font-size: 30px; color: var(--t-green); " + MATIERE.num + " font-weight: 400; }",
    ".bandeau-appel button { flex: none; height: 88px; min-width: 88px; padding: 0 30px; border-radius: 44px; font-size: 26px; font-weight: 600; }",
    ".bandeau-appel .decrocher { background: var(--t-green); border: 1px solid transparent; box-shadow: none; color: var(--t-choisi-fg); }",
    ".bandeau-appel .refuser, .bandeau-appel .raccrocher { " + MATIERE.danger + " }",
    // La page : le numéro et ses touches en relief, « Appeler » en vert plein, puis les cartes et leurs lignes.
    ".panneau-tel .t-joint { font-size: 25px; color: rgb(" + OBJET_VERT + "); } .panneau-tel .t-joint.non { color: var(--t-amber); }",
    ".panneau-tel .ob-haut { min-height: 850px; box-sizing: border-box; padding: 160px 48px 0; }",
    ".panneau-tel .t-ligne-num { display: flex; align-items: center; width: 760px; height: 84px; margin: 0 auto; } .panneau-tel .t-ligne-num button { flex: none; width: 84px; height: 84px; min-width: 0; padding: 0; border: 0; border-radius: 42px; background: transparent; box-shadow: none; display: grid; place-items: center; font: 300 44px var(--t-num); color: #a29c92; } .panneau-tel .t-ligne-num button.vide { visibility: hidden; }",
    ".panneau-tel .t-num { flex: 1; min-width: 0; text-align: center; font-size: 62px; line-height: 84px; white-space: nowrap; overflow: hidden; direction: rtl; color: #ece7de; " + MATIERE.num + " } .panneau-tel .t-num bdi { direction: ltr; unicode-bidi: isolate; } .panneau-tel .t-num.vide { color: #a29c92; }",
    ".panneau-tel .t-clavier { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; width: 760px; margin: 14px auto 0; } .panneau-tel .t-clavier button { height: 112px; padding: 0; border-radius: 56px; font-size: 48px; " + MATIERE.num + " " + MATIERE.bouton + " }",
    ".panneau-tel .t-msg { min-height: 34px; margin-top: 22px; text-align: center; font-size: 25px; line-height: 34px; color: #c9c3b8; } .panneau-tel .t-msg.err { color: var(--t-amber); }",
    ".panneau-tel .appeler { color: #0f1f16; background: linear-gradient(180deg,#9adfb3,#62b483); }",
    ".panneau-tel .t-cherche { display: flex; align-items: center; gap: 18px; height: 84px; margin: 6px 0 10px; padding: 0 8px 0 30px; border-radius: 42px; " + MATIERE.creux + " } .panneau-tel .t-cherche textarea { flex: 1; min-width: 0; box-sizing: border-box; height: 84px; padding: 25px 0; font: 400 26px/34px var(--t-font); color: #ece7de; background: transparent; border: 0; outline: 0; resize: none; } .panneau-tel .t-cherche textarea::placeholder { color: #a29c92; } .panneau-tel .t-cherche:has(textarea:placeholder-shown) .pil { visibility: hidden; } .panneau-tel .t-cherche .pil { height: 68px; }",
    ".panneau-tel .li .t-appeler { flex: none; width: 72px; height: 72px; min-width: 0; padding: 0; margin-right: -14px; border: 0; border-radius: 36px; background: transparent; box-shadow: none; display: grid; place-items: center; font-size: 30px; color: rgb(" + OBJET_VERT + "); }",
    ".panneau-tel .t-vide { padding: 18px 0 14px; color: #a29c92; font-size: 25px; }",
    "@media (prefers-reduced-motion: reduce) { .bandeau-appel, .bandeau-appel.sonne > svg { animation: none; } }"
  ].join("\n");

  function telSvg() { return toileTraitSvg("telephone"); }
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
    var page = toilePageMur(parent, "panneau-tel", "Téléphone", function () { var c = p.querySelector(".t-cherche textarea"), k = parent.querySelector("igor-clavier"); return c && k && k.champ === c && c.closest(".ca"); }), p = page.racine;
    var joint = el("span", "t-joint", page.etat, ""), msg = null;

    var etat = null, ouvert = false, numero = "", tour = 0, lectureEnCours = false, horloge = null, minuterie = null;

    function dire(t, err) { if (!msg) return; msg.textContent = t || ""; msg.className = "t-msg" + (err ? " err" : ""); }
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

    /** Une personne ou un appel ; le combiné vert, au bout, appelle `n` (s'il y a un numéro). */
    function ligneTel(carte, d, n, aide) {
      var l = toileObjetLigne(carte, d); l.el.classList.add("t-ligne");
      if (!n || !/\d/.test(n)) return;
      var b = el("button", "t-appeler", l.el); b.type = "button"; b.setAttribute("aria-label", aide); toileTrait("telephone", b);
      b.addEventListener("click", function () { appeler(n); });
    }

    // ----- le clavier -----
    function composer() {
      var rang = el("div", "t-ligne-num", page.haut);
      function petit(t, aide, f) { var b = el("button", "", rang, t); b.type = "button"; b.setAttribute("aria-label", aide); b.addEventListener("click", f); return b; }
      function ajouter(t) { if (numero.length < 30) { numero += t; maj(); } }
      petit("+", "plus", function () { ajouter("+"); }).classList.add("plus");
      // Un long numéro garde sa fin à l'écran : on y voit ce que l'on tape.
      var aff = el("div", "t-num", rang), chiffres = el("bdi", "", aff);
      aff.setAttribute("aria-live", "polite");
      var ote = petit("", "Effacer le dernier chiffre", function () { numero = numero.slice(0, -1); maj(); }); ote.classList.add("effacer"); toileTrait("retourarriere", ote);
      var grille = el("div", "t-clavier", page.haut);
      TEL_TOUCHES.forEach(function (t) { var b = el("button", "", grille, t === "*" ? "✱" : t); b.type = "button"; b.setAttribute("aria-label", t); b.addEventListener("click", function () { ajouter(t); }); });
      msg = el("div", "t-msg", page.haut, ""); msg.setAttribute("role", "status");
      function maj() { chiffres.textContent = numero || "Un numéro"; aff.classList.toggle("vide", !numero); ote.classList.toggle("vide", !numero); }
      var go = el("button", "go appeler", page.bas, "Appeler"); go.type = "button";
      go.addEventListener("click", function () { if (numero) appeler(numero); else dire("Composez d'abord un numéro."); });
      maj();
    }

    // ----- les contacts : la recherche ; sans recherche, ceux du journal que l'on a souvent au téléphone -----
    var contactsQ = "", contactsListe = null, souvent = [];
    function telSouvent(appels) {
      var par = {}, l = [];
      appels.forEach(function (a) { if (!a.nom || !a.numero) return; var k = String(a.nom); if (!par[k]) l.push(par[k] = { nom: k, numero: String(a.numero), n: 0 }); par[k].n++; });
      return l.filter(function (x) { return x.n > 1; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 3);
    }
    function contacts() {
      var carte = toileObjetCarte(page.bas, "Contacts", "t-contacts"), s = el("div", "t-cherche", carte);
      s.setAttribute("data-clavier-zone", "");
      var champ = el("textarea", "", s);
      champ.setAttribute("inputmode", "none"); champ.setAttribute("rows", "1"); champ.setAttribute("maxlength", "60");
      champ.setAttribute("aria-label", "Chercher un contact");
      champ.placeholder = "Chercher un contact";
      champ.value = contactsQ;
      champ.addEventListener("pointerdown", function () { if (typeof ouvrirClavier === "function") ouvrirClavier(champ); });
      lecturePil(s, "Chercher", chercher, "fort");
      var liste = el("div", "", carte);
      function dessiner() {
        liste.replaceChildren();
        if (contactsListe == null) { souvent.forEach(function (x) { ligneTel(liste, { icone: "invite", c: OBJET_VERT, titre: x.nom, sous: "souvent au téléphone" }, x.numero, "Appeler " + x.nom); }); return; }
        if (!contactsListe.length) { el("div", "t-vide", liste, "Aucun contact trouvé."); return; }
        contactsListe.forEach(function (c) {
          (Array.isArray(c.numeros) ? c.numeros : []).forEach(function (n) {
            ligneTel(liste, { icone: "invite", c: OBJET_VERT, titre: String(c.nom || ""), sous: [n.type, n.numero].filter(Boolean).join(" · ") }, String(n.numero || ""), "Appeler " + (c.nom || "") + (n.type ? ", " + n.type : ""));
          });
        });
      }
      function chercher() {
        var q = String(champ.value || "").trim().slice(0, 60), t = tour;
        contactsQ = q;
        if (!q) { contactsListe = null; dessiner(); return; }
        liste.replaceChildren(); el("div", "t-vide", liste, "Recherche sur le téléphone…");
        function rate(texte) { if (t !== tour) return; liste.replaceChildren(); el("div", "t-vide", liste, texte); }
        o.demander(api("/contacts?q=" + encodeURIComponent(q))).then(function (r) {
          return r.json().catch(function () { return null; }).then(function (j) {
            if (t !== tour || q !== contactsQ) return;
            if (r.ok && j && Array.isArray(j.contacts)) { contactsListe = j.contacts; dessiner(); page.placer(); return; }
            rate(telMessage(r.status, j));
          });
        }).catch(function () { rate("Le mur ne joint plus la maison."); });
      }
      champ.addEventListener("valider", chercher);
      dessiner();
      return dessiner;
    }

    // ----- les appels récents -----
    function recents(fait) {
      var carte = toileObjetCarte(page.bas, "Récents", "t-recents"), liste = el("div", "", carte), t = tour;
      el("div", "t-vide", liste, "Lecture du journal du téléphone…");
      o.demander(api("/journal")).then(function (r) {
        return r.json().catch(function () { return null; }).then(function (j) {
          if (t !== tour) return;
          liste.replaceChildren();
          if (!(r.ok && j && Array.isArray(j.appels))) { el("div", "t-vide", liste, telMessage(r.status, j)); return; }
          if (!j.appels.length) { el("div", "t-vide", liste, "Aucun appel récent."); return; }
          j.appels.forEach(function (a) {
            var k = TEL_TYPES[a.type] || ["Appel"], qui = String(a.nom || a.numero || "Numéro inconnu");
            ligneTel(liste, { icone: "telephone", c: k[1], titre: k[0], sous: qui + (a.duree_s ? " · " + telDuree(a.duree_s * 1000) : ""), valeur: typeof a.at === "number" ? (lectureEcart(a.at) === 0 ? "" : lectureQuand(a.at) + " ") + hhmm(new Date(a.at)) : "" }, a.numero ? String(a.numero) : "", "Rappeler " + qui);
          });
          fait(j.appels);
        });
      }).catch(function () { if (t !== tour) return; liste.replaceChildren(); el("div", "t-vide", liste, "Le mur ne joint plus la maison."); });
    }
    // La page se dessine à l'ouverture, selon ce que le téléphone sait faire ; `tour` écarte une réponse arrivée trop tard.
    function dessinerPage() {
      var c = (etat && etat.capacites) || {}, revoir = null;
      tour++; page.haut.replaceChildren(); page.bas.replaceChildren();
      composer();
      if (c.contacts) revoir = contacts();
      if (c.journal) recents(function (l) { souvent = telSouvent(l); if (revoir && contactsListe == null) revoir(); });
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
      ouvert = true; p.hidden = false; p.scrollTop = 0;
      bouton.classList.add("ouverte");
      dessinerPage();
      lire(true);
    }
    function fermerPanneau() {
      if (!ouvert) return;
      ouvert = false; p.hidden = true; page.placer();
      bouton.classList.remove("ouverte");
    }
    function oublier() {
      fermerPanneau();
      bouton.hidden = true; montrerBandeau(false);
      if (horloge) { clearInterval(horloge); horloge = null; }
      etat = null; numero = ""; contactsQ = ""; contactsListe = null; souvent = [];
      tour++; msg = null; page.haut.replaceChildren(); page.bas.replaceChildren();
    }
    bouton.addEventListener("click", function () { if (ouvert) fermerPanneau(); else ouvrir(); });
    minuterie = setInterval(function () { lire(false); }, TEL_LIRE_MS);
    return {
      bouton: bouton,
      bandeau: bandeau,
      panneau: p,
      lire: function (force) { lire(!!force); },
      ouvrir: ouvrir,
      fermer: fermerPanneau,
      // Verrou ou alarme : rien du téléphone ne reste à l'écran.
      oublier: oublier,
      arreter: function () { clearInterval(minuterie); oublier(); }
    };
  }
