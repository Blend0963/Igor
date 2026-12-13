  // ----- les minuteurs multiples du mur -----
  // Un magasin de minuteurs (sessionStorage du mur : ils survivent à un rechargement de la page, pas à la
  // fermeture du kiosque), lancés depuis l'accueil (« Minuteur ») ; chacun sonne une fois à sa fin (toileSon,
  // piece-minuteur.js). La toile reste ouverte tant qu'un minuteur tourne (toileMinuteursEnCours).
  var TOILE_MINUTEURS = "igor.mur.minuteurs";
  function toileMinuteursLire() {
    var l = [];
    try { l = JSON.parse(sessionStorage.getItem(TOILE_MINUTEURS) || "[]"); } catch (e) { l = []; }
    return (Array.isArray(l) ? l : []).filter(function (m) { return m && typeof m.id === "string" && typeof m.fin === "number" && typeof m.duree === "number"; }).slice(0, 8);
  }
  function toileMinuteursEcrire(l) { try { sessionStorage.setItem(TOILE_MINUTEURS, JSON.stringify(l.slice(0, 8))); } catch (e) { /* rien */ } }
  function toileMinuteursAjouter(minutes, nom) {
    var l = toileMinuteursLire();
    if (l.length >= 8) return null;
    var m = { id: "m" + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36), fin: Date.now() + minutes * 60000, duree: minutes * 60000, nom: String(nom || minutes + " min").slice(0, 30), sonne: false };
    l.push(m);
    toileMinuteursEcrire(l);
    return m;
  }
  function toileMinuteursRetirer(id) { toileMinuteursEcrire(toileMinuteursLire().filter(function (m) { return m.id !== id; })); }
  function toileMinuteursEnCours() { var t = Date.now(); return toileMinuteursLire().some(function (m) { return m.fin > t; }); }
  // Fait sonner ceux qui viennent de finir (une fois chacun) ; rend la liste.
  function toileMinuteursTic() {
    var l = toileMinuteursLire(), t = Date.now(), change = false;
    l.forEach(function (m) { if (!m.sonne && m.fin <= t) { m.sonne = true; change = true; toileSon(); } });
    // Un minuteur fini part de la liste 2 minutes après sa fin.
    var garde = l.filter(function (m) { return m.fin > t - 120000; });
    if (change || garde.length !== l.length) toileMinuteursEcrire(garde);
    return garde;
  }
  function toileReste(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(s / 60) + ":" + pad(s % 60);
  }
  // Le panneau « Minuteur » : les durées rapides, puis les minuteurs qui tournent (chacun « Arrêter »).
  function toileMinuteursPanneau(parent, fermer) {
    var p = el("div", "panneau-min", parent);
    p.hidden = true;
    var titre = el("div", "t", p, "Minuteur");
    titre.setAttribute("role", "heading");
    var durees = el("div", "durees", p);
    [1, 5, 10, 15, 30, 60].forEach(function (n) {
      var b = el("button", "", durees, n < 60 ? n + " min" : "1 h");
      b.type = "button";
      b.addEventListener("click", function () { toileMinuteursAjouter(n); dessiner(); });
    });
    var liste = el("div", "liste", p);
    var f = el("button", "fermer", p, "Fermer");
    f.type = "button";
    f.addEventListener("click", function () { fermer(); });
    function dessiner() {
      liste.replaceChildren();
      var t = Date.now();
      toileMinuteursTic().forEach(function (m) {
        var l = el("div", "m" + (m.fin <= t ? " fini" : ""), liste);
        el("span", "n", l, m.nom);
        el("b", "", l, m.fin <= t ? "Terminé" : toileReste(m.fin - t));
        var x = el("button", "", l, "Arrêter");
        x.type = "button";
        x.addEventListener("click", function () { toileMinuteursRetirer(m.id); dessiner(); });
      });
    }
    return { el: p, dessiner: dessiner };
  }
