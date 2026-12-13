  // ===== les pièces d'Igor (contrat v1, docs/pieces-igor.md) : ce que leurs morceaux partagent =====
  // Une pièce est dessinée partout de la même façon : la toile du mur, un fil du site, plus tard le
  // téléphone. Sa taille suit la variable CSS --igor-zoom de l'écran (2 sur le mur, 1 sur le site).
  // Tout texte venu du serveur est posé en textContent (el()), jamais en HTML.
  var PIECES_VARS = [
    ":host { --p-bg: var(--t-card, #1b1a18); --p-bg2: var(--t-card2, #22201e); --p-line: var(--t-line, #2c2a27); --p-fg: var(--t-fg, #ece7de);",
    "  --p-dim: var(--t-dim, #9a948a); --p-mute: var(--t-mute, #6b665e); --p-red: var(--igor-signal, #e5323b); --p-amber: #e2a94a; --p-green: #7fc79a;",
    "  --p-turq: #4cc4b4; --p-blue: #62b6ea; --p-z: var(--igor-zoom, 1); --p-font: Barlow, Rubik, system-ui, sans-serif; --p-num: Rubik, Barlow, system-ui, sans-serif;",
    "  display: block; font-family: var(--p-font); color: var(--p-fg); font-size: calc(15px * var(--p-z)); line-height: 1.35; -webkit-tap-highlight-color: transparent; }",
    "* { box-sizing: border-box; }",
    "[hidden] { display: none !important; }",
    "button { font: inherit; color: inherit; border: 0; background: var(--p-bg2); border-radius: calc(10px * var(--p-z)); min-height: calc(36px * var(--p-z)); padding: 0 calc(14px * var(--p-z)); cursor: pointer; touch-action: manipulation; }",
    "button:disabled { opacity: 0.45; cursor: default; }",
    "button:not(:disabled):active { opacity: 0.6; }",
    "button:focus-visible { outline: 2px solid var(--p-dim); outline-offset: 2px; }",
    ".dim { color: var(--p-dim); }",
    ".num { font-family: var(--p-num); font-variant-numeric: tabular-nums; }"
  ].join("\n");
  // Les boutons d'une pièce et de la suite (pieces-boutons.js) : posés hors de l'ombre des pièces,
  // dans la toile du mur, dans <igor-composition> ou dans une page : leur style va avec eux.
  var PIECES_BOUTONS_CSS = [
    ".p-boutons { display: flex; flex-wrap: wrap; gap: calc(8px * var(--igor-zoom, 1)); align-items: center; }",
    ".p-boutons button { font: inherit; font-size: calc(14px * var(--igor-zoom, 1)); color: var(--t-fg, #ece7de); background: var(--t-card2, #22201e); border: 1px solid var(--t-line, #2c2a27);",
    "  border-radius: calc(18px * var(--igor-zoom, 1)); min-height: calc(36px * var(--igor-zoom, 1)); padding: 0 calc(14px * var(--igor-zoom, 1)); cursor: pointer; touch-action: manipulation; }",
    ".p-boutons button:disabled { opacity: 0.45; cursor: default; }",
    ".p-boutons button.action::before { content: '⚡ '; color: var(--t-amber, #e2a94a); }",
    ".p-boutons button.demande::before { content: '✦ '; color: var(--t-turq, #4cc4b4); }",
    ".p-boutons button.oui { background: var(--igor-signal, #e5323b); border-color: transparent; color: #fff; }",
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
