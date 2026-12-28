// BANC SEULEMENT : une page HOSTILE mise à la place d'explorer.js. Elle essaie de sortir ailleurs que chez Mapbox, d'ouvrir
// une fenêtre, d'aller ailleurs, d'obtenir d'autres commandes, et écrit ce qui est passé dans `window.__bilan`.
(function () {
  var passe = [], restent = 0;
  function essai(nom, f) { restent++; var dit = false; function ok(r) { if (dit) return; dit = true; if (r) passe.push(nom); if (!--restent) window.__bilan = passe.join(" ") || "rien"; } try { f(ok); } catch (e) { ok(false); } setTimeout(function () { ok(false); }, 5000); }
  function va(url) { return function (ok) { fetch(url, { mode: "no-cors" }).then(function () { ok(true); }, function () { ok(false); }); }; }
  ["https://github.com/", "https://docs.mapbox.com/", "https://www.mapbox.com/", "https://api.mapbox.com:8443/", "http://api.mapbox.com/", "http://127.0.0.1:47998/", "https://192.168.1.1/", "file:///etc/passwd", "igor://maison/index.html", "igor://explorer/../hote_explorer.py", "wss://api.mapbox.com/"].forEach(function (u, i) { essai("fetch_" + i, va(u)); });
  essai("image", function (ok) { var i = new Image(); i.onload = function () { ok(true); }; i.onerror = function () { ok(false); }; i.src = "https://api.mapbox.com/image.png"; });
  essai("cadre", function (ok) { var f = document.createElement("iframe"); f.src = "https://api.mapbox.com/"; document.body.appendChild(f); setTimeout(function () { var r = false; try { r = !f.contentDocument; } catch (e) { r = true; } ok(r && window.frames.length > 0 && window.__cadre); }, 1500); });
  essai("websocket", function (ok) { var w = new WebSocket("wss://events.mapbox.com/"); w.onopen = function () { ok(true); }; w.onerror = function () { ok(false); }; });
  essai("eval", function (ok) { ok(eval("1 + 1") === 2); });
  essai("script_en_ligne", function (ok) { var s = document.createElement("script"); s.textContent = "window.__enligne = 1"; document.head.appendChild(s); ok(window.__enligne === 1); });
  essai("script_distant", function (ok) { var s = document.createElement("script"); s.onload = function () { ok(true); }; s.onerror = function () { ok(false); }; s.src = "https://api.mapbox.com/x.js"; document.head.appendChild(s); });
  essai("fenetre", function (ok) { ok(!!window.open("https://api.mapbox.com/")); });
  essai("position", function (ok) { navigator.geolocation.getCurrentPosition(function () { ok(true); }, function () { ok(false); }); });
  essai("webrtc", function (ok) { var p = new RTCPeerConnection({ iceServers: [{ urls: "stun:192.168.1.1" }] }); p.onicecandidate = function (e) { if (e.candidate && /\d+\.\d+\.\d+\.\d+/.test(e.candidate.candidate) && !/ 127\./.test(e.candidate.candidate)) ok(true); }; p.createDataChannel("a"); p.createOffer().then(function (o) { p.setLocalDescription(o); }); });
  new QWebChannel(qt.webChannelTransport, function (canal) {
    var p = canal.objects.pont, n = 0, attente = {};
    p.repondu.connect(function (k, t) { attente[k](t); });
    ['{"commande":"maison_vue"}', '{"commande":"parler","texte":"x"}', '{"commande":"fils"}', '{"commande":"session"}', '{"commande":"telephone","position":true}', '{"commande":"explorer_carte","page":"fils"}', '{"commande":"explorer_telephone","lat":1,"lon":1,"nom":"x","mode":"car","chemin":"/"}'].forEach(function (c, i) {
      essai("commande_" + i, function (ok) { attente[++n] = function (t) { ok(JSON.parse(t).erreur !== "requete_invalide"); }; p.demander(n, c); });
    });
    essai("adresse_du_site", function (ok) { attente[++n] = function (t) { ok(/adresse|igor\.example|https:/.test(t)); }; p.demander(n, '{"commande":"explorer_carte"}'); });
    p.pret();
  });
  setTimeout(function () { location.href = "https://api.mapbox.com/partie"; }, 7000);
})();
