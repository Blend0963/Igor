  // ===== les pièces d'Igor (contrat v1, docs/pieces-igor.md) : ce que leurs morceaux partagent =====
  // Une pièce est dessinée partout de la même façon : la toile du mur, un fil du site, plus tard le
  // téléphone. Sa taille suit la variable CSS --igor-zoom de l'écran (2 sur le mur, 1 sur le site).
  // Tout texte venu du serveur est posé en textContent (el()), jamais en HTML.
  // Sur le mur, leurs variables (`--p-*`) valent celles de la matière du mur (croquis 175, toile-style.js) ; ailleurs
  // (un fil du site), elles gardent la palette d'avant et restent plates (ombres nulles, pas de verre).
  var PIECES_BOUTON = "background: var(--p-bouton); box-shadow: var(--p-relief-doux);";
  var PIECES_VARS = [
    ":host { --p-bg: var(--t-card, #1b1a18); --p-bg2: var(--t-card2, #22201e); --p-line: var(--t-line, #2c2a27); --p-fg: var(--t-fg, #ece7de);",
    "  --p-dim: var(--t-dim, #9a948a); --p-mute: var(--t-mute, #6b665e); --p-red: var(--igor-signal, #e5323b); --p-amber: var(--t-amber, #e2a94a); --p-green: var(--t-green, #7fc79a);",
    "  --p-turq: var(--t-teal, #4fc8bd); --p-blue: var(--t-blue, #62b6ea); --p-violet: var(--t-violet, #b79cf0); --p-z: var(--igor-zoom, 1); --p-font: Barlow, Rubik, system-ui, sans-serif; --p-num: Rubik, Barlow, system-ui, sans-serif;",
    // La matière (toile-matiere.js, préfixe « p ») : PIECES_MATIERE et PIECES_MATIERE_CSS s'appuient sur celles-ci.
    "  --p-nul: 0 0 0 0 transparent; --p-matiere: var(--t-matiere, var(--p-bg)); --p-bosse: var(--t-bosse, var(--p-bg)); --p-creux: var(--t-creux, var(--p-bg2));",
    "  --p-relief: var(--t-relief, var(--p-nul)); --p-relief-doux: var(--t-relief-doux, var(--p-nul)); --p-gorge: var(--t-gorge, var(--p-nul)); --p-gorge-fine: var(--t-gorge-fine, var(--p-nul));",
    "  --p-verre: var(--t-verre, none); --p-ombre-verre: var(--t-ombre-verre, var(--p-nul));",
    "  --p-c-ambre: var(--t-c-ambre, 226,169,74); --p-c-sarcelle: var(--t-c-sarcelle, 79,200,189); --p-c-bleu: var(--t-c-bleu, 98,182,234); --p-c-vert: var(--t-c-vert, 127,199,154);",
    "  --p-c-violet: var(--t-c-violet, 183,156,240); --p-c-rouge: var(--t-c-rouge, 229,50,59); --p-c-clair: var(--t-c-clair, 236,231,222); --p-c-neutre: var(--t-c-neutre, 154,148,138);",
    "  --p-or: var(--t-or, var(--p-amber)); --p-or-fg: var(--t-or-fg, #131211); --p-or-lueur: var(--t-or-lueur, var(--p-nul));",
    "  --p-rouge-plein: var(--t-rouge-plein, var(--p-red)); --p-rouge-lueur: var(--t-rouge-lueur, var(--p-nul));",
    "  --p-feuille: var(--t-feuille, var(--p-bg)); --p-feuille-lisere: var(--t-feuille-lisere, var(--p-line)); --p-feuille-ombre: var(--t-feuille-ombre, var(--p-nul));",
    "  --p-poignee: var(--t-poignee, var(--p-line)); --p-voile: var(--t-voile, rgba(0,0,0,.6)); --p-choisi-fg: var(--t-choisi-fg, #131211); --p-choisi-voile: var(--t-choisi-voile, var(--p-bg2));",
    // Le fond d'un bouton : la bosse sur le mur ; ailleurs, la teinte d'avant (un bouton doit se voir sur sa carte).
    "  --p-bouton: var(--t-bosse, var(--p-bg2));",
    "  --p-flottant: var(--t-flottant, var(--p-bg)); --p-marge-ombre: var(--t-marge-ombre, 0px); --p-inter-haut: calc(22px * var(--p-z)); --p-inter-bas: calc(10px * var(--p-z));",
    "  --p-r-carte: calc(18px * var(--p-z)); --p-r-tuile: calc(15px * var(--p-z)); --p-r-feuille: calc(22px * var(--p-z)); --p-r-bloc: calc(13px * var(--p-z)); --p-r-petit: calc(6px * var(--p-z));",
    "  display: block; font-family: var(--p-font); color: var(--p-fg); font-size: calc(15px * var(--p-z)); line-height: 1.35; -webkit-tap-highlight-color: transparent; }",
    "* { box-sizing: border-box; }",
    "[hidden] { display: none !important; }",
    // Le bouton d'une pièce (PIECES_BOUTON) : en relief doux sur le mur, plat ailleurs. Un bouton sans fond l'annule (`box-shadow: none`).
    "button { font: inherit; color: inherit; border: 0; " + PIECES_BOUTON + " border-radius: calc(10px * var(--p-z)); min-height: calc(36px * var(--p-z)); padding: 0 calc(14px * var(--p-z)); cursor: pointer; touch-action: manipulation; }",
    "button:disabled { opacity: 0.45; cursor: default; }",
    "button:not(:disabled):active { opacity: var(--t-appui-opacite, 0.6); }",
    "button:focus-visible { outline: 2px solid var(--p-dim); outline-offset: 2px; }",
    ".dim { color: var(--p-dim); }",
    ".num { font-family: var(--p-num); font-variant-numeric: tabular-nums; }"
  ].join("\n");
  // Les pièces communes de la matière pour une pièce partagée : les déclarations (PIECES_MATIERE.carte, .tuile, .verre…)
  // et les classes `.m-*`, aux cotes du mur ramenées au zoom de la pièce. Mode d'emploi : en tête de toile-matiere.js.
  var PIECES_MATIERE = toileMatiere("p");
  var PIECES_MATIERE_CSS = toileMatiereCss("p", "var(--p-z) / 2");
  // Les boutons d'une pièce et de la suite (pieces-boutons.js) : posés hors de l'ombre des pièces,
  // dans la toile du mur, dans <igor-composition> ou dans une page : leur style va avec eux.
  var PIECES_BOUTONS_CSS = [
    ".p-boutons { display: flex; flex-wrap: wrap; gap: calc(8px * var(--igor-zoom, 1)); align-items: center; }",
    ".p-boutons button { font: inherit; font-size: calc(14px * var(--igor-zoom, 1)); color: var(--t-fg, #ece7de); background: var(--t-bosse, var(--t-card2, #22201e)); box-shadow: var(--t-relief-doux, none); border: 1px solid var(--t-line, #2c2a27);",
    "  border-radius: calc(18px * var(--igor-zoom, 1)); min-height: calc(36px * var(--igor-zoom, 1)); padding: 0 calc(14px * var(--igor-zoom, 1)); cursor: pointer; touch-action: manipulation; }",
    ".p-boutons button:disabled { opacity: 0.45; cursor: default; }",
    ".p-boutons button.action::before { content: '⚡ '; color: var(--t-amber, #e2a94a); }",
    ".p-boutons button.demande::before { content: '✦ '; color: var(--t-teal, #4fc8bd); }",
    ".p-boutons button.oui { background: var(--t-rouge-plein, var(--igor-signal, #e5323b)); box-shadow: none; border-color: transparent; color: #fff; }",
    ".p-boutons .p-etat { color: var(--t-dim, #9a948a); font-size: calc(13px * var(--igor-zoom, 1)); }",
    ".p-boutons .p-etat.err { color: var(--t-amber, #e2a94a); }"
  ].join("\n");
  // Un texte du serveur, borné, sans caractères de contrôle.
  function piecesTexte(v, n) {
    return String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").slice(0, n || 200);
  }
  // Un nombre à la française (espace des milliers, virgule), ou « — ».
  function piecesNombre(v, dec) {
    if (typeof v !== "number" || !isFinite(v)) return "—";
    var p = Math.pow(10, dec == null ? 1 : dec);
    return (Math.round(v * p) / p).toLocaleString("fr-FR");
  }
  // Une demande au site : JSON, même origine, délai borné ; rend { status, corps } et ne jette jamais.
  function piecesDemander(url, corps) {
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, 15000);
    var init = { credentials: "same-origin", cache: "no-store", signal: c.signal, headers: { "X-Igor-Site": "1" } };
    if (corps !== undefined) { init.method = "POST"; init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(corps); }
    return fetch(url, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) { return { status: r.status, corps: b && typeof b === "object" ? b : {} }; });
    }, function () { return { status: 0, corps: {} }; }).finally(function () { clearTimeout(t); });
  }
