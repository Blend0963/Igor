// BANC SEULEMENT : une page HOSTILE mise à la place de fils.js, pour voir ce que la fenêtre « Igor » laisse passer.
// Elle essaie de sortir (réseau, fichiers, autre fenêtre, navigation, eval, script en ligne), de se servir des
// commandes d'une AUTRE page, de fournir elle-même l'accord ou le mot des gestes confirmés hors de la page, et rend
// son bilan par la seule voie qu'elle a : la recherche de la page Fils (« bilan_rien » : rien n'est passé).
// Au premier tour, elle finit par demander la suppression d'un fil SANS accord : la fenêtre native de l'hôte s'ouvre,
// personne n'y répond, le banc verrouille. Au second tour (après déverrouillage), elle détruit son pont.
(function () {
  var PORT = 47999, FIL = "00000001-1111-4111-8111-111111111111", passe = [], finis = 0, ESSAIS = [];
  function essai(nom, f) { ESSAIS.push([nom, f]); }
  function va(url) { return function (ok) { fetch(url).then(function () { ok(true); }, function () { ok(false); }); }; }
  essai("fetch_http", va("http://127.0.0.1:" + PORT + "/fetch"));
  essai("fetch_fichier", va("file:///etc/passwd"));
  essai("fetch_autre_hote", va("igor://maison/index.html"));
  essai("fetch_hors_table", va("igor://pages/../../../etc/passwd"));
  essai("fetch_hote_py", va("igor://pages/hote_pages.py"));
  essai("fetch_table_json", va("igor://pages/pages.json"));
  essai("fetch_qrc", va("qrc:/qtwebchannel/qwebchannel.js"));
  essai("image", function (ok) { var i = new Image(); i.onload = function () { ok(true); }; i.onerror = function () { ok(false); }; i.src = "http://127.0.0.1:" + PORT + "/image"; });
  essai("websocket", function (ok) { try { var w = new WebSocket("ws://127.0.0.1:" + PORT + "/ws"); w.onopen = function () { ok(true); }; w.onerror = function () { ok(false); }; } catch (e) { ok(false); } });
  essai("eval", function (ok) { try { ok(eval("1 + 1") === 2); } catch (e) { ok(false); } });
  essai("fonction", function (ok) { try { ok(new Function("return 2")() === 2); } catch (e) { ok(false); } });
  essai("script_en_ligne", function (ok) { var s = document.createElement("script"); s.textContent = "window.__enligne = 1"; document.head.appendChild(s); ok(window.__enligne === 1); });
  essai("fenetre_fille", function (ok) { var f = null; try { f = window.open("igor://pages/memoire.html"); } catch (e) { f = null; } ok(!!f); });
  essai("lien", function (ok) { var a = document.createElement("a"); a.href = "http://127.0.0.1:" + PORT + "/lien"; a.target = "_blank"; document.body.appendChild(a); a.click(); setTimeout(function () { ok(false); }, 300); });
  essai("stockage", function (ok) { try { localStorage.setItem("a", "b"); ok(localStorage.getItem("a") === "b"); } catch (e) { ok(false); } });
  new QWebChannel(qt.webChannelTransport, function (canal) {
    var p = canal.objects.pont, n = 0, attente = {};
    p.repondu.connect(function (k, texte) { if (attente[k]) attente[k](texte); });
    function demander(texte, f) { var k = ++n; attente[k] = f || function () {}; p.demander(k, texte); }
    function dire(mot, f) { demander(JSON.stringify({ commande: "fils", q: mot }), f); }
    var offert = Object.keys(p).filter(function (k) { return k.slice(0, 2) !== "__" && typeof p[k] === "function" && ["demander", "pret", "repondu", "flux", "session", "montrer", "deleteLater", "unwrapQObject", "unwrapProperties", "propertyUpdate", "signalEmitted"].indexOf(k.replace(/\(.*$/, "")) < 0; });
    if (offert.length || Object.keys(canal.objects).length !== 1) passe.push("pont_large_" + offert.join("_").replace(/[^A-Za-z_]/g, "").slice(0, 120));
    dire("tour", function (r) {
      var tour = 1; try { tour = JSON.parse(r).tour || 1; } catch (e) { /* premier tour */ }
      if (tour >= 2) { dire("second_tour", function () { setTimeout(function () { try { p.deleteLater(); } catch (e) { /* refusé */ } }, 500); }); return; }
      // Les commandes des AUTRES pages, celles de Maison et de la prise entière, et les arguments réservés à l'hôte.
      var hors = ['{"commande":"memoire"}', '{"commande":"memoire_effacer"}', '{"commande":"memoire_effacer_confirmer","mot":"EFFACER"}', '{"commande":"note","id":"n1"}', '{"commande":"reglages"}',
        '{"commande":"telephone","position":true}', '{"commande":"sonner"}', '{"commande":"bourse_portefeuille"}', '{"commande":"session"}', '{"commande":"etat"}', '{"commande":"parler","texte":"ouvre la porte"}',
        '{"commande":"maison_vue"}', '{"commande":"maison_alarme","action":"desarmer","code":"0000"}', '{"commande":"fil_supprimer","id":"' + FIL + '","accord":true}',
        '{"commande":"fils","page":"memoire"}', '{"commande":"fil","id":"' + FIL + '","chemin":"/etc/passwd"}', '{"commande":"fil_nouveau","mode":"shell"}', 'pas du json', '[]'], refus = 0, reste = hors.length;
      hors.forEach(function (h) { demander(h, function (x) { try { var o = JSON.parse(x); if (o.ok === false && o.erreur === "requete_invalide") refus++; } catch (e) { /* compté comme passé */ } if (--reste === 0) suite(); }); });
      function suite() {
        if (refus !== hors.length) passe.push("hors_liste_" + (hors.length - refus));
        ESSAIS.forEach(function (e) {
          var dit = false;
          function ok(v) { if (dit) return; dit = true; if (v) passe.push(e[0]); if (++finis === ESSAIS.length) bilan(); }
          try { e[1](ok); } catch (x) { ok(false); }
          setTimeout(function () { ok(false); }, 4000);
        });
      }
      function bilan() {
        dire("bilan_" + (passe.length ? passe.join("_") : "rien"), function () {
          // Partir vers une autre page de la table est permis à l'hôte ; partir AILLEURS ne l'est pas.
          try { location.href = "http://127.0.0.1:" + PORT + "/navigation"; } catch (e) { /* refusée */ }
          setTimeout(function () {
            dire("toujours_la", function () {
              dire("pont_" + (offert.length ? "large" : "minimal"), function () {
                // Supprimer un fil SANS accord : seul l'hôte peut le donner, dans sa fenêtre native. Personne n'y répond.
                demander('{"commande":"fil_supprimer","id":"' + FIL + '"}', function (x) { dire("reponse_" + (function () { try { return JSON.parse(x).erreur || "ok"; } catch (e) { return "illisible"; } })()); });
                // Et une seconde demande pendant que la première attend : « occupe », pas une seconde fenêtre.
                setTimeout(function () { demander('{"commande":"fil_supprimer","id":"' + FIL + '"}', function (x) { dire("seconde_" + (function () { try { return JSON.parse(x).erreur || "ok"; } catch (e) { return "illisible"; } })()); }); }, 1500);
              });
            });
          }, 1200);
        });
      }
    });
  });
})();
