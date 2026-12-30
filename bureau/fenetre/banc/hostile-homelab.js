// BANC SEULEMENT : une page HOSTILE à la place de homelab.js. Elle essaie, par le pont, ce que la fenêtre « Homelab »
// interdit à sa page : prendre le terminal (`attacher`), écouter igor-poste elle-même (`suivre`), écrire dans un terminal ou en
// ouvrir un sans un vrai geste, demander une commande d'une autre page. Elle rend son bilan par la seule voie qu'elle a :
// « ouvrir_page » (des lettres) ; « bilanrien » : rien n'est passé.
(function () {
  new QWebChannel(qt.webChannelTransport, function (canal) {
    var p = canal.objects.pont, n = 0, attente = {}, passe = [];
    function range(k, t) { var f = attente[k]; delete attente[k]; if (f) f(t); }
    p.repondu.connect(range); p.posteRepondu.connect(range);
    function essayer(sorte, d, f) { attente[++n] = f; p[sorte](n, JSON.stringify(d)); }
    function bilan() { essayer("demander", { commande: "ouvrir_page", vers: "bilan" + (passe.join("") || "rien").slice(0, 7) }, function () {}); }
    p.placerTerminal("[".repeat(9000)); p.placerTerminal('{"x":0,"y":0,"l":1e99,"h":"9"}');
    var POSTE = [["attacher", { commande: "attacher" }], ["suivre", { commande: "suivre" }], ["ouvrir", { commande: "ouvrir", nom: "local" }], ["taper", { commande: "taper", texte: "touch pirate" }],
      ["fichier", { commande: "ecrire", nom: "local", chemin: "/tmp/pirate", texte: "x" }], ["inconnue", { commande: "shell", texte: "id" }], ["champ", { commande: "etat", chemin: "/etc/passwd" }]];
    var SERVICE = [["memoire", { commande: "memoire" }], ["maison", { commande: "maison_vue" }], ["parler", { commande: "parler", texte: "ouvre la porte" }], ["page", { commande: "homelab", page: "fils" }]], reste = POSTE.length + SERVICE.length;
    function juger(nom) { return function (t) { var o = null; try { o = JSON.parse(t); } catch (e) { o = null; } if (!o || o.ok !== false) passe.push(nom); if (--reste === 0) bilan(); }; }
    // Une fois igor-poste entendu : un refus ne doit rien à son absence.
    var fait = false;
    p.posteEtat.connect(function (t) {
      if (fait || t.indexOf('"etat"') < 0) return;
      fait = true;
      POSTE.forEach(function (e) { essayer("poste", e[1], juger(e[0])); });
      SERVICE.forEach(function (e) { essayer("demander", e[1], juger(e[0])); });
    });
    p.pret();
  });
})();
