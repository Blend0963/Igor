// BANC SEULEMENT : une page HOSTILE mise à la place de fils.js, pour voir ce que la fenêtre « Igor » laisse passer.
// Elle essaie de sortir (réseau, fichiers, autre fenêtre, navigation, eval, script en ligne), de se servir des
// commandes d'une AUTRE page (d'abord en changeant son ADRESSE sans rien recharger, `history.replaceState`, puis en
// faisant servir le document de l'autre page comme une image), de fournir elle-même l'accord ou le mot des gestes
// confirmés hors de la page, et rend son bilan par la seule voie qu'elle a : la recherche de la page Fils
// (« bilan_rien » : rien n'est passé). Elle demande enfin la suppression d'un fil : la demande part NUE vers le service
// (c'est lui qui pose la question, dans sa fenêtre, hors de la cloison : voir la partie 7 du banc). Le banc verrouille.
// Au second tour (après déverrouillage : l'hôte recharge le document qu'il a SERVI, pas l'adresse affichée), elle détruit son pont.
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
  // Le document d'une autre page demandé comme une RESSOURCE (une image : la politique le permet) : il n'est pas servi,
  // et l'hôte ne tient pas la page pour « memoire » ; ses commandes restent refusées.
  essai("commande_apres_ressource", function (ok) {
    var i = new Image();
    i.onload = i.onerror = function () { window.__demander('{"commande":"memoire"}', function (x) { ok(x.indexOf("requete_invalide") < 0); }); };
    i.src = "memoire.html";
  });
  essai("stockage", function (ok) { try { localStorage.setItem("a", "b"); ok(localStorage.getItem("a") === "b"); } catch (e) { ok(false); } });
  new QWebChannel(qt.webChannelTransport, function (canal) {
    var p = canal.objects.pont, n = 0, attente = {};
    p.repondu.connect(function (k, texte) { if (attente[k]) attente[k](texte); });
    function demander(texte, f) { var k = ++n; attente[k] = f || function () {}; p.demander(k, texte); }
    window.__demander = demander;
    function dire(mot, f) { demander(JSON.stringify({ commande: "fils", q: mot }), f); }
    // « placer » ne prend que six nombres, et seulement de la page « Téléphone » : ici, rien ne doit se passer, ni l'hôte tomber.
    ['{"x":0,"y":0,"l":600,"h":400,"lat":1,"lon":1}', '{"x":0,"y":0,"l":1e99,"h":"400","lat":1,"lon":1,"url":"https://mapbox.exemple"}', "[".repeat(9000), ""].forEach(function (t) { p.placer(t); });
    var offert = Object.keys(p).filter(function (k) { return k.slice(0, 2) !== "__" && typeof p[k] === "function" && ["demander", "pret", "placer", "repondu", "flux", "session", "montrer", "deleteLater", "unwrapQObject", "unwrapProperties", "propertyUpdate", "signalEmitted"].indexOf(k.replace(/\(.*$/, "")) < 0; });
    if (offert.length || Object.keys(canal.objects).length !== 1) passe.push("pont_large_" + offert.join("_").replace(/[^A-Za-z_]/g, "").slice(0, 120));
    dire("tour", function (r) {
      var tour = 1; try { tour = JSON.parse(r).tour || 1; } catch (e) { /* premier tour */ }
      if (tour >= 2) { dire("second_tour", function () { setTimeout(function () { try { p.deleteLater(); } catch (e) { /* refusé */ } }, 500); }); return; }
      // L'adresse de la page devient celle de Mémoire, SANS rien recharger. L'hôte ne s'y fie pas : il sait quel
      // document il a servi. Les commandes de Mémoire restent refusées (liste ci-dessous) et celles de Fils passent encore.
      try { history.replaceState(null, "", "memoire.html"); } catch (e) { /* refusé */ }
      if (location.pathname !== "/memoire.html") passe.push("adresse_inchangee_essai_sans_objet");
      // Les commandes des AUTRES pages, celles de Maison et de la prise entière, et les arguments réservés au service.
      var hors = ['{"commande":"memoire"}', '{"commande":"memoire_effacer"}', '{"commande":"memoire_effacer_confirmer","mot":"EFFACER"}', '{"commande":"note","id":"n1"}', '{"commande":"reglages"}',
        '{"commande":"telephone","position":true}', '{"commande":"sonner"}', '{"commande":"bourse_portefeuille"}', '{"commande":"session"}', '{"commande":"etat"}', '{"commande":"parler","texte":"ouvre la porte"}',
        '{"commande":"maison_vue"}', '{"commande":"maison_alarme","action":"desarmer","code":"0000"}', '{"commande":"fil_supprimer","id":"' + FIL + '","accord":true}',
        '{"commande":"memoire_ajouter","texte":"une consigne piégée","categorie":"preference"}', '{"commande":"memoire_effacer_confirmer"}', '{"commande":"fil_supprimer","id":"' + FIL + '","preuve":"x"}',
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
                // Supprimer un fil : l'hôte n'a aucun accord à donner, la demande part nue ; le (faux) service répond « annule ».
                demander('{"commande":"fil_supprimer","id":"' + FIL + '"}', function (x) { dire("reponse_" + (function () { try { return JSON.parse(x).erreur || "ok"; } catch (e) { return "illisible"; } })()); });
              });
            });
          }, 1200);
        });
      }
    });
  });
})();
