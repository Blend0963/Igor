.pragma library
// Les pictogrammes au trait d'Igor : la même famille que le mur (cards/src/wall/toile/toile-traits.js), traits sur
// 24 × 24, bouts ronds, aucun plein. Des dessins constants du code, jamais un texte venu d'ailleurs.
var TRAITS = {
    soleil: "<circle cx='12' cy='12' r='4'/><path d='M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4'/>",
    lune: "<path d='M20 14.2A8 8 0 0 1 9.8 4a8 8 0 1 0 10.2 10.2z'/>",
    lampe: "<path d='M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z'/>",
    volet: "<rect x='4' y='3.5' width='16' height='17' rx='2'/><path d='M4 8h16M4 12h16M4 16h16'/>",
    enceinte: "<rect x='6' y='2.5' width='12' height='19' rx='3'/><circle cx='12' cy='14.5' r='3.2'/><path d='M12 6.8h.01'/>",
    ecran: "<rect x='3' y='4.5' width='18' height='12' rx='2'/><path d='M8.5 20h7'/>",
    grille: "<rect x='4' y='4' width='6.5' height='6.5' rx='1.5'/><rect x='13.5' y='4' width='6.5' height='6.5' rx='1.5'/><rect x='4' y='13.5' width='6.5' height='6.5' rx='1.5'/><rect x='13.5' y='13.5' width='6.5' height='6.5' rx='1.5'/>",
    micro: "<rect x='9' y='3' width='6' height='11' rx='3'/><path d='M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3'/>",
    marche: "<path d='M12 3.5v8M7 6.3a7.5 7.5 0 1 0 10 0'/>",
    croix: "<path d='M6 6l12 12M18 6L6 18'/>",
    clavier: "<rect x='3' y='6' width='18' height='12' rx='2.5'/><path d='M6.8 9.8h.01M10.3 9.8h.01M13.8 9.8h.01M17.2 9.8h.01M8.5 14.3h7'/>",
    cloche: "<path d='M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21h4'/>",
    chevron: "<path d='M9 5.5l6.5 6.5L9 18.5'/>",
    son: "<path d='M4 9.5h3l4.5-4v13l-4.5-4H4zM15 9a4 4 0 0 1 0 6M17.5 6.5a7.5 7.5 0 0 1 0 11'/>",
    sonCoupe: "<path d='M4 9.5h3l4.5-4v13l-4.5-4H4zM15.5 9.5l5 5M20.5 9.5l-5 5'/>",
    pages: "<rect x='3.5' y='6.5' width='13' height='13' rx='2'/><path d='M7.5 6.5v-2h13v13h-4'/>",
    thermo: "<path d='M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z'/>",
    coche: "<path d='M5 12.5l4.5 4.5L19 7.5'/>",
    telephone: "<path d='M6.5 3.5h3l1.5 4-2 1.5a12 12 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2z'/>",
    mobile: "<rect x='6.5' y='2.5' width='11' height='19' rx='2.5'/><path d='M11 18.5h2'/>",
    cadenas: "<rect x='5' y='10.5' width='14' height='10' rx='2.5'/><path d='M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2'/>",
    cadenasOuvert: "<rect x='5' y='10.5' width='14' height='10' rx='2.5'/><path d='M8 10.5V8a4 4 0 0 1 7.700-1.500M12 14.500v2'/>",
    notes: "<path d='M6 3.5h8.5l4 4v13h-12.5z'/><path d='M14 3.5v4.5h4.5M9 12h6.5M9 16h4.5'/>",
    bulle: "<path d='M4 5.5h16v10.5h-9.5l-4 3.5v-3.5h-2.5z'/>",
    courbe: "<path d='M4 4v16h16M7.5 15l4-5 3 3 5-6.5'/>",
    envoi: "<path d='M12 19.500V5M6 11l6-6 6 6'/>",
    wifi: "<path d='M2.500 9.500a14 14 0 0 1 19 0M5.500 13a9.500 9.500 0 0 1 13 0M8.700 16.300a4.800 4.800 0 0 1 6.600 0M12 19.500h.01'/>",
    bluetooth: "<path d='M7 7.500l10 9-5 4.500V3l5 4.500-10 9'/>",
    avion: "<path d='M12 2.500c.9 0 1.600 1 1.600 2.500v4.300l7.400 4.700v2l-7.400-2.300v4.100l2.100 1.600v1.600l-3.700-1-3.700 1v-1.600l2.100-1.600v-4.100l-7.400 2.300v-2l7.400-4.700V5c0-1.500.7-2.500 1.600-2.500z'/>",
    maison: "<path d='M4 11l8-6.5 8 6.5v8.5h-5.500v-5.500h-5v5.500H4z'/>",
    retour: "<path d='M15 5.5L8.500 12l6.500 6.500'/>",
    // la force du signal : le point, puis un, deux arcs (le pictogramme « wifi » entier est le plus fort)
    wifi1: "<path d='M12 19.500h.01'/>",
    wifi2: "<path d='M8.700 16.300a4.800 4.800 0 0 1 6.600 0M12 19.500h.01'/>",
    wifi3: "<path d='M5.500 13a9.500 9.500 0 0 1 13 0M8.700 16.300a4.800 4.800 0 0 1 6.600 0M12 19.500h.01'/>",
    casque: "<path d='M4.500 15v-3a7.500 7.500 0 0 1 15 0v3'/><rect x='3.500' y='14' width='4' height='6.500' rx='1.600'/><rect x='16.500' y='14' width='4' height='6.500' rx='1.600'/>",
    souris: "<rect x='7' y='3' width='10' height='18' rx='5'/><path d='M12 7v3'/>",
    // le ciel (panneau de l'heure)
    nuage: "<path d='M7 18.500a4 4 0 0 1-.4-8 5.500 5.500 0 0 1 10.600-1.200A4.600 4.600 0 0 1 17 18.500z'/>",
    pluie: "<path d='M7 14.500a4 4 0 0 1-.4-8 5.500 5.500 0 0 1 10.600-1.200A4.600 4.600 0 0 1 17 14.500zM9 18l-.8 2.500M13 18l-.8 2.500M17 18l-.8 2.500'/>",
    neige: "<path d='M7 14.500a4 4 0 0 1-.4-8 5.500 5.500 0 0 1 10.600-1.200A4.600 4.600 0 0 1 17 14.500zM8 18.500h.01M12 18.500h.01M16 18.500h.01M10 21h.01M14 21h.01'/>",
    orage: "<path d='M7 14.500a4 4 0 0 1-.4-8 5.500 5.500 0 0 1 10.600-1.200A4.600 4.600 0 0 1 17 14.500zM12.500 16.500l-2 2.500h3l-2 2.500'/>",
    brouillard: "<path d='M4 8h12M7 12h13M4 16h11M18.500 16h1.500M19 8h1'/>",
    loupe: "<circle cx='10.800' cy='10.800' r='6.300'/><path d='M15.500 15.500l5 5'/>",
    voir: "<path d='M3 12c2.500-4.200 5.500-6.300 9-6.300s6.500 2.100 9 6.300c-2.500 4.200-5.500 6.300-9 6.300S5.500 16.200 3 12z'/><circle cx='12' cy='12' r='2.600'/>"
};

function svg(nom, rouge, vert, bleu, opacite, trait) {
    var dessin = TRAITS[nom] || "";
    return "data:image/svg+xml;utf8," + encodeURIComponent(
        "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='rgb(" + rouge + "," + vert + "," + bleu + ")' stroke-opacity='"
        + opacite + "' stroke-width='" + trait + "' stroke-linecap='round' stroke-linejoin='round'>" + dessin + "</svg>");
}
