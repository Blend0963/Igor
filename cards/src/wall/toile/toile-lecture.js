  // ===== les pages à lire du mur (croquis 193) : la chose du moment en grand, puis la liste =====
  // Agenda, Notes, Rappels (ici), Conversations, Mémoire, Santé, Coûts, Journaux et Réglages (toile-lecture-soi.js). Chaque page lit
  // l'API du propriétaire (clé présente : /moi/…, les routes des pages du site) et ne montre que ce qu'elle répond. Elle fait
  // les gestes du croquis ; tout le reste (écrire, modifier, chercher…) est dans la page complète du site, ouverte à la bonne
  // place par `page.ouvrir` ; « Fermer » en revient (toile-onglets.js). Au repos, rien ne bouge.
  // Une page : LECTURE_PAGES[id] = { titre, lueur (« r,v,b », sinon celle des lampes), lire: function (page) { page.demander(…) } }.
  var LECTURE_SARC = "79,200,189", LECTURE_ROSE = "214,110,170", LECTURE_JOUR = 86400000;
  var LECTURE_PAGES = {};
  var TOILE_LECTURE_CSS = [
    ".lecture .ob-bas > .ob-bas:empty { display: none; }",
    ".le-gros { box-sizing: border-box; min-height: 790px; padding: 160px 48px 30px; display: flex; flex-direction: column; justify-content: center; } .le-gros:empty { min-height: 200px; }",
    ".le-sur { font-size: 28px; color: #a29c92; } .le-titre { font: 300 64px/1.15 var(--t-font); margin: 14px 0 18px; color: #ece7de; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; } .le-sous { font-size: 27px; line-height: 1.45; color: #c9c3b8; } .le-sous:empty { display: none; }",
    ".le-pils { display: flex; gap: 16px; margin-top: 34px; flex-wrap: wrap; } .le-dit { margin-top: 18px; font-size: 24px; line-height: 1.4; color: var(--t-amber); } .le-dit:empty { display: none; }",
    ".le-rang { display: flex; align-items: center; gap: 60px; } .le-rang > .le-mots { flex: 1; min-width: 0; } .le-anneau { flex: none; width: 400px; height: 400px; } .le-anneau text { font: 400 25px var(--t-font); fill: #a29c92; text-anchor: middle; } .le-anneau .g { font: 300 70px var(--t-num); fill: #ece7de; }",
    ".lecture .ca.feuille { padding: 44px 48px; border-radius: 44px; } .lecture .li.touche { cursor: pointer; border-radius: 18px; } .lecture .va svg.i-t { width: 30px; height: 30px; display: block; color: #a29c92; } .lecture .le-tout { align-self: flex-start; margin-top: 6px; }",
    // Une page qui dépasse l'écran finit au-dessus de la barre, jamais dessous.
    ".lecture > .ob-premier { min-height: 1920px; padding-bottom: calc(var(--barre-h) + 44px); }",
    // Une page de la toile hors des onglets (Notifications, Téléphone) : elle couvre tout, sous la barre ; l'appel (toile-telephone.js) passe devant.
    ".page-mur { position: absolute; inset: 0; z-index: 140; background: var(--t-fond); overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; scrollbar-width: none; " + mouvementEntree("m-page") + " } .page-mur[hidden] { display: none; } .page-mur .le-gros { min-height: 790px; }",
    ".page-mur::after { " + TOILE_FONDU_BANDE + " display: block; height: calc(var(--barre-h) + 64px); margin-top: calc(-1 * (var(--barre-h) + 64px)); -webkit-mask-image: linear-gradient(to bottom, transparent, #000 64px); mask-image: linear-gradient(to bottom, transparent, #000 64px); pointer-events: none; }",
    // L'agenda : le grand jour, la semaine, la journée de 60 px par heure.
    ".ag-haut { position: relative; height: 1000px; } .ag-jour { position: absolute; left: 48px; top: 170px; } .ag-jour .num { font-size: 180px; line-height: 1; letter-spacing: -.04em; } .ag-jour div + div { font-size: 31px; margin-top: 10px; }",
    ".ag-sem { position: absolute; right: 48px; top: 232px; display: flex; gap: 14px; } .ag-sem .jo { width: 84px; min-width: 0; height: 128px; padding: 0; border-radius: 30px; display: grid; place-items: center; align-content: center; gap: 8px; font: 400 21px var(--t-font); color: #a29c92; background: transparent; border: 1px solid transparent; box-shadow: none; } .ag-sem .jo b { font-size: 33px; color: #c9c3b8; " + MATIERE.num + " } .ag-sem .jo.on { " + MATIERE.tuile + " color: #a29c92; } .ag-sem .jo.on b { color: #ece7de; }",
    ".ag-fil { position: absolute; left: 0; right: 0; top: 470px; height: 480px; overflow: hidden; } .ag-fil > .h { position: absolute; top: 0; bottom: 0; border-left: 2px solid rgba(255,255,255,.05); padding-left: 10px; font-size: 20px; color: #6b665e; }",
    ".ag-ev { position: absolute; white-space: nowrap; font-size: 25px; } .ag-ev b { display: block; font-weight: 500; overflow: hidden; text-overflow: ellipsis; } .ag-ev i { display: block; height: 46px; border-radius: 16px; margin-top: 10px; background: linear-gradient(145deg,rgba(var(--c),.95),rgba(var(--c),.6)); box-shadow: 0 10px 22px rgba(0,0,0,.35); } .ag-la { position: absolute; top: 30px; bottom: 0; width: 4px; border-radius: 2px; background: #e5323b; } .ag-rien { position: absolute; left: 48px; right: 48px; top: 190px; text-align: center; font-size: 28px; color: #a29c92; }",
    // Une note : ses cases en deux colonnes.
    ".no-titre { font: 300 58px/1.2 var(--t-font); margin: 8px 0 20px; overflow-wrap: anywhere; } .no-corps { font-size: 29px; line-height: 1.45; color: #d8d2c8; max-height: 380px; overflow: hidden; } .co2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 40px; }",
    ".co { display: flex; align-items: center; gap: 20px; height: 72px; min-width: 0; padding: 0; font: 400 31px var(--t-font); text-align: left; color: #ece7de; background: transparent; border: 0; box-shadow: none; border-radius: 18px; } .co b { min-width: 0; font-weight: 400; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .co span { flex: none; width: 50px; height: 50px; border-radius: 17px; display: grid; place-items: center; background: #1a1a1a; box-shadow: inset 0 3px 7px rgba(0,0,0,.6); color: transparent; font-size: 32px; } .co.fait { color: #8d877d; } .co.fait b { text-decoration: line-through; } .co.fait span { background: rgb(127,199,154); color: #10231a; box-shadow: none; }"
  ].join("\n");

  // ----- la logique, sans écran (essayée par cards/test/toile-lecture.mjs) -----
  function lectureEcart(t, n) { return Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date(n == null ? Date.now() : n).setHours(0, 0, 0, 0)) / LECTURE_JOUR); }
  function lectureMaj(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function lectureDate(t, n, long) {
    var d = new Date(t), o = { day: "numeric", month: long ? "long" : "short" };
    if (d.getFullYear() !== new Date(n == null ? Date.now() : n).getFullYear() && Math.abs(lectureEcart(t, n)) > 180) o.year = "numeric";
    return d.toLocaleDateString("fr-FR", o);
  }
  // Court, au bout d'une ligne : 09:20, hier, demain, lundi, 12 déc.
  function lectureQuand(t, n) {
    var e = lectureEcart(t, n);
    return e === 0 ? hhmm(new Date(t)) : e === -1 ? "hier" : e === 1 ? "demain" : Math.abs(e) < 7 ? new Date(t).toLocaleDateString("fr-FR", { weekday: "long" }) : lectureDate(t, n);
  }
  // En toutes lettres : « Ce soir à 21 h », « Samedi à 9 h », « Le 14 janvier à 9 h ».
  function lectureMoment(t, n, sansHeure) {
    var d = new Date(t), h = d.getHours(), e = lectureEcart(t, n);
    var j = e === 0 ? (h < 12 ? "Ce matin" : h < 18 ? "Cet après-midi" : "Ce soir") : e === 1 ? "Demain" : e > 0 && e < 7 ? lectureMaj(d.toLocaleDateString("fr-FR", { weekday: "long" })) : "Le " + lectureDate(t, n, true);
    return sansHeure ? j : j + " à " + h + " h" + (d.getMinutes() ? " " + (d.getMinutes() < 10 ? "0" : "") + d.getMinutes() : "");
  }
  function lectureDuree(min) { var h = Math.floor(min / 60), m = Math.round(min % 60); return h ? h + " h" + (m ? " " + (m < 10 ? "0" : "") + m : "") : m + " min"; }
  // Ce que dit l'anneau d'un rappel : [1:28, avant l'heure].
  function lectureAttente(ms) {
    if (ms <= 0) return ["0:00", "c'est l'heure"];
    var m = Math.ceil(ms / 60000);
    return [m >= 2 * 1440 ? Math.floor(m / 1440) + " j" : Math.floor(m / 60) + ":" + (m % 60 < 10 ? "0" : "") + m % 60, "avant l'heure"];
  }
  var LECTURE_CASE = /^(\s*[-*+] \[)( |x|X)(\] )(.*)$/;
  function lectureCases(corps) {
    var l = [];
    String(corps || "").split("\n").forEach(function (t, i) { var m = LECTURE_CASE.exec(t); if (m) l.push({ ligne: i, fait: m[2] !== " ", texte: m[4].trim() }); });
    return l;
  }
  function lectureCocher(corps, ligne) {
    return String(corps).split("\n").map(function (t, i) { return i === ligne ? t.replace(LECTURE_CASE, function (_, a, x, b, c) { return a + (x === " " ? "x" : " ") + b + c; }) : t; }).join("\n");
  }
  // La rangée de chaque bloc [début, fin] d'une journée : celle qui suit le précédent si elle est libre (l'escalier du
  // croquis), sinon la première libre. Jamais deux blocs l'un sur l'autre.
  function lectureRangs(l) {
    var fins = [], n = -1;
    return l.map(function (b) {
      var r = (n + 1) % 3;
      if (fins[r] != null && fins[r] > b[0]) for (r = 0; fins[r] != null && fins[r] > b[0];) r++;
      fins[r] = b[1];
      return n = r;
    });
  }
  function lectureRvb(c) { var m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(String(c || "")); return m ? [1, 2, 3].map(function (i) { return parseInt(m[i], 16); }).join(",") : null; }
  // La fin de l'adresse d'une page du site : une conversation, une note, « nouveau ». Tout ce qui n'a pas la bonne forme est ignoré.
  function lectureLien(id, choix) {
    var c = choix || {};
    if (id === "fils" && /^[0-9a-f-]{36}$/.test(c.fil || "")) return "?fil=" + c.fil;
    if (id === "notes" && /^[0-9a-f-]{36}$/.test(c.note || "")) return "#" + c.note;
    if (id === "rappels" && typeof c.nouveau === "string" && c.nouveau) return "#nouveau=" + encodeURIComponent(c.nouveau.slice(0, 200));
    return c.nouveau && (id === "agenda" || id === "notes" || id === "rappels") ? "#nouveau" : "";
  }

  // ----- la charpente -----
  function toileLecture(corps, toile, id) {
    var def = LECTURE_PAGES[id], page = toileObjet(corps, def.titre, 0, def.lueur), fini = false, tour = 0, horloge = null, tic = null;
    page.el.classList.add("lecture", "lecture-" + id);
    page.haut.style.height = "";
    page.toile = toile;
    function echec(x) { var e = new Error("lecture"); e.code = x.status; e.dit = x.status === 403 ? "Cette page s'ouvre clé présente seulement" : ""; return e; }
    // Plusieurs lectures d'un coup ; un chemin qui commence par « ? » peut manquer (null).
    page.demander = function (chemins, dessiner) {
      var t = ++tour;
      Promise.all(chemins.map(function (c) {
        var libre = c.charAt(0) === "?";
        return toile.demander_(toile.api + "/moi" + (libre ? c.slice(1) : c), null, 15000).then(function (x) { if (x.ok) return x.json(); throw echec(x); }).catch(function (e) { if (libre) return null; throw e; });
      })).then(function (l) {
        if (fini || t !== tour) return;
        toilePanneOter(page.bas);
        page.haut.replaceChildren(); page.bas.replaceChildren(); page.suite.replaceChildren(); tic = null;
        dessiner.apply(null, l);
      }).catch(function (e) { if (!fini && t === tour) toilePanne(page.bas, page.lire, e && e.dit || "La page ne répond pas"); });
    };
    page.lire = function () { def.lire(page); };
    // Un geste : il part, puis `apres(réponse)` ; refusé, le bouton revient et la page le dit.
    page.geste = function (b, methode, chemin, envoi, apres) {
      if (b) b.disabled = true;
      page.dire("");
      return toile.demander_(toile.api + "/moi" + chemin, { method: methode, headers: { "Content-Type": "application/json", "X-Igor-Site": "1" }, body: envoi ? JSON.stringify(envoi) : undefined }, 15000).then(function (x) {
        if (!x.ok) throw echec(x);
        return x.status === 204 ? null : x.json().catch(function () { return null; });
      }).then(function (j) { if (!fini) apres(j); }).catch(function (e) {
        if (fini) return;
        if (b) b.disabled = false;
        page.dire(e.code === 403 ? "Clé retirée : rien n'a changé." : "Cela n'a pas pu se faire. Réessayez.");
        if (apres.rate) apres.rate(e);
      });
    };
    page.dire = function (t) { if (page.dit) page.dit.textContent = t; };
    page.ouvrir = function (choix, ailleurs) { window.igorMur.ouvrirOnglet(ailleurs || id, Object.assign({ complet: true }, choix || {})); };
    page.confirmer = function (q, f) { window.IgorConfirmer(q).then(function (oui) { if (oui && !fini) f(); }); };
    // L'heure qui passe : une fois toutes les 20 s, un texte ou une largeur, jamais une animation.
    page.chaque = function (f) { tic = f; f(); };
    horloge = setInterval(function () { if (tic) tic(); }, 20000);
    page.lire();
    return function () { fini = true; clearInterval(horloge); };
  }
  function lecturePil(parent, texte, f, cls, icone) {
    var b = el("button", "pil" + (cls ? " " + cls : ""), parent); b.type = "button";
    if (icone) toileTrait(icone, b);
    el("span", "", b, texte);
    b.addEventListener("click", function () { f(b); });
    return b;
  }
  function lectureGros(page) { var g = el("div", "le-gros", page.haut); return g; }
  // « Ce soir à 21 h » / « Sortir les poubelles » / une phrase ; puis les boutons [texte, geste] (le premier est l'action), et la ligne qui dit un refus.
  function lectureMots(page, parent, sur, titre, sous, boutons) {
    el("div", "le-sur", parent, sur); el("div", "le-titre", parent, titre); el("div", "le-sous", parent, sous || "");
    lectureBoutons(page, parent, boutons);
  }
  function lectureBoutons(page, parent, boutons) {
    var l = (boutons || []).filter(Boolean);
    if (l.length) { var p = el("div", "le-pils", parent); l.forEach(function (b, i) { lecturePil(p, b[0], b[1], i ? "" : "fort"); }); }
    page.dit = el("div", "le-dit", parent, ""); page.dit.setAttribute("role", "status");
  }
  function lectureLigne(parent, d, f) {
    var l = toileObjetLigne(parent, d);
    if (d.fleche) toileTrait("chevron", el("span", "va", l.el));
    if (f) {
      l.el.classList.add("touche"); l.el.setAttribute("role", "button"); l.el.tabIndex = 0;
      l.el.addEventListener("click", function () { f(l.el); });
      l.el.addEventListener("keydown", function (e) { if (e.key === "Enter") f(l.el); });
    }
    return l;
  }
  function lectureRien(page, texte) { el("div", "le-sur", lectureGros(page), texte).style.textAlign = "center"; }
  function lectureTout(page, texte) { lecturePil(page.bas, texte, function () { page.ouvrir(); }, "le-tout"); }
  function lectureEnTete(page, texte) { if (!page.etat.firstChild) lecturePil(page.etat, texte, function () { page.ouvrir({ nouveau: true }); }, "", "plus"); }
  function lectureListe(x) { return Array.isArray(x) ? x : []; }
  // Un anneau de 0 à 1, un texte au milieu ; rend de quoi le tenir à jour.
  function lectureAnneau(parent, c) {
    var s = toileObjetSvg(parent, "le-anneau", "-200 -200 400 400", '<circle r="168" fill="none" stroke="#171717" stroke-width="30"/><circle class="p" r="168" fill="none" stroke="rgb(' + c + ')" stroke-width="18" stroke-linecap="round" transform="rotate(-90)"/><circle r="132" fill="#2f2f2f"/><text class="g" y="18"></text><text class="m" y="60"></text>');
    return function (v, grand, petit) {
      s.querySelector(".p").setAttribute("stroke-dasharray", Math.max(0, Math.min(1, v)) * 1055.6 + " 1056");
      s.querySelector(".g").textContent = grand; s.querySelector(".m").textContent = petit;
    };
  }

  // Une page de la toile hors des onglets : cachée, son titre posé. Le clavier du mur ouvert, elle s'arrête au-dessus de lui et
  // amène `zone()` (l'élément où l'on écrit, ou rien) à l'écran.
  function toilePageMur(parent, cls, titre, zone) {
    var p = el("div", "page-mur " + cls, parent), page = toileObjet(p, titre, 0);
    p.hidden = true; p.setAttribute("role", "region"); p.setAttribute("aria-label", titre);
    page.el.classList.add("lecture"); page.haut.style.height = ""; page.racine = p;
    page.placer = function () {
      var z = !p.hidden && zone(), k = parent.querySelector ? parent.querySelector("igor-clavier") : null, h = z && k && !k.hidden && !k.flottant ? Math.round(k.getBoundingClientRect().height) : 0;
      p.style.bottom = h ? "calc(var(--barre-h) + " + (h + 12) + "px)" : "";
      if (h) z.scrollIntoView({ block: "center" });
    };
    parent.addEventListener("clavier-change", function () { page.placer(); setTimeout(page.placer, 280); });
    return page;
  }

  // ----- l'agenda -----
  LECTURE_PAGES.agenda = {
    titre: "Agenda", lueur: "66,96,130",
    lire: function (page) {
      var lundi = new Date(); lundi.setHours(12, 0, 0, 0); lundi.setDate(lundi.getDate() - (lundi.getDay() + 6) % 7);
      var iso = function (n) { var d = new Date(lundi); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
      lectureEnTete(page, "Ajouter");
      page.demander(["/agenda/calendriers", "/agenda/evenements?de=" + iso(0) + "&a=" + iso(7), "?/rappels"], function (k, j, r) {
        var cal = {}, choisi = new Date().setHours(0, 0, 0, 0);
        lectureListe(k && k.calendriers).forEach(function (c) { cal[c.id] = c; });
        var occ = lectureListe(j && j.occurrences).filter(function (o) { return o && typeof o.debut === "number" && typeof o.fin === "number" && !(cal[o.calendrier] && cal[o.calendrier].montre === false); }).sort(function (a, b) { return a.debut - b.debut; });
        var teinte = function (o) { return lectureRvb(cal[o.calendrier] && cal[o.calendrier].couleur) || OBJET_BLEU; };
        var haut = el("div", "ag-haut", page.haut), cartes = el("div", "ob-bas", page.bas);
        function duJour(t) { var fin = new Date(t); fin.setDate(fin.getDate() + 1); return occ.filter(function (o) { return o.debut < +fin && o.fin > t; }); }
        function ligne(c, o) {
          lectureLigne(c, { icone: "agenda", c: teinte(o), titre: o.titre || "Sans titre", sous: [o.journee ? "toute la journée" : "", o.lieu || ""].filter(Boolean).join(" · ") || (cal[o.calendrier] || {}).nom || "", valeur: o.journee ? null : hhmm(new Date(o.debut)) }, function () { page.ouvrir(); });
        }
        function carte(titre, l) { if (!l.length) return; var c = toileObjetCarte(cartes, titre); l.forEach(function (o) { ligne(c, o); }); }
        function dessiner() {
          var d = new Date(choisi), auj = lectureEcart(choisi) === 0, l = duJour(choisi), heures = l.filter(function (o) { return !o.journee; });
          haut.replaceChildren(); cartes.replaceChildren();
          var g = el("div", "ag-jour", haut); el("div", "num", g, String(d.getDate()));
          el("div", "", g, d.toLocaleDateString("fr-FR", { weekday: "long" }) + " · " + d.toLocaleDateString("fr-FR", { month: "long" }));
          var s = el("div", "ag-sem", haut);
          [0, 1, 2, 3, 4, 5, 6].forEach(function (i) {
            var x = new Date(lundi); x.setDate(x.getDate() + i); x.setHours(0, 0, 0, 0);
            var b = el("button", "jo" + (+x === choisi ? " on" : ""), s, "LMMJVSD".charAt(i)); b.type = "button"; el("b", "", b, String(x.getDate()));
            b.setAttribute("aria-label", x.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }));
            if (+x === choisi) b.setAttribute("aria-current", "date");
            b.addEventListener("click", function () { choisi = +x; dessiner(); });
          });
          // La journée, de 8 h à 23 h ; plus large seulement si un rendez-vous en sort.
          var fil = el("div", "ag-fil", haut), h0 = 8, h1 = 23, borne = function (t) { return Math.max(0, Math.min(24, (t - choisi) / 3600000)); };
          heures.forEach(function (o) { h0 = Math.min(h0, Math.floor(borne(o.debut))); h1 = Math.max(h1, Math.ceil(borne(o.fin))); });
          var px = 900 / (h1 - h0), X = function (t) { return 110 + (borne(t) - h0) * px; };
          for (var h = h0 + h0 % 2; h < h1; h += 2) el("span", "h", fil, h + " h").style.left = 110 + (h - h0) * px + "px";
          var blocs = heures.map(function (o) { var n = el("div", "ag-ev", fil); el("b", "", n, o.titre || "Sans titre"); var i = el("i", "", n); n.style.left = X(o.debut) + "px"; n.style.maxWidth = 1062 - X(o.debut) + "px"; n.style.setProperty("--c", teinte(o)); i.style.width = Math.max(14, X(o.fin) - X(o.debut) - 6) + "px"; return n; });
          var rangs = lectureRangs(blocs.map(function (n) { return [n.offsetLeft, n.offsetLeft + n.offsetWidth + 12]; })), pasR = Math.min(124, 428 / Math.max(3, Math.max.apply(null, rangs.concat(0)) + 1));
          blocs.forEach(function (n, i) { n.style.top = 52 + rangs[i] * pasR + "px"; });
          if (!heures.length) el("div", "ag-rien", fil, auj ? "Rien de prévu aujourd'hui." : "Rien de prévu ce jour-là.");
          if (auj) { var la = el("span", "ag-la", fil); page.chaque(function () { la.style.left = X(Date.now()) + "px"; }); }
          // Les cartes : ce qui dure toute la journée, le lendemain, et ce qui reste à faire (les rappels de la semaine).
          carte("Toute la journée", l.filter(function (o) { return o.journee; }));
          var dem = new Date(choisi); dem.setDate(dem.getDate() + 1);
          carte(auj ? "Demain" : lectureMaj(dem.toLocaleDateString("fr-FR", { weekday: "long" })), duJour(+dem).slice(0, 5));
          var faire = lectureListe(r && r.rappels).filter(function (x) { return x && x.etat === "actif" && !x.condition && !x.resume && x.quand > Date.now() && lectureEcart(x.quand) < 7; }).sort(function (a, b) { return a.quand - b.quand; }).slice(0, 3);
          if (faire.length) { var c = toileObjetCarte(cartes, "À faire"); faire.forEach(function (x) { lectureLigne(c, { icone: "coche", titre: x.texte, sous: lectureMoment(x.quand, null, true).toLowerCase() }, function () { window.igorMur.ouvrirOnglet("rappels"); }); }); }
        }
        dessiner();
        lectureTout(page, "Tout l'agenda");
      });
    }
  };

  // ----- les notes -----
  LECTURE_PAGES.notes = {
    titre: "Notes",
    lire: function (page) {
      lectureEnTete(page, "Écrire");
      page.demander(["/notes"], function (j) {
        var notes = lectureListe(j && j.notes).filter(function (n) { return n && typeof n.id === "string" && !n.supprimee; }).sort(function (a, b) { return b.modifiee - a.modifiee; });
        var une = notes.filter(function (n) { return n.epinglee; })[0] || notes[0];
        if (!une) { lectureRien(page, "Aucune note pour l'instant."); return; }
        // Le titre est souvent la première ligne du texte : il n'est pas dit deux fois.
        var sansTitre = function (n) { return String(n.corps || "").split("\n").filter(function (t, i) { return !(i === 0 && /^#+ /.test(t)); }); };
        var nom = function (n) { return n.titre || (n.sorte === "liste" ? "Liste sans titre" : "Note sans titre"); };
        var f = el("div", "ca feuille", lectureGros(page)), e = lectureEcart(une.modifiee), h = new Date(une.modifiee).getHours();
        el("div", "le-sur", f, (une.epinglee ? "Épinglée · modifiée " : "Modifiée ") + (e === 0 ? (h < 12 ? "ce matin" : h < 18 ? "cet après-midi" : "ce soir") : e === -1 ? "hier" : e > -7 ? lectureQuand(une.modifiee) : "le " + lectureDate(une.modifiee, null, true))).style.fontSize = "25px";
        el("div", "no-titre", f, nom(une));
        var zone = el("div", "", f); page.dit = el("div", "le-dit", f, ""); page.dit.setAttribute("role", "status");
        var occupe = false;
        function dessiner() {
          var cases = lectureCases(une.corps); zone.replaceChildren();
          if (!cases.length) { zone.className = "no-corps mdr"; mdrRendre(zone, sansTitre(une).join("\n"), { liens: false, max: 700 }); return; }
          zone.className = "co2";
          cases.slice(0, 10).forEach(function (c) {
            var b = el("button", "co" + (c.fait ? " fait" : ""), zone); b.type = "button"; b.setAttribute("role", "checkbox"); b.setAttribute("aria-checked", c.fait ? "true" : "false");
            toileTrait("coche", el("span", "", b)); el("b", "", b, c.texte);
            b.addEventListener("click", function () {
              if (occupe) return;
              occupe = true; b.classList.toggle("fait");
              var fait = function (r) { occupe = false; if (r && r.note && typeof r.note.corps === "string") une = r.note; dessiner(); };
              // Refusée (la note a changé ailleurs, le site ne répond pas) : la case revient comme elle était.
              fait.rate = function (x) { occupe = false; dessiner(); if (x.code === 409) page.lire(); };
              page.geste(null, "PUT", "/notes/" + encodeURIComponent(une.id), { corps: lectureCocher(une.corps, c.ligne), base: une.version }, fait);
            });
          });
        }
        dessiner();
        var reste = lectureCases(une.corps).length - 10;
        if (reste > 0) lecturePil(el("div", "le-pils", f), "Voir les " + reste + " autres", function () { page.ouvrir({ note: une.id }); });
        var l = notes.filter(function (n) { return n !== une; }).slice(0, 8);
        if (l.length) {
          var c = toileObjetCarte(page.bas, "Récentes");
          l.forEach(function (n) {
            var k = lectureCases(n.corps), faits = k.filter(function (x) { return x.fait; }).length, t = sansTitre(n).filter(function (x) { return x.trim() && x.trim() !== nom(n); })[0] || "";
            lectureLigne(c, { icone: k.length ? "coche" : "notes", c: k.length ? OBJET_VERT : null, titre: nom(n), sous: k.length ? faits + (faits > 1 ? " choses" : " chose") + " sur " + k.length : t.replace(/^[#>*\-+\s]+/, "").slice(0, 120), valeur: k.length ? faits + "/" + k.length : lectureQuand(n.modifiee) }, function () { page.ouvrir({ note: n.id }); });
          });
        }
        lectureTout(page, "Toutes les notes");
      });
    }
  };

  // ----- les rappels -----
  function lectureRepete(r) {
    var p = r.repete; if (!p) return "";
    if (p.tous === "jour") return "tous les jours";
    if (p.tous === "mois") return "tous les mois";
    var noms = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"], l = lectureListe(p.jours);
    return l.length === 7 ? "tous les jours" : l.length ? "tous les " + l.map(function (j) { return (noms[j - 1] || "") + "s"; }).join(", ") : "toutes les semaines";
  }
  LECTURE_PAGES.rappels = {
    titre: "Rappels",
    lire: function (page) {
      lectureEnTete(page, "Ajouter");
      page.demander(["/rappels"], function (j) {
        var tous = lectureListe(j && j.rappels).filter(function (r) { return r && typeof r.id === "string" && r.etat !== "passe"; });
        var heure = tous.filter(function (r) { return !r.condition && r.etat === "actif" && r.quand; }).sort(function (a, b) { return a.quand - b.quand; }), un = heure[0];
        if (un) {
          var g = el("div", "le-rang", lectureGros(page)), anneau = lectureAnneau(g, OBJET_AMBRE), m = el("div", "le-mots", g), ou = lectureListe(un.ou);
          var voix = ou.indexOf("maison") >= 0, ailleurs = [ou.indexOf("telephone") >= 0 ? "le téléphone" : "", ou.indexOf("autoradio") >= 0 ? "l'autoradio" : ""].filter(Boolean).join(" et ");
          // Un rappel qui revient ne se retire pas d'un toucher : « Modifier » l'ouvre. Celui d'une autre personne ne se change pas.
          var gestes = un.aMoi === false ? [] : un.repete || un.resume ? [["Modifier", function () { page.ouvrir(); }]] : [
            ["C'est fait", function (b) { page.geste(b, "DELETE", "/rappels/" + encodeURIComponent(un.id), null, page.lire); }],
            ["Plus tard", function (b) { page.geste(b, "PATCH", "/rappels/" + encodeURIComponent(un.id), { quand: Math.max(Date.now(), un.quand) + 3600000 }, page.lire); }]
          ];
          lectureMots(page, m, lectureMoment(un.quand), un.texte, voix ? "Igor le dira à voix haute dans la maison" + (ailleurs ? ", et sur " + ailleurs : "") + "." : ailleurs ? "Il sonnera sur " + ailleurs + "." : "", gestes);
          // L'anneau se remplit sur les six dernières heures.
          page.chaque(function () { var r = un.quand - Date.now(), a = lectureAttente(r); anneau(1 - r / 21600000, a[0], a[1]); });
        } else lectureRien(page, "Aucun rappel à venir.");
        function carte(titre, l, icone, c, f) { if (l.length) { var k = toileObjetCarte(page.bas, titre); l.forEach(function (r) { var d = f(r); d.icone = icone; d.c = c; d.titre = r.texte; lectureLigne(k, d, function () { page.ouvrir(); }); }); } }
        carte("Ensuite", heure.slice(1, 9), "cloche", OBJET_AMBRE, function (r) {
          var e = lectureEcart(r.quand), s = lectureRepete(r) || (e < 7 ? lectureMoment(r.quand, null, true).toLowerCase() : e < 14 ? "dans " + e + " jours" : e < 60 ? "dans " + Math.round(e / 7) + " semaines" : "dans " + Math.round(e / 30.4) + " mois");
          return { sous: s, valeur: e < 7 ? hhmm(new Date(r.quand)) : lectureDate(r.quand) };
        });
        carte("Quand cela arrive", tous.filter(function (r) { return r.condition && r.etat === "actif"; }), "maison", null, function (r) { return { sous: String(r.condition.entite || "") + (r.condition.valeur ? " : " + r.condition.valeur : "") + (r.condition.pendantMin ? " depuis " + r.condition.pendantMin + " min" : "") }; });
        carte("En pause", tous.filter(function (r) { return r.etat === "suspendu"; }), "pause", null, function (r) { return { sous: r.suspenduJusqua ? "jusqu'au " + lectureDate(r.suspenduJusqua, null, true) : "jusqu'à ce que vous le repreniez" }; });
        lectureTout(page, "Tous les rappels");
      });
    }
  };
