  // ----- les minuteurs en cours, sur l'Accueil (croquis 175, planche B) -----
  // Le même objet que le réveil (toile-reveil.js) : un anneau sarcelle qui se vide, le temps qui reste, le nom et la
  // durée, « + 1 min » et la croix. Une carte par minuteur du magasin (toile-minuteurs.js) ; elle ne se reconstruit pas
  // à chaque seconde (un doigt posé garde son bouton).
  var TOILE_MINUTEUR_CARTE_CSS = [
    ".accueil .minuteurs-cours { display: flex; flex-direction: column; gap: 20px; } .accueil .minuteurs-cours:empty { display: none; }",
    ".accueil .carte.minut { --c: var(--t-c-sarcelle); } .accueil .carte.minut .h { font-size: 96px; font-feature-settings: normal; min-width: 236px; }",
    ".accueil .carte.minut.fini { --c: var(--t-c-ambre); } .accueil .carte.minut.fini .d b { color: var(--t-amber); } .accueil .carte.minut.pause .h, .accueil .carte.minut.pause .anneau svg.i-t { color: var(--t-dim); }"
  ].join("\n");
  // « 04:12 », « 1:04:12 » au-delà d'une heure.
  function toileMinuteurDit(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600);
    return (h ? h + ":" : "") + pad(Math.floor(s / 60) % 60) + ":" + pad(s % 60);
  }
  function toileMinuteurSur(ms) { var s = Math.round(ms / 1000); return s < 60 ? s + " s" : s % 60 ? Math.floor(s / 60) + " min " + pad(s % 60) : toileDureeDite(s / 60); }
  // Une minute de plus ; terminé : une minute à partir de maintenant.
  function toileMinuteurPlus(id) {
    toileMinuteurChanger(id, function (m) {
      var t = Date.now();
      // Terminé : une minute de plus à partir de maintenant.
      if (m.pause == null && m.fin <= t) { m.fin = t + 60000; m.duree = 60000; m.sonne = false; return; }
      m.duree += 60000;
      if (m.pause != null) m.pause += 60000; else m.fin += 60000;
    });
  }
  // Un minuteur lancé sans nom porte sa durée : la ligne la dit déjà.
  function toileMinuteurNom(m) { return /^\d+ (min|h)$|^[\d:]+$/.test(m.nom) ? "Minuteur" : m.nom; }
  function toileMinuteursCartes(zone) {
    var cartes = {};
    function creer(id) {
      var c = el("div", "carte objet minut", null), t = el("div", "tete", c), a = el("div", "anneau", t), x = { el: c, arc: toileAnneau(a) };
      toileTrait("sablier", a);
      x.h = el("div", "h", t); x.d = el("div", "d", t); x.nom = el("b", "", x.d); x.sur = el("span", "", x.d);
      var plus = el("button", "bt", t, "+ 1 min"), croix = el("button", "cercle", t); plus.type = croix.type = "button";
      toileTrait("croix", croix);
      x.croix = croix; x.plus = plus;
      plus.addEventListener("click", function () {
        toileMinuteurPlus(id);
        dessiner();
      });
      croix.addEventListener("click", function () { toileMinuteursRetirer(id); dessiner(); });
      return x;
    }
    function dessiner() {
      var t = Date.now(), vus = {};
      toileMinuteursTic().forEach(function (m) {
        var x = cartes[m.id] || (cartes[m.id] = creer(m.id)), fini = m.pause == null && m.fin <= t, reste = toileMinuteurReste(m);
        var nom = toileMinuteurNom(m);
        vus[m.id] = true;
        x.el.classList.toggle("fini", fini); x.el.classList.toggle("pause", m.pause != null);
        x.h.textContent = toileMinuteurDit(reste);
        x.nom.textContent = nom; x.sur.textContent = fini ? "terminé" : (m.pause != null ? "en pause · " : "") + "sur " + toileMinuteurSur(m.duree);
        x.arc(fini ? 1 : Math.min(1, reste / (m.duree || 1)));
        x.croix.setAttribute("aria-label", (fini ? "Fermer le minuteur " : "Arrêter le minuteur ") + m.nom); x.plus.setAttribute("aria-label", "Une minute de plus : " + m.nom);
        if (x.el.parentNode !== zone) zone.appendChild(x.el);
      });
      Object.keys(cartes).forEach(function (id) { if (!vus[id]) { cartes[id].el.remove(); delete cartes[id]; } });
    }
    return { dessiner: dessiner };
  }
