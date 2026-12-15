  // ----- La météo détaillée du mur (onglet « Météo », L4) -----
  // Reprise de l'écran Météo de l'application Android (MeteoEcran, Ciel, PhraseMeteo), sur le contrat du site
  // `GET /meteo?lieu=maison` (site/meteo/contrat.ts), lu par l'API du propriétaire du mur (/moi, clé présente).
  // En-tête, phrase, vigilance, pluie des deux heures, prochaines heures, jours, qualité de l'air, pollens, mesures,
  // sources. Rien que des nœuds et du texte (textContent) : aucune donnée du serveur ne passe par innerHTML.
  // Les pictogrammes du ciel : Material Design Icons (@mdi/js, licence Apache 2.0).
  var METEO_MUR_ICONES = {
    soleil: "M12,7A5,5 0 0,1 17,12A5,5 0 0,1 12,17A5,5 0 0,1 7,12A5,5 0 0,1 12,7M12,9A3,3 0 0,0 9,12A3,3 0 0,0 12,15A3,3 0 0,0 15,12A3,3 0 0,0 12,9M12,2L14.39,5.42C13.65,5.15 12.84,5 12,5C11.16,5 10.35,5.15 9.61,5.42L12,2M3.34,7L7.5,6.65C6.9,7.16 6.36,7.78 5.94,8.5C5.5,9.24 5.25,10 5.11,10.79L3.34,7M3.36,17L5.12,13.23C5.26,14 5.53,14.78 5.95,15.5C6.37,16.24 6.91,16.86 7.5,17.37L3.36,17M20.65,7L18.88,10.79C18.74,10 18.47,9.23 18.05,8.5C17.63,7.78 17.1,7.15 16.5,6.64L20.65,7M20.64,17L16.5,17.36C17.09,16.85 17.62,16.22 18.04,15.5C18.46,14.77 18.73,14 18.87,13.21L20.64,17M12,22L9.59,18.56C10.33,18.83 11.14,19 12,19C12.82,19 13.63,18.83 14.37,18.56L12,22Z",
    lune: "M17.75,4.09L15.22,6.03L16.13,9.09L13.5,7.28L10.87,9.09L11.78,6.03L9.25,4.09L12.44,4L13.5,1L14.56,4L17.75,4.09M21.25,11L19.61,12.25L20.2,14.23L18.5,13.06L16.8,14.23L17.39,12.25L15.75,11L17.81,10.95L18.5,9L19.19,10.95L21.25,11M18.97,15.95C19.8,15.87 20.69,17.05 20.16,17.8C19.84,18.25 19.5,18.67 19.08,19.07C15.17,23 8.84,23 4.94,19.07C1.03,15.17 1.03,8.83 4.94,4.93C5.34,4.53 5.76,4.17 6.21,3.85C6.96,3.32 8.14,4.21 8.06,5.04C7.79,7.9 8.75,10.87 10.95,13.06C13.14,15.26 16.1,16.22 18.97,15.95M17.33,17.97C14.5,17.81 11.7,16.64 9.53,14.5C7.36,12.31 6.2,9.5 6.04,6.68C3.23,9.82 3.34,14.64 6.35,17.66C9.37,20.67 14.19,20.78 17.33,17.97Z",
    peu: "M12.74,5.47C15.1,6.5 16.35,9.03 15.92,11.46C17.19,12.56 18,14.19 18,16V16.17C18.31,16.06 18.65,16 19,16A3,3 0 0,1 22,19A3,3 0 0,1 19,22H6A4,4 0 0,1 2,18A4,4 0 0,1 6,14H6.27C5,12.45 4.6,10.24 5.5,8.26C6.72,5.5 9.97,4.24 12.74,5.47M11.93,7.3C10.16,6.5 8.09,7.31 7.31,9.07C6.85,10.09 6.93,11.22 7.41,12.13C8.5,10.83 10.16,10 12,10C12.7,10 13.38,10.12 14,10.34C13.94,9.06 13.18,7.86 11.93,7.3M13.55,3.64C13,3.4 12.45,3.23 11.88,3.12L14.37,1.82L15.27,4.71C14.76,4.29 14.19,3.93 13.55,3.64M6.09,4.44C5.6,4.79 5.17,5.19 4.8,5.63L4.91,2.82L7.87,3.5C7.25,3.71 6.65,4.03 6.09,4.44M18,9.71C17.91,9.12 17.78,8.55 17.59,8L19.97,9.5L17.92,11.73C18.03,11.08 18.05,10.4 18,9.71M3.04,11.3C3.11,11.9 3.24,12.47 3.43,13L1.06,11.5L3.1,9.28C3,9.93 2.97,10.61 3.04,11.3M19,18H16V16A4,4 0 0,0 12,12A4,4 0 0,0 8,16H6A2,2 0 0,0 4,18A2,2 0 0,0 6,20H19A1,1 0 0,0 20,19A1,1 0 0,0 19,18Z",
    nuage: "M6,19A5,5 0 0,1 1,14A5,5 0 0,1 6,9C7,6.65 9.3,5 12,5C15.43,5 18.24,7.66 18.5,11.03L19,11A4,4 0 0,1 23,15A4,4 0 0,1 19,19H6M19,13H17V12A5,5 0 0,0 12,7C9.5,7 7.45,8.82 7.06,11.19C6.73,11.07 6.37,11 6,11A3,3 0 0,0 3,14A3,3 0 0,0 6,17H19A2,2 0 0,0 21,15A2,2 0 0,0 19,13Z",
    bruine: "M12.75,4.47C15.1,5.5 16.35,8.03 15.92,10.46C17.19,11.56 18,13.19 18,15V15.17C18.31,15.06 18.65,15 19,15A3,3 0 0,1 22,18A3,3 0 0,1 19,21H17C17,21 16,21 16,20C16,19 17,19 17,19H19A1,1 0 0,0 20,18A1,1 0 0,0 19,17H16V15A4,4 0 0,0 12,11A4,4 0 0,0 8,15H6A2,2 0 0,0 4,17A2,2 0 0,0 6,19H7C7,19 8,19 8,20C8,21 7,21 7,21H6A4,4 0 0,1 2,17A4,4 0 0,1 6,13H6.27C5,11.45 4.6,9.24 5.5,7.25C6.72,4.5 9.97,3.24 12.75,4.47M11.93,6.3C10.16,5.5 8.09,6.31 7.31,8.07C6.85,9.09 6.93,10.22 7.41,11.13C8.5,9.83 10.16,9 12,9C12.7,9 13.38,9.12 14,9.34C13.94,8.06 13.18,6.86 11.93,6.3M13.55,2.63C13,2.4 12.45,2.23 11.88,2.12L14.37,0.82L15.27,3.71C14.76,3.29 14.19,2.93 13.55,2.63M6.09,3.44C5.6,3.79 5.17,4.19 4.8,4.63L4.91,1.82L7.87,2.5C7.25,2.71 6.65,3.03 6.09,3.44M18,8.71C17.91,8.12 17.78,7.55 17.59,7L19.97,8.5L17.92,10.73C18.03,10.08 18.05,9.4 18,8.71M3.04,10.3C3.11,10.9 3.25,11.47 3.43,12L1.06,10.5L3.1,8.28C3,8.93 2.97,9.61 3.04,10.3M12,18.91C12.59,19.82 13,20.63 13,21A1,1 0 0,1 12,22A1,1 0 0,1 11,21C11,20.63 11.41,19.82 12,18.91M12,15.62C12,15.62 9,19 9,21A3,3 0 0,0 12,24A3,3 0 0,0 15,21C15,19 12,15.62 12,15.62Z",
    pluie: "M6,14.03A1,1 0 0,1 7,15.03C7,15.58 6.55,16.03 6,16.03C3.24,16.03 1,13.79 1,11.03C1,8.27 3.24,6.03 6,6.03C7,3.68 9.3,2.03 12,2.03C15.43,2.03 18.24,4.69 18.5,8.06L19,8.03A4,4 0 0,1 23,12.03C23,14.23 21.21,16.03 19,16.03H18C17.45,16.03 17,15.58 17,15.03C17,14.47 17.45,14.03 18,14.03H19A2,2 0 0,0 21,12.03A2,2 0 0,0 19,10.03H17V9.03C17,6.27 14.76,4.03 12,4.03C9.5,4.03 7.45,5.84 7.06,8.21C6.73,8.09 6.37,8.03 6,8.03A3,3 0 0,0 3,11.03A3,3 0 0,0 6,14.03M12,14.15C12.18,14.39 12.37,14.66 12.56,14.94C13,15.56 14,17.03 14,18C14,19.11 13.1,20 12,20A2,2 0 0,1 10,18C10,17.03 11,15.56 11.44,14.94C11.63,14.66 11.82,14.4 12,14.15M12,11.03L11.5,11.59C11.5,11.59 10.65,12.55 9.79,13.81C8.93,15.06 8,16.56 8,18A4,4 0 0,0 12,22A4,4 0 0,0 16,18C16,16.56 15.07,15.06 14.21,13.81C13.35,12.55 12.5,11.59 12.5,11.59",
    forte: "M9,12C9.53,12.14 9.85,12.69 9.71,13.22L8.41,18.05C8.27,18.59 7.72,18.9 7.19,18.76C6.65,18.62 6.34,18.07 6.5,17.54L7.78,12.71C7.92,12.17 8.47,11.86 9,12M13,12C13.53,12.14 13.85,12.69 13.71,13.22L11.64,20.95C11.5,21.5 10.95,21.8 10.41,21.66C9.88,21.5 9.56,20.97 9.7,20.43L11.78,12.71C11.92,12.17 12.47,11.86 13,12M17,12C17.53,12.14 17.85,12.69 17.71,13.22L16.41,18.05C16.27,18.59 15.72,18.9 15.19,18.76C14.65,18.62 14.34,18.07 14.5,17.54L15.78,12.71C15.92,12.17 16.47,11.86 17,12M17,10V9A5,5 0 0,0 12,4C9.5,4 7.45,5.82 7.06,8.19C6.73,8.07 6.37,8 6,8A3,3 0 0,0 3,11C3,12.11 3.6,13.08 4.5,13.6V13.59C5,13.87 5.14,14.5 4.87,14.96C4.59,15.43 4,15.6 3.5,15.32V15.33C2,14.47 1,12.85 1,11A5,5 0 0,1 6,6C7,3.65 9.3,2 12,2C15.43,2 18.24,4.66 18.5,8.03L19,8A4,4 0 0,1 23,12C23,13.5 22.2,14.77 21,15.46V15.46C20.5,15.73 19.91,15.57 19.63,15.09C19.36,14.61 19.5,14 20,13.72V13.73C20.6,13.39 21,12.74 21,12A2,2 0 0,0 19,10H17Z",
    neige: "M6,14A1,1 0 0,1 7,15A1,1 0 0,1 6,16A5,5 0 0,1 1,11A5,5 0 0,1 6,6C7,3.65 9.3,2 12,2C15.43,2 18.24,4.66 18.5,8.03L19,8A4,4 0 0,1 23,12A4,4 0 0,1 19,16H18A1,1 0 0,1 17,15A1,1 0 0,1 18,14H19A2,2 0 0,0 21,12A2,2 0 0,0 19,10H17V9A5,5 0 0,0 12,4C9.5,4 7.45,5.82 7.06,8.19C6.73,8.07 6.37,8 6,8A3,3 0 0,0 3,11A3,3 0 0,0 6,14M7.88,18.07L10.07,17.5L8.46,15.88C8.07,15.5 8.07,14.86 8.46,14.46C8.85,14.07 9.5,14.07 9.88,14.46L11.5,16.07L12.07,13.88C12.21,13.34 12.76,13.03 13.29,13.17C13.83,13.31 14.14,13.86 14,14.4L13.41,16.59L15.6,16C16.14,15.86 16.69,16.17 16.83,16.71C16.97,17.24 16.66,17.79 16.12,17.93L13.93,18.5L15.54,20.12C15.93,20.5 15.93,21.15 15.54,21.54C15.15,21.93 14.5,21.93 14.12,21.54L12.5,19.93L11.93,22.12C11.79,22.66 11.24,22.97 10.71,22.83C10.17,22.69 9.86,22.14 10,21.6L10.59,19.41L8.4,20C7.86,20.14 7.31,19.83 7.17,19.29C7.03,18.76 7.34,18.21 7.88,18.07Z",
    orage: "M6,16A5,5 0 0,1 1,11A5,5 0 0,1 6,6C7,3.65 9.3,2 12,2C15.43,2 18.24,4.66 18.5,8.03L19,8A4,4 0 0,1 23,12A4,4 0 0,1 19,16H18A1,1 0 0,1 17,15A1,1 0 0,1 18,14H19A2,2 0 0,0 21,12A2,2 0 0,0 19,10H17V9A5,5 0 0,0 12,4C9.5,4 7.45,5.82 7.06,8.19C6.73,8.07 6.37,8 6,8A3,3 0 0,0 3,11A3,3 0 0,0 6,14H7A1,1 0 0,1 8,15A1,1 0 0,1 7,16H6M12,11H15L13,15H15L11.25,22L12,17H9.5L12,11Z",
    brouillard: "M3,15H13A1,1 0 0,1 14,16A1,1 0 0,1 13,17H3A1,1 0 0,1 2,16A1,1 0 0,1 3,15M16,15H21A1,1 0 0,1 22,16A1,1 0 0,1 21,17H16A1,1 0 0,1 15,16A1,1 0 0,1 16,15M1,12A5,5 0 0,1 6,7C7,4.65 9.3,3 12,3C15.43,3 18.24,5.66 18.5,9.03L19,9C21.19,9 22.97,10.76 23,13H21A2,2 0 0,0 19,11H17V10A5,5 0 0,0 12,5C9.5,5 7.45,6.82 7.06,9.19C6.73,9.07 6.37,9 6,9A3,3 0 0,0 3,12C3,12.35 3.06,12.69 3.17,13H1.1L1,12M3,19H5A1,1 0 0,1 6,20A1,1 0 0,1 5,21H3A1,1 0 0,1 2,20A1,1 0 0,1 3,19M8,19H21A1,1 0 0,1 22,20A1,1 0 0,1 21,21H8A1,1 0 0,1 7,20A1,1 0 0,1 8,19Z"
  };
  // Pictogrammes ajoutés (0.90.0) : grêle, vent, phénomène exceptionnel (dessins d'Igor, 24 × 24).
  METEO_MUR_ICONES.grele = "M6,14A1,1 0 0,1 7,15A1,1 0 0,1 6,16A5,5 0 0,1 1,11A5,5 0 0,1 6,6C7,3.65 9.3,2 12,2C15.43,2 18.24,4.66 18.5,8.03L19,8A4,4 0 0,1 23,12A4,4 0 0,1 19,16H18A1,1 0 0,1 17,15A1,1 0 0,1 18,14H19A2,2 0 0,0 21,12A2,2 0 0,0 19,10H17V9A5,5 0 0,0 12,4C9.5,4 7.45,5.82 7.06,8.19C6.73,8.07 6.37,8 6,8A3,3 0 0,0 3,11A3,3 0 0,0 6,14M8 17a1.3 1.3 0 1 0 0 2.6A1.3 1.3 0 0 0 8 17zm4 2.4a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zM16 17a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z";
  METEO_MUR_ICONES.vent = "M3 8h11.5A2.5 2.5 0 1 0 12 5.5h-2A4.5 4.5 0 1 1 14.5 10H3zm0 4h15.5a3.5 3.5 0 1 1-3.5 3.5h2a1.5 1.5 0 1 0 1.5-1.5H3zm0 4h8v2H3z";
  METEO_MUR_ICONES.alerte = "M12 2 1 21h22zm-1 7h2v6h-2zm0 8h2v2h-2z";
  // Les conditions de Home Assistant (weather.*) vers les mêmes pictogrammes que les codes WMO.
  var METEO_MUR_HA = { "sunny": "soleil", "clear-night": "lune", "partlycloudy": "peu", "cloudy": "nuage", "fog": "brouillard", "rainy": "pluie", "pouring": "forte",
    "lightning": "orage", "lightning-rainy": "orage", "snowy": "neige", "snowy-rainy": "neige", "hail": "grele", "windy": "vent", "windy-variant": "vent", "exceptional": "alerte" };
  var TOILE_METEO_CSS = [
    ".meteo-mur { height: 100%; overflow-y: auto; overscroll-behavior: contain; padding: 28px 40px 80px; display: flex; flex-direction: column; gap: 26px; font-size: 24px; }",
    // 0.94.0 : le ciel dessiné derrière la température (meteo-scene.js) ; la scène remplit le cadre, le texte passe devant.
    ".meteo-mur .m-hero { position: relative; flex: none; min-height: 400px; display: flex; align-items: flex-end; overflow: hidden; border-radius: 28px; border: 1px solid var(--t-line); background: var(--t-card); }",
    ".meteo-mur .m-hero > .ms { position: absolute; left: 0; top: 0; right: 0; bottom: 0; }",
    ".meteo-mur .m-hero .m-tete { position: relative; z-index: 1; width: 100%; flex-direction: column; align-items: flex-start; gap: 4px; padding: 0 36px 30px; text-shadow: 0 1px 14px rgba(0, 0, 0, 0.45); }",
    ".meteo-mur .m-tete { display: flex; align-items: center; gap: 28px; }",
    ".meteo-mur .m-temp { font-family: var(--t-num); font-size: 132px; font-weight: 300; line-height: 1; }",
    ".meteo-mur .m-ciel { display: flex; flex-direction: column; gap: 6px; } .meteo-mur .m-ciel b { font-size: 34px; font-weight: 500; } .meteo-mur .m-ciel span { color: var(--t-dim); font-size: 24px; }",
    ".meteo-mur .m-tete svg { width: 120px; height: 120px; fill: var(--t-fg); margin-left: auto; }",
    ".meteo-mur .m-phrase { font-size: 30px; line-height: 1.35; }",
    ".meteo-mur .m-carte { background: var(--t-card); border: 1px solid var(--t-line); border-radius: 22px; padding: 22px 26px; display: flex; flex-direction: column; gap: 16px; }",
    ".meteo-mur .m-carte h3 { margin: 0; font-size: 22px; font-weight: 500; color: var(--t-dim); text-transform: uppercase; letter-spacing: 0.06em; }",
    ".meteo-mur .m-vig.jaune { border-color: #d8b13a; } .meteo-mur .m-vig.orange { border-color: #e8833a; } .meteo-mur .m-vig.rouge { border-color: var(--t-red); }",
    ".meteo-mur .m-vig b { font-size: 28px; } .meteo-mur .m-petit { color: var(--t-dim); font-size: 21px; }",
    ".meteo-mur .m-barres { display: flex; align-items: flex-end; gap: 8px; height: 120px; }",
    ".meteo-mur .m-barres i { flex: 1; background: var(--t-line); border-radius: 6px 6px 2px 2px; min-height: 4px; transition: height 0.6s ease-out; } .meteo-mur .m-barres i.p { background: var(--t-blue); }",
    ".meteo-mur .m-legende { display: flex; justify-content: space-between; color: var(--t-dim); font-size: 19px; }",
    ".meteo-mur .m-heures { display: grid; grid-template-columns: repeat(6, 1fr); gap: 14px 8px; }",
    ".meteo-mur .m-heure { display: flex; flex-direction: column; align-items: center; gap: 6px; } .meteo-mur .m-heure svg { width: 48px; height: 48px; fill: var(--t-fg); }",
    ".meteo-mur .m-heure .h { color: var(--t-dim); font-size: 20px; } .meteo-mur .m-heure .t { font-family: var(--t-num); font-size: 28px; } .meteo-mur .m-heure .pp { color: var(--t-blue); font-size: 19px; min-height: 23px; }",
    ".meteo-mur .m-jour { display: grid; grid-template-columns: 110px 52px 80px 70px 1fr 70px; align-items: center; gap: 12px; min-height: 64px; }",
    ".meteo-mur .m-jour svg { width: 46px; height: 46px; fill: var(--t-fg); } .meteo-mur .m-jour .pp { color: var(--t-blue); font-size: 20px; }",
    ".meteo-mur .m-jour .mn { color: var(--t-dim); text-align: right; font-family: var(--t-num); } .meteo-mur .m-jour .mx { font-family: var(--t-num); }",
    ".meteo-mur .m-echelle { position: relative; height: 10px; border-radius: 5px; background: var(--t-card2); } .meteo-mur .m-echelle i { position: absolute; top: 0; bottom: 0; border-radius: 5px; background: linear-gradient(90deg, var(--t-blue), var(--t-amber)); }",
    ".meteo-mur .m-segs { display: flex; gap: 6px; } .meteo-mur .m-segs i { flex: 1; height: 12px; border-radius: 6px; background: var(--t-card2); }",
    ".meteo-mur .m-pollen { display: grid; grid-template-columns: 200px 1fr 160px; align-items: center; gap: 16px; }",
    ".meteo-mur .m-minis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }",
    ".meteo-mur .m-mini { background: var(--t-card); border: 1px solid var(--t-line); border-radius: 18px; padding: 16px 18px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }",
    ".meteo-mur .m-mini span { color: var(--t-dim); font-size: 19px; } .meteo-mur .m-mini b { font-size: 30px; font-weight: 500; font-family: var(--t-num); } .meteo-mur .m-mini small { color: var(--t-dim); font-size: 19px; }",
    ".meteo-mur .m-sources { color: var(--t-mute); font-size: 19px; }"
  ].join("\n");
  var METEO_MUR_AIR = ["Bon", "Assez bon", "Moyen", "Mauvais", "Très mauvais", "Extrêmement mauvais"];
  var METEO_MUR_AIR_COULEURS = ["#7fc79a", "#7fc79a", "#e2a94a", "#e8833a", "#e0372f", "#a070d0"];
  var METEO_MUR_POLLENS = { graminees: "Graminées", bouleau: "Bouleau", aulne: "Aulne", armoise: "Armoise", olivier: "Olivier", ambroisie: "Ambroisie" };
  var METEO_MUR_NIVEAUX = ["", "faible", "moyen", "élevé", "très élevé"];
  var METEO_MUR_JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
  function meteoMurNombre(v) { return typeof v === "number" && isFinite(v) ? v : null; }
  function meteoMurDeg(v) { var n = meteoMurNombre(v); return n == null ? "–" : Math.round(n) + "°"; }
  // Le ciel en mots (codes WMO, comme Ciel.texte de l'application).
  function meteoMurCiel(code, jour) {
    var c = Number(code);
    if (c === 0) return jour === false ? "Ciel clair" : "Ensoleillé";
    var t = { 1: "Peu nuageux", 2: "Partiellement nuageux", 3: "Couvert", 45: "Brouillard", 48: "Brouillard", 51: "Bruine", 53: "Bruine", 55: "Bruine",
      56: "Bruine verglaçante", 57: "Bruine verglaçante", 61: "Pluie faible", 63: "Pluie", 65: "Forte pluie", 66: "Pluie verglaçante", 67: "Pluie verglaçante",
      71: "Neige faible", 73: "Neige", 75: "Forte neige", 77: "Grains de neige", 80: "Averses faibles", 81: "Averses", 82: "Fortes averses",
      85: "Averses de neige", 86: "Averses de neige", 95: "Orage", 96: "Orage et grêle", 99: "Orage et grêle" };
    return t[c] || "";
  }
  // `code` : un code WMO (contrat météo d'Igor) ou une condition de Home Assistant (« partlycloudy »…).
  function meteoMurIcone(code, jour, parent) {
    var c = Number(code), k = "nuage";
    if (typeof code === "string" && METEO_MUR_HA[code]) { k = METEO_MUR_HA[code]; if (jour === false && (k === "soleil" || k === "peu")) k = "lune"; }
    else if (typeof code !== "number" && !(typeof code === "string" && code.trim() !== "" && isFinite(c))) k = "nuage";
    else if (c === 0) k = jour === false ? "lune" : "soleil";
    else if (c === 1 || c === 2) k = jour === false ? "lune" : "peu";
    else if (c === 45 || c === 48) k = "brouillard";
    else if (c >= 51 && c <= 57) k = "bruine";
    else if (c === 65 || c === 82) k = "forte";
    else if ((c >= 61 && c <= 67) || (c >= 80 && c <= 81)) k = "pluie";
    else if ((c >= 71 && c <= 77) || c === 85 || c === 86) k = "neige";
    else if (c === 96 || c === 99) k = "grele";
    else if (c >= 95) k = "orage";
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
    var p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", METEO_MUR_ICONES[k]);
    s.appendChild(p);
    if (parent) parent.appendChild(s);
    return s;
  }
  function meteoMurHeure(ms) { var d = new Date(ms); return isFinite(d.getTime()) ? d.getHours() + " h" : ""; }
  function meteoMurHeureMin(v) {
    if (typeof v === "number") { var d = new Date(v); return isFinite(d.getTime()) ? String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0") : ""; }
    var m = /(\d{2}):(\d{2})/.exec(String(v || ""));
    return m ? m[1] + ":" + m[2] : "";
  }
  // La phrase d'en haut, dans l'ordre de PhraseMeteo : vigilance forte, pluie, vigilance jaune, gel, rafales, UV, sinon le calme.
  function meteoMurPhrase(m, maintenant) {
    var now = typeof maintenant === "number" ? maintenant : Date.now();
    var vig = m.vigilance, risques = vig && Array.isArray(vig.risques) ? vig.risques.map(function (r) { return String(r && r.nom || ""); }).filter(Boolean) : [];
    var dirVig = function () { return "Vigilance " + vig.couleur + (risques.length ? " : " + risques.join(", ") : "") + "."; };
    if (vig && (vig.couleur === "orange" || vig.couleur === "rouge")) return dirVig();
    var pl = Array.isArray(m.pluie15) ? m.pluie15 : [];
    if (pl.length && meteoMurNombre(pl[0].mm) >= 0.1 && meteoMurNombre(pl[0].t) <= now + 15 * 60000) return "Il pleut en ce moment.";
    for (var i = 0; i < pl.length; i++) {
      if (meteoMurNombre(pl[i].mm) >= 0.1) {
        var min = Math.max(0, Math.round((Number(pl[i].t) - now) / 60000 / 5) * 5);
        return min < 5 ? "Pluie imminente." : "Pluie dans " + min + " min.";
      }
    }
    if (vig && vig.couleur === "jaune") return dirVig();
    var heures = (Array.isArray(m.heures) ? m.heures : []).filter(function (h) { return Number(h.t) >= now - 3600000 && Number(h.t) <= now + 12 * 3600000 && meteoMurNombre(h.temp) != null; });
    var froid = heures.reduce(function (a, h) { return !a || h.temp < a.temp ? h : a; }, null);
    if (froid && froid.temp <= 0) {
      var hh = new Date(Number(froid.t)).getHours();
      return "Gelée " + (hh >= 18 || hh < 6 ? "cette nuit" : "ce matin") + ", jusqu'à " + Math.round(froid.temp) + "°.";
    }
    var auj = Array.isArray(m.jours) && m.jours[0] ? m.jours[0] : {};
    var raf = Math.max(meteoMurNombre(m.maintenant && m.maintenant.rafalesKmh) || 0, meteoMurNombre(auj.rafalesMax) || 0);
    if (raf >= 70) return "Rafales jusqu'à " + Math.round(raf) + " km/h.";
    var uv = Math.max(meteoMurNombre(m.maintenant && m.maintenant.uv) || 0, meteoMurNombre(auj.uvMax) || 0);
    if (uv >= 6 && new Date(now).getHours() < 16) return "UV forts aujourd'hui : protégez-vous.";
    var air = m.air && meteoMurNombre(m.air.indice);
    return "Pas de pluie prévue." + (air >= 4 ? " Air mauvais : limitez l'effort dehors." : "");
  }
  function meteoMurCarte(parent, titre, cls) {
    var c = el("section", "m-carte" + (cls ? " " + cls : ""), parent);
    if (titre) el("h3", "", c, titre);
    return c;
  }
  function meteoMurSegments(parent, n, plein, couleur) {
    var s = el("div", "m-segs", parent);
    for (var i = 0; i < n; i++) { var x = el("i", "", s); if (i < plein) x.style.background = couleur; }
    return s;
  }
  // Dessine toute la météo dans `corps` (vidé d'abord). `m` : la réponse du site, relue prudemment.
  function meteoMurDessiner(corps, m, maintenant) {
    var now = typeof maintenant === "number" ? maintenant : Date.now();
    corps.replaceChildren();
    var w = el("div", "meteo-mur", corps);
    var mt = m.maintenant || {};
    var auj = Array.isArray(m.jours) && m.jours[0] ? m.jours[0] : {};
    // En-tête : la température, le ciel, le ressenti, max et min.
    var hero = el("div", "m-hero", w);
    meteoSceneMonter(hero, meteoSceneType(mt.code != null ? mt.code : mt.condition, mt.jour), false);
    var tete = el("div", "m-tete", hero);
    var temp = el("div", "m-temp", tete, meteoMurDeg(mt.temp));
    meteoSceneCompter(temp, meteoMurNombre(mt.temp), meteoMurDeg);
    var ciel = el("div", "m-ciel", tete);
    el("b", "", ciel, meteoMurCiel(mt.code, mt.jour) || "Météo");
    var sous = [];
    if (meteoMurNombre(mt.ressentie) != null) sous.push("Ressenti " + meteoMurDeg(mt.ressentie));
    if (meteoMurNombre(auj.max) != null) sous.push("max " + meteoMurDeg(auj.max) + " · min " + meteoMurDeg(auj.min));
    el("span", "", ciel, sous.join(" · "));
    if (m.lieu && m.lieu.nom) el("span", "", ciel, String(m.lieu.nom).slice(0, 60));
    el("p", "m-phrase", w, meteoMurPhrase(m, now));
    // Vigilance (rien si verte).
    var vig = m.vigilance;
    if (vig && ["jaune", "orange", "rouge"].indexOf(vig.couleur) >= 0) {
      var v = meteoMurCarte(w, null, "m-vig " + vig.couleur);
      var risques = Array.isArray(vig.risques) ? vig.risques : [];
      var forts = risques.filter(function (r) { return r && r.couleur === vig.couleur; }), autres = risques.filter(function (r) { return r && r.couleur !== vig.couleur && r.couleur !== "verte"; });
      el("b", "", v, "Vigilance " + vig.couleur + (forts.length ? " · " + forts.map(function (r) { return String(r.nom || ""); }).join(", ") : "") + (vig.fin ? " jusqu'à " + meteoMurHeureMin(vig.fin) : ""));
      if (autres.length) el("span", "m-petit", v, "Aussi : " + autres.map(function (r) { return String(r.nom || "") + " (" + r.couleur + ")"; }).join(", "));
      el("span", "m-petit", v, vig.source === "ha" ? "Source : Home Assistant" : "Source : Météo-France");
    }
    // Pluie, deux heures (quarts d'heure).
    var pl = Array.isArray(m.pluie15) ? m.pluie15.slice(0, 8) : [];
    if (pl.length) {
      var p = meteoMurCarte(w, "Pluie, deux heures");
      var barres = el("div", "m-barres", p);
      pl.forEach(function (q) {
        var mm = Math.max(0, meteoMurNombre(q.mm) || 0), b = el("i", mm >= 0.1 ? "p" : "", barres);
        b.dataset.h = String(Math.round(Math.min(mm / 2, 1) * 100));
        b.style.height = b.dataset.h + "%";
        b.title = toileNombre(Math.round(mm * 10) / 10) + " mm";
      });
      meteoSceneRemplir(barres);
      var lg = el("div", "m-legende", p);
      ["maint.", "+30 min", "+1 h", "+1 h 30", "+2 h"].forEach(function (t) { el("span", "", lg, t); });
    }
    // Prochaines heures (12).
    var hs = (Array.isArray(m.heures) ? m.heures : []).filter(function (h) { return Number(h.t) >= now - 3600000; }).slice(0, 12);
    if (hs.length) {
      var hc = meteoMurCarte(w, "Prochaines heures"), grille = el("div", "m-heures", hc);
      hs.forEach(function (h) {
        var x = el("div", "m-heure", grille);
        el("span", "h", x, meteoMurHeure(Number(h.t)));
        meteoMurIcone(h.code, h.jour, x);
        el("span", "t", x, meteoMurDeg(h.temp));
        el("span", "pp", x, meteoMurNombre(h.pluieProba) >= 20 ? Math.round(h.pluieProba) + " %" : "");
      });
    }
    // Les jours, sur une échelle commune.
    var js = (Array.isArray(m.jours) ? m.jours : []).slice(0, 10).filter(function (j) { return meteoMurNombre(j.min) != null && meteoMurNombre(j.max) != null; });
    if (js.length) {
      var jc = meteoMurCarte(w, js.length + " jours");
      var bas = Math.min.apply(null, js.map(function (j) { return j.min; })), haut = Math.max.apply(null, js.map(function (j) { return j.max; })), e = Math.max(1, haut - bas);
      var aujd = new Date(now), cle = function (d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
      var demain = new Date(now + 86400000);
      js.forEach(function (j) {
        var l = el("div", "m-jour", jc), date = String(j.date || "");
        var nom = date === cle(aujd) ? "Auj." : date === cle(demain) ? "Dem." : (function () { var d = new Date(date + "T12:00:00"); return isFinite(d.getTime()) ? METEO_MUR_JOURS[d.getDay()] : date; })();
        el("span", "", l, nom);
        meteoMurIcone(j.code, true, l);
        el("span", "pp", l, meteoMurNombre(j.pluieProba) >= 40 ? Math.round(j.pluieProba) + " %" : "");
        el("span", "mn", l, meteoMurDeg(j.min));
        var ech = el("div", "m-echelle", l), i = el("i", "", ech);
        i.style.left = Math.round((j.min - bas) / e * 100) + "%";
        i.style.width = Math.max(3, Math.round((j.max - j.min) / e * 100)) + "%";
        el("span", "mx", l, meteoMurDeg(j.max));
      });
    }
    // Qualité de l'air.
    var air = m.air, ind = air && meteoMurNombre(air.indice);
    if (ind >= 1 && ind <= 6) {
      var ac = meteoMurCarte(w, "Qualité de l'air"), n = Math.round(ind);
      var lab = METEO_MUR_AIR[n - 1] + " · " + n + "/6";
      el("b", "", ac, lab);
      meteoMurSegments(ac, 6, n, METEO_MUR_AIR_COULEURS[n - 1]);
      var dom = air.dominant ? String(air.dominant).slice(0, 20) : "";
      el("span", "m-petit", ac, n < 3 ? "Rien à signaler." : (dom ? "À cause de : " + dom + ". " : "") + (n >= 4 ? "Limitez l'effort dehors." : ""));
    }
    // Pollens.
    var pol = Array.isArray(m.pollens) ? m.pollens.filter(function (x) { return x && METEO_MUR_POLLENS[x.nom]; }) : [];
    if (pol.length) {
      var pc = meteoMurCarte(w, "Pollens");
      pol.filter(function (x) { return x.niveau > 0; }).sort(function (a, b) { return b.niveau - a.niveau; }).forEach(function (x) {
        var r = el("div", "m-pollen", pc), nv = Math.max(1, Math.min(4, Math.round(x.niveau)));
        el("span", "", r, METEO_MUR_POLLENS[x.nom]);
        meteoMurSegments(r, 4, nv, nv >= 3 ? "#e8833a" : "#e2a94a");
        el("span", "m-petit", r, METEO_MUR_NIVEAUX[nv]);
      });
      var zero = pol.filter(function (x) { return !(x.niveau > 0); }).map(function (x) { return METEO_MUR_POLLENS[x.nom]; });
      if (zero.length) el("span", "m-petit", pc, zero.join(", ") + " : rien aujourd'hui");
    }
    // Les mesures.
    var minis = el("div", "m-minis", w);
    var mini = function (titre, valeur, detail) {
      if (!valeur) return;
      var x = el("div", "m-mini", minis);
      el("span", "", x, titre); el("b", "", x, valeur); if (detail) el("small", "", x, detail);
    };
    var uv = meteoMurNombre(mt.uv);
    mini("UV", uv == null ? "" : String(Math.round(uv)), uv == null ? "" : uv < 3 ? "faible" : uv < 6 ? "modéré" : uv < 8 ? "élevé" : uv < 11 ? "très élevé" : "extrême");
    mini("Vent", meteoMurNombre(mt.ventKmh) == null ? "" : Math.round(mt.ventKmh) + " km/h", meteoMurNombre(mt.rafalesKmh) == null ? "" : "rafales " + Math.round(mt.rafalesKmh));
    mini("Humidité", meteoMurNombre(mt.humidite) == null ? "" : Math.round(mt.humidite) + " %", "");
    mini("Pression", meteoMurNombre(mt.pression) == null ? "" : Math.round(mt.pression) + " hPa", "");
    var lev = meteoMurHeureMin(auj.lever), cou = meteoMurHeureMin(auj.coucher);
    mini("Soleil", lev && cou ? lev + " · " + cou : "", lev && cou ? "lever · coucher" : "");
    var vis = meteoMurNombre(mt.visibiliteM);
    mini("Visibilité", vis == null ? "" : (vis >= 10000 ? "10+ km" : toileNombre(Math.round(vis / 100) / 10) + " km"), "");
    var src = Array.isArray(m.sources) ? m.sources.map(function (s) { return String(s).slice(0, 30); }).filter(Boolean) : [];
    var age = meteoMurNombre(m.t) == null ? null : Math.max(0, Math.round((now - m.t) / 60000));
    el("p", "m-sources", w, (src.length ? "Sources : " + src.join(", ") : "") + (age == null ? "" : (src.length ? " · " : "") + (age < 1 ? "lu à l'instant" : "lu il y a " + age + " min")));
    return w;
  }
  // Lit la météo de la maison par l'API du propriétaire (/moi) et la dessine ; en panne, un bandeau « Réessayer ».
  function toileMeteoDetail(corps, toile) {
    var faute = function (t) { var e = new Error(t); e.igor = true; return e; };
    var lire = function () {
      corps.replaceChildren();
      el("p", "m-attente", corps, "Lecture de la météo…").style.cssText = "padding: 40px; color: var(--t-dim); font-size: 26px;";
      toile.demander_(toile.api + "/moi/meteo?lieu=maison").then(function (x) {
        if (x.status === 403) throw faute("La météo détaillée s'ouvre clé présente seulement");
        if (x.status === 404) throw faute("La position de la maison n'est pas connue");
        if (!x.ok) throw faute("La météo ne répond pas");
        return x.json();
      }).then(function (m) {
        if (!m || typeof m !== "object" || !m.maintenant) throw faute("La météo ne répond pas");
        if (corps.isConnected) meteoMurDessiner(corps, m);
      }).catch(function (e) {
        corps.replaceChildren();
        toilePanne(corps, lire, e && e.igor ? e.message : "La météo ne répond pas");
      });
    };
    lire();
  }
