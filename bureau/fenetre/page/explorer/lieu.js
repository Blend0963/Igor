// La carte de la page « Téléphone » : le fond, les lieux et les repères d'Explorer, votre téléphone au milieu. Aucun pont, aucune
// commande : l'hôte appelle `IgorLieu.montrer`, et lit dans le titre du document si la carte est prête ou refusée.
(function () {
  "use strict";
  var carte = null, ou = null, ZOOM = 15.6;
  function viser(vite) { if (carte && ou) carte.aller(ou.lat, ou.lon, ZOOM, vite); }
  // d : { token, lat, lon, reperes }
  function montrer(d) {
    var avant = ou; ou = { lat: d.lat, lon: d.lon };
    document.getElementById("coordonnees").textContent = d.lat.toFixed(5) + ", " + d.lon.toFixed(5);
    if (!carte) {
      try {
        carte = window.IgorCarte.creer(document.getElementById("carte"), {
          token: d.token, centre: [d.lon, d.lat], zoom: ZOOM, incline: 55,
          pret: function () { document.title = "prete"; }, refuse: function () { document.title = "refusee"; }, perdue: function () { document.title = "refusee"; }
        });
      } catch (e) { carte = null; document.title = "refusee"; return; }
    } else if (avant.lat !== ou.lat || avant.lon !== ou.lon) viser(true);
    carte.ici(ou);
    if (d.reperes) carte.reperes(window.IgorCarte.reperesDe(d.reperes));
  }
  var b = document.createElement("button"); b.type = "button"; b.id = "viser"; b.title = "Position du téléphone"; b.setAttribute("aria-label", b.title);
  b.appendChild(window.IgorPictos.icone("viser")); b.addEventListener("click", function () { viser(true); }); document.getElementById("outils").appendChild(b);
  window.IgorLieu = { montrer: montrer };
})();
