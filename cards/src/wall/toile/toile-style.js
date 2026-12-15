  // ===== la toile du mur (croquis 89) : ce que ses morceaux partagent =====
  // Le mur est un écran tactile en portrait (1080 × 1920), sans clavier ni souris :
  // chaque cible fait au moins 64 px, rien ne dépend du survol, et chaque écran a une
  // sortie au doigt toujours visible. Les animations ne touchent que transform et
  // opacity (la puce graphique de l'ordinateur du mur). Tout texte venu du plan passe par
  // textContent (el()), jamais par innerHTML.
  var TOILE_VARS = [
    // Palette du croquis 134 (0.90.0) : le fond en dégradé bleu nuit (`--t-fond`, la toile et ses grands écrans),
    // `--t-bg` sa teinte du bas (fondus), la barre presque opaque, et le turquoise des tracés.
    ":host { --t-bg: #161819; --t-fond: linear-gradient(172deg, #2a3038 0%, #1f242a 40%, #181b1f 75%, #151719 100%);",
    "  --t-card: #1b1a18; --t-card2: #22201e; --t-line: #2c2a27; --t-fg: #ece7de; --t-dim: #9a948a; --t-mute: #6b665e;",
    "  --t-red: var(--igor-signal, #e5323b); --t-amber: #e2a94a; --t-green: #7fc79a; --t-blue: #62b6ea; --t-teal: #4fc8bd;",
    "  --t-barre: rgba(27, 26, 24, 0.96);",
    "  --t-font: Barlow, Rubik, system-ui, sans-serif; --t-num: Rubik, Barlow, system-ui, sans-serif;",
    "  font-family: var(--t-font); color: var(--t-fg); -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; }",
    "* { box-sizing: border-box; }",
    "[hidden] { display: none !important; }",
    "button { font: inherit; color: inherit; border: 0; background: var(--t-card2); border-radius: 16px; min-height: 64px; min-width: 64px; cursor: pointer; touch-action: manipulation; }",
    "button:active { opacity: 0.6; }",
    "button:focus-visible { outline: 3px solid var(--t-dim); outline-offset: 2px; }",
    // 0.90.2 : aucune barre de défilement visible, le défilement au doigt reste.
    "*, *::before, *::after { scrollbar-width: none; } *::-webkit-scrollbar { display: none; width: 0; height: 0; }"
  ].join("\n");
  // « Choisi » et « fort » (réparation du 13 décembre 2026) : un seul style partout, sans inversion en blanc.
  // Le fond des cartes, une bordure claire de 2 px, le texte clair en graisse 600 : la bascule Maison/Travail,
  // les puces et les onglets de Maison, les boutons « forts » du Bureau et des Pages, « Désépingler ».
  var TOILE_CHOISI = "background: var(--t-card2); color: var(--t-fg); border: 2px solid var(--t-fg); font-weight: 600;";
  // Le bandeau commun d'une panne : discret, sur l'écran concerné, avec « Réessayer ». « Vide » n'est pas « en panne ».
  var TOILE_PANNE_CSS = [
    ".panne { display: flex; align-items: center; gap: 16px; padding: 8px 10px 8px 22px; margin: 0 0 16px; min-height: 80px; border: 1px solid var(--t-line); border-radius: 22px; background: var(--t-card); color: var(--t-dim); font-size: 24px; }",
    ".panne::before { content: ''; flex: none; width: 12px; height: 12px; border-radius: 50%; background: var(--t-amber); }",
    ".panne span { flex: 1; min-width: 0; }",
    ".panne button { flex: none; min-height: 64px; padding: 0 26px; font-size: 24px; border-radius: 32px; color: var(--t-fg); }"
  ].join("\n");
  var TOILE_PANNE = "La maison ne répond pas";
  function toilePanneDe(parent) {
    for (var i = 0; i < parent.children.length; i++) if (parent.children[i].classList.contains("panne")) return parent.children[i];
    return null;
  }
  // Pose (ou remet) le bandeau en tête de `parent` ; `reessayer` : ce que fait le bouton.
  function toilePanne(parent, reessayer, texte) {
    var b = toilePanneDe(parent);
    if (!b) { b = el("div", "panne", null); parent.insertBefore(b, parent.firstChild); }
    b.replaceChildren();
    b.setAttribute("role", "status");
    el("span", "", b, texte || TOILE_PANNE);
    if (reessayer) {
      var r = el("button", "", b, "Réessayer"); r.type = "button";
      r.addEventListener("click", function () { reessayer(); });
    }
    return b;
  }
  function toilePanneOter(parent) { var b = toilePanneDe(parent); if (b) b.remove(); }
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
  // Le fondu au-dessus de la barre (0.93.1 pour les écrans de l'accueil, 0.94.0 pour tous les autres) : un écran qui défile
  // s'arrête juste au-dessus de la barre ; sa dernière hauteur s'efface vers `--t-bg` (la teinte du bas du fond) au lieu
  // d'être coupée net. Le voile ne reçoit aucun toucher. Les conteneurs qui défilent eux-mêmes (écrans de B2, réponse
  // d'Igor, Homelab) le portent par un ::after collant, au bas de leur défilement, et gardent assez de marge basse pour que
  // la fin du contenu reste nette ; la grande fenêtre d'un onglet (Réglages, Agenda… dans un cadre, Météo, Mises à jour)
  // le porte sur son corps. Les fenêtres flottantes, aux coins arrondis, n'atteignent pas le bord : elles n'en ont pas.
  var TOILE_FONDU_CSS = [
    ".ecran-b2 > .bas { padding-bottom: 58px; }",
    ".ecran-b2::after { content: ''; position: sticky; bottom: 0; flex: none; height: 44px; margin-top: -44px; background: linear-gradient(to bottom, transparent, var(--t-bg)); pointer-events: none; z-index: 5; }",
    ".vue { padding-bottom: 56px; }",
    ".vue::after { content: ''; position: sticky; bottom: 0; flex: none; height: 48px; margin-top: -70px; background: linear-gradient(to bottom, transparent, var(--t-bg)); pointer-events: none; z-index: 5; }",
    ".homelab .hl-corps { padding-bottom: 48px; }",
    ".homelab .hl-corps::after { content: ''; position: sticky; bottom: 0; flex: none; height: 48px; margin-top: -68px; background: linear-gradient(to bottom, transparent, var(--t-bg)); pointer-events: none; z-index: 5; }",
    ".onglet-mur .o-corps::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 64px; background: linear-gradient(to bottom, transparent, var(--t-bg)); pointer-events: none; z-index: 3; }"
  ].join("\n");
  // Un pictogramme plein sur 24 × 24 (chemin SVG constant du code, jamais un texte venu du serveur).
  function toilePicto(d, parent, cls) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
    if (cls) s.setAttribute("class", cls);
    var p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", d); p.setAttribute("fill-rule", "evenodd");
    s.appendChild(p);
    if (parent) parent.appendChild(s);
    return s;
  }
