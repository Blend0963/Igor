// La page « Rappels » : la liste, créer, modifier, suspendre, supprimer, « Essayer ». Les tâches d'Igor (Igor qui agit)
// et les rappels communs se lisent ici ; ils se créent sur le site.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, deux = I.deux;
  var OU = [["telephone", "Téléphone"], ["autoradio", "Voiture"], ["maison", "Maison"]], TOUS = [["", "Une seule fois"], ["jour", "Tous les jours"], ["semaine", "Toutes les semaines"], ["mois", "Tous les mois"]];
  var ETATS = { actif: ["Actif", "ve"], suspendu: ["Suspendu", "am"], passe: ["Passé", ""] };
  var dom = {}, etat = { rappels: [], forme: null };

  function construire() {
    var page = I.vider(document.getElementById("page"));
    dom.sous = el("p");
    page.appendChild(el("div", "tete", null, [el("div", null, null, [el("h1", null, "Rappels"), dom.sous]), el("div", "outils", null, [I.bouton("Nouveau rappel", "fort", function () { etat.forme = { r: null }; dessiner(); }, "plus")])]));
    dom.liste = el("div", "defile creux pousse"); dom.cote = el("div", "agenda-cote");
    page.appendChild(el("div", "deux", null, [dom.liste, dom.cote]));
    dom.pret = true;
  }
  function charger() {
    return I.demander("rappels").then(function (r) {
      if (!r.ok) return;
      etat.rappels = (r.rappels || []).sort(function (a, b) { return (a.etat === "passe") - (b.etat === "passe") || (a.quand || 0) - (b.quand || 0); });
      dessiner();
    });
  }
  function repetition(r) {
    if (!r.repete) return "";
    if (r.repete.tous === "semaine" && r.repete.jours) return " · chaque " + r.repete.jours.map(function (j) { return I.JOURS[j % 7]; }).join(", ");
    return " · " + { jour: "tous les jours", semaine: "toutes les semaines", mois: "tous les mois" }[r.repete.tous];
  }
  function dessiner() {
    var l = I.vider(dom.liste), actifs = etat.rappels.filter(function (r) { return r.etat === "actif"; }).length;
    dom.sous.textContent = actifs + " rappel" + (actifs > 1 ? "s" : "") + " à venir";
    if (!etat.rappels.length) l.appendChild(el("div", "rien", "Aucun rappel. Ctrl + N en crée un."));
    etat.rappels.forEach(function (r) {
      var e = ETATS[r.etat] || ETATS.actif, ou = r.ou.map(function (o) { return (OU.filter(function (x) { return x[0] === o; })[0] || [o, o])[1]; }).join(", ");
      var ligne = el("div", "rappel" + (r.etat === "passe" ? " passe" : ""), null, [el("span", "pt " + e[1]),
        el("span", "corps", null, [el("b", null, r.texte), el("i", null, (r.quand ? I.quand(r.quand) : r.condition ? "quand une condition est remplie" : "") + repetition(r) + (ou ? " · " + ou : ""))]),
        r.sorte === "tache" ? el("span", "puce am", "Tâche") : null, r.commun ? el("span", "puce", "Commun") : null, r.erreur ? el("span", "puce ro", "Échec") : null,
        el("span", "puce " + e[1], e[0]), I.bouton("", "plat", function () { etat.forme = { r: r }; dessiner(); }, "crayon")]);
      l.appendChild(ligne);
    });
    if (etat.forme) forme(); else I.vider(dom.cote).appendChild(el("div", "seul", null, [el("i", null, "Choisissez un rappel pour le modifier, le suspendre ou l'essayer.")]));
    dom.cote.hidden = !etat.forme && window.innerWidth < 900;
  }

  function forme() {
    var r = etat.forme.r, c = I.vider(dom.cote), f = {}, fixe = !!(r && (r.sorte === "tache" || !r.aMoi || r.condition));
    var d = new Date(r && r.quand ? r.quand : Date.now() + 3600000);
    f.texte = I.champ("textarea", "", "Me rappeler de…"); f.texte.maxLength = 2000; f.texte.rows = 3; f.texte.value = r ? r.texte : "";
    f.jour = I.champ("date"); f.jour.value = d.getFullYear() + "-" + deux(d.getMonth() + 1) + "-" + deux(d.getDate());
    f.heure = I.champ("time"); f.heure.value = deux(d.getHours()) + ":" + deux(r && r.quand ? d.getMinutes() : 0);
    f.tous = I.champ("select"); TOUS.forEach(function (t) { f.tous.appendChild(I.option(t[0], t[1])); }); f.tous.value = r && r.repete ? r.repete.tous : "";
    var ou = {};
    var coches = el("div", "coches", null, OU.map(function (o) {
      var b = I.bouton(o[1], (r ? r.ou.indexOf(o[0]) >= 0 : o[0] === "telephone") ? "on" : "", function () { b.classList.toggle("on"); });
      ou[o[0]] = b; return b;
    }));
    function lab(t, champ) { return el("label", null, t, [champ]); }
    c.appendChild(el("div", "et", r ? (fixe ? "Rappel (se modifie sur le site)" : "Modifier le rappel") : "Nouveau rappel"));
    var z = el("div", "form defile");
    z.appendChild(lab("Texte", f.texte)); z.appendChild(el("div", "rg", null, [lab("Le", f.jour), lab("à", f.heure)])); z.appendChild(lab("Répéter", f.tous)); z.appendChild(lab("Où le dire", coches));
    c.appendChild(z);
    if (fixe) Object.keys(f).forEach(function (k) { f[k].disabled = true; });

    function lu() {
      var quand = new Date(f.jour.value + "T" + (f.heure.value || "09:00")).getTime(), lieux = OU.map(function (o) { return o[0]; }).filter(function (o) { return ou[o].classList.contains("on"); });
      if (!f.texte.value.trim() || isNaN(quand)) { I.dire("Il faut un texte, un jour et une heure.", "ko"); return null; }
      if (!lieux.length) { I.dire("Choisissez au moins un endroit où le dire.", "ko"); return null; }
      return { texte: f.texte.value.trim(), quand: quand, ou: lieux };
    }
    function finir(mot) { return function (x) { if (!x.ok) return I.erreur(x); I.dire(mot, "bon"); etat.forme = null; charger(); }; }
    var pied = el("div", "pied");
    if (!r) pied.appendChild(I.bouton("Créer", "fort", function () {
      var a = lu(); if (!a) return;
      if (f.tous.value) a.repete = { tous: f.tous.value };
      I.demander("rappel_creer", a).then(finir("Rappel créé."));
    }, "ok"));
    else {
      if (!fixe) pied.appendChild(I.bouton("Garder", "fort", function () {
        var a = lu(); if (!a) return;
        a.id = r.id;
        var avant = r.repete ? r.repete.tous : "";
        if (f.tous.value !== avant) a.repete = f.tous.value ? { tous: f.tous.value } : null;
        I.demander("rappel_modifier", a).then(finir("Rappel modifié."));
      }, "ok"));
      if (r.etat !== "passe") pied.appendChild(I.bouton(r.etat === "suspendu" ? "Reprendre" : "Suspendre", "", function () {
        I.demander("rappel_modifier", { id: r.id, etat: r.etat === "suspendu" ? "actif" : "suspendu" }).then(finir(r.etat === "suspendu" ? "Rappel repris." : "Rappel suspendu."));
      }));
      pied.appendChild(I.bouton("Essayer", "", function () {
        I.demander("rappel_essayer", { id: r.id }).then(function (x) {
          if (!x.ok) return I.erreur(x);
          var dits = OU.filter(function (o) { return x[o[0]] === true; }).map(function (o) { return o[1]; });
          I.dire(dits.length ? "Essai envoyé : " + dits.join(", ") + "." : "L'essai n'a pu être dit nulle part.", dits.length ? "bon" : "ko");
        });
      }));
    }
    pied.appendChild(I.bouton("Fermer", "plat", function () { etat.forme = null; dessiner(); }));
    c.appendChild(pied);
    if (r) c.appendChild(el("div", "pied", null, [I.deuxTemps(I.bouton("Supprimer", "danger", null, "corbeille"), "Supprimer ?", function () { I.demander("rappel_supprimer", { id: r.id }).then(finir("Rappel supprimé.")); })]));
    if (!r) setTimeout(function () { f.texte.focus(); }, 0);
  }

  I.page({
    charger: function () { if (!dom.pret) construire(); if (!etat.forme) charger(); },
    nouveau: function () { etat.forme = { r: null }; dessiner(); },
    fermer: function () { if (etat.forme) { etat.forme = null; dessiner(); } },
  });
})();
