// La page « Rappels » : la liste avec un interrupteur par rappel, et la carte du rappel choisi (texte, date,
// répétition, appareils, essayer, supprimer). Les tâches d'Igor et les rappels des autres se lisent seulement.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, deux = I.deux;
  var OU = [["telephone", "Téléphone"], ["autoradio", "Voiture"], ["maison", "Maison"]], TOUS = [["", "Jamais"], ["jour", "Jour"], ["semaine", "Semaine"], ["mois", "Mois"]];
  var dom = {}, etat = { rappels: [], choisi: null, nouveau: false, sale: false, vu: false };

  function construire() {
    var page = I.vider(document.getElementById("page"));
    I.tete("Rappels", [I.bouton("Nouveau rappel", "or", nouveau, "plus")]);
    var gauche = I.carte("À venir"); dom.liste = el("div", "defile"); gauche.appendChild(dom.liste);
    dom.cote = I.carte(null, null, "cote");
    page.appendChild(el("div", "grille g-moities", null, [gauche, dom.cote]));
    dom.pret = true;
  }
  function charger() {
    return I.demander("rappels").then(function (r) {
      if (!r.ok) return;
      etat.rappels = (r.rappels || []).sort(function (a, b) { return (a.etat === "passe") - (b.etat === "passe") || (a.quand || 0) - (b.quand || 0); });
      if (!etat.vu) { etat.vu = true; var p = etat.rappels.filter(function (x) { return x.etat !== "passe"; })[0]; etat.choisi = p ? p.id : null; }
      dessinerListe(); dessinerCarte();
    });
  }
  function choisi() { return etat.rappels.filter(function (r) { return r.id === etat.choisi; })[0] || null; }

  // « Lundi, 7:00 · chaque semaine », « Tous les jours, 8:00 », « Demain, 21:00 »
  function moment(r) {
    if (!r.quand) return r.condition ? "Condition" : "";
    var h = I.heure(r.quand), t = r.repete && r.repete.tous;
    if (t === "jour") return "Tous les jours, " + h;
    if (t === "semaine") return (r.repete.jours && r.repete.jours.length ? r.repete.jours.map(function (j, i) { return i ? I.JOURS[j % 7].toLowerCase() : I.JOURS[j % 7]; }).join(", ") : I.JOURS[new Date(r.quand).getDay()]) + ", " + h + " · chaque semaine";
    if (t === "mois") return "Le " + new Date(r.quand).getDate() + ", " + h + " · chaque mois";
    return I.quand(r.quand);
  }
  function dessinerListe() {
    var l = I.vider(dom.liste), avenir = etat.rappels.filter(function (r) { return r.etat !== "passe"; }), passes = etat.rappels.filter(function (r) { return r.etat === "passe"; });
    if (!avenir.length) l.appendChild(I.rien("Aucun rappel"));
    avenir.forEach(function (r) { l.appendChild(rangee(r)); });
    if (passes.length) l.appendChild(el("div", "sous", "Passés"));
    passes.forEach(function (r) { l.appendChild(rangee(r)); });
  }
  function rangee(r) {
    var sous = el("span", null, [moment(r), r.sorte === "tache" ? "Tâche" : "", r.commun ? "Commun" : ""].filter(Boolean).join(" · "));
    if (r.erreur) { sous.appendChild(document.createTextNode(" · ")); sous.appendChild(el("em", "rge", "Échec")); }
    var texte = el("button", "g", null, [el("b", null, r.texte), sous]);
    texte.type = "button"; texte.addEventListener("click", function () { choisir(r.id); });
    var inter = r.etat === "passe" ? null : I.interrupteur(r.etat === "actif", r.texte, function (actif) {
      I.demander("rappel_modifier", { id: r.id, etat: actif ? "actif" : "suspendu" }).then(function (x) { if (!x.ok) I.erreur(x); charger(); });
    });
    return el("div", "li grand rappel" + (r.etat === "passe" ? " passe" : ""), null, [texte, inter]);
  }
  function choisir(id) { etat.choisi = id; etat.nouveau = false; etat.sale = false; dessinerCarte(); }
  function nouveau() { etat.nouveau = true; etat.choisi = null; etat.sale = false; dessinerCarte(); }

  function dessinerCarte() {
    if (etat.sale) return;                  // une relecture n'efface pas ce qui s'écrit
    var c = I.vider(dom.cote), r = choisi(), f = {};
    if (!r && !etat.nouveau) { c.appendChild(el("div", "seul", null, [I.rien("Aucun rappel ouvert")])); return; }
    var fixe = !!(r && (r.sorte === "tache" || !r.aMoi || r.condition)), d = new Date(r && r.quand ? r.quand : Date.now() + 3600000);
    f.texte = I.champ("textarea"); f.texte.maxLength = 2000; f.texte.rows = 1; f.texte.value = r ? r.texte : "";
    f.jour = I.champDate(d.getFullYear() + "-" + deux(d.getMonth() + 1) + "-" + deux(d.getDate()));
    f.heure = I.champHeure(deux(d.getHours()) + ":" + deux(r && r.quand ? d.getMinutes() : 0));
    function sali() { etat.sale = true; }
    var tous = I.segments(TOUS, r && r.repete ? r.repete.tous : "", sali), ou = I.segments(OU, r ? r.ou : ["telephone"], sali, true);
    tous.classList.add("tous"); ou.classList.add("ou");
    c.appendChild(I.entete(r ? r.texte : "Nouveau rappel", fixe ? [el("span", null, r.sorte === "tache" ? "Tâche d'Igor" : "Lecture seule")] : null));
    var z = el("div", "form defile");
    z.appendChild(I.etiquette("Texte", [f.texte])); z.appendChild(I.etiquette("Date et heure", [el("div", "deux", null, [f.jour, f.heure])]));
    z.appendChild(groupe("Répétition", tous)); z.appendChild(groupe("Appareil", ou));
    c.appendChild(z);
    Object.keys(f).forEach(function (k) { f[k].addEventListener("input", sali); if (fixe) f[k].disabled = true; });
    if (fixe) { tous.bloquer(); ou.bloquer(); }
    function hauteur() { f.texte.style.height = "44px"; f.texte.style.height = Math.min(184, Math.max(44, f.texte.scrollHeight)) + "px"; }
    f.texte.addEventListener("input", hauteur); hauteur();

    function lu() {
      var quand = new Date(f.jour.lu() + "T" + f.heure.lu()).getTime(), lieux = OU.map(function (o) { return o[0]; }).filter(function (o) { return ou.valeur.indexOf(o) >= 0; });
      if (!f.texte.value.trim()) { f.texte.focus(); I.dire("Texte manquant", "ko"); return null; }
      if (isNaN(quand)) { I.dire("Date ou heure incorrecte", "ko"); return null; }
      if (!lieux.length) { I.dire("Appareil manquant", "ko"); return null; }
      return { texte: f.texte.value.trim(), quand: quand, ou: lieux };
    }
    function finir(mot, id) { return function (x) { if (!x.ok) return I.erreur(x); I.dire(mot, "bon"); etat.sale = false; etat.nouveau = false; etat.choisi = id || null; if (!id) etat.vu = false; charger(); }; }
    var pied = el("div", "pied"), gestes = el("div", "act");
    if (r) {
      pied.appendChild(I.deuxTemps(I.bouton("Supprimer", "danger", null, "corbeille"), "Supprimer ?", function () { I.demander("rappel_supprimer", { id: r.id }).then(finir("Rappel supprimé")); }));
      gestes.appendChild(I.bouton("Essayer", "", function () {
        I.demander("rappel_essayer", { id: r.id }).then(function (x) {
          if (!x.ok) return I.erreur(x);
          var dits = OU.filter(function (o) { return x[o[0]] === true; }).map(function (o) { return o[1]; });
          I.dire(dits.length ? "Essai envoyé : " + dits.join(", ") : "Échec de l'essai", dits.length ? "bon" : "ko");
        });
      }));
    } else gestes.appendChild(I.bouton("Annuler", "", annuler));
    if (!fixe) gestes.appendChild(I.bouton("Enregistrer", "or", I.unique(function () {
      var a = lu(); if (!a) return;
      if (!r) { if (tous.valeur) a.repete = { tous: tous.valeur }; return I.demander("rappel_creer", a).then(finir("Rappel enregistré")); }
      a.id = r.id;
      if (tous.valeur !== (r.repete ? r.repete.tous : "")) a.repete = tous.valeur ? { tous: tous.valeur } : null;
      return I.demander("rappel_modifier", a).then(finir("Rappel enregistré", r.id));
    })));
    pied.appendChild(gestes); c.appendChild(pied);
    if (!r) f.texte.focus();
  }
  function groupe(texte, seg) { seg.setAttribute("aria-label", texte); return el("div", "groupe", null, [el("span", null, texte), seg]); }
  function annuler() { etat.sale = false; etat.nouveau = false; etat.vu = false; charger(); }

  I.page({
    occupee: function () { return etat.sale; },
    charger: function () { if (!dom.pret) construire(); charger(); },
    nouveau: nouveau,
    fermer: function () { if (etat.nouveau || etat.sale) annuler(); },
  });
})();
