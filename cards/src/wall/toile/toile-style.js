  // ===== la toile du mur (croquis 89) : ce que ses morceaux partagent =====
  // Le mur est un écran tactile en portrait (1080 × 1920), sans clavier ni souris :
  // chaque cible fait au moins 64 px, rien ne dépend du survol, et chaque écran a une
  // sortie au doigt toujours visible. Les animations ne touchent que transform et
  // opacity (la puce graphique de l'ordinateur du mur). Tout texte venu du plan passe par
  // textContent (el()), jamais par innerHTML.
  var TOILE_VARS = [
    ":host { --t-bg: #131211; --t-card: #1b1a18; --t-card2: #22201e; --t-line: #2c2a27; --t-fg: #ece7de; --t-dim: #9a948a; --t-mute: #6b665e;",
    "  --t-red: var(--igor-signal, #e5323b); --t-amber: #e2a94a; --t-green: #7fc79a; --t-blue: #62b6ea;",
    "  --t-font: Barlow, Rubik, system-ui, sans-serif; --t-num: Rubik, Barlow, system-ui, sans-serif;",
    "  font-family: var(--t-font); color: var(--t-fg); -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; }",
    "* { box-sizing: border-box; }",
    "[hidden] { display: none !important; }",
    "button { font: inherit; color: inherit; border: 0; background: var(--t-card2); border-radius: 16px; min-height: 64px; min-width: 64px; cursor: pointer; touch-action: manipulation; }",
    "button:active { opacity: 0.6; }",
    "button:focus-visible { outline: 3px solid var(--t-dim); outline-offset: 2px; }"
  ].join("\n");
  // Un nombre à la française : espace entre les milliers, virgule décimale, sans décimales parasites.
  function toileNombre(v) {
    if (typeof v !== "number" || !isFinite(v)) return "";
    var r = Math.round(v * 1e10) / 1e10, neg = r < 0, s = String(Math.abs(r));
    if (/e/.test(s)) s = Math.abs(r).toFixed(10).replace(/0+$/, "").replace(/\.$/, "");
    var parts = s.split("."), ent = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    return (neg ? "−" : "") + ent + (parts[1] ? "," + parts[1] : "");
  }
  // L'œil d'Igor : un anneau rouge et sa pupille ; fermé (verrou), une paupière à la place.
  function toileOeil(parent, ferme) {
    var o = el("span", "oeil" + (ferme ? " ferme" : ""), parent);
    el("i", "", o);
    return o;
  }
  var TOILE_OEIL_CSS = [
    ".oeil { flex: none; display: inline-grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; border: 4px solid var(--t-red); }",
    ".oeil i { width: 12px; height: 12px; border-radius: 50%; background: var(--t-red); }",
    ".oeil.ferme i { width: 60%; height: 4px; border-radius: 2px; }"
  ].join("\n");
