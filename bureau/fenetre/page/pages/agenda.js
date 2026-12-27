// La page « Agenda » : un mois, le jour choisi à côté, ajouter, modifier, supprimer (avec la portée pour une série).
// Les heures sont celles du portable. Aucun lien, aucune pièce jointe, aucun partage : cela reste sur le site.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, deux = I.deux;
  var NOMS_MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
  var PORTEES = [["celle_ci", "Cette fois seulement"], ["suivantes", "Celle-ci et les suivantes"], ["serie", "Toute la série"]];
  var ALERTES = [["", "Sans alerte"], ["0", "À l'heure"], ["10", "10 minutes avant"], ["30", "30 minutes avant"], ["60", "1 heure avant"], ["1440", "La veille"]];
  var dom = {}, auj = new Date(), etat = { an: auj.getFullYear(), mois: auj.getMonth(), jour: cle(auj), occurrences: [], calendriers: [], forme: null };

  function cle(d) { return d.getFullYear() + "-" + deux(d.getMonth() + 1) + "-" + deux(d.getDate()); }
  function debutGrille() { var d = new Date(etat.an, etat.mois, 1); d.setDate(1 - ((d.getDay() + 6) % 7)); return d; }
  function couleur(o) {
    var c = etat.calendriers.filter(function (x) { return x.id === o.calendrier; })[0];
    return c && typeof c.couleur === "string" && /^#[0-9a-fA-F]{6}$/.test(c.couleur) ? c.couleur : null;
  }
  function duJour(k) {
    var a = new Date(k + "T00:00").getTime(), b = a + 86400000;
    return etat.occurrences.filter(function (o) { var fin = o.fin && o.fin > o.debut ? o.fin : o.debut + 1; return o.debut < b && fin > a; }).sort(function (x, y) { return (y.journee - x.journee) || (x.debut - y.debut); });
  }

  function construire() {
    var page = I.vider(document.getElementById("page"));
    dom.titre = el("h1"); dom.sous = el("p");
    page.appendChild(el("div", "tete", null, [el("div", null, null, [dom.titre, dom.sous]), el("div", "outils", null, [
      I.bouton("", "", function () { bouger(-1); }, "gauche"), I.bouton("Aujourd'hui", "", function () { var d = new Date(); etat.an = d.getFullYear(); etat.mois = d.getMonth(); etat.jour = cle(d); charger(); }),
      I.bouton("", "", function () { bouger(1); }, "droite"), I.bouton("Nouvel événement", "fort", function () { ouvrirForme(null); }, "plus")])]));
    dom.mois = el("div", "mois"); dom.cote = el("div", "agenda-cote");
    page.appendChild(el("div", "deux", null, [dom.mois, dom.cote]));
    dom.pret = true;
  }
  function bouger(n) { var d = new Date(etat.an, etat.mois + n, 1); etat.an = d.getFullYear(); etat.mois = d.getMonth(); etat.jour = cle(d); etat.forme = null; charger(); }

  function charger() {
    var de = debutGrille(), a = new Date(de); a.setDate(a.getDate() + 41);
    dom.titre.textContent = NOMS_MOIS[etat.mois] + " " + etat.an;
    var lire = I.demander("agenda", { de: cle(de), a: cle(a) }).then(function (r) { if (r.ok) { etat.occurrences = r.occurrences || []; dessiner(); } });
    if (!etat.calendriers.length) I.demander("agenda_calendriers").then(function (r) { if (r.ok) { etat.calendriers = r.calendriers || []; dessiner(); } });
    return lire;
  }

  function dessiner() {
    var m = I.vider(dom.mois), d = debutGrille(), ici = cle(new Date());
    ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"].forEach(function (j) { m.appendChild(el("div", "jn", j)); });
    for (var i = 0; i < 42; i++) {
      (function (k, hors, n) {
        var evs = duJour(k), c = el("button", "jr" + (hors ? " hors" : "") + (k === ici ? " auj" : "") + (k === etat.jour ? " choisi" : ""), null, [el("b", null, String(n))]);
        c.type = "button";
        evs.slice(0, 3).forEach(function (o) { var e = el("span", "ev", (o.journee ? "" : I.heure(o.debut) + " ") + o.titre), col = couleur(o); if (col) e.style.borderLeftColor = col; c.appendChild(e); });
        if (evs.length > 3) c.appendChild(el("span", "ev plus", "+ " + (evs.length - 3)));
        c.addEventListener("click", function () { etat.jour = k; etat.forme = null; dessiner(); });
        c.addEventListener("dblclick", function () { etat.jour = k; ouvrirForme(null); });
        m.appendChild(c);
      })(cle(d), d.getMonth() !== etat.mois, d.getDate());
      d.setDate(d.getDate() + 1);
    }
    dom.sous.textContent = etat.occurrences.length + " événement" + (etat.occurrences.length > 1 ? "s" : "") + " à l'écran · " + etat.calendriers.filter(function (c) { return c.montre; }).length + " calendrier(s)";
    if (etat.forme) dessinerForme(); else dessinerJour();
  }

  function dessinerJour() {
    var c = I.vider(dom.cote), evs = duJour(etat.jour), liste = el("div", "defile creux");
    c.appendChild(el("div", "et", I.jour(new Date(etat.jour + "T12:00").getTime(), true)));
    if (!evs.length) liste.appendChild(el("div", "rien", "Rien ce jour-là. Double-clic sur un jour : un nouvel événement."));
    evs.forEach(function (o) {
      var barre = el("span", "barre"), col = couleur(o);
      if (col) barre.style.background = col;
      var quand = o.journee ? "Toute la journée" : I.heure(o.debut) + (o.fin ? " – " + I.heure(o.fin) : "");
      var b = el("button", "evl", null, [barre, el("span", null, null, [el("b", null, o.titre || "(sans titre)"), el("i", null, quand + (o.lieu ? " · " + o.lieu : "") + (o.recurrent ? " · se répète" : "") + (o.enAttente ? " · en attente d'envoi" : ""))])]);
      b.type = "button";
      b.addEventListener("click", function () { ouvrirForme(o); });
      liste.appendChild(b);
    });
    c.appendChild(liste);
  }

  function ouvrirForme(o) { etat.forme = { o: o }; dessinerForme(); }
  function dessinerForme() {
    var o = etat.forme.o, c = I.vider(dom.cote), lecture = !!(o && o.lectureSeule), f = {};
    var d0 = o ? new Date(o.debut) : new Date(etat.jour + "T09:00"), d1 = o && o.fin ? new Date(o.fin) : new Date(d0.getTime() + 3600000);
    if (o && o.journee && o.fin) d1 = new Date(o.fin - 60000);       // la fin d'une journée entière est le lendemain à minuit
    f.titre = I.champ("text", "", "Titre"); f.titre.maxLength = 400; f.titre.value = o ? o.titre : "";
    f.jour = I.champ("date"); f.jour.value = cle(d0);
    f.journee = I.champ("checkbox"); f.journee.checked = !!(o && o.journee);
    f.de = I.champ("time"); f.de.value = deux(d0.getHours()) + ":" + deux(d0.getMinutes());
    f.jourFin = I.champ("date"); f.jourFin.value = cle(d1);
    f.a = I.champ("time"); f.a.value = deux(d1.getHours()) + ":" + deux(d1.getMinutes());
    f.lieu = I.champ("text", "", "Lieu"); f.lieu.maxLength = 400; f.lieu.value = o ? o.lieu : "";
    f.notes = I.champ("textarea", "", "Notes"); f.notes.maxLength = 4000; f.notes.rows = 3; f.notes.value = o ? o.notes : "";
    f.alerte = I.champ("select"); ALERTES.forEach(function (a) { f.alerte.appendChild(I.option(a[0], a[1])); });
    var al = o && o.alerteMin !== null ? String(o.alerteMin) : "";
    if (al && !ALERTES.some(function (a) { return a[0] === al; })) f.alerte.appendChild(I.option(al, al + " minutes avant"));
    f.alerte.value = al;
    f.calendrier = I.champ("select");
    etat.calendriers.filter(function (x) { return x.ecriture; }).forEach(function (x) { f.calendrier.appendChild(I.option(x.id, x.nom || "Calendrier")); });
    var defaut = etat.calendriers.filter(function (x) { return x.defaut && x.ecriture; })[0]; if (defaut) f.calendrier.value = defaut.id;
    f.portee = I.champ("select"); PORTEES.forEach(function (p) { f.portee.appendChild(I.option(p[0], p[1])); });
    function heures() { f.de.parentNode.hidden = f.a.parentNode.hidden = f.journee.checked; }
    f.journee.addEventListener("change", heures);
    function lab(t, champ) { return el("label", null, t, [champ]); }
    var forme = el("div", "form defile");
    forme.appendChild(lab("Titre", f.titre));
    forme.appendChild(el("div", "rg", null, [lab("Du", f.jour), lab("à", f.de)]));
    forme.appendChild(el("div", "rg", null, [lab("Au", f.jourFin), lab("à", f.a)]));
    forme.appendChild(el("label", "ligne", null, [f.journee, el("span", null, "Toute la journée")]));
    forme.appendChild(lab("Lieu", f.lieu)); forme.appendChild(lab("Notes", f.notes)); forme.appendChild(lab("Alerte", f.alerte));
    if (!o) forme.appendChild(lab("Calendrier", f.calendrier));
    if (o && o.recurrent) forme.appendChild(lab("Cet événement se répète : appliquer à", f.portee));
    heures();
    c.appendChild(el("div", "et", lecture ? "Événement (lecture seule)" : o ? "Modifier l'événement" : "Nouvel événement"));
    c.appendChild(forme);
    if (lecture) Object.keys(f).forEach(function (k) { f[k].disabled = true; });

    function moment(jour, heure) { return f.journee.checked ? jour.value : jour.value + "T" + (heure.value || "00:00"); }
    function garder() {
      var titre = f.titre.value.trim();
      if (!titre || !f.jour.value) { f.titre.focus(); return I.dire("Il faut un titre et un jour.", "ko"); }
      var a = { titre: titre, debut: moment(f.jour, f.de), lieu: f.lieu.value.trim(), notes: f.notes.value };
      if (f.jourFin.value && moment(f.jourFin, f.a) >= a.debut) a.fin = moment(f.jourFin, f.a);
      var promesse;
      if (o) {
        a.id = o.id; a.alerteMin = f.alerte.value === "" ? null : +f.alerte.value;
        if (o.recurrent) a.portee = f.portee.value;
        promesse = I.demander("agenda_modifier", a);
      } else {
        a.journee = f.journee.checked;
        if (f.alerte.value !== "") a.alerteMin = +f.alerte.value;
        if (f.calendrier.value) a.calendrier = f.calendrier.value;
        promesse = I.demander("agenda_ajouter", a);
      }
      promesse.then(function (r) {
        if (!r.ok) return I.erreur(r);
        I.dire(r.occurrence && r.occurrence.enAttente ? "Noté. Il partira vers le calendrier dès que possible." : "Noté.", "bon");
        etat.jour = f.jour.value; etat.forme = null; charger();
      });
    }
    var pied = el("div", "pied");
    if (!lecture) pied.appendChild(I.bouton(o ? "Garder" : "Ajouter", "fort", garder, "ok"));
    pied.appendChild(I.bouton(lecture ? "Fermer" : "Annuler", "plat", function () { etat.forme = null; dessinerJour(); }));
    if (o && !lecture) {
      pied.appendChild(el("span", "pousse"));
      pied.appendChild(I.deuxTemps(I.bouton("Supprimer", "danger", null, "corbeille"), "Supprimer ?", function () {
        var a = { id: o.id }; if (o.recurrent) a.portee = f.portee.value;
        I.demander("agenda_supprimer", a).then(function (r) { if (!r.ok) return I.erreur(r); I.dire("Supprimé.", "bon"); etat.forme = null; charger(); });
      }));
    }
    c.appendChild(pied);
    f.titre.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && !lecture) garder(); });
    if (!lecture) setTimeout(function () { f.titre.focus(); }, 0);
  }

  I.page({
    charger: function () { if (!dom.pret) construire(); charger(); },
    nouveau: function () { ouvrirForme(null); },
    fermer: function () { if (etat.forme) { etat.forme = null; dessinerJour(); } },
  });
})();
