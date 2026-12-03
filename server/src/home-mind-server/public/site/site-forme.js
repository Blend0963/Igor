// Le petit bandeau des pages de tableau : « ✎ Modifier » (si le rôle peut modifier ce tableau) et
// « Version téléphone / ordinateur » (si le rôle a un accueil pour chaque), « Carte » (Igor Explorer, si le rôle
// ouvre le tableau igor-gps), « Appareils » et « Réglages » (si le rôle a la page « Appareils »). Rien pour le mur ni l'autoradio.
(function () {
  "use strict";
  var tries = 0;
  // The page knows an empty « me » until the site answered: only a real one (with its user) counts.
  function me() { var m = window.IgorSite && window.IgorSite.me && window.IgorSite.me(); return m && m.user ? m : null; }
  function draw(m) {
    var parts = window.location.pathname.split("/"), board = parts[1] || "", view = decodeURIComponent(parts[2] || "");
    var mayEdit = Array.isArray(m.edit) && m.edit.indexOf(board) >= 0;
    var both = !!(m.home && m.home_narrow);
    var boards = Array.isArray(m.dashboards) ? m.dashboards.map(function (d) { return d && d.url_path; }) : [];
    var map = boards.indexOf("igor-gps") >= 0 && board !== "igor-gps";
    var devices = Array.isArray(m.pages) && m.pages.indexOf("appareils") >= 0;
    if (!mayEdit && !both && !map && !devices) return;
    var host = document.createElement("div");
    host.id = "igor-forme";
    var root = host.attachShadow({ mode: "open" });
    var style = document.createElement("style");
    style.textContent = ":host{position:fixed;left:12px;bottom:12px;z-index:40;display:flex;gap:6px;font:13px Barlow,Rubik,system-ui,sans-serif}" +
      "a,button{font:inherit;border:0;border-radius:22px;padding:0 14px;min-height:44px;min-width:44px;display:inline-flex;align-items:center;box-sizing:border-box;cursor:pointer;background:rgba(27,26,24,.82);color:#cfc9bf;text-decoration:none;backdrop-filter:blur(6px)}" +
      "a:hover,button:hover{color:#ece7de}";
    root.appendChild(style);
    if (mayEdit) {
      var a = document.createElement("a");
      a.className = "edit";
      a.textContent = "✎ Modifier";
      a.setAttribute("href", "/site/editeur.html?tableau=" + encodeURIComponent(board) + (view ? "&vue=" + encodeURIComponent(view) : ""));
      root.appendChild(a);
    }
    function link(text, href) { var l = document.createElement("a"); l.textContent = text; l.setAttribute("href", href); root.appendChild(l); }
    if (map) link("Carte", "/igor-gps/gps");
    if (devices) link("Appareils", "/site/appareils.html");
    if (devices) link("Réglages", "/site/reglages");
    if (both) {
      var onNarrow = m.home_narrow.split("/")[1] === board;
      var b = document.createElement("button");
      b.type = "button";
      b.className = "forme";
      b.textContent = onNarrow ? "Version ordinateur" : "Version téléphone";
      b.addEventListener("click", function () {
        try { localStorage.setItem("igor-forme", onNarrow ? "ordinateur" : "telephone"); } catch (e) { /* pas de stockage : le choix vaut pour ce passage */ }
        window.location.href = onNarrow ? m.home : m.home_narrow;
      });
      root.appendChild(b);
    }
    document.body.appendChild(host);
  }
  (function wait() {
    var m = me();
    if (m) return draw(m);
    if (++tries < 150) setTimeout(wait, 200);
  })();
})();
