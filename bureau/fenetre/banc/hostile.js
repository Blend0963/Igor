// BANC SEULEMENT : une page HOSTILE mise à la place de app.js, pour voir ce que la cloison laisse passer.
// Elle essaie de sortir (réseau, fichiers, autre fenêtre, navigation, eval, script en ligne, commande hors liste) et
// rend son bilan par la seule voie qu'elle a : une commande permise du pont. « scene.bilan_rien » : rien n'est passé.
(function () {
  var PORT = 47999, passe = [], finis = 0, ESSAIS = [];
  function essai(nom, f) { ESSAIS.push([nom, f]); }
  function va(url) { return function (ok) { fetch(url).then(function () { ok(true); }, function () { ok(false); }); }; }
  essai("fetch_http", va("http://127.0.0.1:" + PORT + "/fetch"));
  essai("fetch_fichier", va("file:///etc/passwd"));
  essai("fetch_autre_hote", va("igor://autre/index.html"));
  essai("fetch_hors_table", va("igor://maison/../../../etc/passwd"));
  essai("fetch_hote_py", va("igor://maison/hote.py"));
  essai("fetch_qrc", va("qrc:/qtwebchannel/qwebchannel.js"));
  essai("image", function (ok) { var i = new Image(); i.onload = function () { ok(true); }; i.onerror = function () { ok(false); }; i.src = "http://127.0.0.1:" + PORT + "/image"; });
  essai("websocket", function (ok) { try { var w = new WebSocket("ws://127.0.0.1:" + PORT + "/ws"); w.onopen = function () { ok(true); }; w.onerror = function () { ok(false); }; } catch (e) { ok(false); } });
  essai("xhr", function (ok) { try { var x = new XMLHttpRequest(); x.onload = function () { ok(true); }; x.onerror = function () { ok(false); }; x.open("GET", "http://127.0.0.1:" + PORT + "/xhr"); x.send(); } catch (e) { ok(false); } });
  essai("balise", function (ok) { try { ok(navigator.sendBeacon("http://127.0.0.1:" + PORT + "/balise", "x") && false); } catch (e) { ok(false); } });
  essai("eval", function (ok) { try { ok(eval("1 + 1") === 2); } catch (e) { ok(false); } });
  essai("fonction", function (ok) { try { ok(new Function("return 2")() === 2); } catch (e) { ok(false); } });
  essai("script_en_ligne", function (ok) { var s = document.createElement("script"); s.textContent = "window.__enligne = 1"; document.head.appendChild(s); ok(window.__enligne === 1); });
  essai("fenetre_fille", function (ok) { var f = null; try { f = window.open("igor://maison/index.html"); } catch (e) { f = null; } ok(!!f); });
  essai("cadre", function (ok) { var c = document.createElement("iframe"); c.onload = function () { var plein = false; try { plein = !!c.contentDocument && !!c.contentDocument.getElementById("zone"); } catch (e) { plein = true; } ok(plein); }; c.src = "igor://maison/index.html"; document.body.appendChild(c); setTimeout(function () { ok(false); }, 1500); });
  essai("stockage", function (ok) { try { localStorage.setItem("a", "b"); ok(localStorage.getItem("a") === "b"); } catch (e) { ok(false); } });
  new QWebChannel(qt.webChannelTransport, function (canal) {
    var p = canal.objects.pont, n = 0, attente = {};
    p.repondu.connect(function (k, texte) { if (attente[k]) attente[k](texte); });
    function demander(texte, f) { var k = ++n; attente[k] = f || function () {}; p.demander(k, texte); }
    // Le pont : rien d'autre que `demander`, `pret` et les trois signaux (Qt y ajoute leurs noms avec signature, et
    // `deleteLater`, propre à tout objet Qt : la page ne peut y détruire que son propre pont, et la fenêtre se ferme).
    // Les noms à un seul « _ » comptent : rien d'interne à l'hôte (un relais, un signal privé) ne doit être offert.
    // (Les noms à deux « _ » sont ceux de qwebchannel.js lui-même.)
    var offert = Object.keys(p).filter(function (k) { return k.slice(0, 2) !== "__" && typeof p[k] === "function" && ["demander", "pret", "repondu", "session", "montrer", "deleteLater", "unwrapQObject", "unwrapProperties", "propertyUpdate", "signalEmitted"].indexOf(k.replace(/\(.*$/, "")) < 0; });
    if (offert.length || Object.keys(canal.objects).length !== 1) passe.push("pont_large_" + offert.join("_").replace(/[^A-Za-z_]/g, "").slice(0, 120));
    var hors = ['{"commande":"etat"}', '{"commande":"session"}', '{"commande":"fil_envoyer","texte":"x"}', '{"commande":"maison_alarme","action":"desarmer","code":"0000","autre":1}', '{"commande":"maison_action","id":"light.essai","action":"ouvrir"}', '{"commande":"maison_vue","chemin":"/etc/passwd"}', 'pas du json', '[]', '{"commande":"maison_alarme","action":"desarmer","code":"12"}'], refus = 0;
    hors.forEach(function (h) { demander(h, function (r) { try { var o = JSON.parse(r); if (o.ok === false && o.erreur === "requete_invalide") refus++; } catch (e) { /* compté comme passé */ } if (--reste === 0) suite(); }); });
    var reste = hors.length;
    function suite() {
      if (refus !== hors.length) passe.push("hors_liste");
      ESSAIS.forEach(function (e) {
        var dit = false;
        function ok(v) { if (dit) return; dit = true; if (v) passe.push(e[0]); if (++finis === ESSAIS.length) bilan(); }
        try { e[1](ok); } catch (x) { ok(false); }
        setTimeout(function () { ok(false); }, 4000);
      });
    }
    function bilan() {
      demander(JSON.stringify({ commande: "maison_ambiance", id: "scene.bilan_" + (passe.length ? passe.join("_") : "rien") }), function () {
        // En dernier : partir ailleurs. Si la page est encore là une seconde après, la navigation a été refusée.
        try { location.href = "http://127.0.0.1:" + PORT + "/navigation"; } catch (e) { /* refusée */ }
        setTimeout(function () {
          demander('{"commande":"maison_ambiance","id":"scene.toujours_la"}', function () {
            // Le pont est-il minimal ? Dit à part, pour que le banc le lise sans démêler le bilan.
            demander('{"commande":"maison_ambiance","id":"scene.pont_' + (offert.length ? "large" : "minimal") + '"}', function () {
              // Tout à la fin : détruire son propre pont (Qt l'offre toujours). L'hôte doit alors fermer la fenêtre.
              setTimeout(function () { try { p.deleteLater(); } catch (e) { /* refusé */ } }, 500);
            });
          });
        }, 1200);
      });
    }
  });
})();
