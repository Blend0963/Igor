// Les pictogrammes au trait d'Explorer (grille de 24). Ceux des familles et des repères sont ceux du téléphone.
(function () {
  "use strict";
  var D = {
    voir: "M12 3.5l2 6 6 2.5-6 2.5-2 6-2-6-6-2.5 6-2.5z",
    transports: "M8 3.5H16A3 3 0 0 1 19 6.5V14.5A3 3 0 0 1 16 17.5H8A3 3 0 0 1 5 14.5V6.5A3 3 0 0 1 8 3.5ZM5 11.5h14M8.5 14.6h.01M15.5 14.6h.01M8 17.5V20M16 17.5V20",
    manger: "M7 3v7a2 2 0 0 0 2 2v9M11 3v7a2 2 0 0 1-2 2M9 3v5M17 3c-2 1-3 4-3 7h3v11z",
    stations: "M5 20V6a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v14M4 20h11M7.5 8h4M14 11h2a1.5 1.5 0 0 1 1.5 1.5V16a1.5 1.5 0 0 0 3 0V9l-3-3",
    parcs: "M8 12A4 4 0 1 0 16 12A4 4 0 1 0 8 12ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
    commerces: "M3 4h2.500l2.200 10.500h10l2-7.500H6.500M7.7 18.5A1.3 1.3 0 1 0 10.3 18.5A1.3 1.3 0 1 0 7.7 18.5ZM15.7 18.5A1.3 1.3 0 1 0 18.3 18.5A1.3 1.3 0 1 0 15.7 18.5Z",
    sante: "M9.500 4h5v5.500H20v5h-5.500V20h-5v-5.500H4v-5h5.500z",
    hotels: "M3 18.500V6M3 14.500h18v4M21 14.500v-2a3 3 0 0 0-3-3h-7v5M5.4 11A1.6 1.6 0 1 0 8.6 11A1.6 1.6 0 1 0 5.4 11Z",
    loisirs: "M11.2 4.5A1.8 1.8 0 1 0 14.8 4.5A1.8 1.8 0 1 0 11.2 4.5ZM8.500 21l2.500-6-1.500-3 1-4 3 1 2 3.500 2.500 1M10.500 8l-3 2v3M13.500 14.500l2 2 .500 4.500",
    services: "M3.500 9.500L12 4l8.500 5.500zM6 10v7M10 10v7M14 10v7M18 10v7M4 20h16",
    auto: "M4 16v-3.5L6 7.5A2 2 0 0 1 7.9 6h8.2A2 2 0 0 1 18 7.5l2 5V16M4 16h16M4 16v2.5M20 16v2.5M4.5 12h15M7.3 14h.1M16.6 14h.1",
    maison: "M4 11l8-7 8 7v8.5a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z",
    travail: "M6.5 5H17.5A2.5 2.5 0 0 1 20 7.5V18A2.5 2.5 0 0 1 17.5 20.5H6.5A2.5 2.5 0 0 1 4 18V7.5A2.5 2.5 0 0 1 6.5 5ZM4 10h16M8.5 3v4M15.5 3v4",
    garde: "M12 20s-7.5-4.8-7.5-10.2a4.2 4.2 0 0 1 7.5-2.6 4.2 4.2 0 0 1 7.5 2.6c0 5.4-7.5 10.2-7.5 10.2z",
    loupe: "M10.8 4.5a6.3 6.3 0 1 0 0 12.6a6.3 6.3 0 0 0 0 -12.6M15.5 15.5l5 5",
    couches: "M12 4l8 4.5-8 4.5-8-4.5zM4 13l8 4.5 8-4.5",
    viser: "M12 7a5 5 0 1 0 0 10a5 5 0 0 0 0 -10M12 3.5v3.5M12 17v3.5M3.5 12H7M17 12h3.500",
    aller: "M20 4L4 11l6.5 2.5L13 20z",
    pied: "M13 2.700a1.800 1.800 0 1 0 0 3.600a1.800 1.800 0 0 0 0 -3.600M9 21l2.500-6-1.500-3 1-4 3 1.500 3 1.500M12 15l3 6M11 8l-3 2v3",
    voiture: "M4 15.500v-3l2-5h12l2 5v3zM4 12.500h16M7 15.500v2M17 15.500v2",
    velo: "M6.500 12.500a3.500 3.500 0 1 0 0 7a3.500 3.500 0 0 0 0 -7M17.500 12.500a3.500 3.500 0 1 0 0 7a3.500 3.500 0 0 0 0 -7M6.500 16l4-7h4l3 7M9 12h7",
    telephone: "M9 2.500h6a2.500 2.500 0 0 1 2.500 2.500v14a2.500 2.500 0 0 1 -2.500 2.500h-6a2.500 2.500 0 0 1 -2.500 -2.500v-14a2.500 2.500 0 0 1 2.500 -2.500zM11 18.500h2",
    croix: "M6 6l12 12M18 6L6 18"
  };
  var SVG = "http://www.w3.org/2000/svg";
  // « Parkings » s'écrit d'une lettre, comme sur le téléphone.
  function icone(nom) {
    if (nom === "parkings") { var i = document.createElement("i"); i.className = "ic lettre"; i.textContent = "P"; i.setAttribute("aria-hidden", "true"); return i; }
    var s = document.createElementNS(SVG, "svg"), p = document.createElementNS(SVG, "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ic"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", D[nom] || D.voir); s.appendChild(p);
    return s;
  }
  window.IgorPictos = { icone: icone };
})();
