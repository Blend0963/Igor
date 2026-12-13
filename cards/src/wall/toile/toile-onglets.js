  // ----- « Tout » : les onglets du mur (conception « le mur complet », lot L4) -----
  // Un bouton « Tout » de la barre ouvre la grille des onglets (contrat-onglets : maison, homelab, explorer,
  // musique, meteo, agenda, notes, rappels, fils, memoire, sante, sport, couts, reglages, pages). Chaque onglet
  // s'ouvre en grande fenêtre au-dessus de la barre : les pages du propriétaire sont celles du site, servies par
  // la porte du mur (/site/app/mur/onglets/<page>, clé présente seulement : le serveur refuse sinon) dans un
  // cadre de 720 px agrandi (mise en page du téléphone, cibles plus grandes) ; Maison, Explorer, Musique, Pages
  // et Homelab ouvrent l'écran du mur ; Météo, sa météo détaillée (toile-meteo.js).
  // API : window.igorMur.ouvrirOnglet(id), window.igorMur.enregistrerOnglet(id, fn) (Homelab, fourni par L2),
  // l'événement « igor-mur-onglet » (detail.id), la pièce `onglet` (donnees.onglet). Un id inconnu : rien ;
  // verrou ou alarme : rien.
  // Les pictogrammes des onglets : tracés de Material Design Icons (@mdi/js, licence Apache 2.0), ceux du site.
  var ONGLETS_ICONES = {
    maison: "M12 5.69L17 10.19V18H15V12H9V18H7V10.19L12 5.69M12 3L2 12H5V20H11V14H13V20H19V12H22",
    homelab: "M13,19H14A1,1 0 0,1 15,20H22V22H15A1,1 0 0,1 14,23H10A1,1 0 0,1 9,22H2V20H9A1,1 0 0,1 10,19H11V17H4A1,1 0 0,1 3,16V12A1,1 0 0,1 4,11H20A1,1 0 0,1 21,12V16A1,1 0 0,1 20,17H13V19M4,3H20A1,1 0 0,1 21,4V8A1,1 0 0,1 20,9H4A1,1 0 0,1 3,8V4A1,1 0 0,1 4,3M9,7H10V5H9V7M9,15H10V13H9V15M5,5V7H7V5H5M5,13V15H7V13H5Z",
    explorer: "M7,17L10.2,10.2L17,7L13.8,13.8L7,17M12,11.1A0.9,0.9 0 0,0 11.1,12A0.9,0.9 0 0,0 12,12.9A0.9,0.9 0 0,0 12.9,12A0.9,0.9 0 0,0 12,11.1M12,2A10,10 0 0,1 22,12A10,10 0 0,1 12,22A10,10 0 0,1 2,12A10,10 0 0,1 12,2M12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20A8,8 0 0,0 20,12A8,8 0 0,0 12,4Z",
    musique: "M21,3V15.5A3.5,3.5 0 0,1 17.5,19A3.5,3.5 0 0,1 14,15.5A3.5,3.5 0 0,1 17.5,12C18.04,12 18.55,12.12 19,12.34V6.47L9,8.6V17.5A3.5,3.5 0 0,1 5.5,21A3.5,3.5 0 0,1 2,17.5A3.5,3.5 0 0,1 5.5,14C6.04,14 6.55,14.12 7,14.34V6L21,3Z",
    meteo: "M12.74,5.47C15.1,6.5 16.35,9.03 15.92,11.46C17.19,12.56 18,14.19 18,16V16.17C18.31,16.06 18.65,16 19,16A3,3 0 0,1 22,19A3,3 0 0,1 19,22H6A4,4 0 0,1 2,18A4,4 0 0,1 6,14H6.27C5,12.45 4.6,10.24 5.5,8.26C6.72,5.5 9.97,4.24 12.74,5.47M11.93,7.3C10.16,6.5 8.09,7.31 7.31,9.07C6.85,10.09 6.93,11.22 7.41,12.13C8.5,10.83 10.16,10 12,10C12.7,10 13.38,10.12 14,10.34C13.94,9.06 13.18,7.86 11.93,7.3M13.55,3.64C13,3.4 12.45,3.23 11.88,3.12L14.37,1.82L15.27,4.71C14.76,4.29 14.19,3.93 13.55,3.64M6.09,4.44C5.6,4.79 5.17,5.19 4.8,5.63L4.91,2.82L7.87,3.5C7.25,3.71 6.65,4.03 6.09,4.44M18,9.71C17.91,9.12 17.78,8.55 17.59,8L19.97,9.5L17.92,11.73C18.03,11.08 18.05,10.4 18,9.71M3.04,11.3C3.11,11.9 3.24,12.47 3.43,13L1.06,11.5L3.1,9.28C3,9.93 2.97,10.61 3.04,11.3M19,18H16V16A4,4 0 0,0 12,12A4,4 0 0,0 8,16H6A2,2 0 0,0 4,18A2,2 0 0,0 6,20H19A1,1 0 0,0 20,19A1,1 0 0,0 19,18Z",
    agenda: "M7 11H9V13H7V11M21 5V19C21 20.11 20.11 21 19 21H5C3.89 21 3 20.1 3 19V5C3 3.9 3.9 3 5 3H6V1H8V3H16V1H18V3H19C20.11 3 21 3.9 21 5M5 7H19V5H5V7M19 19V9H5V19H19M15 13V11H17V13H15M11 13V11H13V13H11M7 15H9V17H7V15M15 17V15H17V17H15M11 17V15H13V17H11Z",
    notes: "M15 3H5A2 2 0 0 0 3 5V19A2 2 0 0 0 5 21H19A2 2 0 0 0 21 19V9L15 3M19 19H5V5H14V10H19M17 14H7V12H17M14 17H7V15H14",
    rappels: "M10 21H14C14 22.1 13.1 23 12 23S10 22.1 10 21M21 19V20H3V19L5 17V11C5 7.9 7 5.2 10 4.3V4C10 2.9 10.9 2 12 2S14 2.9 14 4V4.3C17 5.2 19 7.9 19 11V17L21 19M17 11C17 8.2 14.8 6 12 6S7 8.2 7 11V18H17V11Z",
    fils: "M15,4V11H5.17L4,12.17V4H15M16,2H3A1,1 0 0,0 2,3V17L6,13H16A1,1 0 0,0 17,12V3A1,1 0 0,0 16,2M21,6H19V15H6V17A1,1 0 0,0 7,18H18L22,22V7A1,1 0 0,0 21,6Z",
    memoire: "M21.33,12.91C21.42,14.46 20.71,15.95 19.44,16.86L20.21,18.35C20.44,18.8 20.47,19.33 20.27,19.8C20.08,20.27 19.69,20.64 19.21,20.8L18.42,21.05C18.25,21.11 18.06,21.14 17.88,21.14C17.37,21.14 16.89,20.91 16.56,20.5L14.44,18C13.55,17.85 12.71,17.47 12,16.9C11.5,17.05 11,17.13 10.5,17.13C9.62,17.13 8.74,16.86 8,16.34C7.47,16.5 6.93,16.57 6.38,16.56C5.59,16.57 4.81,16.41 4.08,16.11C2.65,15.47 1.7,14.07 1.65,12.5C1.57,11.78 1.69,11.05 2,10.39C1.71,9.64 1.68,8.82 1.93,8.06C2.3,7.11 3,6.32 3.87,5.82C4.45,4.13 6.08,3 7.87,3.12C9.47,1.62 11.92,1.46 13.7,2.75C14.12,2.64 14.56,2.58 15,2.58C16.36,2.55 17.65,3.15 18.5,4.22C20.54,4.75 22,6.57 22.08,8.69C22.13,9.8 21.83,10.89 21.22,11.82C21.29,12.18 21.33,12.54 21.33,12.91M16.33,11.5C16.9,11.57 17.35,12 17.35,12.57A1,1 0 0,1 16.35,13.57H15.72C15.4,14.47 14.84,15.26 14.1,15.86C14.35,15.95 14.61,16 14.87,16.07C20,16 19.4,12.87 19.4,12.82C19.34,11.39 18.14,10.27 16.71,10.33A1,1 0 0,1 15.71,9.33A1,1 0 0,1 16.71,8.33C17.94,8.36 19.12,8.82 20.04,9.63C20.09,9.34 20.12,9.04 20.12,8.74C20.06,7.5 19.5,6.42 17.25,6.21C16,3.25 12.85,4.89 12.85,5.81V5.81C12.82,6.04 13.06,6.53 13.1,6.56A1,1 0 0,1 14.1,7.56C14.1,8.11 13.65,8.56 13.1,8.56V8.56C12.57,8.54 12.07,8.34 11.67,8C11.19,8.31 10.64,8.5 10.07,8.56V8.56C9.5,8.61 9.03,8.21 9,7.66C8.92,7.1 9.33,6.61 9.88,6.56C10.04,6.54 10.82,6.42 10.82,5.79V5.79C10.82,5.13 11.07,4.5 11.5,4C10.58,3.75 9.59,4.08 8.59,5.29C6.75,5 6,5.25 5.45,7.2C4.5,7.67 4,8 3.78,9C4.86,8.78 5.97,8.87 7,9.25C7.5,9.44 7.78,10 7.59,10.54C7.4,11.06 6.82,11.32 6.3,11.13C5.57,10.81 4.75,10.79 4,11.07C3.68,11.34 3.68,11.9 3.68,12.34C3.68,13.08 4.05,13.77 4.68,14.17C5.21,14.44 5.8,14.58 6.39,14.57C6.24,14.31 6.11,14.04 6,13.76C5.81,13.22 6.1,12.63 6.64,12.44C7.18,12.25 7.77,12.54 7.96,13.08C8.36,14.22 9.38,15 10.58,15.13C11.95,15.06 13.17,14.25 13.77,13C14,11.62 15.11,11.5 16.33,11.5M18.33,18.97L17.71,17.67L17,17.83L18,19.08L18.33,18.97M13.68,10.36C13.7,9.83 13.3,9.38 12.77,9.33C12.06,9.29 11.37,9.53 10.84,10C10.27,10.58 9.97,11.38 10,12.19A1,1 0 0,0 11,13.19C11.57,13.19 12,12.74 12,12.19C12,11.92 12.07,11.65 12.23,11.43C12.35,11.33 12.5,11.28 12.66,11.28C13.21,11.31 13.68,10.9 13.68,10.36Z",
    sante: "M7.5,4A5.5,5.5 0 0,0 2,9.5C2,10 2.09,10.5 2.22,11H6.3L7.57,7.63C7.87,6.83 9.05,6.75 9.43,7.63L11.5,13L12.09,11.58C12.22,11.25 12.57,11 13,11H21.78C21.91,10.5 22,10 22,9.5A5.5,5.5 0 0,0 16.5,4C14.64,4 13,4.93 12,6.34C11,4.93 9.36,4 7.5,4V4M3,12.5A1,1 0 0,0 2,13.5A1,1 0 0,0 3,14.5H5.44L11,20C12,20.9 12,20.9 13,20L18.56,14.5H21A1,1 0 0,0 22,13.5A1,1 0 0,0 21,12.5H13.4L12.47,14.8C12.07,15.81 10.92,15.67 10.55,14.83L8.5,9.5L7.54,11.83C7.39,12.21 7.05,12.5 6.6,12.5H3Z",
    sport: "M13.5,5.5C14.59,5.5 15.5,4.58 15.5,3.5C15.5,2.38 14.59,1.5 13.5,1.5C12.39,1.5 11.5,2.38 11.5,3.5C11.5,4.58 12.39,5.5 13.5,5.5M9.89,19.38L10.89,15L13,17V23H15V15.5L12.89,13.5L13.5,10.5C14.79,12 16.79,13 19,13V11C17.09,11 15.5,10 14.69,8.58L13.69,7C13.29,6.38 12.69,6 12,6C11.69,6 11.5,6.08 11.19,6.08L6,8.28V13H8V9.58L9.79,8.88L8.19,17L3.29,16L2.89,18L9.89,19.38Z",
    couts: "M15 18.5C12.5 18.5 10.32 17.08 9.24 15H15L16 13H8.58C8.53 12.67 8.5 12.34 8.5 12S8.53 11.33 8.58 11H15L16 9H9.24C10.32 6.92 12.5 5.5 15 5.5C16.61 5.5 18.09 6.09 19.23 7.07L21 5.3C19.41 3.87 17.3 3 15 3C11.08 3 7.76 5.5 6.5 9H3L2 11H6.06C6 11.33 6 11.66 6 12S6 12.67 6.06 13H3L2 15H6.5C7.76 18.5 11.08 21 15 21C17.31 21 19.41 20.13 21 18.7L19.22 16.93C18.09 17.91 16.62 18.5 15 18.5Z",
    reglages: "M12,8A4,4 0 0,1 16,12A4,4 0 0,1 12,16A4,4 0 0,1 8,12A4,4 0 0,1 12,8M12,10A2,2 0 0,0 10,12A2,2 0 0,0 12,14A2,2 0 0,0 14,12A2,2 0 0,0 12,10M10,22C9.75,22 9.54,21.82 9.5,21.58L9.13,18.93C8.5,18.68 7.96,18.34 7.44,17.94L4.95,18.95C4.73,19.03 4.46,18.95 4.34,18.73L2.34,15.27C2.21,15.05 2.27,14.78 2.46,14.63L4.57,12.97L4.5,12L4.57,11L2.46,9.37C2.27,9.22 2.21,8.95 2.34,8.73L4.34,5.27C4.46,5.05 4.73,4.96 4.95,5.05L7.44,6.05C7.96,5.66 8.5,5.32 9.13,5.07L9.5,2.42C9.54,2.18 9.75,2 10,2H14C14.25,2 14.46,2.18 14.5,2.42L14.87,5.07C15.5,5.32 16.04,5.66 16.56,6.05L19.05,5.05C19.27,4.96 19.54,5.05 19.66,5.27L21.66,8.73C21.79,8.95 21.73,9.22 21.54,9.37L19.43,11L19.5,12L19.43,13L21.54,14.63C21.73,14.78 21.79,15.05 21.66,15.27L19.66,18.73C19.54,18.95 19.27,19.04 19.05,18.95L16.56,17.95C16.04,18.34 15.5,18.68 14.87,18.93L14.5,21.58C14.46,21.82 14.25,22 14,22H10M11.25,4L10.88,6.61C9.68,6.86 8.62,7.5 7.85,8.39L5.44,7.35L4.69,8.65L6.8,10.2C6.4,11.37 6.4,12.64 6.8,13.8L4.68,15.36L5.43,16.66L7.86,15.62C8.63,16.5 9.68,17.14 10.87,17.38L11.24,20H12.76L13.13,17.39C14.32,17.14 15.37,16.5 16.14,15.62L18.57,16.66L19.32,15.36L17.2,13.81C17.6,12.64 17.6,11.37 17.2,10.2L19.31,8.65L18.56,7.35L16.15,8.39C15.38,7.5 14.32,6.86 13.12,6.62L12.75,4H11.25Z",
    pages: "M16.36,14C16.44,13.34 16.5,12.68 16.5,12C16.5,11.32 16.44,10.66 16.36,10H19.74C19.9,10.64 20,11.31 20,12C20,12.69 19.9,13.36 19.74,14M14.59,19.56C15.19,18.45 15.65,17.25 15.97,16H18.92C17.96,17.65 16.43,18.93 14.59,19.56M14.34,14H9.66C9.56,13.34 9.5,12.68 9.5,12C9.5,11.32 9.56,10.65 9.66,10H14.34C14.43,10.65 14.5,11.32 14.5,12C14.5,12.68 14.43,13.34 14.34,14M12,19.96C11.17,18.76 10.5,17.43 10.09,16H13.91C13.5,17.43 12.83,18.76 12,19.96M8,8H5.08C6.03,6.34 7.57,5.06 9.4,4.44C8.8,5.55 8.35,6.75 8,8M5.08,16H8C8.35,17.25 8.8,18.45 9.4,19.56C7.57,18.93 6.03,17.65 5.08,16M4.26,14C4.1,13.36 4,12.69 4,12C4,11.31 4.1,10.64 4.26,10H7.64C7.56,10.66 7.5,11.32 7.5,12C7.5,12.68 7.56,13.34 7.64,14M12,4.03C12.83,5.23 13.5,6.57 13.91,8H10.09C10.5,6.57 11.17,5.23 12,4.03M18.92,8H15.97C15.65,6.75 15.19,5.55 14.59,4.44C16.43,5.07 17.96,6.34 18.92,8M12,2C6.47,2 2,6.5 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2Z",
    tout: "M16,20H20V16H16M16,14H20V10H16M10,8H14V4H10M16,8H20V4H16M10,14H14V10H10M4,14H8V10H4M4,20H8V16H4M10,20H14V16H10M4,8H8V4H4V8Z"
  };
  // [id, libellé, page du site ou null (écran du mur)], dans l'ordre de la grille.
  var ONGLETS_MUR = [
    ["maison", "Maison", null], ["homelab", "Homelab", null], ["explorer", "Explorer", null],
    ["musique", "Musique", null], ["meteo", "Météo", null], ["agenda", "Agenda", "agenda"],
    ["notes", "Notes", "notes"], ["rappels", "Rappels", "rappels"], ["fils", "Fils", "fils"],
    ["memoire", "Mémoire", "memoire"], ["sante", "Santé", "sante"], ["sport", "Sport", "sport"],
    ["couts", "Coûts", "couts"], ["reglages", "Réglages", "reglages"], ["pages", "Pages", null]
  ];
  var ONGLETS_ZOOM = 1.5;
  var TOILE_ONGLETS_CSS = [
    ".grille-tout { position: absolute; left: 24px; right: 24px; bottom: calc(var(--barre-h) + 12px); z-index: 140; background: var(--t-card); border: 1px solid var(--t-line); border-radius: 28px; padding: 24px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; animation: fondu 0.2s both; }",
    ".grille-tout[hidden] { display: none; }",
    ".grille-tout .tuile { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 148px; padding: 12px 8px; border-radius: 22px; background: var(--t-card2); color: var(--t-fg); font-size: 26px; min-width: 0; }",
    ".grille-tout .tuile svg { width: 56px; height: 56px; fill: currentColor; }",
    ".grille-tout .tuile:active { background: var(--t-line); }",
    ".onglet-mur { position: absolute; left: 0; right: 0; top: 0; bottom: var(--barre-h); z-index: 115; background: var(--t-bg); display: flex; flex-direction: column; animation: fondu 0.2s both; }",
    ".onglet-mur[hidden] { display: none; }",
    ".onglet-mur .o-tete { flex: none; display: flex; align-items: center; gap: 18px; min-height: 104px; padding: 12px 24px 12px 32px; border-bottom: 1px solid var(--t-line); }",
    ".onglet-mur .o-tete svg { width: 44px; height: 44px; fill: currentColor; flex: none; }",
    ".onglet-mur .o-titre { font-size: 36px; font-weight: 500; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".onglet-mur .o-tete button { flex: none; min-height: 80px; min-width: 80px; padding: 0 28px; border-radius: 40px; background: var(--t-card2); color: var(--t-fg); font-size: 27px; }",
    ".onglet-mur .o-corps { position: relative; flex: 1; min-height: 0; overflow: hidden; }",
    ".onglet-mur .o-corps iframe { position: absolute; left: 0; top: 0; border: 0; background: var(--t-bg); width: calc(100% / " + ONGLETS_ZOOM + "); height: calc(100% / " + ONGLETS_ZOOM + "); transform: scale(" + ONGLETS_ZOOM + "); transform-origin: 0 0; }",
    ".piece-onglet { display: flex; align-items: center; gap: 16px; padding: 16px 20px; font-size: 26px; }",
    ".piece-onglet button { min-height: 72px; padding: 0 26px; border-radius: 36px; background: var(--t-card2); color: var(--t-fg); font-size: 24px; }"
  ].join("\n");
  function ongletsSvg(id, parent) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
    var p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", ONGLETS_ICONES[id] || ONGLETS_ICONES.tout);
    s.appendChild(p);
    if (parent) parent.appendChild(s);
    return s;
  }
  function ongletDe(id) {
    for (var i = 0; i < ONGLETS_MUR.length; i++) if (ONGLETS_MUR[i][0] === id) return ONGLETS_MUR[i];
    return null;
  }
  // Les champs de texte d'une page du site : le clavier du mur (clavier-flottant.js), pas celui du système.
  var ONGLETS_CHAMPS = /^(text|search|email|url|tel|password|number|)$/;
  function ongletsChampTexte(t) {
    if (!t || !t.tagName) return false;
    if (t.tagName === "TEXTAREA") return !t.readOnly && !t.disabled;
    return t.tagName === "INPUT" && ONGLETS_CHAMPS.test(String(t.getAttribute("type") || "").toLowerCase()) && !t.readOnly && !t.disabled;
  }
  function toileOnglets(toile) {
    var r = toile.r;
    var enregistres = {};
    var grille = el("div", "grille-tout", r); grille.hidden = true;
    grille.setAttribute("role", "dialog"); grille.setAttribute("aria-label", "Tous les onglets");
    var ecran = el("div", "onglet-mur", r); ecran.hidden = true;
    var tete = el("div", "o-tete", ecran), icone = el("span", "", tete), titre = el("div", "o-titre", tete);
    var fermerB = el("button", "o-fermer", tete, "Fermer"); fermerB.type = "button";
    var corps = el("div", "o-corps", ecran);
    var courant = null;
    ONGLETS_MUR.forEach(function (o) {
      var b = el("button", "tuile", grille); b.type = "button";
      b.setAttribute("data-onglet", o[0]);
      ongletsSvg(o[0], b);
      el("span", "", b, o[1]);
      b.addEventListener("click", function () { ouvrir(o[0]); });
    });
    var ferme = function () { return toile.mode === "verrou" || toile.mode === "alarme" || !toile.mode; };
    var bouton = function (on) { if (toile.barre && toile.barre.tout) toile.barre.tout.classList.toggle("on", on); };
    function fermerGrille() { grille.hidden = true; bouton(false); }
    function fermerEcran() {
      if (toile.clavier && !toile.clavier.hidden && toile.clavier.champ && !toile.r.contains(toile.clavier.champ)) toile.clavier.fermer();
      corps.replaceChildren();
      ecran.hidden = true; courant = null;
    }
    fermerB.addEventListener("click", fermerEcran);
    function basculerGrille() {
      if (ferme()) return;
      if (!grille.hidden) { fermerGrille(); return; }
      toile.fermerTout();
      grille.hidden = false; bouton(true);
    }
    // Le clavier du mur pour les champs de la page (même origine) : focus → inputmode none + clavier flottant.
    function brancherClavier(cadre) {
      var doc;
      try { doc = cadre.contentDocument; } catch (e) { doc = null; }
      if (!doc) return;
      doc.addEventListener("focusin", function (e) {
        var c = e.target;
        if (!ongletsChampTexte(c) || !toile.clavier) return;
        c.setAttribute("inputmode", "none");
        if (!c.__igorValider) {
          c.__igorValider = true;
          c.addEventListener("valider", function () {
            if (c.tagName === "TEXTAREA") return;
            var f = c.form;
            if (f && f.requestSubmit) { try { f.requestSubmit(); return; } catch (x) { /* rien */ } }
            var K = c.ownerDocument.defaultView.KeyboardEvent;
            c.dispatchEvent(new K("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
          });
        }
        toile.clavier.ouvrir(c);
        setTimeout(function () { try { c.scrollIntoView({ block: "center" }); } catch (x) { /* rien */ } }, 50);
      });
    }
    function montrerEcran(o) {
      toile.fermerTout();
      fermerGrille();
      corps.replaceChildren();
      icone.replaceChildren(); ongletsSvg(o[0], icone);
      titre.textContent = o[1];
      courant = o[0];
      ecran.hidden = false;
    }
    function ouvrir(id) {
      var o = ongletDe(String(id || ""));
      if (!o || ferme()) return false;
      // Un autre onglet passe devant l'écran Homelab (L2) : on le ferme plutôt que de le laisser dessous.
      if (o[0] !== "homelab" && window.IgorToileHomelab && window.IgorToileHomelab.fermer) window.IgorToileHomelab.fermer();
      if (o[2]) {
        montrerEcran(o);
        var cadre = el("iframe", "", corps);
        cadre.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-modals allow-downloads");
        cadre.setAttribute("title", o[1]);
        cadre.setAttribute("referrerpolicy", "no-referrer");
        cadre.addEventListener("load", function () { brancherClavier(cadre); });
        cadre.src = toile.base + "/onglets/" + o[2];
        return true;
      }
      if (o[0] === "meteo") { montrerEcran(o); toileMeteoDetail(corps, toile); return true; }
      fermerEcran(); fermerGrille();
      if (o[0] === "maison" || o[0] === "explorer") { toile.accueil(); toile.veille.aller(o[0]); return true; }
      if (o[0] === "musique" && window.IgorToileMusique && window.IgorToileMusique.ouvrir) { toile.fermerTout(); window.IgorToileMusique.ouvrir(); return true; }
      if (o[0] === "pages" && window.IgorToileB2 && window.IgorToileB2.ouvrirPages) { toile.fermerTout(); window.IgorToileB2.ouvrirPages(); return true; }
      if (o[0] === "homelab") {
        toile.fermerTout();
        if (typeof enregistres.homelab === "function") { try { enregistres.homelab(); return true; } catch (e) { igorFault(null, e); } }
        // L'écran Homelab du mur (toile-homelab.js, L2) : Machines, Réseau, DNS, Monde, Bavards.
        if (window.IgorToileHomelab && window.IgorToileHomelab.ouvrir) { try { window.IgorToileHomelab.ouvrir(); return true; } catch (e) { igorFault(null, e); } }
        // Repli : la pièce native « home lab » en grande fenêtre.
        toile.ouvrirFenetre({ type: "homelab", sorte: "native", titre: "Home lab" }, null, null, { plein: true });
        return true;
      }
      return false;
    }
    var api = {
      ouvrir: ouvrir,
      basculerGrille: basculerGrille,
      fermer: function () { fermerGrille(); fermerEcran(); },
      fermerGrille: fermerGrille,
      courant: function () { return courant; }
    };
    window.igorMur = Object.assign(window.igorMur || {}, {
      ouvrirOnglet: function (id) { return ouvrir(id); },
      enregistrerOnglet: function (id, fn) { if (ongletDe(String(id)) && typeof fn === "function") { enregistres[id] = fn; return true; } return false; },
      onglets: function () { return ONGLETS_MUR.map(function (o) { return o[0]; }); }
    });
    window.addEventListener("igor-mur-onglet", function (e) { if (e && e.detail && typeof e.detail.id === "string") ouvrir(e.detail.id); });
    // La pièce `onglet` (contrat-onglets, rendu L4) : ouvre l'onglet une fois par pièce, laisse « Rouvrir ».
    var dejaOuvertes = {};
    if (window.IgorPieces && window.IgorPieces.enregistrer) {
      window.IgorPieces.enregistrer("onglet", function (p) {
        var d = (p && p.donnees) || (p && p.ref) || {}, id = String(d.onglet || ""), o = ongletDe(id);
        var n = document.createElement("div"); n.className = "piece-onglet";
        if (!o) { el("span", "", n, "Cet onglet n'existe pas ici"); return n; }
        ongletsSvg(o[0], n).style.cssText = "width:40px;height:40px;fill:currentColor";
        el("span", "", n, o[1]);
        var b = el("button", "", n, "Ouvrir"); b.type = "button";
        b.addEventListener("click", function () { ouvrir(o[0]); });
        var cle = String((p && p.id) || "") + ":" + o[0];
        if (!dejaOuvertes[cle]) { dejaOuvertes[cle] = true; setTimeout(function () { ouvrir(o[0]); }, 0); }
        return n;
      });
    }
    return api;
  }
