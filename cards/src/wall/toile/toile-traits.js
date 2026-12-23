  // ----- les pictogrammes au trait du mur (croquis 175) -----
  // Une seule famille : des traits sur 24 × 24, bouts ronds, aucun plein ; la couleur est celle du texte, la taille celle
  // de `font-size`. Des dessins constants du code, jamais un texte venu du serveur.
  //   toileTrait("cloche", parent) pose le pictogramme ; toileTraitSvg("cloche") rend son texte (pour un innerHTML constant).
  var TRAITS = {
    soleil: "<circle cx='12' cy='12' r='4'/><path d='M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4'/>",
    nuage: "<path d='M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10.5a4 4 0 0 1-.5 8z'/>",
    pluie: "<path d='M7 15.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 7.5a4 4 0 0 1-.5 8z'/><path d='M8.5 18.5l-1 2.5M12.5 18.5l-1 2.5M16.5 18.5l-1 2.5'/>",
    lune: "<path d='M20 14.2A8 8 0 0 1 9.8 4a8 8 0 1 0 10.2 10.2z'/>",
    reveil: "<circle cx='12' cy='13' r='7.5'/><path d='M12 9v4.2l2.6 1.6M4.5 4.5L2.8 6.2M19.5 4.5l1.7 1.7'/>",
    sablier: "<path d='M7 3h10M7 21h10M8 3v3.5c0 2 4 3.5 4 5.5s-4 3.5-4 5.5V21M16 3v3.5c0 2-4 3.5-4 5.5s4 3.5 4 5.5V21'/>",
    lampe: "<path d='M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z'/>",
    volet: "<rect x='4' y='3.5' width='16' height='17' rx='2'/><path d='M4 8h16M4 12h16M4 16h16'/>",
    enceinte: "<rect x='6' y='2.5' width='12' height='19' rx='3'/><circle cx='12' cy='14.5' r='3.2'/><path d='M12 6.8h.01'/>",
    ventilo: "<circle cx='12' cy='12' r='1.6'/><path d='M12 10.4c-2-3-1.5-6.9 1.2-6.9 2.6 0 2.4 4.3-1.2 6.9zM13.6 12c3-2 6.9-1.5 6.9 1.2 0 2.6-4.3 2.4-6.9-1.2zM12 13.6c2 3 1.5 6.9-1.2 6.9-2.6 0-2.4-4.3 1.2-6.9zM10.4 12c-3 2-6.9 1.5-6.9-1.2 0-2.6 4.3-2.4 6.9 1.2z'/>",
    ecran: "<rect x='3' y='4.5' width='18' height='12' rx='2'/><path d='M8.5 20h7'/>",
    maison: "<path d='M4 11l8-7 8 7v8.5a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z'/>",
    grille: "<rect x='4' y='4' width='6.5' height='6.5' rx='1.5'/><rect x='13.5' y='4' width='6.5' height='6.5' rx='1.5'/><rect x='4' y='13.5' width='6.5' height='6.5' rx='1.5'/><rect x='13.5' y='13.5' width='6.5' height='6.5' rx='1.5'/>",
    micro: "<rect x='9' y='3' width='6' height='11' rx='3'/><path d='M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3'/>",
    marche: "<path d='M12 3.5v8M7 6.3a7.5 7.5 0 1 0 10 0'/>",
    bus: "<rect x='5' y='3.5' width='14' height='14' rx='3'/><path d='M5 11.5h14M8.5 14.6h.01M15.5 14.6h.01M8 17.5V20M16 17.5V20'/>",
    agenda: "<rect x='4' y='5' width='16' height='15.5' rx='2.5'/><path d='M4 10h16M8.5 3v4M15.5 3v4'/>",
    croix: "<path d='M6 6l12 12M18 6L6 18'/>",
    plus: "<path d='M12 5v14M5 12h14'/>",
    moins: "<path d='M5 12h14'/>",
    note: "<path d='M9 18V5.5l10-2V16'/><circle cx='6.5' cy='18' r='2.5'/><circle cx='16.5' cy='16' r='2.5'/>",
    cloche: "<path d='M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21h4'/>",
    film: "<rect x='3.5' y='5' width='17' height='14' rx='2'/><path d='M10 9.5v5l4.5-2.5z'/>",
    pause: "<path d='M8.5 5.5v13M15.5 5.5v13'/>",
    chevron: "<path d='M9 5.5l6.5 6.5L9 18.5'/>",
    lune2: "<path d='M20 14.2A8 8 0 0 1 9.8 4a8 8 0 1 0 10.2 10.2z'/><path d='M16 4.5v3M14.5 6h3'/>",
    son: "<path d='M4 9.5h3l4.5-4v13l-4.5-4H4zM15 9a4 4 0 0 1 0 6M17.5 6.5a7.5 7.5 0 0 1 0 11'/>",
    boussole: "<circle cx='12' cy='12' r='8.5'/><path d='M15.5 8.5l-2 5-5 2 2-5z'/>",
    recents: "<path d='M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4.5v4h4M12 8v4.3l2.8 1.7'/>",
    pages: "<rect x='3.5' y='6.5' width='13' height='13' rx='2'/><path d='M7.5 6.5v-2h13v13h-4'/>",
    epingle: "<path d='M9 3.5h6l-1 6 3.5 3.5h-11L10 9.5zM12 13v7.5'/>",
    lecture: "<path d='M8 5.5v13l10.5-6.5z'/>",
    suivant: "<path d='M6 6v12l9-6zM18 6v12'/>",
    thermo: "<path d='M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z'/>",
    aspi: "<circle cx='12' cy='12' r='8.5'/><circle cx='12' cy='12' r='2.5'/><path d='M12 3.5v2'/>",
    invite: "<circle cx='12' cy='8.5' r='3.5'/><path d='M5 20a7 7 0 0 1 14 0'/>",
    coche: "<path d='M5 12.5l4.5 4.5L19 7.5'/>",
    peu: "<path d='M8.2 7.2A3.8 3.8 0 0 1 15 6M10.5 1.8v1.4M4.6 4.6l1 1M16.4 4.6l-1 1M2.6 10h1.4'/><path d='M8 20a4 4 0 0 1-.5-7.96A5.4 5.4 0 0 1 18 12.9a3.6 3.6 0 0 1-.5 7.1z'/>",
    peunuit: "<path d='M13.5 5.5A4.6 4.6 0 0 1 8.2 1.9a5 5 0 0 0-3.7 7.3'/><path d='M8 20a4 4 0 0 1-.5-7.96A5.4 5.4 0 0 1 18 12.9a3.6 3.6 0 0 1-.5 7.1z'/>",
    brouillard: "<path d='M4 8h16M6.5 12h13M4 16h12M18.5 16h1.5'/>",
    neige: "<path d='M7 15.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 7.5a4 4 0 0 1-.5 8z'/><path d='M8 19h.01M12 19h.01M16 19h.01M10 21.5h.01M14 21.5h.01'/>",
    orage: "<path d='M7 15.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 7.5a4 4 0 0 1-.5 8z'/><path d='M12.5 13.5l-2.5 4h4l-2.5 4'/>",
    telephone: "<path d='M6.5 3.5h3l1.5 4-2 1.5a12 12 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2z'/>",
    alerte: "<path d='M12 4L2.8 19.5h18.4zM12 10v4.5M12 17.2h.01'/>",
    mobile: "<rect x='6.5' y='2.5' width='11' height='19' rx='2.5'/><path d='M11 18.5h2'/>",
    cadenas: "<rect x='5' y='10.5' width='14' height='10' rx='2.5'/><path d='M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2'/>",
    bouclier: "<path d='M12 3l7.500 2.800v5.700c0 4.600-3 8-7.500 9.500-4.500-1.500-7.500-4.900-7.500-9.500V5.800z'/>",
    prise: "<path d='M8.5 3v5M15.5 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4'/>",
    mesure: "<path d='M5 19v-5M12 19V9M19 19V5'/>",
    etincelle: "<path d='M12 3.5l2 6 6 2.5-6 2.5-2 6-2-6-6-2.5 6-2.5z'/>"
  };
  var TOILE_TRAITS_CSS = "svg.i-t.i-t { width: 1em; height: 1em; flex: none; fill: none !important; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }";
  function toileTraitSvg(nom) { return "<svg class='i-t' viewBox='0 0 24 24' aria-hidden='true'>" + (TRAITS[nom] || "") + "</svg>"; }
  function toileTrait(nom, parent) {
    var b = document.createElement("span");
    b.innerHTML = toileTraitSvg(nom);
    if (parent) parent.appendChild(b.firstChild); else return b.firstChild;
    return parent.lastChild;
  }
