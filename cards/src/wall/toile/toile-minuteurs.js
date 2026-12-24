  // ----- les minuteurs multiples du mur -----
  // Un seul magasin de minuteurs (sessionStorage du mur : ils survivent à un rechargement de la page, pas à la
  // fermeture du kiosque), lancés depuis l'accueil (« Minuteur ») ou par la pièce « minuteur » de la toile
  // (piece-minuteur.js, repérée par `cle`) ; chacun sonne une fois à sa fin (toileSon), où qu'il soit montré.
  // `pause` : les millisecondes qui restaient quand on l'a mis en pause (sa fin ne compte plus).
  // La toile reste ouverte tant qu'un minuteur tourne (toileMinuteursEnCours).
  var TOILE_MINUTEURS = "igor.mur.minuteurs";
  function toileMinuteursLire() {
    var l = [];
    try { l = JSON.parse(sessionStorage.getItem(TOILE_MINUTEURS) || "[]"); } catch (e) { l = []; }
    return (Array.isArray(l) ? l : []).filter(function (m) { return m && typeof m.id === "string" && typeof m.fin === "number" && typeof m.duree === "number"; }).slice(0, 8);
  }
  function toileMinuteursEcrire(l) { try { sessionStorage.setItem(TOILE_MINUTEURS, JSON.stringify(l.slice(0, 8))); } catch (e) { /* rien */ } }
  function toileMinuteursAjouter(minutes, nom) {
    return toileMinuteursAjouterMs(minutes * 60000, nom || minutes + " min");
  }
  // `cle` : la pièce de la toile qui l'a lancé (pour le retrouver après un rechargement).
  function toileMinuteursAjouterMs(ms, nom, cle) {
    var l = toileMinuteursLire();
    if (l.length >= 8) return null;
    var m = { id: "m" + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36), fin: Date.now() + ms, duree: ms, nom: String(nom || "Minuteur").slice(0, 30), sonne: false };
    if (cle) m.cle = String(cle).slice(0, 120);
    l.push(m);
    toileMinuteursEcrire(l);
    return m;
  }
  function toileMinuteur(id) { return toileMinuteursLire().filter(function (m) { return m.id === id; })[0] || null; }
  function toileMinuteurParCle(cle) { return toileMinuteursLire().filter(function (m) { return m.cle === cle; })[0] || null; }
  // Change un minuteur du magasin (f reçoit l'objet et le modifie) ; rend le minuteur, ou null s'il n'y est plus.
  function toileMinuteurChanger(id, f) {
    var l = toileMinuteursLire(), m = l.filter(function (x) { return x.id === id; })[0];
    if (!m) return null;
    f(m);
    toileMinuteursEcrire(l);
    return m;
  }
  // Ce qui reste (ms) : figé en pause, sinon jusqu'à la fin.
  function toileMinuteurReste(m) { return m.pause != null ? Math.max(0, m.pause) : Math.max(0, m.fin - Date.now()); }
  function toileMinuteursRetirer(id) { toileMinuteursEcrire(toileMinuteursLire().filter(function (m) { return m.id !== id; })); }
  function toileMinuteursEnCours() { var t = Date.now(); return toileMinuteursLire().some(function (m) { return m.pause != null || m.fin > t; }); }
  // Fait sonner ceux qui viennent de finir (une fois chacun) ; rend la liste.
  function toileMinuteursTic() {
    var l = toileMinuteursLire(), t = Date.now(), change = false;
    l.forEach(function (m) { if (!m.sonne && m.pause == null && m.fin <= t) { m.sonne = true; change = true; toileSon(); } });
    // Un minuteur fini part de la liste 2 minutes après sa fin ; un minuteur en pause reste.
    var garde = l.filter(function (m) { return m.pause != null || m.fin > t - 120000; });
    if (change || garde.length !== l.length) toileMinuteursEcrire(garde);
    return garde;
  }
