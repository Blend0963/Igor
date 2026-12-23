  // ----- la tuile d'un appareil de la Maison (croquis 175, planche C) : elle dit l'état vrai -----
  // Haute, le pictogramme au trait en haut, le nom et l'état en bas ; la barre d'intensité (ou de vitesse) au ras du bas ;
  // un volet dessiné à sa position ; un appareil qui n'a que sa source et son allumage prend toute la largeur avec ses
  // deux boutons ; ce qui joue prend deux colonnes, avec sa barre d'avancement. Tout vient du site (GET /toile/maison/…).
  var TOILE_TUILE_CSS = [
    ".maison .liste.tuiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-flow: dense; gap: 16px; }",
    ".maison .liste.tuiles > .vide, .maison .liste.tuiles > .panne { grid-column: 1 / -1; }",
    ".maison .app { position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 190px; overflow: hidden; " + MATIERE.tuile + " border-radius: 30px; }",
    ".maison .app.light { --c: var(--t-c-lumiere); } .maison .app.fan { --c: var(--t-c-ventilateur); } .maison .app.media_player { --c: var(--t-c-ecran); } .maison .app.media_player.lecture { --c: var(--t-c-media); }",
    ".maison .app.alarm_control_panel { --c: var(--t-c-securite); } .maison .app.alerte { --c: var(--t-c-rouge); }",
    // Un volet n'est ni allumé ni éteint : sa tuile reste une plaque, son dessin dit où il en est.
    ".maison .app.on:not(.cover), .maison .app.alerte { " + MATIERE.verre + " border-radius: 30px; }",
    ".maison .app.lecture { grid-column: span 2; } .maison .app.large, .maison .app.ouverte { grid-column: 1 / -1; }",
    ".maison .app .tuile { flex: 1; display: flex; flex-direction: column; align-items: flex-start; justify-content: space-between; gap: 14px; width: 100%; height: auto; min-width: 0; padding: 22px 22px 20px; background: transparent; border: 0; box-shadow: none; text-align: left; color: var(--t-fg); border-radius: 30px; }",
    ".maison .app .tuile > svg.i-t { font-size: 40px; color: var(--t-dim); } .maison .app.on:not(.cover) .tuile > svg.i-t, .maison .app.alerte .tuile > svg.i-t { color: rgb(var(--c, var(--t-c-ambre))); }",
    ".maison .app .lam { position: relative; flex: none; width: 44px; height: 44px; border-radius: 8px; border: 2px solid var(--t-mute); overflow: hidden; box-sizing: border-box; } .maison .app .lam i { position: absolute; inset: 0; background: repeating-linear-gradient(180deg, var(--t-dim) 0 5px, transparent 5px 8px); }",
    ".maison .app .tx { display: block; width: 100%; min-width: 0; }",
    ".maison .app .nom { display: block; font: 500 24px/29px var(--t-font); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".maison .app .etat { display: block; font-size: 20px; line-height: 32px; color: var(--t-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".maison .app.on:not(.cover) .etat, .maison .app.alerte .etat { " + MATIERE.verreTexte + " }",
    ".maison .app .tuile .p-etat { display: block; margin: 0; font-size: 20px; } .maison .app .tuile .p-etat:empty { display: none; }",
    ".maison .app .jauge { position: absolute; left: 0; right: 0; bottom: 0; height: 5px; pointer-events: none; " + MATIERE.creuxFin + " } .maison .app .jauge i, .maison .app .prog i { display: block; width: 100%; height: 100%; transform-origin: 0 50%; background: rgb(var(--c, var(--t-c-ambre))); }",
    ".maison .app .prog { display: block; height: 5px; margin-top: 12px; border-radius: 3px; overflow: hidden; background: rgba(255,255,255,.1); } .maison .app .prog i { border-radius: 3px; }",
    // Le vidéoprojecteur : une rangée, ses deux boutons à droite.
    ".maison .app.large { flex-direction: row; align-items: center; min-height: 0; } .maison .app.large .tuile { flex-direction: row; align-items: center; justify-content: flex-start; gap: 22px; min-height: 122px; padding: 24px 0 24px 26px; } .maison .app.large .tuile > svg.i-t { font-size: 52px; } .maison .app.large .nom { font-size: 28px; line-height: 34px; }",
    ".maison .app .cmd { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; padding: 0 22px 22px; } .maison .app.large .cmd { flex: none; gap: 22px; padding: 24px 26px 24px 22px; } .maison .app.app.large .cmd button { font-size: 20px; }",
    ".maison .app .cmd button { min-height: 72px; padding: 0 30px; font: 500 25px var(--t-font); border-radius: 36px; color: var(--t-fg); " + MATIERE.pilule + " }"
  ].join("\n");
  // Les pictogrammes, par domaine ; un lecteur qui est une enceinte (sa classe, ou son nom) a le sien.
  var TOILE_TUILE_TRAITS = { light: "lampe", fan: "ventilo", media_player: "ecran", lock: "cadenas", alarm_control_panel: "bouclier", "switch": "prise", input_boolean: "prise", vacuum: "aspi", climate: "thermo", scene: "etincelle", script: "etincelle", input_button: "etincelle", button: "etincelle", cover: "volet" };
  function toileTuileTrait(a) {
    if (a.domaine === "media_player" && (a.classe === "speaker" || /enceinte|speaker|sono\b|musique/i.test(a.nom || ""))) return "enceinte";
    return TOILE_TUILE_TRAITS[a.domaine] || "mesure";
  }
  // « éteinte » pour une lampe, « éteint » pour un plafonnier.
  function toileTuileAccord(nom, mot) { return /^(allumé|éteint|ouvert|fermé|verrouillé|déverrouillé)$/.test(mot) && /^(la |l['’])?(lampe|lumière|guirlande|applique|suspension|veilleuse|télé|console|enceinte|prise|cafetière|bouilloire|porte|serrure|barrière|ampoule)\b/i.test(nom || "") ? mot + "e" : mot; }
  // La ligne d'état : « 62 % · blanc chaud », « vitesse 50 % », « ouvert à 65 % », « à la base · 100 % », « HDMI 1 », ce qui joue.
  function toileTuileEtat(a, nom) {
    // Jamais une date brute : le serveur la dit en clair (« il y a 2 h »).
    if (a.depuis) return "lancée " + a.depuis;
    if (/^\d{4}-\d\d-\d\d/.test(a.etat)) return "";
    // Un capteur : sa valeur écrite par le site (« 35 Mo », « 0,4 % »), sinon l'état et l'unité.
    if (a.valeur) return a.valeur;
    if (a.unite) return a.etat + " " + a.unite;
    var n = typeof a.niveau === "number" ? a.niveau + " %" : "", mot = toileTuileAccord(nom, TOILE_ETATS[a.etat] || a.etat), l = [];
    if (a.domaine === "light" && a.etat === "on") l = n || a.teinte ? [n, a.teinte] : [mot];
    else if (a.domaine === "fan" && a.etat === "on" && n) l = ["vitesse " + n];
    else if (a.domaine === "cover" && a.etat === "open" && n && a.niveau < 100) l = [mot + " à " + n];
    else if (a.domaine === "media_player" && a.joue) l = [a.joue, n];
    else if (a.domaine === "media_player" && a.etat !== "off") l = [mot, a.source, a.options === "source" ? "" : n];
    else l = [mot, a.etat === "off" || a.domaine === "cover" ? "" : n];
    return l.filter(Boolean).join(" · ");
  }
  // Un appareil qui n'offre que son allumage et sa source : une rangée, ses boutons toujours là.
  function toileTuileLarge(a) {
    var j = a.jetons || {};
    return a.domaine === "media_player" && a.options === "source" && !Object.keys(j).some(function (k) { return k !== "allumer" && k !== "eteindre"; });
  }
  function toileTuileProgres(parent, cls, part) { var b = el("span", cls, parent), i = el("i", "", b); b.setAttribute("aria-hidden", "true"); i.style.transform = "scaleX(" + Math.max(0, Math.min(1, part)).toFixed(4) + ")"; return i; }
  // Remplit le bouton `t` de la tuile `l` ; rend la ligne où se dit un échec.
  function toileTuileRemplir(l, t, a, nom, on) {
    if (a.domaine === "cover" && typeof a.niveau === "number") {
      var lam = el("span", "lam", t), i = el("i", "", lam);
      i.style.transform = "translateY(" + -a.niveau + "%)";
    } else toileTrait(toileTuileTrait(a), t);
    var tx = el("span", "tx", t);
    el("span", "nom", tx, nom);
    var te = a.ligne === false ? "" : toileTuileEtat(a, nom);
    if (te) el("span", "etat" + (a.joue ? " joue" : ""), tx, te);
    if (on && a.avancement && a.avancement.duree > 0) {
      var p = a.avancement, b = toileTuileProgres(tx, "prog", p.position / p.duree);
      b.dataset.position = p.position; b.dataset.duree = p.duree; b.dataset.a = Date.now();
    }
    if (on && (a.domaine === "light" || a.domaine === "fan") && typeof a.niveau === "number") toileTuileProgres(l, "jauge", a.niveau / 100);
    return el("span", "p-etat", tx);
  }
  // La barre d'un morceau avance d'elle-même entre deux lectures (la position et la durée du lecteur, le temps passé).
  function toileTuileAvancer(racine) {
    racine.querySelectorAll(".prog i[data-duree]").forEach(function (b) {
      b.style.transform = "scaleX(" + Math.min(1, (Number(b.dataset.position) + (Date.now() - Number(b.dataset.a)) / 1000) / Number(b.dataset.duree)).toFixed(4) + ")";
    });
  }
