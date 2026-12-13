/*
 * La page des fils du site (/site/fils), croquis 70. Tout passe par
 * /site/api/fils (derrière le portier) : la page n'a aucun jeton. Le rendu des
 * réponses est fait de nœuds DOM et de textContent, jamais d'innerHTML venu
 * d'une réponse : une réponse ne peut pas injecter de balises.
 */
(function () {
  "use strict";
  var API = "/site/api/fils";
  var $ = function (id) { return document.getElementById(id); };
  var narrow = window.matchMedia("(max-width: 760px)");
  var S = {
    fils: [], projets: [], proprio: false, parler: true, voix: false, modeles: [],
    filtre: "tous", q: "", courant: null, fil: null,
    envoi: null, // { id, controller, texte, debut, etapes, el }
    jointes: [], suivi: null, erreurReseau: false
  };

  // ----- petits outils -----
  function el(tag, cls, parent, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  var ICONES = {
    copier: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
    voix: '<path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
    regen: '<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5"/>',
    haut: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor"/>',
    envoi: '<path d="M12 19V5m-6 6 6-6 6 6"/>',
    cadenas: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    partage: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M16 4a3 3 0 0 1 0 6M21 20a6 6 0 0 0-4-5.6"/>',
    dossier: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4"/>',
    crayon: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    epingle: '<path d="M12 17v5M9 3h6l-1 6 4 4H6l4-4z"/>',
    export: '<path d="M12 3v12m-5-5 5 5 5-5M5 21h14"/>',
    poubelle: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    plus: '<path d="M12 5v14M5 12h14"/>'
  };
  function icone(nom, parent) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("class", "i");
    s.setAttribute("viewBox", "0 0 24 24");
    s.innerHTML = ICONES[nom] || ""; // nos propres dessins, jamais une donnée
    if (parent) parent.appendChild(s);
    return s;
  }
  function oeil(vif) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 256 256");
    s.setAttribute("class", "eye" + (vif ? " oeil-vif" : ""));
    var c = vif ? "#e2a94a" : "#e0372f";
    s.innerHTML = '<circle cx="128" cy="128" r="105" fill="none" stroke="' + c + '" stroke-width="36"/><circle cx="128" cy="128" r="46" fill="' + c + '"/>';
    return s;
  }
  function req(method, path, body) {
    var o = { method: method, credentials: "same-origin", headers: {} };
    if (method !== "GET") o.headers["X-Igor-Site"] = "1";
    if (body !== undefined) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); }
    return fetch(API + path, o).then(function (r) {
      if (r.status === 204) return null;
      return r.json().catch(function () { return {}; }).then(function (b) {
        if (!r.ok) { var e = new Error(b && b.error ? b.error : "La demande a échoué."); e.status = r.status; throw e; }
        return b;
      });
    }, function (e) { reseau(true); throw e; });
  }
  function aide(text, err) { var a = $("aide"); a.textContent = text || ""; a.className = err ? "err" : ""; }
  function heure(ms) { return new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); }
  function quand(ms) {
    var d = new Date(ms), now = new Date();
    var jours = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
    var min = Math.round((now - d) / 60000);
    if (min < 1) return "à l'instant";
    if (min < 60) return "il y a " + min + " min";
    if (jours === 0) return heure(ms);
    if (jours === 1) return "hier";
    if (jours < 7) return d.toLocaleDateString("fr-FR", { weekday: "long" });
    return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  }
  function reseau(enPanne) {
    if (S.erreurReseau === enPanne) return;
    S.erreurReseau = enPanne;
    $("bandeau").hidden = !enPanne;
  }

  // ----- la liste -----
  function chargerListe() {
    var q = S.q.length >= 2 ? "?q=" + encodeURIComponent(S.q) + "&n=200" : "?n=200";
    return req("GET", "" + q).then(function (r) {
      reseau(false);
      S.fils = r.fils || [];
      dessinerListe();
      planifierSuivi();
    });
  }
  function filtres() {
    var box = $("filtres");
    box.textContent = "";
    function chip(id, label, ico) {
      var b = el("button", "chip" + (S.filtre === id ? " on" : ""), box);
      b.type = "button";
      if (ico) icone(ico, b);
      el("span", null, b, label);
      b.onclick = function () { S.filtre = S.filtre === id && id !== "tous" ? "tous" : id; filtres(); dessinerListe(); };
      return b;
    }
    chip("tous", "Tous");
    S.projets.forEach(function (p) { chip("p:" + p.id, p.nom, "dossier"); });
    if (S.proprio) chip("code", "Igor Code", "code");
    if (S.parler) {
      var plus = el("button", "chip", box);
      plus.type = "button"; plus.title = "Nouveau projet";
      icone("plus", plus); el("span", null, plus, "Projet");
      plus.onclick = function () { fenetreProjet(null); };
    }
    if (S.filtre.indexOf("p:") === 0) {
      var p = projet(S.filtre.slice(2));
      if (p) {
        var m = el("button", "chip", box);
        m.type = "button"; icone("crayon", m); el("span", null, m, "Modifier « " + p.nom + " »");
        m.onclick = function () { fenetreProjet(p); };
      }
    }
  }
  function projet(id) { for (var i = 0; i < S.projets.length; i++) if (S.projets[i].id === id) return S.projets[i]; return null; }
  function dessinerListe() {
    var box = $("liste");
    box.textContent = "";
    var liste = S.fils.filter(function (f) {
      if (S.filtre === "code") return f.mode === "code";
      if (S.filtre.indexOf("p:") === 0) return f.projet && f.projet.id === S.filtre.slice(2);
      return true;
    });
    // Un nouveau fil pas encore écrit est en tête.
    var groupes = [["Épinglés", []], ["Aujourd'hui", []], ["Cette semaine", []], ["Plus anciens", []]];
    var debut = new Date(); debut.setHours(0, 0, 0, 0);
    liste.forEach(function (f) {
      if (f.epingle) groupes[0][1].push(f);
      else if (f.maj >= debut.getTime()) groupes[1][1].push(f);
      else if (f.maj >= debut.getTime() - 6 * 864e5) groupes[2][1].push(f);
      else groupes[3][1].push(f);
    });
    groupes.forEach(function (g) {
      if (!g[1].length) return;
      el("div", "groupe", box, S.q.length >= 2 && g === groupes[0] ? "Épinglés" : g[0]);
      g[1].forEach(function (f) { ligne(box, f); });
    });
    if (!liste.length) el("div", "groupe", box, S.q.length >= 2 ? "Rien trouvé" : S.fils.length ? "Aucun fil ici" : "");
    $("vide").hidden = !!(S.fils.length || S.courant || S.q);
  }
  function ligne(box, f) {
    var b = el("button", "ligne" + (f.id === S.courant ? " ouvert" : ""), box);
    b.type = "button";
    b.setAttribute("role", "listitem");
    var t = el("div", "t", b);
    if (f.enCours) { var pts = el("span", "points", t); el("i", null, pts); el("i", null, pts); el("i", null, pts); }
    if (f.mode === "code") icone("code", t);
    el("span", null, t, f.titre);
    if (f.epingle) { var pin = el("span", "pin"); icone("epingle", pin); b.appendChild(pin); }
    var m = el("div", "m" + (f.enCours ? " ecrit" : ""), b);
    if (f.enCours) m.textContent = "Igor écrit…";
    else if (S.q.length >= 2 && f.extrait) m.textContent = f.extrait;
    else {
      m.appendChild(document.createTextNode(quand(f.maj) + (f.messages ? " · " + f.messages + " message" + (f.messages > 1 ? "s" : "") : " · pas encore commencé")));
      if (f.memoire === "seule") { m.appendChild(document.createTextNode(" · ")); el("span", "seule", m, "fil seul"); }
      if (f.projet) m.appendChild(document.createTextNode(" · " + f.projet.nom));
    }
    b.onclick = function () { ouvrir(f.id); };
    b.ondblclick = function () { if (f.id === S.courant) renommerSurPlace(b, f); };
  }
  function renommerSurPlace(b, f) {
    b.textContent = "";
    var i = el("input", null, b);
    i.value = f.titre; i.maxLength = 120;
    el("div", "m", b, "Entrée : garder · Échap : annuler · vide : Igor choisit");
    i.focus(); i.select();
    var fini = false;
    function finir(garder) {
      if (fini) return; fini = true;
      var v = i.value.replace(/\s+/g, " ").trim();
      // Un nom effacé : Igor le choisit (sur ce qui a déjà été dit, ou au premier message).
      if (garder && !v) renommer(f.id, null);
      else if (garder && v !== f.titre) renommer(f.id, v); else dessinerListe();
    }
    i.onkeydown = function (e) { if (e.key === "Enter") finir(true); if (e.key === "Escape") finir(false); };
    // Quitter le champ garde un nom tapé ; un champ vidé n'est rendu à Igor que par Entrée.
    i.onblur = function () { finir(!!i.value.trim()); };
    i.onclick = function (e) { e.stopPropagation(); };
  }
  function renommer(id, titre) {
    return req("PATCH", "/" + id, { titre: titre }).then(function (r) {
      var nom = titre || (r && r.titre) || "Nouveau fil";
      if (S.fil && S.fil.id === id) { S.fil.titre = nom; dessinerTete(); }
      return chargerListe();
    }).catch(function (e) { aide(e.message, true); dessinerListe(); });
  }

  // ----- un fil -----
  function ouvrir(id) {
    S.courant = id;
    document.body.className = "vue-fil";
    dessinerListe();
    aide("");
    return req("GET", "/" + id).then(function (fil) {
      if (S.courant !== id) return;
      S.fil = fil;
      dessinerFil();
      if (fil.enCours && !(S.envoi && S.envoi.id === id)) suivre(id);
    }).catch(function (e) {
      if (e.status === 404) { S.courant = null; S.fil = null; dessinerFil(); chargerListe(); aide("Ce fil n'existe plus.", true); }
    });
  }
  function dessinerTete() {
    var f = S.fil;
    $("tete").hidden = !f;
    if (!f) return;
    var t = $("titre");
    t.textContent = "";
    t.className = f.messages.length || f.titre !== "Nouveau fil" ? "" : "vide";
    if (f.mode === "code") icone("code", t);
    el("span", null, t, f.titre);
    if (S.parler) { var c = icone("crayon", t); c.style.color = "var(--mute)"; c.style.width = "14px"; }
    var b = $("badges");
    b.textContent = "";
    var m = el("span", "badge" + (f.memoire === "seule" ? " seule" : ""), b);
    icone(f.memoire === "seule" ? "cadenas" : "partage", m);
    m.appendChild(document.createTextNode(f.memoire === "seule" ? "Mémoire du fil seul" : "Mémoire partagée"));
    m.title = f.memoire === "seule" ? "Ce fil ne voit rien de votre mémoire, et rien de ce qu'il apprend n'en sort." : "Igor se sert de ce qu'il sait de vous, et retient ce que vous lui apprenez ici.";
    if (f.projet) { var p = el("span", "badge", b); icone("dossier", p); p.appendChild(document.createTextNode(f.projet.nom)); }
    $("b-epingle").title = f.epingle ? "Ne plus épingler" : "Épingler";
    $("b-epingle").style.color = f.epingle ? "var(--fg)" : "";
  }
  function dessinerFil() {
    var f = S.fil;
    dessinerTete();
    $("saisie").hidden = !f || !S.parler;
    var box = $("messages");
    box.textContent = "";
    $("accueil").hidden = true;
    if (!f) { $("vide").hidden = !!S.fils.length; return; }
    $("vide").hidden = true;
    if (!f.messages.length && !(S.envoi && S.envoi.id === f.id)) accueil();
    f.messages.forEach(function (m, i) { message(box, m, i === f.messages.length - 1, f.messages[i + 1]); });
    if (S.envoi && S.envoi.id === f.id) box.appendChild(S.envoi.el);
    else if (f.messages.length && f.messages[f.messages.length - 1].role === "user" && !f.enCours && S.parler) {
      // Une question restée sans réponse (une panne, une page fermée trop tôt) : on peut la renvoyer.
      var p = el("div", "perdu", box.lastChild);
      p.appendChild(document.createTextNode("Pas de réponse · "));
      var rb = el("button", null, p, "Renvoyer"); rb.type = "button";
      rb.onclick = regenerer;
    }
    choixModele();
    enBas();
  }
  function accueil() {
    var a = $("accueil");
    a.hidden = false;
    a.textContent = "";
    a.appendChild(oeil(false)).style.cssText = "width:44px;height:44px";
    el("h2", null, a, "Que puis-je faire pour vous ?");
    var p = el("p", null, a);
    if (S.fil.memoire === "seule") {
      p.appendChild(document.createTextNode("Ce fil a "));
      el("b", null, p, "sa propre mémoire").style.color = "var(--amber)";
      p.appendChild(document.createTextNode(" : il ne sait rien de vous, et ce que vous direz ici y reste."));
    } else p.textContent = "Igor se sert de ce qu'il sait de vous, et retient ce que vous lui apprenez ici.";
    var idees = el("div", "idees", a);
    ["Résume ce document", "Compare deux devis", "Quelle a été la consommation cette semaine ?", "Rédige un courriel"].forEach(function (t) {
      var b = el("button", null, idees, t); b.type = "button";
      b.onclick = function () { $("texte").value = t + " "; $("texte").focus(); taille(); };
    });
    el("div", "depot", a, "Déposez ici une image (JPEG, PNG ou WebP), ou joignez-la avec le trombone.");
  }

  function message(box, m, dernier, suivant) {
    var d = el("div", "msg " + m.role, box);
    if (m.role === "user") {
      if (m.pieces && m.pieces.length) {
        var pc = el("div", "pieces", d);
        m.pieces.forEach(function (p) { el("span", "badge", pc, "🖼 " + p.nom); });
      }
      var bulle = el("div", "bulle", d);
      bulle.textContent = sansDocuments(m.texte);
      return d;
    }
    var q = el("div", "qui", d);
    q.appendChild(oeil(false));
    el("span", null, q, "Igor · " + heure(m.a));
    if (m.etapes && m.etapes.length) {
      var det = el("details", "etapes-fin", d);
      el("summary", null, det, "▸ " + m.etapes.length + " étape" + (m.etapes.length > 1 ? "s" : ""));
      var ul = el("ul", null, det);
      m.etapes.forEach(function (e) { el("li", null, ul, e.resume); });
    }
    if (m.actions && m.actions.length) {
      var ac = el("div", "actions", d);
      m.actions.forEach(function (a) { el("span", "badge", ac, a.label); });
    }
    var corps = el("div", "corps", d);
    // Un sondage ne répond que dans la dernière réponse, quand personne n'a encore écrit et qu'Igor ne travaille pas.
    var actif = !!(dernier && S.parler && S.fil && !S.fil.enCours && !S.envoi);
    rendre(corps, m.texte, { actif: actif, suivant: suivant && suivant.role === "user" ? suivant.texte : null });
    if (m.composition && typeof m.composition === "object" && ((m.composition.pieces || []).length || (m.composition.suite || []).length)) composer(d, m.composition, actif);
    outilsReponse(d, m, dernier);
    if (m.texte.length > 2500) {
      var h = el("div", "haut"); d.insertBefore(h, corps);
      var hb = el("button", null, h); hb.type = "button"; icone("haut", hb); hb.appendChild(document.createTextNode("Haut de la réponse"));
      hb.onclick = function () { d.scrollIntoView({ behavior: "smooth", block: "start" }); };
    }
    return d;
  }
  // ----- les pièces d'Igor (contrat v1, docs/pieces-igor.md) -----
  // Une réponse peut porter une composition (météo, question, appareils…). Les pièces sont dessinées par
  // <igor-composition>, du paquet de cartes d'Igor, chargé seulement quand une réponse en a ; sans lui,
  // une ligne de texte les nomme. Les boutons ✦ et les questions ne répondent que dans la dernière réponse.
  var PIECES_TYPES = "meteo,question,formulaire,texte,graphique-valeurs,commandes,appareils,recette,musique,bibliotheque,enceintes,morceau,agenda,taches,courses,page,suivi";
  var cartes = null;
  function chargerCartes() {
    if (window.IgorPieces) return Promise.resolve(true);
    if (!cartes) cartes = new Promise(function (ok) {
      var s = document.createElement("script");
      s.src = "/site/nives_static/igor-wall.js";
      s.onload = function () { ok(!!window.IgorPieces); };
      s.onerror = function () { cartes = null; ok(false); };
      document.head.appendChild(s);
    });
    return cartes;
  }
  function composer(d, c, actif) {
    var box = el("div", "composition", d);
    var pieces = Array.isArray(c.pieces) ? c.pieces : [];
    chargerCartes().then(function (ok) {
      if (!ok || !customElements.get("igor-composition")) {
        if (pieces.length) el("div", "composition-repli", box, "Pièces : " + pieces.map(function (p) { return propre((p && (p.titre || p.type)) || "pièce", 40); }).join(", ") + " (non affichées ici)");
        return;
      }
      var e = document.createElement("igor-composition");
      box.appendChild(e);
      e.setComposition(c, {
        agir: "/site/api/pieces/agir",
        meteo: function (lieu) { return "/site/api/pieces/meteo?lieu=" + encodeURIComponent(lieu); },
        // B2 : la porte de la musique du site (droit du son) ; une page ou un lien s'ouvrent dans un onglet.
        musique: "/site/api/musique/lecteur",
        lien: function (u) { if (/^https:\/\//.test(String(u))) window.open(String(u), "_blank", "noopener"); return Promise.resolve("Ouvert dans un onglet."); },
        lirePage: function (u) { if (/^https:\/\//.test(String(u))) window.open(String(u), "_blank", "noopener"); },
        envoyer: actif && S.parler ? function (t) { if (!S.envoi) envoyer(t, []); } : null
      });
    });
  }
  function outilsReponse(d, m, dernier) {
    var o = el("div", "outils", d);
    var c = el("button", "ico", o); c.type = "button"; c.title = "Copier"; icone("copier", c);
    c.onclick = function () { copier(m.texte); aide("Réponse copiée."); };
    if (S.voix) {
      var v = el("button", "ico", o); v.type = "button"; v.title = "Lire à voix haute"; icone("voix", v);
      v.onclick = function () { lire(m.texte, v); };
    }
    if (dernier && S.parler) {
      var r = el("button", "ico", o); r.type = "button"; r.title = "Régénérer"; icone("regen", r);
      r.onclick = regenerer;
    }
  }
  function copier(t) { if (navigator.clipboard) navigator.clipboard.writeText(t).catch(function () {}); }

  // La dernière question part de nouveau : on efface d'elle à la fin, puis on la renvoie.
  function regenerer() {
    var f = S.fil; if (!f || S.envoi) return;
    var q = null;
    for (var i = f.messages.length - 1; i >= 0; i--) if (f.messages[i].role === "user") { q = f.messages[i]; break; }
    if (!q) return;
    req("POST", "/" + f.id + "/tronquer", { messageId: q.id }).then(function () {
      f.messages = f.messages.slice(0, f.messages.indexOf(q));
      envoyer(sansDocuments(q.texte), []);
    }).catch(function (e) { aide(e.message, true); });
  }

  // ----- le rendu (Markdown, tableaux, graphiques), en nœuds DOM -----
  var FENCE = /```([^\n`]*)\n?([\s\S]*?)(?:```|$)/g;
  function sansDocuments(t) { return String(t || "").replace(/<document name="([^"]*)">[\s\S]*?(<\/document>|$)/g, "📄 $1"); }
  function rendre(box, texte, ctx) {
    box.textContent = "";
    texte = sansDocuments(texte);
    ctx = ctx || {};
    var sondages = [];
    var last = 0, m;
    FENCE.lastIndex = 0;
    while ((m = FENCE.exec(texte)) !== null) {
      if (m[0] === "") { FENCE.lastIndex++; continue; }
      markdown(box, texte.slice(last, m.index));
      var lang = m[1].trim().toLowerCase(), corps = m[2].replace(/\n$/, "");
      var spec = lang === "sondage" && sondages.length < SONDAGES_MAX ? lireSondage(corps) : null;
      if (lang === "chart") box.appendChild(graphiqueOuCode(corps));
      else if (spec) sondages.push({ spec: spec, el: box.appendChild(el("div", "sondage")), choisis: [] });
      else box.appendChild(blocCode(lang, corps));
      last = m.index + m[0].length;
    }
    markdown(box, texte.slice(last));
    if (sondages.length) dessinerSondages(sondages, ctx);
  }

  // ----- les sondages (croquis 77) -----
  var SONDAGES_MAX = 4;
  // Rien d'invisible ne doit partir dans la réponse de la personne : contrôles, formats (bidi, largeur nulle,
  // « Tag »), usage privé, non attribués, sélecteurs de variante, séparateurs de ligne.
  var INVISIBLES = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u{FE00}-\u{FE0F}\u{E0100}-\u{E01EF}\u2028\u2029]+/gu;
  function propre(t, n) { return Array.from(String(t).replace(INVISIBLES, " ").replace(/\s+/g, " ").trim()).slice(0, n).join("").trim(); }
  function lireSondage(corps) {
    var s; try { s = JSON.parse(corps); } catch (e) { return null; }
    if (!s || typeof s !== "object" || typeof s.question !== "string") return null;
    var q = propre(s.question, 200), vus = {}, choix = [];
    (Array.isArray(s.choix) ? s.choix : []).forEach(function (c) {
      if (typeof c !== "string" || choix.length >= 8) return;
      c = propre(c, 80); var k = c.toLowerCase();
      if (c && !vus[k]) { vus[k] = 1; choix.push(c); }
    });
    if (!q || choix.length < 2) return null;
    return { question: q, choix: choix, multiple: s.multiple === true, autre: s.autre === true };
  }
  // Les choix nommés par la réponse de la personne (« question : a, b »), ou null sans ligne pour ce sondage.
  function choixLus(spec, texte) {
    if (!texte) return null;
    var q = spec.question.toLowerCase(), lignes = String(texte).split("\n");
    for (var i = 0; i < lignes.length; i++) {
      var l = lignes[i].trim(), b = l.toLowerCase();
      if (b.indexOf(q) !== 0 || !/^\s*:/.test(l.slice(q.length))) continue;
      var reste = l.slice(q.length).replace(/^\s*:\s*/, "").trim().toLowerCase();
      var morceaux = reste.split(",").map(function (x) { return x.trim(); });
      return spec.choix.filter(function (c) { c = c.toLowerCase(); return c === reste || morceaux.indexOf(c) !== -1; });
    }
    return null;
  }
  function dessinerSondages(sondages, ctx) {
    var direct = sondages.length === 1 && !sondages[0].spec.multiple, envoi = null, fini = false;
    function repondre() {
      if (fini) return; fini = true;
      sondages.forEach(function (s) { s.el.classList.add("fige"); });
      if (envoi) envoi.disabled = true;
      envoyer(sondages.map(function (s) { return s.spec.question + " : " + s.choisis.join(", "); }).join("\n"), []);
    }
    function pret() { if (envoi) envoi.disabled = !sondages.every(function (s) { return s.choisis.length; }); }
    sondages.forEach(function (s) {
      var sp = s.spec, w = s.el, lus = ctx.actif ? null : choixLus(sp, ctx.suivant);
      el("div", "q", w, sp.question);
      if (ctx.actif) el("div", "m", w, sp.multiple ? "Plusieurs choix possibles" : "Un seul choix");
      sp.choix.forEach(function (c) {
        var b = el("button", "ch" + (sp.multiple ? " multi" : ""), w); b.type = "button";
        el("span", "rd", b); el("span", "t", b, c);
        if (!ctx.actif) {
          b.disabled = true;
          if (lus && lus.indexOf(c) !== -1) { b.classList.add("on"); el("span", "vc", b, "votre choix"); }
          else b.classList.add("off");
          return;
        }
        b.setAttribute("aria-pressed", "false");
        b.onclick = function () {
          if (fini) return;
          var i = s.choisis.indexOf(c);
          if (sp.multiple) { if (i === -1) s.choisis.push(c); else s.choisis.splice(i, 1); }
          else s.choisis = [c];
          Array.prototype.forEach.call(w.querySelectorAll(".ch"), function (x) {
            var on = s.choisis.indexOf(x.querySelector(".t").textContent) !== -1;
            x.classList.toggle("on", on); x.setAttribute("aria-pressed", on ? "true" : "false");
          });
          if (direct) repondre(); else pret();
        };
      });
      if (ctx.actif && sp.autre) {
        var a = el("button", "ch autre", w); a.type = "button";
        el("span", "rd", a); el("span", "t", a, "Autre… (écrire)");
        a.onclick = function () { var t = $("texte"); t.value = sp.question + " : "; t.focus(); t.setSelectionRange(t.value.length, t.value.length); taille(); };
      }
    });
    if (ctx.actif && !direct) {
      var bas = el("div", "envoi-sondage");
      envoi = el("button", null, bas, "Envoyer"); envoi.type = "button"; envoi.onclick = repondre;
      var der = sondages[sondages.length - 1].el; der.parentNode.insertBefore(bas, der.nextSibling);
      pret();
    }
  }
  function blocCode(lang, corps) {
    var w = el("div", "code"), h = el("div", "h", w);
    el("span", null, h, lang || "code");
    var b = el("button", null, h, "Copier"); b.type = "button";
    b.onclick = function () { copier(corps); b.textContent = "Copié"; setTimeout(function () { b.textContent = "Copier"; }, 1500); };
    el("pre", null, w, corps);
    return w;
  }
  var REGLE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  var ITEM = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
  function cellules(l) { var t = l.trim(); if (t[0] === "|") t = t.slice(1); if (t[t.length - 1] === "|") t = t.slice(0, -1); return t.split("|").map(function (c) { return c.trim(); }); }
  function markdown(box, texte) {
    if (!texte || !texte.trim()) return;
    var lignes = texte.replace(/\r/g, "").split("\n"), para = [], i = 0;
    function vider() { if (!para.length) return; var p = el("p", null, box); para.forEach(function (l, k) { if (k) el("br", null, p); enLigne(p, l); }); para = []; }
    while (i < lignes.length) {
      var l = lignes[i], h = /^(#{1,6})\s+(.*)$/.exec(l);
      if (!l.trim()) { vider(); i++; continue; }
      if (h) { vider(); enLigne(el("h" + Math.min(5, h[1].length + 2), null, box), h[2]); i++; continue; }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { vider(); el("hr", null, box); i++; continue; }
      if (l.indexOf("|") !== -1 && i + 1 < lignes.length && REGLE.test(lignes[i + 1])) {
        vider();
        var w = el("div", "tableau", box), tb = el("table", null, w), tr = el("tr", null, el("thead", null, tb));
        cellules(l).forEach(function (c) { enLigne(el("th", null, tr), c); });
        var body = el("tbody", null, tb);
        i += 2;
        while (i < lignes.length && lignes[i].indexOf("|") !== -1 && lignes[i].trim()) {
          var r = el("tr", null, body);
          cellules(lignes[i]).forEach(function (c) { var td = el("td", null, r); enLigne(td, c); if (/^[+-]\d/.test(c)) td.style.color = c[0] === "+" ? "var(--red)" : "var(--green)"; });
          i++;
        }
        continue;
      }
      if (/^\s*>/.test(l)) { vider(); var qb = []; while (i < lignes.length && /^\s*>/.test(lignes[i])) { qb.push(lignes[i].replace(/^\s*>\s?/, "")); i++; } markdown(el("blockquote", null, box), qb.join("\n")); continue; }
      if (ITEM.test(l)) {
        vider();
        var ordonnee = /\d/.test(ITEM.exec(l)[2]), liste = el(ordonnee ? "ol" : "ul", null, box), dernier = null;
        while (i < lignes.length) {
          var it = ITEM.exec(lignes[i]);
          if (it) { dernier = el("li", null, liste); enLigne(dernier, it[3]); i++; continue; }
          if (dernier && /^\s{2,}\S/.test(lignes[i])) { el("br", null, dernier); enLigne(dernier, lignes[i].trim()); i++; continue; }
          break;
        }
        continue;
      }
      para.push(l); i++;
    }
    vider();
  }
  var MEDIA = /^api\/media\/([0-9a-f-]{36})$/;
  function lien(url) {
    if (/^https:\/\//.test(url)) return url;
    var m = MEDIA.exec(url);
    return m && S.fil ? API + "/" + S.fil.id + "/media/" + m[1] : null;
  }
  var INLINE = /(`[^`]+`)|(!\[([^\]]*)\]\(([^)\s]+)\))|(\[([^\]]+)\]\(([^)\s]+)\))|(\*\*([^*]+)\*\*)|(\*([^*\s][^*]*)\*)/g;
  function enLigne(parent, texte) {
    var last = 0, m;
    INLINE.lastIndex = 0;
    while ((m = INLINE.exec(texte)) !== null) {
      if (m.index > last) parent.appendChild(document.createTextNode(texte.slice(last, m.index)));
      if (m[1]) el("code", null, parent, m[1].slice(1, -1));
      else if (m[2]) {
        var src = lien(m[4]);
        if (src) { var img = el("img", null, parent); img.src = src; img.alt = m[3]; img.loading = "lazy"; }
        else parent.appendChild(document.createTextNode(m[3]));
      } else if (m[5]) {
        var href = lien(m[7]);
        if (href) {
          var a = el("a", null, parent, m[6]); a.href = href; a.rel = "noopener noreferrer"; a.target = "_blank";
          if (/^📎/.test(m[6])) a.download = m[6].replace(/^📎\s*/, "");
        } else parent.appendChild(document.createTextNode(m[6]));
      } else if (m[8]) el("strong", null, parent, m[9]);
      else if (m[10]) el("em", null, parent, m[11]);
      last = m.index + m[0].length;
    }
    if (last < texte.length) parent.appendChild(document.createTextNode(texte.slice(last)));
  }
  var COULEURS = ["#8a8278", "#e2a94a", "#7fb58f", "#c9c2b6", "#e0372f", "#6b8fb5"];
  function nombre(v) { return v === null || v === undefined || !isFinite(v) ? "—" : (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 100) / 100).toLocaleString("fr-FR"); }
  function graphiqueOuCode(corps) {
    var spec;
    try { spec = JSON.parse(corps); } catch (e) { return blocCode("chart", corps); }
    if (!spec || !Array.isArray(spec.labels) || !Array.isArray(spec.series) || !spec.series.length) return blocCode("chart", corps);
    var type = ["line", "bar", "pie", "area", "stacked"].indexOf(spec.type) !== -1 ? spec.type : "bar";
    var labels = spec.labels.slice(0, 200).map(function (l) { return propre(l, 40); });
    // Une valeur par étiquette : un data plus court se complète par null, plus long se coupe.
    var series = spec.series.slice(0, type === "pie" ? 1 : 6).map(function (x) {
      x = x || {}; var d = Array.isArray(x.data) ? x.data : [];
      return { name: propre(x.name == null ? "" : x.name, 40), data: labels.map(function (_, i) { var v = d[i]; return typeof v === "number" && isFinite(v) && Math.abs(v) <= 1e15 ? v : null; }) };
    });
    var unite = spec.unit ? " " + propre(spec.unit, 12) : "";
    function bulle(l, s, v) { return l + (s ? " · " + s : "") + " : " + nombre(v) + unite; }
    var w = el("figure", "graph"); w.style.margin = "0 0 12px";
    var h = el("div", "h", w);
    el("span", null, h, (spec.title ? propre(spec.title, 80) : "Graphique") + (spec.unit ? " (" + propre(spec.unit, 12) + ")" : ""));
    var ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
    function n(tag, at, txt, parent) { var x = document.createElementNS(ns, tag); for (var k in at) x.setAttribute(k, at[k]); if (txt != null) x.textContent = txt; (parent || svg).appendChild(x); return x; }
    function titre(x, t) { n("title", {}, t, x); }

    if (type === "pie") {
      var parts = [], total = 0;
      series[0].data.forEach(function (v, i) { if (v !== null && v > 0) { parts.push({ l: labels[i], v: v, k: parts.length }); total += v; } });
      if (!parts.length) return blocCode("chart", corps);
      var ligne = el("div", "camembert", w);
      svg.setAttribute("viewBox", "0 0 120 120"); svg.setAttribute("width", "120"); svg.setAttribute("height", "120"); ligne.appendChild(svg);
      var leg = el("div", "leg-cam", ligne), a = -Math.PI / 2;
      parts.forEach(function (p) {
        var c = COULEURS[p.k % 6], part = p.v / total, b = a + part * 2 * Math.PI, f;
        if (parts.length === 1) f = n("circle", { cx: 60, cy: 60, r: 55, fill: c });
        else {
          var x1 = 60 + 55 * Math.cos(a), y1 = 60 + 55 * Math.sin(a), x2 = 60 + 55 * Math.cos(b), y2 = 60 + 55 * Math.sin(b);
          f = n("path", { d: "M60 60L" + x1.toFixed(2) + " " + y1.toFixed(2) + "A55 55 0 " + (part > 0.5 ? 1 : 0) + " 1 " + x2.toFixed(2) + " " + y2.toFixed(2) + "Z", fill: c, stroke: "var(--card)", "stroke-width": 2 });
        }
        titre(f, bulle(p.l, series[0].name, p.v));
        a = b;
        var r = el("div", null, leg), i = el("i", null, r); i.style.background = c;
        r.appendChild(document.createTextNode(p.l + " ")); el("span", null, r, Math.round(part * 100) + " %");
      });
      n("circle", { cx: 60, cy: 60, r: 27, fill: "var(--card)" });
      return w;
    }

    var leg2 = el("span", "leg", h);
    series.forEach(function (x, k) { var i = el("i", null, leg2); i.style.background = COULEURS[k % 6]; leg2.appendChild(document.createTextNode(x.name)); });
    var W = narrow.matches ? 360 : 640, H = narrow.matches ? 200 : 220, L = 34, B = 22;
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); w.appendChild(svg);
    var vals = [];
    if (type === "stacked") labels.forEach(function (_, i) { var t = 0, ok = false; series.forEach(function (x) { var v = x.data[i]; if (v !== null && v > 0) { t += v; ok = true; } }); if (ok) vals.push(t); });
    else series.forEach(function (x) { x.data.forEach(function (v) { if (v !== null) vals.push(v); }); });
    if (!vals.length) return blocCode("chart", corps);
    var max = Math.max.apply(null, vals.concat([0])), min = Math.min.apply(null, vals.concat([0]));
    if (!isFinite(max - min) || max === min) { min = 0; max = 1; }
    var y = function (v) { return H - B - ((v - min) / (max - min)) * (H - B - 10); };
    for (var t = 0; t <= 2; t++) { var v = min + ((max - min) * t) / 2, yy = y(v); n("line", { x1: L, x2: W, y1: yy, y2: yy, stroke: "#2c2a27" }); n("text", { x: L - 6, y: yy + 4, "text-anchor": "end" }, nombre(v)); }
    var pas = (W - L) / Math.max(1, labels.length), every = Math.ceil(labels.length / 12);
    labels.forEach(function (l, i) { if (i % every === 0) n("text", { x: L + pas * (i + 0.5), y: H - 6, "text-anchor": "middle" }, l.length > 12 ? l.slice(0, 11) + "…" : l); });
    if (type === "line" || type === "area") {
      series.forEach(function (x, k) {
        var c = COULEURS[k % 6], troncons = [], cur = [];
        x.data.forEach(function (v, i) { if (v === null) { if (cur.length) troncons.push(cur); cur = []; } else cur.push([L + pas * (i + 0.5), y(v), i, v]); });
        if (cur.length) troncons.push(cur);
        troncons.forEach(function (tr) {
          var d = tr.map(function (p, j) { return (j ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join("");
          if (type === "area") n("path", { d: d + "L" + tr[tr.length - 1][0].toFixed(1) + " " + y(0).toFixed(1) + "L" + tr[0][0].toFixed(1) + " " + y(0).toFixed(1) + "Z", fill: c, "fill-opacity": 0.25 });
          n("path", { d: d, fill: "none", stroke: c, "stroke-width": 2 });
          if (labels.length <= 60) tr.forEach(function (p) { titre(n("circle", { cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: 3, fill: c }), bulle(labels[p[2]], x.name, p[3])); });
        });
      });
    } else if (type === "stacked") {
      var bw = Math.max(1, pas * 0.6);
      labels.forEach(function (l, i) {
        var base = 0;
        series.forEach(function (x, k) {
          var v = x.data[i]; if (v === null || v <= 0) return;
          var y0 = y(base), y1 = y(base + v);
          titre(n("rect", { x: (L + pas * i + pas * 0.2).toFixed(1), y: y1.toFixed(1), width: bw.toFixed(1), height: Math.max(0.5, y0 - y1).toFixed(1), fill: COULEURS[k % 6] }), bulle(l, x.name, v));
          base += v;
        });
      });
    } else {
      var bw2 = (pas * 0.7) / series.length;
      series.forEach(function (x, k) {
        x.data.forEach(function (v, i) {
          if (v === null) return;
          var bx = L + pas * i + pas * 0.15 + bw2 * k, y0 = y(0), yv = y(v);
          titre(n("rect", { x: bx.toFixed(1), y: Math.min(y0, yv).toFixed(1), width: Math.max(1, bw2 - 2).toFixed(1), height: Math.abs(y0 - yv).toFixed(1), fill: COULEURS[k % 6], rx: 2 }), bulle(labels[i], x.name, v));
        });
      });
    }
    return w;
  }

  // ----- écrire -----
  function taille() { var t = $("texte"); t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, window.innerHeight * 0.4) + "px"; boutonEnvoi(); }
  function boutonEnvoi() {
    var b = $("envoyer"); b.textContent = "";
    if (S.envoi && S.fil && S.envoi.id === S.fil.id) { b.className = "stop"; b.title = "Arrêter Igor"; icone("stop", b); return; }
    b.className = $("texte").value.trim() ? "pret" : ""; b.title = "Envoyer"; icone("envoi", b);
  }
  function enBas() { var f = $("fil"); f.scrollTop = f.scrollHeight; }

  function boiteTravail() {
    var d = el("div", "travail");
    var p = el("div", "phrase", d);
    p.appendChild(oeil(true));
    var t = el("span", null, p, "Je regarde…");
    var dt = el("span", "t num", p, "");
    var ul = el("ul", "etapes", d);
    var corps = el("div", "corps", d);
    return { el: d, phrase: t, duree: dt, etapes: ul, corps: corps };
  }

  function envoyer(texte, images) {
    var f = S.fil;
    if (!f || S.envoi || !texte.trim()) return;
    aide("");
    var box = $("messages");
    $("accueil").hidden = true;
    var q = { role: "user", texte: texte, a: Date.now(), pieces: images.map(function (i) { return { nom: i.nom, type: i.type }; }) };
    var bulle = message(box, q, false);
    var w = boiteTravail();
    box.appendChild(w.el);
    var envoi = { id: f.id, controller: new AbortController(), texte: "", debut: Date.now(), el: w.el, w: w, n: 0, bulle: bulle, demande: texte, images: images };
    S.envoi = envoi;
    $("texte").value = ""; taille(); S.jointes = []; dessinerJointes();
    var tick = setInterval(function () { w.duree.textContent = Math.round((Date.now() - envoi.debut) / 1000) + " s"; }, 1000);
    enBas();
    marquerEnCours(f.id, true);
    fetch(API + "/" + f.id + "/message", {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-Igor-Site": "1", "X-Igor-Pieces": PIECES_TYPES },
      body: JSON.stringify({ texte: texte, images: images.map(function (i) { return { type: i.type, donnees: i.donnees, nom: i.nom }; }) })
    }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (b) { var e = new Error(b.error || "La demande a échoué."); e.status = r.status; throw e; });
      reseau(false);
      var lecteur = r.body.getReader(), dec = new TextDecoder(), buf = "", fin = null;
      function lire() {
        return lecteur.read().then(function (part) {
          if (part.done) return fin;
          buf += dec.decode(part.value, { stream: true });
          var blocs = buf.split("\n\n"); buf = blocs.pop();
          blocs.forEach(function (b) {
            b.split("\n").forEach(function (l) {
              if (l.indexOf("data: ") !== 0) return;
              var e; try { e = JSON.parse(l.slice(6)); } catch (x) { return; }
              var r2 = evenement(envoi, e); if (r2) fin = r2;
            });
          });
          return lire();
        });
      }
      return lire();
    }).then(function (fin) {
      clearInterval(tick);
      S.envoi = null;
      if (fin && fin.type === "erreur") throw Object.assign(new Error(fin.message), { igor: true });
      return rafraichir(envoi.id);
    }).catch(function (e) {
      clearInterval(tick);
      S.envoi = null;
      if (w.el.parentNode) w.el.parentNode.removeChild(w.el);
      // Un message de la personne suit maintenant la dernière réponse : ses sondages ne répondent plus.
      Array.prototype.forEach.call(document.querySelectorAll("#messages .sondage"), function (x) {
        x.classList.add("fige"); Array.prototype.forEach.call(x.querySelectorAll("button"), function (b) { b.disabled = true; });
      });
      Array.prototype.forEach.call(document.querySelectorAll("#messages .envoi-sondage button"), function (b) { b.disabled = true; });
      // Rien n'est perdu : le message reste dans la saisie, et le dit sous la bulle.
      if (!e.igor || !envoi.texte) {
        if (S.fil && S.fil.id === envoi.id && !$("texte").value) { $("texte").value = texte; S.jointes = images; dessinerJointes(); taille(); }
        var p = el("div", "perdu", bulle);
        p.appendChild(document.createTextNode((e.igor ? e.message : e.status ? e.message : "Non envoyé") + " · gardé dans la saisie · "));
        var rb = el("button", null, p, "Réessayer"); rb.type = "button";
        rb.onclick = function () { var t = $("texte").value, im = S.jointes; bulle.parentNode && bulle.parentNode.removeChild(bulle); envoyer(t, im); };
        if (!e.status && !e.igor) reseau(true);
      } else rafraichir(envoi.id);
      marquerEnCours(envoi.id, false);
      boutonEnvoi();
    });
    boutonEnvoi();
  }
  function evenement(envoi, e) {
    var w = envoi.w;
    if (e.type === "etape") {
      var prec = w.etapes.querySelector("li.encours"); if (prec) prec.className = "fait";
      el("li", "encours", w.etapes, e.resume);
      w.phrase.textContent = phraseDe(e.outil);
    } else if (e.type === "etat") {
      w.phrase.textContent = e.texte;
    } else if (e.type === "texte") {
      envoi.texte += e.morceau;
      var prec2 = w.etapes.querySelector("li.encours"); if (prec2) prec2.className = "fait";
      w.phrase.textContent = "J'écris…";
      rendre(w.corps, envoi.texte);
      if (++envoi.n % 3 === 0) enBas();
    } else if (e.type === "titre") {
      if (S.fil && S.fil.id === envoi.id) { S.fil.titre = e.titre; dessinerTete(); }
      chargerListe().catch(function () {});
    } else if (e.type === "fin" || e.type === "erreur") return e;
    return null;
  }
  var PHRASES = { get_history: "Je consulte les registres…", get_statistics: "Je fais les comptes…", search_entities: "Je cherche dans la maison…", get_entities: "Je fais le tour de la maison…", get_state: "Je regarde…", call_service: "Je m'en occupe…", web_search: "Je me renseigne…", look_at_camera: "Je jette un œil…", run_on_sandbox: "Je travaille sur la Sandbox…", create_file: "Je prépare le fichier…" };
  function phraseDe(outil) { return PHRASES[outil] || "Je m'en occupe…"; }
  function rafraichir(id) {
    return Promise.all([chargerListe(), S.courant === id ? req("GET", "/" + id).then(function (f) { if (S.courant === id) { S.fil = f; dessinerFil(); } }) : null]).then(boutonEnvoi);
  }
  function marquerEnCours(id, on) { S.fils.forEach(function (f) { if (f.id === id) f.enCours = on; }); dessinerListe(); }

  // Une réponse lancée d'ailleurs (une autre page, le téléphone) : on la suit jusqu'au bout.
  function suivre(id) {
    var box = $("messages"), w = boiteTravail();
    w.phrase.textContent = "Igor écrit…";
    box.appendChild(w.el);
    var stop = false;
    function tour() {
      if (stop || S.courant !== id) return;
      req("GET", "/" + id).then(function (f) {
        if (S.courant !== id) return;
        if (!f.enCours) { stop = true; S.fil = f; dessinerFil(); chargerListe(); return; }
        rendre(w.corps, f.partiel || "");
        setTimeout(tour, 1500);
      }).catch(function () { setTimeout(tour, 4000); });
    }
    tour();
  }
  function planifierSuivi() {
    clearTimeout(S.suivi);
    var actif = S.fils.some(function (f) { return f.enCours; }) || S.erreurReseau;
    S.suivi = setTimeout(function () { chargerListe().catch(function () { planifierSuivi(); }); }, actif ? 4000 : 30000);
  }

  function arreter() {
    var e = S.envoi; if (!e) return;
    req("POST", "/" + e.id + "/arreter").catch(function () {});
    aide("Igor s'arrête ; ce qu'il a déjà écrit est gardé.");
  }

  // ----- images jointes : réduites à 1 600 px avant l'envoi -----
  function joindre(files) {
    Array.prototype.slice.call(files || []).forEach(function (file) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { aide("Seules les images JPEG, PNG ou WebP passent ici.", true); return; }
      if (S.jointes.length >= 4) { aide("4 images au plus par message.", true); return; }
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        var data = c.toDataURL("image/jpeg", 0.85), donnees = data.slice(data.indexOf(",") + 1);
        var total = S.jointes.reduce(function (n, j) { return n + j.donnees.length * 0.75; }, 0) + donnees.length * 0.75;
        if (total > 8 * 1024 * 1024) { aide("Images trop lourdes : 8 Mo au plus en tout.", true); return; }
        S.jointes.push({ type: "image/jpeg", donnees: donnees, nom: file.name.slice(0, 120) || "image.jpg", apercu: data });
        dessinerJointes();
      };
      img.onerror = function () { URL.revokeObjectURL(url); aide("Image illisible.", true); };
      img.src = url;
    });
  }
  function dessinerJointes() {
    var box = $("jointes"); box.textContent = "";
    S.jointes.forEach(function (j, i) {
      var d = el("div", "jointe", box), im = el("img", null, d); im.src = j.apercu || ("data:" + j.type + ";base64," + j.donnees); im.alt = j.nom;
      var x = el("button", null, d, "×"); x.type = "button"; x.title = "Retirer";
      x.onclick = function () { S.jointes.splice(i, 1); dessinerJointes(); };
    });
    boutonEnvoi();
  }

  // ----- la voix : dicter (transcription du serveur) et écouter -----
  var dictee = null;
  function dicter() {
    if (dictee) return;
    if (!navigator.mediaDevices || !window.MediaRecorder) { aide("Ce navigateur ne sait pas enregistrer.", true); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (flux) {
      var rec = new MediaRecorder(flux), morceaux = [], debut = Date.now();
      dictee = { rec: rec, flux: flux, envoyer: false };
      rec.ondataavailable = function (e) { if (e.data.size) morceaux.push(e.data); };
      rec.onstop = function () {
        flux.getTracks().forEach(function (t) { t.stop(); });
        clearInterval(dictee.tick); var direct = dictee.envoyer; dictee = null;
        $("dictee").hidden = true; $("texte").hidden = false;
        aide("Transcription…");
        var blob = new Blob(morceaux, { type: rec.mimeType || "audio/webm" });
        fetch("/site/api/igor/stt", { method: "POST", credentials: "same-origin", headers: { "Content-Type": blob.type.split(";")[0], "X-Igor-Site": "1" }, body: blob })
          .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
          .then(function (b) {
            aide("");
            var t = ($("texte").value ? $("texte").value + " " : "") + (b.text || "");
            if (direct && t.trim()) envoyer(t, S.jointes.slice()); else { $("texte").value = t; taille(); $("texte").focus(); }
          })
          .catch(function () { aide("La transcription a échoué.", true); });
      };
      rec.start();
      $("dictee").hidden = false; $("texte").hidden = true;
      onde(flux);
      dictee.tick = setInterval(function () {
        var s = Math.round((Date.now() - debut) / 1000);
        $("duree").textContent = Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
        if (s >= 120) rec.stop();
      }, 250);
      aide("J'écoute… « Arrêter et relire » met le texte dans la saisie ; la flèche transcrit et envoie d'un coup.");
      boutonEnvoi();
    }).catch(function () { aide("Le micro est refusé par le navigateur.", true); });
  }
  function onde(flux) {
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)(), an = ctx.createAnalyser(), cv = $("onde"), g = cv.getContext("2d"), data = new Uint8Array(64);
      ctx.createMediaStreamSource(flux).connect(an); an.fftSize = 128;
      (function frame() {
        if (!dictee) { ctx.close(); return; }
        cv.width = cv.clientWidth; an.getByteFrequencyData(data);
        g.clearRect(0, 0, cv.width, cv.height); g.fillStyle = "#ece7de";
        var n = Math.floor(cv.width / 5);
        for (var i = 0; i < n; i++) { var v = data[i % 48] / 255, h = Math.max(2, v * 24); g.fillRect(i * 5, (26 - h) / 2, 3, h); }
        requestAnimationFrame(frame);
      })();
    } catch (e) { /* l'onde n'est qu'un décor */ }
  }
  var lecture = null;
  function lire(texte, bouton) {
    if (lecture) { lecture.audio.pause(); var b = lecture.bouton; lecture = null; b.classList.remove("lecture"); if (b === bouton) return; }
    // La voix saute le code, les graphiques et les liens.
    var dit = sansDocuments(texte).replace(/```sondage[^\n]*\n([\s\S]*?)(```|$)/g, function (x, corps) {
      var sp = lireSondage(corps); return sp ? " " + sp.question + " " + sp.choix.join(", ") + ". " : " ";
    }).replace(/```[\s\S]*?(```|$)/g, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/https?:\/\/\S+/g, "").replace(/[#*_`>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 1500);
    if (!dit) return;
    bouton.classList.add("lecture");
    fetch("/site/api/igor/tts", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Igor-Site": "1" }, body: JSON.stringify({ text: dit }) })
      .then(function (r) { if (!r.ok) throw new Error(); return r.blob(); })
      .then(function (blob) {
        var a = new Audio(URL.createObjectURL(blob));
        lecture = { audio: a, bouton: bouton };
        a.onended = function () { bouton.classList.remove("lecture"); lecture = null; };
        return a.play();
      })
      .catch(function () { bouton.classList.remove("lecture"); aide("La voix d'Igor n'est pas disponible.", true); });
  }

  // ----- modèle et réflexion (propriétaire) -----
  function choixModele() {
    var m = $("c-modele"), e = $("c-effort"), f = S.fil;
    m.hidden = e.hidden = !S.proprio || !f;
    if (!S.proprio || !f) return;
    m.textContent = "";
    el("option", null, m, "Modèle : auto").value = "";
    S.modeles.forEach(function (id) { el("option", null, m, id).value = id; });
    if (f.modele && S.modeles.indexOf(f.modele) < 0) el("option", null, m, f.modele).value = f.modele;
    m.value = f.modele || "";
    e.value = f.effort || "";
  }
  function changerChoix(cle, v) {
    var f = S.fil; if (!f) return;
    var body = {}; body[cle] = v || null;
    req("PATCH", "/" + f.id, body).then(function () { f[cle] = v || undefined; }).catch(function (e) { aide(e.message, true); choixModele(); });
  }

  // ----- fenêtres -----
  function fenetre(titre, sous) {
    var v = el("div", "voile", document.body), f = el("div", "fenetre", v);
    f.setAttribute("role", "dialog"); f.setAttribute("aria-modal", "true"); f.setAttribute("aria-label", titre);
    el("h2", null, f, titre);
    if (sous) el("p", "sous", f, sous);
    function fermer() { if (v.parentNode) v.parentNode.removeChild(v); document.removeEventListener("keydown", echap); }
    function echap(e) { if (e.key === "Escape") fermer(); }
    document.addEventListener("keydown", echap);
    v.addEventListener("click", function (e) { if (e.target === v) fermer(); });
    return { boite: f, fermer: fermer };
  }
  function boutons(f, liste) {
    var b = el("div", "bas", f.boite);
    liste.forEach(function (x) { var k = el("button", "pill " + (x.cls || ""), b, x.label); k.type = "button"; k.onclick = x.action; if (x.id) k.id = x.id; });
    return b;
  }

  function fenetreNouveau() {
    if (!S.parler) return;
    var f = fenetre("Nouveau fil", "Un fil est une conversation à part, qu'on reprend quand on veut, d'ici ou du téléphone.");
    var choix = { memoire: "seule", mode: "fil", projet: S.filtre.indexOf("p:") === 0 ? S.filtre.slice(2) : "" };
    el("label", "l", f.boite, "Nom");
    var nom = el("input", null, f.boite); nom.type = "text"; nom.maxLength = 120; nom.placeholder = "Facultatif : Igor le trouvera après votre premier message";
    el("label", "l", f.boite, "Mémoire");
    var mem = el("div", "memoires", f.boite);
    function carte(id, titre, texte) {
      var b = el("button", "memoire", mem); b.type = "button"; el("b", null, b, titre); el("small", null, b, texte);
      b.onclick = function () { choix.memoire = id; maj(); };
      return b;
    }
    var cs = S.proprio ? carte("partagee", "Mémoire partagée", "Igor se sert de ce qu'il sait de vous, et retient ce que vous lui apprenez ici, comme dans la cuisine ou dans la voiture.") : null;
    var cl = carte("seule", "Mémoire du fil seul", "Ce fil ne voit rien de votre mémoire, et rien de ce qu'il apprend n'en sort. Effacée avec le fil.");
    el("p", "note", f.boite, "Ce choix ne change plus une fois le fil commencé : rien ne passe d'une mémoire à l'autre.");
    var r = el("div", "rangee", f.boite), c1 = el("div", null, r);
    el("label", "l", c1, "Projet");
    var sel = el("select", null, c1); el("option", null, sel, "Aucun").value = "";
    S.projets.forEach(function (p) { el("option", null, sel, p.nom).value = p.id; });
    sel.value = choix.projet;
    var seg = null;
    if (S.proprio) {
      var c2 = el("div", null, r); el("label", "l", c2, "Façon de répondre");
      seg = el("div", "segment", c2);
      [["fil", "Igor"], ["code", "Igor Code"]].forEach(function (x) { var b = el("button", null, seg, x[1]); b.type = "button"; b.dataset.v = x[0]; b.onclick = function () { choix.mode = x[0]; maj(); }; });
    }
    function maj() {
      if (cs) cs.className = "memoire" + (choix.memoire === "partagee" ? " on" : "");
      cl.className = "memoire" + (choix.memoire === "seule" ? " on" : "");
      if (seg) Array.prototype.forEach.call(seg.children, function (b) { b.className = b.dataset.v === choix.mode ? "on" : ""; });
    }
    maj();
    boutons(f, [
      { label: "Annuler", action: f.fermer },
      { label: "Commencer le fil", cls: "go", action: function () {
        var body = { memoire: choix.memoire, mode: choix.mode };
        if (nom.value.trim()) body.titre = nom.value.trim();
        if (sel.value) body.projet = sel.value;
        req("POST", "", body).then(function (r) { f.fermer(); return chargerListe().then(function () { return ouvrir(r.id); }); }).then(function () { $("texte").focus(); })
          .catch(function (e) { aide(e.message, true); });
      } }
    ]);
    nom.focus();
    nom.onkeydown = function (e) { if (e.key === "Enter") f.boite.querySelector(".pill.go").click(); };
  }

  function fenetreRenommer() {
    var fil = S.fil; if (!fil) return;
    var f = fenetre("Renommer", "Le nom se voit dans la liste et sur vos autres écrans. Laissez vide : Igor le choisit.");
    var i = el("input", null, f.boite); i.type = "text"; i.maxLength = 120; i.value = fil.titre;
    var ok = function () { var v = i.value.replace(/\s+/g, " ").trim(); f.fermer(); renommer(fil.id, v || null); };
    i.onkeydown = function (e) { if (e.key === "Enter") ok(); };
    boutons(f, [{ label: "Annuler", action: f.fermer }, { label: "Renommer", cls: "go", action: ok }]);
    i.focus(); i.select();
  }

  function fenetreSupprimer() {
    var fil = S.fil; if (!fil) return;
    var f = fenetre("Supprimer « " + fil.titre + " » ?");
    var p = el("p", "sous", f.boite), n = fil.messages.length;
    p.appendChild(document.createTextNode("Ses "));
    el("b", null, p, n + " message" + (n > 1 ? "s" : ""));
    if (fil.memoire === "seule") { p.appendChild(document.createTextNode(" et "));
      el("b", null, p, "sa mémoire"); p.appendChild(document.createTextNode(" (ce que ce fil a appris) seront effacés. Cela ne se défait pas.")); }
    else p.appendChild(document.createTextNode(" seront effacés. Ce qu'Igor a appris ici reste dans votre mémoire. Cela ne se défait pas."));
    el("p", "note", f.boite, "Pour garder une trace, exportez-le d'abord.");
    boutons(f, [
      { label: "Exporter d'abord", cls: "gauche", action: function () { exporter("md"); } },
      { label: "Garder", action: f.fermer },
      { label: "Supprimer", cls: "danger", action: function () {
        req("DELETE", "/" + fil.id).then(function () { f.fermer(); S.courant = null; S.fil = null; dessinerFil(); document.body.className = "vue-liste"; return chargerListe(); })
          .catch(function (e) { aide(e.message, true); });
      } }
    ]);
  }

  function fenetreProjet(p) {
    var f = fenetre(p ? "Le projet « " + p.nom + " »" : "Nouveau projet", "Un projet range des fils ensemble ; ses instructions s'ajoutent à chacun de ses fils.");
    el("label", "l", f.boite, "Nom");
    var nom = el("input", null, f.boite); nom.type = "text"; nom.maxLength = 80; nom.value = p ? p.nom : "";
    el("label", "l", f.boite, "Instructions (facultatives)");
    var ins = el("textarea", null, f.boite); ins.maxLength = 8000; ins.value = p ? p.instructions : "";
    ins.placeholder = "Par exemple : les montants toujours en euros, toutes taxes comprises.";
    var liste = [{ label: "Annuler", action: f.fermer }, { label: p ? "Enregistrer" : "Créer le projet", cls: "go", action: function () {
      var body = { nom: nom.value, instructions: ins.value };
      (p ? req("PATCH", "/projets/" + p.id, body) : req("POST", "/projets", body)).then(function () { f.fermer(); return chargerProjets(); }).then(chargerListe)
        .catch(function (e) { aide(e.message, true); });
    } }];
    if (p) liste.unshift({ label: "Supprimer le projet", cls: "gauche", action: function () {
      req("DELETE", "/projets/" + p.id).then(function () { f.fermer(); S.filtre = "tous"; return chargerProjets(); }).then(chargerListe).catch(function (e) { aide(e.message, true); });
    } });
    boutons(f, liste);
    nom.focus();
  }

  function fenetreRanger() {
    var fil = S.fil; if (!fil) return;
    var f = fenetre("Ranger dans un projet");
    var sel = el("select", null, f.boite); el("option", null, sel, "Aucun projet").value = "";
    S.projets.forEach(function (p) { el("option", null, sel, p.nom).value = p.id; });
    sel.value = fil.projet ? fil.projet.id : "";
    boutons(f, [
      { label: "Nouveau projet…", cls: "gauche", action: function () { f.fermer(); fenetreProjet(null); } },
      { label: "Annuler", action: f.fermer },
      { label: "Ranger", cls: "go", action: function () {
        req("PATCH", "/" + fil.id, { projet: sel.value || null }).then(function () { f.fermer(); return rafraichir(fil.id); }).catch(function (e) { aide(e.message, true); });
      } }
    ]);
  }

  function exporter(format) {
    var fil = S.fil; if (!fil) return;
    var a = document.createElement("a");
    a.href = API + "/" + fil.id + "/export?format=" + format;
    a.download = "";
    document.body.appendChild(a); a.click(); a.remove();
  }

  var menuOuvert = null;
  function fermerMenu() { if (menuOuvert) { menuOuvert.remove(); menuOuvert = null; } }
  function menu(ancre, items) {
    fermerMenu();
    var m = el("div", "menu", document.body); m.setAttribute("role", "menu");
    items.forEach(function (it) {
      if (it === "-") { el("hr", null, m); return; }
      var b = el("button", it.cls || "", m); b.type = "button"; b.setAttribute("role", "menuitem");
      if (it.ico) icone(it.ico, b);
      el("span", null, b, it.label);
      if (it.d) el("span", "d", b, it.d);
      b.onclick = function (e) { e.stopPropagation(); fermerMenu(); it.action(); };
    });
    var r = ancre.getBoundingClientRect();
    m.style.top = (r.bottom + 6) + "px";
    m.style.left = Math.max(8, Math.min(window.innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth)) + "px";
    menuOuvert = m;
    setTimeout(function () { document.addEventListener("click", fermerMenu, { once: true }); }, 0);
  }
  function menuFil() {
    var fil = S.fil; if (!fil) return;
    var items = [];
    if (S.parler) items.push({ label: "Renommer", ico: "crayon", action: fenetreRenommer });
    items.push({ label: fil.epingle ? "Ne plus épingler" : "Épingler", ico: "epingle", action: epingler });
    if (S.parler) items.push({ label: "Ranger dans un projet", ico: "dossier", d: fil.projet ? fil.projet.nom : "", action: fenetreRanger });
    items.push({ label: "Exporter en PDF", ico: "export", action: function () { exporter("pdf"); } });
    items.push({ label: "Exporter en Word", ico: "export", action: function () { exporter("docx"); } });
    items.push({ label: "Exporter en Markdown", ico: "export", action: function () { exporter("md"); } });
    items.push("-");
    items.push({ label: "Supprimer le fil…", ico: "poubelle", cls: "rouge", action: fenetreSupprimer });
    menu($("b-menu"), items);
  }
  function epingler() {
    var fil = S.fil; if (!fil) return;
    req("PATCH", "/" + fil.id, { epingle: !fil.epingle }).then(function () { fil.epingle = !fil.epingle; dessinerTete(); return chargerListe(); }).catch(function (e) { aide(e.message, true); });
  }

  function chargerProjets() {
    return req("GET", "/projets").then(function (r) { S.projets = r.projets || []; filtres(); });
  }

  // ----- le départ -----
  function brancher() {
    $("nouveau").onclick = fenetreNouveau;
    $("nouveau-bas").onclick = fenetreNouveau;
    $("retour").onclick = function () { document.body.className = "vue-liste"; S.courant = null; dessinerListe(); };
    $("b-menu").onclick = function (e) { e.stopPropagation(); menuFil(); };
    $("b-epingle").onclick = epingler;
    $("b-export").onclick = function (e) { e.stopPropagation(); menu($("b-export"), [{ label: "PDF", ico: "export", action: function () { exporter("pdf"); } }, { label: "Word", ico: "export", action: function () { exporter("docx"); } }, { label: "Markdown", ico: "export", action: function () { exporter("md"); } }]); };
    $("titre").onclick = function () { if (S.parler) fenetreRenommer(); };
    $("reessayer").onclick = function () { chargerListe().then(function () { if (S.courant) ouvrir(S.courant); }).catch(function () {}); };
    var t = $("texte");
    t.addEventListener("input", taille);
    t.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !narrow.matches) { e.preventDefault(); $("envoyer").click(); }
    });
    $("envoyer").onclick = function () {
      if (dictee) { dictee.envoyer = true; dictee.rec.stop(); return; }
      if (S.envoi && S.fil && S.envoi.id === S.fil.id) { arreter(); return; }
      if (S.envoi) { aide("Igor répond déjà dans un autre fil : attendez la fin de sa réponse.", true); return; }
      envoyer(t.value, S.jointes.slice());
    };
    $("d-relire").onclick = function () { if (dictee) dictee.rec.stop(); };
    $("b-micro").onclick = dicter;
    $("b-joindre").onclick = function () { $("fichiers").click(); };
    $("fichiers").onchange = function (e) { joindre(e.target.files); e.target.value = ""; };
    $("c-modele").onchange = function (e) { changerChoix("modele", e.target.value); };
    $("c-effort").onchange = function (e) { changerChoix("effort", e.target.value); };
    var boite = $("boite"), fil = $("fil");
    [boite, fil].forEach(function (zone) {
      zone.addEventListener("dragover", function (e) { if (S.fil && S.parler) { e.preventDefault(); boite.classList.add("depose"); } });
      zone.addEventListener("dragleave", function () { boite.classList.remove("depose"); });
      zone.addEventListener("drop", function (e) { e.preventDefault(); boite.classList.remove("depose"); if (S.fil && S.parler) joindre(e.dataTransfer.files); });
    });
    t.addEventListener("paste", function (e) { var f = e.clipboardData && e.clipboardData.files; if (f && f.length) { e.preventDefault(); joindre(f); } });
    var minuteur = null;
    $("recherche").addEventListener("input", function (e) {
      clearTimeout(minuteur);
      minuteur = setTimeout(function () { S.q = e.target.value.trim(); chargerListe().catch(function () {}); }, 250);
    });
  }

  function demarrer() {
    brancher();
    // Qui je suis (le portier), ce que mon rôle permet ; le propriétaire voit les modèles.
    fetch("/site/api/me", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }).then(function (me) {
      S.parler = me.talk !== false;
      S.voix = !!me.talk;
      $("b-micro").hidden = !me.voice;
      $("nouveau").hidden = $("nouveau-bas").hidden = !S.parler;
      return req("GET", "/modeles").then(function (r) { S.proprio = true; S.modeles = r.modeles || []; }, function () { S.proprio = false; }).then(function () {
        $("liens").hidden = !S.proprio;
        $("qui").textContent = (me.name || me.user || "") + (S.proprio ? " · propriétaire" : me.role ? " · " + me.role : "");
      });
    }).then(function () { return chargerProjets().catch(function () {}); }).then(chargerListe).then(function () {
      var m = /[?&]fil=([0-9a-f-]{36})/.exec(location.search);
      if (m) ouvrir(m[1]);
      else if (!narrow.matches && S.fils.length) ouvrir(S.fils[0].id);
      else dessinerFil();
    }).catch(function (e) {
      if (e && e.status === 403) { $("liste").textContent = ""; el("div", "groupe", $("liste"), "Votre rôle n'ouvre pas les fils."); }
      else reseau(true);
      planifierSuivi();
    });
  }
  demarrer();
})();
