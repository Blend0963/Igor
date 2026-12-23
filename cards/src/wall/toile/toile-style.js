  // ===== la toile du mur (croquis 89) : ce que ses morceaux partagent =====
  // Le mur est un écran tactile en portrait (1080 × 1920), sans clavier ni souris :
  // chaque cible fait au moins 64 px, rien ne dépend du survol, et chaque écran a une
  // sortie au doigt toujours visible. Les animations ne touchent que transform et
  // opacity (la puce graphique de l'ordinateur du mur). Tout texte venu du plan passe par
  // textContent (el()), jamais par innerHTML.
  // La matière du mur (croquis 175, « verre et relief ») : ses variables sont ici, ses pièces communes (carte, tuile,
  // verre allumé, boutons, creux, feuille…) dans toile-matiere.js, qui dit comment un écran s'en sert.
  var TOILE_VARS = [
    // Les valeurs sont celles de `matiere.css` du croquis 175, les ombres à l'échelle du mur (doublées).
    // Le fond : la matière, unie. Plus de halo fixe (croquis 177) : les lueurs du fond sont des calques à part
    // (toile-lueurs.js), qui ne s'allument que pour dire la maison. `--t-fond` est le fond d'un écran qui couvre la
    // toile (la conversation, un onglet, le Bureau) ; `--t-bg` la teinte de la matière. `--t-card` et `--t-card2`
    // restent des couleurs unies (les deux bouts de la bosse).
    ":host { --t-matiere: #202020; --t-hi: rgba(255,255,255,.055); --t-lo: rgba(0,0,0,.52);",
    "  --t-bg: #202020; --t-fond: var(--t-matiere);",
    "  --t-card: #292929; --t-card2: #343434; --t-line: rgba(255,255,255,.075); --t-fg: #ece7de; --t-dim: #a29c92; --t-mute: #6f6a62;",
    "  --t-red: var(--igor-signal, #e5323b); --t-amber: #e2a94a; --t-green: #7fc79a; --t-blue: #62b6ea; --t-teal: #4fc8bd; --t-violet: #b79cf0;",
    "  --t-barre: rgba(32, 32, 32, 0.96);",
    // Le relief : une bosse éclairée à 145°, deux ombres (sombre en bas à droite, claire en haut à gauche) ; le creux.
    "  --t-bosse: linear-gradient(145deg, #343434, #292929); --t-creux: #171717;",
    "  --t-relief: 12px 12px 28px var(--t-lo), -10px -10px 24px var(--t-hi); --t-relief-doux: 8px 8px 18px var(--t-lo), -6px -6px 16px var(--t-hi);",
    "  --t-gorge: inset 8px 8px 18px var(--t-lo), inset -6px -6px 14px var(--t-hi); --t-gorge-fine: inset 1px 1px 2px rgba(0,0,0,.7), inset -1px -1px 1px var(--t-hi);",
    // Le verre allumé : son voile et son ombre portée. Pas de reflet clair en haut (le « trait » des retours du
    // 22 décembre : rogné, il remplaçait l'ombre du haut). Le halo, le liseré et la lueur dépendent de la couleur de
    // l'appareil (`--c`) : ils sont écrits dans la pièce (toile-matiere.js), pas ici, parce qu'une variable posée sur
    // :host ne voit pas le `--c` d'une tuile.
    "  --t-verre: linear-gradient(160deg, rgba(255,255,255,.15), rgba(255,255,255,.04)); --t-ombre-verre: 0 16px 30px -14px rgba(0,0,0,.7);",
    // Le verre flottant (ce qui passe par-dessus un contenu : barre, bandeau, question, fenêtre) : dense, presque
    // opaque, pour se lire sans flou. `--t-barre` est sa teinte de fond.
    "  --t-flottant: var(--t-verre), var(--t-barre);",
    // La place qu'il faut aux ombres d'une pièce en relief : un conteneur qui défile ou qui découpe garde cette marge.
    "  --t-marge-ombre: 40px;",
    // L'intertitre : jamais collé à la carte du dessus (dont l'ombre descend de 40 px) ni à celle du dessous.
    "  --t-inter-haut: 44px; --t-inter-bas: 20px;",
    // Les couleurs d'appareil, en triplets pour rgba(var(--c), …). Une seule sarcelle (#4fc8bd) : le ventilateur allumé.
    "  --t-c-ambre: 226,169,74; --t-c-sarcelle: 79,200,189; --t-c-bleu: 98,182,234; --t-c-vert: 127,199,154; --t-c-violet: 183,156,240; --t-c-rouge: 229,50,59;",
    "  --t-c-clair: 236,231,222; --t-c-neutre: 154,148,138;",
    "  --t-c-lumiere: var(--t-c-ambre); --t-c-ventilateur: var(--t-c-sarcelle); --t-c-ecran: var(--t-c-ambre); --t-c-media: var(--t-c-violet); --t-c-securite: var(--t-c-vert);",
    // Les boutons pleins : le principal (ambre) et le rouge (Igor, « Stop », une action à risque).
    "  --t-or: linear-gradient(145deg, #f0bd62, #c98f33); --t-or-fg: #1a1408; --t-or-lueur: 0 0 22px -4px rgba(226,169,74,.45);",
    "  --t-rouge-plein: linear-gradient(180deg, #ef4049, #d42630); --t-rouge-lueur: 0 14px 30px -10px rgba(229,50,59,.7);",
    // La feuille du bas et son voile ; l'état « choisi » (puce pleine claire, segment voilé de clair).
    "  --t-feuille: linear-gradient(180deg, #2a2a2a, #181818); --t-feuille-lisere: rgba(255,255,255,.12); --t-feuille-ombre: 0 -40px 80px rgba(0,0,0,.6);",
    "  --t-poignee: rgba(255,255,255,.18); --t-voile: rgba(8,9,10,.62); --t-choisi-fg: #141516; --t-choisi-voile: rgba(255,255,255,.1);",
    // Les rayons : carte, tuile, feuille (et zone d'Igor), bouton rectangulaire, pastille.
    "  --t-r-carte: 36px; --t-r-tuile: 30px; --t-r-feuille: 44px; --t-r-bloc: 26px; --t-r-petit: 12px;",
    "  --t-font: Barlow, Rubik, system-ui, sans-serif; --t-num: Rubik, Barlow, system-ui, sans-serif;",
    "  font-family: var(--t-font); color: var(--t-fg); -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; }",
    "* { box-sizing: border-box; }",
    "[hidden] { display: none !important; }",
    "button { font: inherit; color: inherit; border: 0; background: var(--t-card2); border-radius: 16px; min-height: 64px; min-width: 64px; cursor: pointer; touch-action: manipulation; }",
    // L'appui est dit par le mouvement commun (toile-mouvement.js : le bouton s'enfonce), pas par une transparence ;
    // les pièces partagées, qui pâlissent sous le doigt ailleurs que sur le mur, lisent cette variable.
    ":host { --t-appui-opacite: 1; }",
    "button:focus-visible { outline: 3px solid var(--t-dim); outline-offset: 2px; }",
    // 0.90.2 : aucune barre de défilement visible, le défilement au doigt reste.
    "*, *::before, *::after { scrollbar-width: none; } *::-webkit-scrollbar { display: none; width: 0; height: 0; }"
  ].join("\n");
  // « Choisi » et « fort » (réparation du 13 décembre 2026) : un seul style partout, sans inversion en blanc.
  // Le fond des cartes, une bordure claire de 2 px, le texte clair en graisse 600 : la bascule Maison/Travail,
  // les puces et les onglets de Maison, les boutons « forts » du Bureau et des Pages, « Désépingler ».
  var TOILE_CHOISI = "background: var(--t-card2); color: var(--t-fg); border: 2px solid var(--t-fg); font-weight: 600;";
  // Le bandeau commun d'une panne : discret, sur l'écran concerné, avec « Réessayer ». « Vide » n'est pas « en panne ».
  // Sa matière (une plaque en relief doux, au liseré ambre ; son bouton en pilule) est une pièce commune : `panne`,
  // dans toile-matiere.js (MATIERE_CSS, posée avant cette feuille) ; ici, sa disposition seulement.
  var TOILE_PANNE_CSS = [
    ".panne { display: flex; align-items: center; gap: 16px; padding: 8px 10px 8px 22px; margin: 0 0 16px; min-height: 80px; border-radius: var(--t-r-bloc); font-size: 24px; }",
    ".panne::before { content: ''; flex: none; width: 12px; height: 12px; border-radius: 50%; background: var(--t-amber); }",
    ".panne span { flex: 1; min-width: 0; }",
    ".panne button { flex: none; min-height: 64px; padding: 0 26px; font-size: 24px; font-weight: 500; border-radius: 32px; }"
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
  // Un pictogramme plein sur 24 × 24 (chemin SVG constant du code, jamais un texte venu du serveur).
  // Le titre d'un écran entier (la Maison du croquis 175) et celui d'un panneau (la feuille d'options) : fins, sans pictogramme.
  var TOILE_TITRE = "margin: 0; font: 300 68px/80px var(--t-font); letter-spacing: -.015em; color: var(--t-fg);";
  var TOILE_TITRE_PANNEAU = "margin: 0; font: 300 46px/1.15 var(--t-font); letter-spacing: -.01em; color: var(--t-fg);";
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
