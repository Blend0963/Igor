.pragma library
// Les pictogrammes au trait d'Igor : la même famille que le mur (cards/src/wall/toile/toile-traits.js), traits sur
// 24 × 24, bouts ronds, aucun plein (croquis 223). Des dessins constants du code, jamais un texte venu d'ailleurs.
var TRAITS = {
    soleil: "<circle cx='12' cy='12' r='3.800'/><path d='M12 3.500v1.600M12 18.900v1.600M3.500 12h1.600M18.900 12h1.600M6 6l1.100 1.100M16.900 16.900L18 18M18 6l-1.100 1.100M7.100 16.900L6 18'/>",
    lune: "<path d='M19.500 14.200A8 8 0 0 1 9.800 4.500a8 8 0 1 0 9.700 9.700z'/>",
    lampe: "<path d='M9.200 17.500h5.600M10.200 20.500h3.600M8.900 14.600a6 6 0 1 1 6.200 0c-.6.500-.9 1.200-.9 1.900H9.800c0-.7-.3-1.400-.9-1.900z'/>",
    volet: "<rect x='4' y='3.5' width='16' height='17' rx='2'/><path d='M4 8h16M4 12h16M4 16h16'/>",
    enceinte: "<rect x='6' y='2.5' width='12' height='19' rx='3'/><circle cx='12' cy='14.5' r='3.2'/><path d='M12 6.8h.01'/>",
    machine: "<path d='M12 3l7.800 4.400v9.200L12 21l-7.800-4.400V7.400z'/><path d='M4.400 7.500L12 12l7.600-4.500M12 12v8.800'/>",
    ecran: "<rect x='3.500' y='5' width='17' height='11.500' rx='2.500'/><path d='M9 20h6'/>",
    grille: "<rect x='4' y='4' width='6.5' height='6.5' rx='1.5'/><rect x='13.5' y='4' width='6.5' height='6.5' rx='1.5'/><rect x='4' y='13.5' width='6.5' height='6.5' rx='1.5'/><rect x='13.5' y='13.5' width='6.5' height='6.5' rx='1.5'/>",
    trombone: "<path d='M19 11.500l-7.300 7.300a4.500 4.500 0 0 1 -6.400 -6.400l8 -8a3 3 0 0 1 4.300 4.300l-7.900 7.900a1.500 1.500 0 0 1 -2.200 -2.200l6.900 -6.900'/>",
    disque: "<path d='M3.500 12a8.500 8.500 0 1 0 17 0a8.500 8.500 0 1 0 -17 0zM9.700 12a2.300 2.300 0 1 0 4.600 0a2.300 2.300 0 1 0 -4.600 0zM6.500 12a5.500 5.500 0 0 1 5.500 -5.500'/>",
    micro: "<rect x='9' y='3' width='6' height='11' rx='3'/><path d='M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3'/>",
    marche: "<path d='M12 3.800v7.700M7.300 6.800a7.300 7.300 0 1 0 9.400 0'/>",
    photo: "<path d='M4 6.500a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v11a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2zM4.500 17l5 -5l4 4l2.500 -2.500l4 4M14 9a1.300 1.300 0 1 0 2.600 0a1.300 1.300 0 1 0 -2.600 0z'/>",
    croix: "<path d='M6 6l12 12M18 6L6 18'/>",
    clavier: "<rect x='3' y='6.500' width='18' height='11' rx='3'/><path d='M8.500 14h7M7 10.300h.01M10.300 10.300h.01M13.700 10.300h.01M17 10.300h.01'/>",
    cloche: "<path d='M6 16.500c1-1.300 1.300-2.800 1.300-5.300a4.700 4.700 0 0 1 9.400 0c0 2.500.3 4 1.300 5.300zM10.300 19.500a2 2 0 0 0 3.400 0'/>",
    chevron: "<path d='M9.500 6l6 6-6 6'/>",
    son: "<path d='M4.500 9.800v4.400h3l4.500 3.600V6.200L7.500 9.800zM15.500 9.200a4 4 0 0 1 0 5.600M18 6.800a7.300 7.300 0 0 1 0 10.400'/>",
    // le volume : le haut-parleur seul (zéro), un arc (la moitié ou moins), deux arcs (« son »)
    son0: "<path d='M4.500 9.800v4.400h3l4.500 3.600V6.200L7.500 9.800z'/>",
    son1: "<path d='M4.500 9.800v4.400h3l4.500 3.600V6.200L7.500 9.800zM15.500 9.200a4 4 0 0 1 0 5.600'/>",
    sonCoupe: "<path d='M4.500 9.800v4.400h3l4.500 3.600V6.200L7.500 9.800zM16 9.700l4.600 4.600M20.600 9.700L16 14.300'/>",
    pages: "<rect x='3.5' y='6.5' width='13' height='13' rx='2'/><path d='M7.5 6.5v-2h13v13h-4'/>",
    thermo: "<path d='M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z'/>",
    coche: "<path d='M5 12.5l4.5 4.5L19 7.5'/>",
    telephone: "<path d='M6.5 3.5h3l1.5 4-2 1.5a12 12 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2z'/>",
    mobile: "<rect x='6.5' y='2.5' width='11' height='19' rx='2.5'/><path d='M11 18.5h2'/>",
    cadenas: "<rect x='5.500' y='10.500' width='13' height='9.500' rx='3'/><path d='M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500'/>",
    empreinte: "<path d='M6.300 6.800A7.500 7.500 0 0 1 19.500 11.500v2.300M4.500 14.500v-3c0-.8.100-1.500.300-2.200M8 19c-.4-1.500-.5-3-.5-4.500v-3a4.500 4.500 0 0 1 9 0v3c0 1.600-.2 3-.6 4.300M11.200 20.500c-.5-2-.7-4-.7-6v-3a1.500 1.500 0 0 1 3 0v3c0 2-.2 4-.7 6'/>",
    cadenasOuvert: "<rect x='5.500' y='10.500' width='13' height='9.500' rx='3'/><path d='M8.500 10.500V7.500a3.500 3.500 0 0 1 6.700-1.400'/>",
    // deux arches l'une dans l'autre et le seuil : la passerelle Whonix ; et le pont où elle retrouve les navigateurs
    passerelle: "<path d='M4.500 19.500v-7.500a7.500 7.500 0 0 1 15 0v7.500M9 19.500v-7a3 3 0 0 1 6 0v7M3 19.500h18'/>",
    pont: "<path d='M3 16.500h18M6.500 16.500V7.500M17.500 16.500V7.500M6.500 8.500c2 4.500 9 4.500 11 0M6.500 8.500L3 12.500M17.500 8.500l3.500 4M12 11.900v4.600'/>",
    capture: "<path d='M4 8.500V6a2 2 0 0 1 2-2h2.500M15.500 4H18a2 2 0 0 1 2 2v2.500M20 15.500V18a2 2 0 0 1-2 2h-2.500M8.500 20H6a2 2 0 0 1-2-2v-2.500'/><circle cx='12' cy='12' r='3'/>",
    horloge: "<circle cx='12' cy='12' r='8'/><path d='M12 7.500V12l3 2'/>",
    notes: "<path d='M6 3.5h8.5l4 4v13h-12.5z'/><path d='M14 3.5v4.5h4.5M9 12h6.5M9 16h4.5'/>",
    bulle: "<path d='M4 5.5h16v10.5h-9.5l-4 3.5v-3.5h-2.5z'/>",
    courbe: "<path d='M4 4v16h16M7.5 15l4-5 3 3 5-6.5'/>",
    envoi: "<path d='M12 19.500V5M6 11l6-6 6 6'/>",
    wifi: "<path d='M3.200 9.600a12.600 12.600 0 0 1 17.600 0M6.300 13a8.200 8.200 0 0 1 11.400 0M9.400 16.300a3.800 3.800 0 0 1 5.200 0M12 19.300h.01'/>",
    bluetooth: "<path d='M7 7.800l10 8.400-5 4.300V3.500l5 4.300-10 8.400'/>",
    avion: "<path d='M10.300 9.200V5.200a1.700 1.700 0 0 1 3.400 0v4l6.300 4v2l-6.300-2v4l2 1.600v1.400L12 19.200l-3.700 1v-1.400l2-1.600v-4L4 15.200v-2z'/>",
    lieu: "<path d='M12 20.500c-3.800-4.200-6-7.300-6-10.500a6 6 0 0 1 12 0c0 3.200-2.200 6.300-6 10.500z'/><circle cx='12' cy='10' r='2.200'/>",
    maison: "<path d='M4 11l8-6.5 8 6.5v8.5h-5.500v-5.500h-5v5.500H4z'/>",
    retour: "<path d='M14.500 6l-6 6 6 6'/>",
    calme: "<circle cx='12' cy='12' r='8'/><circle cx='12' cy='12' r='3'/>",
    plus: "<path d='M12 5.500v13M5.500 12h13'/>",
    veille: "<path d='M12 7.500V12l3 2'/><circle cx='12' cy='12' r='8'/>",
    relancer: "<path d='M19 12a7 7 0 1 1-2.300-5.200M17.500 3.500v3.700h-3.700'/>",
    // la musique (croquis 239)
    musique: "<path d='M4 18a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0zM15 16a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0zM9 18V6l11-2v12'/>",
    precedent: "<path d='M7 5v14M18 6l-8 6 8 6z'/>",
    suivant: "<path d='M17 5v14M6 6l8 6-8 6z'/>",
    aleatoire: "<path d='M3 7h3.500c5 0 6 10 11 10H21M3 17h3.500c1.800 0 3-1.300 4-3M13.500 10c1-1.800 2.200-3 4-3H21M18 4l3 3-3 3M18 14l3 3-3 3'/>",
    repeter: "<path d='M4 11V9a3 3 0 0 1 3-3h13M17 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H4M7 21l-3-3 3-3'/>",
    voiture: "<path d='M4 16v-4l2-5h12l2 5v4zM4 12h16M6 16v2.500M18 16v2.500'/>",
    pc: "<path d='M4 5h16v11H4zM2 19.500h20'/>",
    spectre: "<path d='M4 14v5M8 9v10M12 4v15M16 11v8M20 15v4'/>",
    lire: "<path d='M8 5.500l10.500 6.500L8 18.500z'/>",
    pause: "<path d='M9 6v12M15 6v12'/>",
    web: "<circle cx='12' cy='12' r='8.500'/><path d='M3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17'/>",
    terminal: "<rect x='3.500' y='5' width='17' height='14' rx='3'/><path d='M7.500 10l2.500 2-2.500 2M12.500 14.500h4'/>",
    reglages: "<path d='M4 8h9M17 8h3M4 16h3M11 16h9'/><circle cx='15' cy='8' r='2'/><circle cx='9' cy='16' r='2'/>",
    // rester éveillé : une tasse et sa vapeur
    tasse: "<path d='M4.500 10h12v5.500a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4zM16.500 11.500h1.500a2.500 2.500 0 0 1 0 5h-1.500M8.500 4v2.500M12.500 4v2.500'/>",
    // le câble : une prise réseau, vue de face
    ethernet: "<rect x='4' y='4.500' width='16' height='15' rx='2.500'/><path d='M8 15.500v-4.500h2.500V9h3v2h2.500v4.500z'/>",
    // la force du signal : le point, puis un, deux arcs (le pictogramme « wifi » entier est le plus fort)
    wifi1: "<path d='M12 19.300h.01'/>",
    wifi2: "<path d='M9.400 16.300a3.800 3.800 0 0 1 5.200 0M12 19.300h.01'/>",
    wifi3: "<path d='M6.300 13a8.200 8.200 0 0 1 11.400 0M9.400 16.300a3.800 3.800 0 0 1 5.200 0M12 19.300h.01'/>",
    casque: "<path d='M4.500 15v-3a7.500 7.500 0 0 1 15 0v3'/><rect x='3.500' y='14' width='4' height='6.500' rx='1.600'/><rect x='16.500' y='14' width='4' height='6.500' rx='1.600'/>",
    souris: "<rect x='7' y='3' width='10' height='18' rx='5'/><path d='M12 7v3'/>",
    // le ciel (panneau de l'heure)
    nuage: "<path d='M7.500 18a4 4 0 0 1-.3-8 5.500 5.500 0 0 1 10.500 1.200A3.500 3.500 0 0 1 17 18z'/>",
    pluie: "<path d='M7 14.500a4 4 0 0 1-.4-8 5.500 5.500 0 0 1 10.600-1.200A4.600 4.600 0 0 1 17 14.500zM9 18l-.8 2.500M13 18l-.8 2.500M17 18l-.8 2.500'/>",
    neige: "<path d='M7 14.500a4 4 0 0 1-.4-8 5.500 5.500 0 0 1 10.600-1.200A4.600 4.600 0 0 1 17 14.500zM8 18.500h.01M12 18.500h.01M16 18.500h.01M10 21h.01M14 21h.01'/>",
    orage: "<path d='M7 14.500a4 4 0 0 1-.4-8 5.500 5.500 0 0 1 10.600-1.200A4.600 4.600 0 0 1 17 14.500zM12.500 16.500l-2 2.500h3l-2 2.500'/>",
    brouillard: "<path d='M4 8h12M7 12h13M4 16h11M18.500 16h1.500M19 8h1'/>",
    // les machines virtuelles
    cube: "<path d='M12 3l8 4.500v9L12 21l-8-4.500v-9zM12 12l8-4.500M12 12L4 7.500M12 12v9'/>",
    dossier: "<path d='M3.500 18V7a1.800 1.800 0 0 1 1.800-1.800h4l2 2.300h7.400a1.800 1.800 0 0 1 1.800 1.800V18a1.800 1.800 0 0 1-1.800 1.800H5.300A1.800 1.800 0 0 1 3.500 18z'/>",
    archive: "<path d='M4 8h16v11.500H4zM5.500 4.500h13L20 8H4zM12 11v4.500M10 13.700l2 2 2-2'/>",
    code: "<path d='M6 3h8l4 4v14H6zM14 3v4h4M10.500 12l-2 2.300 2 2.300M13.500 12l2 2.300-2 2.300'/>",
    colonnes: "<rect x='3.500' y='5' width='17' height='14' rx='3'/><path d='M12 5v14'/>",
    monter: "<path d='M12 19V6M6.500 11L12 5.500l5.500 5.500'/>",
    fichier: "<path d='M6 3h8l4 4v14H6zM14 3v4h4'/>",
    corbeille: "<path d='M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13'/>",
    disquette: "<path d='M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6'/>",
    barre: "<path d='M4 4l16 16'/>",
    serveur: "<path d='M5.5 4h13a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1 -1.5 1.5h-13a1.5 1.5 0 0 1 -1.5 -1.5v-4a1.5 1.5 0 0 1 1.5 -1.5zM5.5 13h13a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1 -1.5 1.5h-13a1.5 1.5 0 0 1 -1.5 -1.5v-4a1.5 1.5 0 0 1 1.5 -1.5zM7.5 7.5h.01M7.5 16.5h.01M11 7.5h5.5M11 16.5h5.5'/>",
    euro: "<path d='M17.5 6.5a7 7 0 1 0 0 11M4 10.5h9M4 13.5h9'/>",
    loupe: "<circle cx='10.800' cy='10.800' r='6.300'/><path d='M15.500 15.500l5 5'/>",
    voir: "<path d='M3 12c2.500-4.200 5.500-6.300 9-6.300s6.500 2.100 9 6.300c-2.500 4.200-5.500 6.300-9 6.300S5.500 16.200 3 12z'/><circle cx='12' cy='12' r='2.600'/>"
};

function svg(nom, rouge, vert, bleu, opacite, trait) {
    var dessin = TRAITS[nom] || "";
    return "data:image/svg+xml;utf8," + encodeURIComponent(
        "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='rgb(" + rouge + "," + vert + "," + bleu + ")' stroke-opacity='"
        + opacite + "' stroke-width='" + trait + "' stroke-linecap='round' stroke-linejoin='round'>" + dessin + "</svg>");
}
