// La ligne « Alarme » de la fenêtre « Maison » et son panneau.
// Armer : un clic sur un mode que la centrale offre ; le site pose toujours sa question (« Armer l'alarme, mode… ? »),
// la page la montre et le second appel porte le jeton. Désarmer : le code de l'alarme, TAPÉ À CHAQUE FOIS dans un champ
// masqué. Le code n'est jamais gardé : le champ est vidé avant même que la demande parte, la valeur ne vit que le temps
// de l'appel, elle n'est ni affichée, ni mise dans l'état de la page, ni dans un attribut, ni dans un message.
// La serrure n'a aucun geste ici. Ce code n'est pas le mot de passe de la session.
window.IgorAlarme = function (A) {
  "use strict";
  var D = A.D, el = D.el, E = A.E, ouvert = false, message = "", rouge = false, envoi = false;
  var ETATS = { desarmee: "désarmée", armee: "armée", en_cours: "armement en cours", declenchee: "déclenchée", inconnue: "état inconnu" };
  var MODES = { absence: "absence", presence: "présence", nuit: "nuit", vacances: "vacances" };
  function alarme() { return E.vue ? E.vue.securite.alarme : null; }
  function fermer() { ouvert = false; message = ""; var p = A.$("alarme"), c = p.querySelector("input"); if (c) c.value = ""; p.hidden = true; D.vider(p); }
  function ligne() {
    var a = alarme();
    if (!a) return null;        // centrale absente ou protégée : rien n'est montré
    var texte = !E.fraiche ? "–" : ETATS[a.etat] + (a.mode && a.etat !== "desarmee" ? " · " + MODES[a.mode] : "");
    var b = el("button", "li alarme" + (ouvert ? " on" : ""), null, el("span", "pt " + (!E.fraiche ? "" : a.etat === "armee" ? "ve" : a.etat === "declenchee" ? "ro" : a.etat === "en_cours" ? "am" : "")), el("b", "", "Alarme"), el("span", "d", texte));
    b.type = "button";
    b.addEventListener("click", function () { if (!A.peutAgir()) return; ouvert = !ouvert; message = ""; if (!ouvert) fermer(); A.rendre(); });
    return b;
  }
  function armer(mode) {
    if (envoi) return;
    envoi = true;
    A.agir({ commande: "maison_alarme", action: "armer", mode: mode }).then(function (r) {
      envoi = false;
      if (r.ok) { var a = D.alarme(r.alarme); if (a && E.vue) E.vue.securite.alarme = a; message = "L'alarme s'arme, mode " + MODES[mode] + "."; rouge = false; A.lire(false); }
      else if (r.erreur !== "annule") { message = r.erreur === "pas_le_droit" ? "La centrale refuse d'armer d'ici pour l'instant." : "L'alarme n'a pas pu être armée."; rouge = true; }
      rendre(true);
    });
  }
  function desarmer(champ) {
    if (envoi || !A.peutAgir()) return;
    var code = champ.value;
    champ.value = "";                       // le champ est vidé AVANT l'envoi : le code ne reste pas dans la page
    if (!/^[0-9]{4,12}$/.test(code)) { code = null; message = "Le code a de 4 à 12 chiffres."; rouge = true; rendre(true); return; }
    envoi = true;
    var demande = { commande: "maison_alarme", action: "desarmer", code: code };
    code = null;
    var attente = A.demander(demande);
    demande.code = null; demande = null;    // plus aucune référence au code de ce côté
    attente.then(function (r) {
      envoi = false; rouge = !r.ok;
      if (r.ok) { message = "L'alarme est désarmée."; A.lire(false); }
      else if (r.erreur === "code_faux") message = "Code faux." + (typeof r.reste === "number" ? (r.reste > 0 ? " Il reste " + r.reste + " essai" + (r.reste > 1 ? "s" : "") + "." : " Trop d'essais : le désarmement est bloqué sur ce PC.") : "");
      else if (r.erreur === "bloque") message = "Trop d'essais : réessayez plus tard. Le propriétaire rétablit ce PC sur le site, page « Appareils ».";
      else if (r.erreur === "pas_le_droit") message = "Ce PC n'a pas le droit de désarmer l'alarme.";
      else if (r.erreur === "verrouille") message = "L'écran est verrouillé.";
      else if (r.erreur === "trop_de_demandes") message = "La centrale est occupée : réessayez dans un instant.";
      else message = "La maison n'a pas répondu : l'alarme n'a pas changé.";
      rendre(true);
    });
  }
  // Le panneau n'est reconstruit que si l'on n'est pas en train d'y taper (`force` : après un geste d'ici).
  function rendre(force) {
    var p = A.$("alarme"), a = alarme();
    if (!ouvert || !a || !A.peutAgir()) { if (!p.hidden || ouvert) fermer(); return; }
    var champ = p.querySelector("input");
    if (!force && champ && (document.activeElement === champ || champ.value)) { var e = p.querySelector(".etat"); if (e) e.textContent = ETATS[a.etat]; return; }
    D.vider(p);
    p.appendChild(el("div", "r tete", null, el("span", "ro", null, D.icone("cadenas")), el("h3", "", "Alarme", el("i", "etat", ETATS[a.etat] + (a.mode && a.etat !== "desarmee" ? " · " + MODES[a.mode] : "")))));
    if (a.etat === "desarmee" && a.modes.length) {
      p.appendChild(el("div", "et", "Armer"));
      var r = el("div", "r modes");
      a.modes.forEach(function (m) { r.appendChild(A.pilule(MODES[m], "", "", function () { armer(m); })); });
      p.appendChild(r);
    } else if (a.etat === "desarmee") p.appendChild(el("p", "dim", "La centrale demande son code pour s'armer : cela se fait sur son clavier ou au téléphone."));
    if (a.desarmable && a.etat !== "desarmee") {
      p.appendChild(el("div", "et", "Désarmer"));
      var c = el("input"), b = el("button", "pil or", "Désarmer"), f = el("div", "r code", null, c, b);
      c.type = "password"; c.setAttribute("inputmode", "numeric"); c.setAttribute("autocomplete", "off"); c.setAttribute("maxlength", "12"); c.setAttribute("aria-label", "Code de l'alarme"); c.placeholder = "Code de l'alarme"; c.spellcheck = false;
      b.type = "button";
      b.addEventListener("click", function () { desarmer(c); });
      c.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); desarmer(c); } });
      c.addEventListener("input", function () { var net = c.value.replace(/[^0-9]/g, "").slice(0, 12); if (net !== c.value) c.value = net; });
      p.appendChild(f);
      p.appendChild(el("p", "dim", "Le code est demandé à chaque fois et n'est jamais gardé. Trois codes faux bloquent ce PC."));
    } else if (a.etat !== "desarmee") p.appendChild(el("p", "dim", "L'alarme se désarme sur son clavier ou au téléphone."));
    if (message) p.appendChild(el("p", rouge ? "msg al" : "msg", message));
    p.appendChild(el("div", "r pied", null, el("kbd", "", "Échap"), el("span", "dim", "fermer")));
    p.hidden = false;
  }
  return { ligne: ligne, rendre: function () { rendre(false); }, ouvert: function () { return ouvert; }, fermer: function () { fermer(); A.rendre(); } };
};
