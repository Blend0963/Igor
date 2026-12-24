  // ===== les pages « autour d'un objet » (croquis 193) : Son, Réveil, Minuteur, Musique, Météo, Bourse =====
  // La même charpente pour toutes : le titre en haut à gauche, l'état à droite, l'objet au centre à la place que lui donne
  // le croquis, les réglages dessous. Le premier écran est celui du croquis ; ce que la page sait faire de plus vient en
  // dessous, en défilant (`suite`). Au repos, rien ne se dessine : ni boucle, ni animation permanente.
  var OBJET_AMBRE = "226,169,74", OBJET_BLEU = "108,182,230", OBJET_VIOLET = "183,156,240", OBJET_VERT = "127,199,154", OBJET_BAISSE = "224,122,96", OBJET_ROUGE = "229,50,59", OBJET_GRIS = "200,194,184";
  var TOILE_OBJET_CSS = [
    ".ob { position: relative; } .ob .dim { color: #a29c92; } .ob .num { " + MATIERE.num + " font-variant-numeric: tabular-nums; }",
    ".ob-premier { position: relative; box-sizing: border-box; min-height: calc(1920px - var(--barre-h) + 12px); padding: 0 48px 40px; }",
    ".ob .tete-page { position: absolute; left: 48px; right: 48px; top: 52px; z-index: 2; } .ob .tete-page .etat { font-size: 25px; color: #a29c92; }",
    ".ob-haut { position: relative; margin: 0 -48px; } .ob-haut > .trou { position: absolute; left: 0; right: 0; }",
    ".ob-bas, .ob-suite { position: relative; display: flex; flex-direction: column; gap: 20px; } .ob-suite { padding: 0 48px calc(var(--barre-h) + 60px); } .ob-suite:empty { padding-bottom: 0; }",
    // La lueur de la page (celle de la maison est derrière la fenêtre).
    ".lueur-page { position: absolute; left: 0; right: 0; top: 0; height: 640px; opacity: .75; pointer-events: none; background: radial-gradient(90% 100% at 50% 0%, rgba(var(--l),.42), transparent 72%); }",
    // Les cartes et leurs lignes.
    ".ob .ca { padding: 24px 30px; " + MATIERE.carte + " } .ob .ca[hidden] { display: none; } .ob .ca > h3 { margin: 0 0 10px; font-size: 18px; " + MATIERE.etiquette + " } .ob .ca > h3:empty { display: none; }",
    ".ob .li { display: flex; align-items: center; gap: 24px; min-height: 92px; } .ob .li + .li { box-shadow: 0 -1px rgba(255,255,255,.055); }",
    ".ob .ic { flex: none; width: 56px; height: 56px; border-radius: 18px; display: grid; place-items: center; color: rgb(var(--c, " + OBJET_GRIS + ")); background: rgba(var(--c, " + OBJET_GRIS + "),.13); } .ob .ic svg.i-t { width: 32px; height: 32px; } .ob .ic .oeil { width: 44px; height: 44px; border: 3.5px solid currentColor; transform: scale(.72); } .ob .ic .oeil i { width: 16px; height: 16px; background: currentColor; }",
    ".ob .tx { flex: 1; min-width: 0; } .ob .tx b { display: block; font: 500 27px var(--t-font); color: #ece7de; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .ob .tx i { display: block; font: 400 22px var(--t-font); color: #a29c92; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .ob .va { flex: none; font-size: 29px; color: #c9c3b8; " + MATIERE.num + " }",
    ".ob .li .cercle { flex: none; width: 72px; height: 72px; padding: 0; min-width: 0; border-radius: 50%; display: grid; place-items: center; font-size: 30px; " + MATIERE.rond + " }",
    // La glissière : la piste, la lumière qui la remplit, le bouton clair au bout. Le doigt peut toujours faire défiler.
    ".cur { height: 30px; border-radius: 15px; position: relative; cursor: pointer; touch-action: pan-y; " + MATIERE.piste + " } .cur::before { content: ''; position: absolute; inset: -20px 0; }",
    ".cur i { position: absolute; left: 0; top: 0; bottom: 0; min-width: 30px; border-radius: 15px; background: linear-gradient(90deg, rgba(var(--c),.35), rgb(var(--c))); box-shadow: 0 0 22px rgba(var(--c),.35); pointer-events: none; } .cur i::after { content: ''; position: absolute; right: -6px; top: -8px; width: 46px; height: 46px; border-radius: 50%; background: linear-gradient(145deg,#f4efe6,#c9c3b8); box-shadow: 0 6px 16px rgba(0,0,0,.55); }",
    // Les tuiles du bas de page : celles de la Maison.
    ".ob .g3 .tuile[hidden] { display: none; }",
    // Le segment des périodes, le grand bouton.
    ".ob .seg { display: flex; padding: 7px; border-radius: 40px; " + MATIERE.segment + " } .ob .seg button { flex: 1; min-width: 0; min-height: 0; height: 62px; padding: 0; font: 400 25px var(--t-font); border-radius: 33px; color: #a29c92; background: transparent; border: 0; box-shadow: none; position: relative; } .ob .seg button::after { content: ''; position: absolute; inset: -9px 0; } .ob .seg button.choisi { " + MATIERE.segmentChoisi + " color: #ece7de; }",
    ".ob .go { width: 100%; height: 104px; border: 0; border-radius: 52px; font: 500 34px var(--t-font); color: #1a1408; background: linear-gradient(180deg,#f0bd63,#cf9434); box-shadow: 0 14px 30px rgba(0,0,0,.4); }",
    ".ob .err { color: var(--t-amber); } .ob .ob-vide { padding: 60px 0; font-size: 28px; line-height: 1.4; color: #a29c92; text-align: center; }",
    // Dans une fenêtre d'onglet : ni titre ni « Fermer » de la fenêtre (la page a les siens, « Accueil » est dans la barre).
    ".onglet-mur.objet { padding-bottom: 0; } .onglet-mur.objet > .o-tete { display: none; } div.onglet-mur.objet > .o-corps { overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; scrollbar-width: none; " + toileFondu("104px", "var(--barre-h) - 8px") + " }",
    ".ecrans .pan.son, .ecrans .pan.reveil { padding: 0; }"
  ].join("\n");
  // La charpente. `y` : où commencent les réglages (croquis) ; `lueur` : la couleur du haut, pour une page qui a son fond.
  function toileObjet(parent, titre, y, lueur) {
    var racine = el("div", "ob", parent), o = { el: racine };
    if (lueur) { o.lueur = el("div", "lueur-page", racine); o.teinter = function (c) { o.lueur.style.setProperty("--l", c); }; o.teinter(lueur); }
    var premier = el("div", "ob-premier", racine), tete = el("div", "tete-page", premier);
    el("h2", "", tete, titre);
    o.etat = el("span", "etat", tete);
    o.haut = el("div", "ob-haut", premier); o.haut.style.height = y + "px";
    o.bas = el("div", "ob-bas", premier);
    o.suite = el("div", "ob-suite", racine);
    return o;
  }
  function toileObjetCarte(parent, titre, cls) {
    var c = el("section", "ca" + (cls ? " " + cls : ""), parent);
    el("h3", "", c, titre || "");
    return c;
  }
  // Une ligne : { icone, c, titre, sous, valeur } ; rend ses morceaux, pour les tenir à jour.
  function toileObjetLigne(parent, d) {
    var l = el("div", "li", parent), r = { el: l };
    if (d.c) l.style.setProperty("--c", d.c);
    if (d.icone) toileTrait(d.icone, el("span", "ic", l));
    var t = el("span", "tx", l); r.titre = el("b", "", t, d.titre); r.sous = el("i", "", t, d.sous || ""); r.sous.hidden = !d.sous;
    if (d.valeur != null) r.valeur = el("span", "va", l, d.valeur);
    return r;
  }
  function toileObjetTuile(parent, icone, titre, sous, c, cls, f) {
    var b = el("button", "tuile " + (cls || ""), parent), r = { el: b }; b.type = "button";
    b.style.setProperty("--c", c || OBJET_GRIS);
    toileTrait(icone, b);
    var tb = el("div", "tb", b); r.titre = el("b", "", tb, titre); r.sous = el("i", "", tb, sous || "");
    b.addEventListener("click", f);
    return r;
  }
  // Le doigt sur un objet : `sur(v, e, boite)` pendant qu'il glisse (v : 0 à 1 dans la largeur), `fin(v, e, boite)` au lâcher,
  // `rendu()` quand le navigateur le reprend pour défiler (rien n'est réglé).
  function toileGlisser(n, sur, fin, rendu) {
    var tient = false, v = 0, b = null;
    function lire(e) { b = n.getBoundingClientRect(); v = Math.max(0, Math.min(1, (e.clientX - b.left) / (b.width || 1))); return v; }
    n.addEventListener("pointerdown", function (e) { e.stopPropagation(); tient = true; try { n.setPointerCapture(e.pointerId); } catch (_) { /* rien */ } sur(lire(e), e, b); });
    n.addEventListener("pointermove", function (e) { if (tient) sur(lire(e), e, b); });
    n.addEventListener("pointerup", function (e) { if (!tient) return; tient = false; if (fin) fin(lire(e), e, b); });
    n.addEventListener("pointercancel", function () { if (!tient) return; tient = false; if (rendu) rendu(); });
    return { tient: function () { return tient; } };
  }
  // La glissière du croquis. `o.sur(v)` pendant le geste (pour l'affichage), `o.fin(v)` au lâcher seulement (pour l'envoi).
  function toileCurseur(parent, nom, c, o) {
    var g = el("div", "cur", parent), i = el("i", "", g), r = { el: g, valeur: null };
    g.style.setProperty("--c", c);
    g.setAttribute("role", "slider"); g.setAttribute("aria-label", nom); g.setAttribute("aria-valuemin", "0"); g.setAttribute("aria-valuemax", "100");
    function montrer(v) { i.style.width = v * 100 + "%"; g.setAttribute("aria-valuenow", String(Math.round(v * 100))); }
    var doigt = toileGlisser(g, function (v) { montrer(v); if (o.sur) o.sur(v); }, function (v) { r.valeur = v; montrer(v); o.fin(v); }, function () { if (r.valeur != null) montrer(r.valeur); if (o.rendu) o.rendu(); });
    r.poser = function (v) { r.valeur = v; if (!doigt.tient()) montrer(v); };
    r.tient = doigt.tient; r.montrer = montrer;
    montrer(0);
    return r;
  }
  // Amène une carte au milieu de sa page. Seul le cadre qui défile bouge : `scrollIntoView` remonterait aussi les cadres
  // parents, et le tiroir des Récents caché sous l'écran avec eux.
  function toileObjetVoir(n) {
    var c = n.closest(".pan, .o-corps, .ecran-b2"), b = n.getBoundingClientRect(), k = c.getBoundingClientRect();
    c.scrollTo({ top: c.scrollTop + b.top - k.top - (k.height - b.height) / 2, behavior: mouvementReduit() ? "auto" : "smooth" });
  }
  // Un dessin en SVG, écrit d'avance (aucune donnée du serveur n'y passe : seulement des nombres).
  function toileObjetSvg(parent, cls, vue, corps) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("class", cls); s.setAttribute("viewBox", vue); s.innerHTML = corps;
    parent.appendChild(s);
    return s;
  }
