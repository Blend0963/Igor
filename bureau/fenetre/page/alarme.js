// L'alarme de la fenêtre « Maison » : son état (rangée du bas, onglet « Sécurité ») et son panneau.
// Armer : un clic sur un mode que la centrale offre. Désarmer : le code de l'alarme, TAPÉ À CHAQUE FOIS dans un champ
// masqué. Le code n'est jamais gardé : le champ est vidé avant même que la demande parte, la valeur ne vit que le temps
// de l'appel, elle n'est ni affichée, ni mise dans l'état de la page, ni dans un attribut, ni dans un message.
// La serrure n'a aucun geste ici. Ce code n'est pas le mot de passe de la session.
window.IgorAlarme = function (A) {
  "use strict";
  var D = A.D, el = D.el, E = A.E, ouvert = false, message = "", rouge = false, envoi = false, tour = 0;
  var ETATS = { desarmee: "Désarmée", armee: "Armée", en_cours: "Armement en cours", declenchee: "Déclenchée", inconnue: "Inconnue" };
  var MODES = { absence: "Absence", presence: "Présence", nuit: "Nuit", vacances: "Vacances" };
  function alarme() { return E.vue ? E.vue.securite.alarme : null; }
  function fermer() { ouvert = false; message = ""; var p = A.$("alarme"), c = p.querySelector("input"); if (c) c.value = ""; p.hidden = true; D.vider(p); }
  // Ce que disent la rangée du bas et l'onglet « Sécurité » ; null : centrale absente ou protégée, rien n'est montré.
  function etat() { var a = alarme(); return !a ? null : !E.fraiche ? "–" : ETATS[a.etat] + (a.mode && a.etat !== "desarmee" ? " · " + MODES[a.mode] : ""); }
  function basculer() { if (!A.peutAgir()) return; ouvert = !ouvert; message = ""; if (!ouvert) fermer(); A.rendre(); }
  function armer(mode) {
    if (envoi) return;
    envoi = true;
    A.agir({ commande: "maison_alarme", action: "armer", mode: mode }).then(function (r) {
      envoi = false; tour++;
      if (r.ok) { var a = D.alarme(r.alarme); if (a && E.vue) E.vue.securite.alarme = a; message = a && a.etat === "armee" ? "Alarme armée" : "Armement en cours : " + MODES[mode]; rouge = false; if (!ouvert) A.dire(message); A.rendre(); A.lire(false); }
      else if (r.erreur !== "annule") { message = r.erreur === "pas_le_droit" ? "Armement non autorisé" : "Alarme non armée"; rouge = true; }
      rendre(true);
    });
  }
  function desarmer(champ) {
    if (envoi || !A.peutAgir()) return;
    var code = champ.value;
    champ.value = "";                       // le champ est vidé AVANT l'envoi : le code ne reste pas dans la page
    if (!/^[0-9]{4,12}$/.test(code)) { code = null; message = "Le code comporte de 4 à 12 chiffres."; rouge = true; rendre(true); return; }
    envoi = true;
    var demande = { commande: "maison_alarme", action: "desarmer", code: code };
    code = null;
    var attente = A.demander(demande);
    demande.code = null; demande = null;    // plus aucune référence au code de ce côté
    attente.then(function (r) {
      envoi = false; rouge = !r.ok; tour++;
      if (r.ok) { message = "Alarme désarmée"; A.lire(false); }
      else if (r.erreur === "code_faux") message = "Code incorrect." + (typeof r.reste === "number" ? (r.reste > 0 ? " Il reste " + r.reste + " essai" + (r.reste > 1 ? "s" : "") + "." : " Trop d'essais : le désarmement est bloqué sur cet ordinateur.") : "");
      else if (r.erreur === "bloque") message = "Trop d'essais : le désarmement est bloqué sur cet ordinateur. Il se rétablit sur le site, page « Appareils ».";
      else if (r.erreur === "pas_le_droit") message = "Désarmement non autorisé";
      else if (r.erreur === "verrouille") message = "Écran verrouillé";
      else if (r.erreur === "occupe") message = "Igor est occupé : l'alarme n'a pas changé.";
      else if (r.erreur === "trop_de_demandes") message = "Centrale occupée";
      else message = "Maison hors ligne : l'alarme n'a pas changé.";
      rendre(true);
    });
  }
  // Le panneau n'est reconstruit que si l'on n'est pas en train d'y taper (`force` : après un geste d'ici).
  function rendre(force) {
    var p = A.$("alarme"), a = alarme();
    if (!ouvert || !a || !A.peutAgir()) { if (!p.hidden || ouvert) fermer(); return; }
    var champ = p.querySelector("input");
    if (!force && champ && (document.activeElement === champ || champ.value)) { var e = p.querySelector(".etat"); if (e) e.textContent = etat(); return; }
    D.vider(p);
    p.appendChild(el("div", "tete", null, el("h3", "", "Alarme", el("i", "etat", etat())), A.bouton("Fermer", "", "", function () { fermer(); A.rendre(); })));
    if (a.etat === "desarmee" && a.modes.length) {
      p.appendChild(el("div", "rgl", null, el("b", "", "Armer")));
      var r = el("div", "modes");
      a.modes.forEach(function (m) { r.appendChild(A.bouton(a.modes.length > 1 ? MODES[m] : "Armer", "", a.modes.length > 1 ? "" : "or", function () { armer(m); })); });
      p.appendChild(r);
    } else if (a.etat === "desarmee") p.appendChild(el("p", "dim", "Armement avec le code, sur le clavier de la centrale ou au téléphone."));
    if (a.desarmable && a.etat !== "desarmee") {
      p.appendChild(el("div", "rgl", null, el("b", "", "Désarmer")));
      var c = el("input"), b = el("button", "b or", "Désarmer"), f = el("div", "code", null, c, b);
      c.type = "password"; c.setAttribute("inputmode", "numeric"); c.setAttribute("autocomplete", "off"); c.setAttribute("maxlength", "12"); c.setAttribute("aria-label", "Code de l'alarme"); c.placeholder = "Code de l'alarme"; c.spellcheck = false;
      b.type = "button";
      b.addEventListener("click", function () { desarmer(c); });
      c.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); desarmer(c); } });
      c.addEventListener("input", function () { var net = c.value.replace(/[^0-9]/g, "").slice(0, 12); if (net !== c.value) c.value = net; });
      p.appendChild(f);
      p.appendChild(el("p", "dim", "Le code n'est jamais conservé. Trois codes incorrects bloquent le désarmement depuis cet ordinateur."));
    } else if (a.etat !== "desarmee") p.appendChild(el("p", "dim", "Désarmement sur le clavier de la centrale ou au téléphone."));
    if (message) p.appendChild(el("p", rouge ? "msg al" : "msg", message));
    p.hidden = false;
  }
  // `tour` change à chaque geste : une lecture partie avant ne remet pas l'ancien état (securite.js).
  return { tour: function () { return tour; }, etat: etat, basculer: basculer, armer: armer, montrer: function () { if (!ouvert) basculer(); }, rendre: function () { rendre(false); }, ouvert: function () { return ouvert; }, fermer: function () { fermer(); A.rendre(); } };
};
