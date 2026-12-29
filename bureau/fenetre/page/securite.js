// L'onglet « Sécurité » (croquis 229) : la caméra en grand, l'alarme, les détecteurs, ce qui s'est passé aujourd'hui.
// La caméra n'est lue que pendant que cet onglet est à l'écran, fenêtre visible, et jamais masquée ni écran verrouillé.
// Armer : un clic. Désarmer : le code, dans le panneau d'alarme.js. « Prendre une photo » : le service lit une image et la
// range ; la page ne fournit ni image ni nom.
window.IgorSecurite = function (A) {
  "use strict";
  var D = A.D, el = D.el, icone = D.icone, E = A.E, boite = A.$("salon"), RELIRE_MS = 5000, IMAGE_MS = 1000, REPRENDRE_MS = 5000, DIRECT_MS = 3500;
  var S = null, vivant = false, minuterie = 0, prochaine = 0, vueA = 0, panne = false, occupe = false, toile = null, tic = 0, echecs = 0;
  var NOMS = { desarmee: "Alarme désarmée", armee: "Alarme armée", en_cours: "Armement en cours", declenchee: "Alarme déclenchée", inconnue: "Alarme hors ligne" };
  var MODES = { absence: "Absence", presence: "Présence", nuit: "Nuit", vacances: "Vacances" };
  var PICTOS = { mouvement: "mouvement", ouverture: "porte", fumee: "alerte", gaz: "alerte", monoxyde: "alerte", eau: "humidificateur" };

  function ici() { return E.onglet === "securite" && !!E.vue && E.fraiche && !E.exception && document.visibilityState !== "hidden"; }
  function camera() { return S && S.camera; }
  // Une seule alarme pour toute la page : celle de la vue, que cette lecture et les gestes d'alarme.js tiennent à jour.
  function alarme() { return E.vue && E.vue.securite.alarme; }

  function lire() {
    clearTimeout(minuterie);
    var geste = A.alarme.tour();
    return A.images.file({ commande: "maison_securite" }).then(function (r) {
      if (!vivant) return;
      if (r.ok) { S = D.securite(r.securite); echecs = 0; if (S.alarme && E.vue && geste === A.alarme.tour()) E.vue.securite.alarme = S.alarme; A.rendre(); filmer(); }
      else if (++echecs === 3 && S) { S = null; oublier(); A.rendre(); }      // trop vieux pour être encore montré comme vrai
      clearTimeout(minuterie); minuterie = setTimeout(function () { if (vivant) lire(); }, RELIRE_MS);
    });
  }
  // Une image, puis la suivante une seconde après son arrivée : jamais deux demandes en route.
  var enRoute = false;
  function filmer() {
    if (!vivant || enRoute || prochaine || !camera() || camera().masquee) return;
    enRoute = true;
    A.images.file({ commande: "maison_camera" }).then(function (r) { return A.images.lire(r); }).then(function (b) {
      enRoute = false;
      if (!vivant || !camera() || camera().masquee) { if (b) b.close(); return; }
      if (b) { A.images.dessiner(toile, b, true); b.close(); vueA = Date.now(); }
      if (panne !== !b) { panne = !b; }
      dater();
      prochaine = setTimeout(function () { prochaine = 0; filmer(); }, b ? IMAGE_MS : REPRENDRE_MS);
    });
  }
  function direct() { return !!vueA && !panne && Date.now() - vueA < DIRECT_MS; }
  function dater() {
    var t = boite.querySelector(".quand"), d = boite.querySelector(".direct");
    if (t) t.textContent = quand();
    if (d) { d.hidden = !camera() || camera().masquee; d.classList.toggle("fige", !direct()); d.textContent = direct() ? "Direct" : vueA ? "Image figée" : panne ? "Aucune image" : "Connexion…"; }
  }
  function quand() { return !camera() || camera().masquee ? "" : direct() ? "En direct · " + D.heure(vueA) : vueA ? "Dernière image à " + D.heure(vueA) : ""; }

  function regler(corps) {
    if (occupe) return;
    occupe = true; corps.commande = "maison_camera_regler";
    A.agir(corps).then(function (r) {
      occupe = false;
      if (r.ok && camera()) { if (corps.position) camera().position = corps.position; else { camera().masquee = corps.masquee; oublier(); } A.rendre(); }
      if (vivant) lire();
    });
  }
  function photographier() {
    if (occupe) return;
    occupe = true;
    A.agir({ commande: "maison_photo" }).then(function (r) { occupe = false; if (r.ok) A.dire("Photo enregistrée"); });
  }
  function oublier() { vueA = 0; panne = false; if (toile) toile.getContext("2d").clearRect(0, 0, toile.width, toile.height); }

  function depuis(ms) {
    if (typeof ms !== "number") return "";
    var d = new Date(ms), j = new Date();
    return d.toDateString() === j.toDateString() ? "Depuis " + D.heure(ms) : "Depuis le " + d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
  }
  function carteAlarme(col) {
    var a = alarme(), sonne = a && a.etat === "declenchee", c = el("section", "carte" + (sonne ? " sonne" : "")); c.dataset.cle = "alarme";
    c.appendChild(el("div", "ala", null, el("span", "rond", null, icone("bouclier")), el("div", "", null, el("b", "", a ? NOMS[a.etat] : "Aucune alarme"), el("span", "", a ? [a.mode && a.etat !== "desarmee" ? MODES[a.mode] : "", S ? depuis(S.depuis) : ""].filter(Boolean).join(" · ") : ""))));
    if (a && A.peutAgir()) {
      if (a.etat === "desarmee" && a.modes.length === 1) c.appendChild(A.bouton("Armer", "", "or haute large", function () { A.alarme.armer(a.modes[0]); }));
      else if (a.etat === "desarmee" && a.modes.length) { var r = el("div", "modes"); a.modes.forEach(function (m) { r.appendChild(A.bouton(MODES[m], "", "", function () { A.alarme.armer(m); })); }); c.appendChild(el("div", "sous", "Armer")); c.appendChild(r); }
      else if (a.etat !== "desarmee" && a.desarmable) c.appendChild(A.bouton("Désarmer", "", "danger haute large", function () { A.alarme.montrer(); }));
    }
    col.appendChild(c);
  }
  function ligne(cle, picto, nom, etat, bout) { var n = el("div", "li", null, icone(picto), el("div", "", null, el("b", "", nom), el("span", "", etat)), bout); n.dataset.cle = cle; return n; }
  function boutonSerrure(s) {
    if (!s.commandable || !A.peutAgir()) return null;
    var fermer = s.etat !== "verrouillee";
    return A.bouton(fermer ? "Verrouiller" : "Déverrouiller", "", "", function () { A.agir({ commande: "maison_serrure", id: s.id, action: fermer ? "verrouiller" : "deverrouiller" }).then(function (r) { if (r.ok) { A.dire(fermer ? "Serrure verrouillée" : "Serrure déverrouillée"); setTimeout(function () { A.lire(false); }, 1500); } }); });
  }
  function dit(d) {
    if (d.etat === "indisponible") return "Hors ligne";
    if (d.genre === "ouverture") return d.etat === "detecte" ? "Ouvert" : "Fermé";
    if (d.genre === "mouvement") return d.etat === "detecte" ? "Détecté" : "Aucun mouvement";
    return d.etat === "detecte" ? "Alerte" : "Normal";
  }
  function fait(x) { return x.quoi === "armee" ? "Alarme armée" : x.quoi === "desarmee" ? "Alarme désarmée" : x.quoi === "declenchee" ? "Alarme déclenchée" : x.nom; }
  function carteDetecteurs(col) {
    var c = el("section", "carte reste"), corps = el("div", "defile"), serrures = E.vue.securite.serrures; c.dataset.cle = "detecteurs";
    c.appendChild(el("div", "ct", null, el("b", "", "Détecteurs"))); c.appendChild(corps);
    if (!S && echecs) corps.appendChild(el("p", "rien", "Détecteurs hors ligne"));
    if (S && !S.detecteurs.length) corps.appendChild(el("p", "rien", "Aucun détecteur"));
    if (S) S.detecteurs.forEach(function (d, i) { corps.appendChild(ligne("d" + i, PICTOS[d.genre], d.nom, dit(d), d.etat === "detecte" ? el("em", "rg", D.heure(d.depuis)) : null)); });
    if (serrures.length) { corps.appendChild(el("div", "sous", "Serrures")); serrures.forEach(function (s, i) { corps.appendChild(ligne("s" + i, "cadenas", s.nom, A.serrure(s), boutonSerrure(s))); }); }
    if (S) {
      corps.appendChild(el("div", "sous", "Aujourd'hui"));
      if (!S.journal.length) corps.appendChild(el("p", "rien", "Aucun événement"));
      S.journal.forEach(function (x) { corps.appendChild(ligne("j" + x.a + x.quoi, x.quoi === "detecte" ? PICTOS[x.genre] : "bouclier", fait(x), D.heure(x.a))); });
    }
    col.appendChild(c);
  }
  function carteCamera(deux) {
    var c = el("section", "carte grand"), k = camera(), v = el("div", "vue"); c.dataset.cle = "camera";
    c.appendChild(el("div", "ct", null, el("b", "", k ? k.nom : "Caméra"), el("span", "quand", quand())));
    if (!toile) toile = A.images.toile(null, 1280, 720, "film");
    toile.dataset.cle = "film"; toile.hidden = !k || k.masquee;
    v.appendChild(toile); v.appendChild(el("span", "direct", ""));
    if (S && (!k || k.masquee)) v.appendChild(el("div", "voile", null, icone(k ? "oeilbarre" : "camera"), el("p", "", k ? "Caméra masquée" : "Aucune caméra")));
    else if (!S && echecs) v.appendChild(el("div", "voile", null, icone("camera"), el("p", "", "Caméra hors ligne")));
    c.appendChild(v);
    if (k && A.peutAgir()) {
      var r = el("div", "rang");
      if (k.positions.length > 1 && !k.masquee) {
        var s = el("div", "seg"); s.setAttribute("role", "group"); s.setAttribute("aria-label", "Position");
        k.positions.forEach(function (p) { var b = el("button", p === k.position ? "on" : "", p); b.type = "button"; b.dataset.cle = "p" + p; b.setAttribute("aria-pressed", String(p === k.position)); b.onclick = function () { if (p !== k.position) regler({ position: p }); }; s.appendChild(b); });
        r.appendChild(s);
      }
      if (!k.masquee) { var ph = A.bouton("Prendre une photo", "camera", "", photographier); ph.dataset.cle = "photo"; r.appendChild(ph); }
      if (k.masquee !== null) { var m = A.bouton(k.masquee ? "Afficher la caméra" : "Masquer la caméra", k.masquee ? "oeil" : "oeilbarre", "", function () { regler({ masquee: !k.masquee }); }); m.dataset.cle = "masque"; r.appendChild(m); }
      c.appendChild(r);
    }
    deux.appendChild(c);
  }
  function remplir(b) { var col = el("aside", "col"); carteCamera(b); carteAlarme(col); carteDetecteurs(col); b.appendChild(col); }

  function arreter() { vivant = false; A.images.lacher(); clearInterval(tic); clearTimeout(minuterie); clearTimeout(prochaine); prochaine = 0; oublier(); }
  // Appelé à chaque dessin de la page : commence quand l'onglet arrive à l'écran, s'arrête dès qu'il n'y est plus.
  function rendre() {
    var on = ici();
    if (on && !vivant) { vivant = true; echecs = 0; tic = setInterval(dater, 1000); lire(); }
    if (!on && vivant) arreter();
    if (E.onglet !== "securite" || !E.vue) return;
    window.IgorFondre.enfants(boite, remplir);
    dater();
  }
  return { rendre: rendre, vider: function () { arreter(); S = null; toile = null; } };
};
