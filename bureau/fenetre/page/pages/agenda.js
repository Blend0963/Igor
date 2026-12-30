// La page « Agenda » : un mois, le jour choisi à côté, ajouter, modifier, supprimer (avec la portée pour une série).
// Les heures sont celles du portable. Aucun lien, aucune pièce jointe, aucun partage : cela reste sur le site.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, deux = I.deux;
  var PORTEES = [["celle_ci", "Cet événement"], ["suivantes", "Cet événement et les suivants"], ["serie", "Toute la série"]];
  var ALERTES = [["", "Aucune"], ["0", "À l'heure"], ["10", "10 minutes avant"], ["30", "30 minutes avant"], ["60", "1 heure avant"], ["1440", "La veille"]];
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
    var avant = I.bouton("", "", function () { bouger(-1); }, "gauche"), apres = I.bouton("", "", function () { bouger(1); }, "droite");
    avant.title = "Mois précédent"; apres.title = "Mois suivant";
    dom.titre = I.tete("Agenda", [avant, I.bouton("Aujourd'hui", "", function () { var d = new Date(); etat.an = d.getFullYear(); etat.mois = d.getMonth(); etat.jour = cle(d); etat.forme = null; charger(); }), apres,
      I.bouton("Nouvel événement", "or", function () { ouvrirForme(null); }, "plus")]);
    dom.mois = el("div", "mois");
    var g = I.carte(null); g.appendChild(el("div", "sem", null, ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map(function (j) { return el("span", null, j); }))); g.appendChild(dom.mois);
    dom.cote = I.carte(null, null, "cote");
    page.appendChild(el("div", "grille g-cote", null, [g, dom.cote]));
    window.addEventListener("resize", function () { if (dom.mois.isConnected) dessinerMois(); });
    dom.pret = true;
  }
  function bouger(n) { var d = new Date(etat.an, etat.mois + n, 1); etat.an = d.getFullYear(); etat.mois = d.getMonth(); etat.jour = cle(d); etat.forme = null; charger(); }

  // Les semaines entières que touche le mois : quatre, cinq ou six.
  function jours() { var vide = (new Date(etat.an, etat.mois, 1).getDay() + 6) % 7, duMois = new Date(etat.an, etat.mois + 1, 0).getDate(); return 7 * Math.ceil((vide + duMois) / 7); }
  function charger() {
    var de = debutGrille(), a = new Date(de); a.setDate(a.getDate() + jours() - 1);
    dom.titre.textContent = I.MOIS[etat.mois] + " " + etat.an;
    var lire = I.demander("agenda", { de: cle(de), a: cle(a) }).then(function (r) { if (r.ok) { etat.occurrences = r.occurrences || []; dessiner(); } });
    if (!etat.calendriers.length) I.demander("agenda_calendriers").then(function (r) { if (r.ok) { etat.calendriers = r.calendriers || []; dessiner(); } });
    return lire;
  }

  function dessiner() {
    dessinerMois();
    if (!etat.forme) dessinerJour(); else if (!dom.cote.querySelector(".form")) dessinerForme();
  }
  // La couleur du calendrier teinte l'étiquette ; sans elle, l'ambre du croquis.
  function teinter(e, o) {
    var c = couleur(o);
    if (!c) return e;
    var v = [1, 3, 5].map(function (i) { return parseInt(c.slice(i, i + 2), 16); });
    e.style.backgroundColor = "rgba(" + v.join(",") + ",.2)";
    e.style.color = "rgb(" + v.map(function (x) { return Math.round(x * 0.5 + 118); }).join(",") + ")";
    return e;
  }
  function dessinerMois() {
    var m = I.vider(dom.mois), d = debutGrille(), ici = cle(new Date()), total = jours(), cases = [];
    for (var i = 0; i < total; i++) {
      (function (k, hors, n) {
        var c = el("button", "jo" + (hors ? " dim" : "") + (k === ici ? " auj" : "") + (k === etat.jour ? " on" : ""), null, [el("b", null, String(n))]);
        c.type = "button";
        c.addEventListener("click", function () { etat.jour = k; etat.forme = null; dessiner(); });
        c.addEventListener("dblclick", function () { etat.jour = k; ouvrirForme(null); });
        cases.push([c, duJour(k)]); m.appendChild(c);
      })(cle(d), d.getMonth() !== etat.mois, d.getDate());
      d.setDate(d.getDate() + 1);
    }
    // Ce qui tient dans une case : autant d'étiquettes que sa hauteur en permet, la dernière dit ce qui manque.
    var place = Math.max(1, Math.floor((cases[0][0].clientHeight - 38) / 25));
    cases.forEach(function (x) {
      var evs = x[1], n = evs.length <= place ? evs.length : place - 1, reste = evs.length - n;
      evs.slice(0, n).forEach(function (o) { x[0].appendChild(teinter(el("i", null, o.titre || "Sans titre"), o)); });
      if (!reste) return;
      var s = reste > 1 ? "s" : "", plus = el("i", "plus", x[0].clientWidth < 70 ? String(reste) : reste + (n ? " autre" + s : " événement" + s));
      plus.title = reste + (n ? " autre" + s : "") + " événement" + s;
      x[0].appendChild(plus);
    });
  }

  function dessinerJour() {
    var c = I.vider(dom.cote), evs = duJour(etat.jour), l = el("div", "defile");
    c.appendChild(I.entete(I.jour(new Date(etat.jour + "T12:00").getTime())));
    if (!evs.length) l.appendChild(I.rien("Aucun événement"));
    evs.forEach(function (o) {
      var quand = o.journee ? "Journée entière" : I.heure(o.debut) + (o.fin ? " – " + I.heure(o.fin) : "");
      l.appendChild(I.ligne({ nom: o.titre || "Sans titre", sous: quand + (o.lieu ? " · " + o.lieu : "") + (o.enAttente ? " · Envoi en attente" : ""), classe: "evenement", action: function () { ouvrirForme(o); } }));
    });
    c.appendChild(l);
  }

  function fermer() { etat.forme = null; dessinerJour(); }
  function ouvrirForme(o) { etat.forme = { o: o }; dessinerForme(); }
  function dessinerForme() {
    var o = etat.forme.o, c = I.vider(dom.cote), lecture = !!(o && o.lectureSeule), f = {};
    var d0 = o ? new Date(o.debut) : new Date(etat.jour + "T09:00"), d1 = o && o.fin ? new Date(o.fin) : new Date(d0.getTime() + 3600000);
    if (o && o.journee && o.fin) d1 = new Date(o.fin - 60000);       // la fin d'une journée entière est le lendemain à minuit
    f.titre = I.champ("text"); f.titre.maxLength = 400; f.titre.value = o ? o.titre : "";
    f.jour = I.champDate(cle(d0));
    var journee = !!(o && o.journee);
    f.journee = I.interrupteur(journee, "Journée entière", function (v) { journee = v; heures(); });
    f.de = I.champHeure(deux(d0.getHours()) + ":" + deux(d0.getMinutes()));
    f.jourFin = I.champDate(cle(d1));
    f.a = I.champHeure(deux(d1.getHours()) + ":" + deux(d1.getMinutes()));
    f.lieu = I.champ("text"); f.lieu.maxLength = 400; f.lieu.value = o ? o.lieu : "";
    f.notes = I.champ("textarea"); f.notes.maxLength = 4000; f.notes.rows = 3; f.notes.value = o ? o.notes : "";
    f.alerte = I.liste(ALERTES, "");
    var al = o && o.alerteMin !== null ? String(o.alerteMin) : "";
    if (al && !ALERTES.some(function (a) { return a[0] === al; })) f.alerte.appendChild(I.option(al, al + " minutes avant"));
    f.alerte.value = al;
    f.calendrier = I.champ("select");
    etat.calendriers.filter(function (x) { return x.ecriture; }).forEach(function (x) { f.calendrier.appendChild(I.option(x.id, x.nom || "Calendrier")); });
    var defaut = etat.calendriers.filter(function (x) { return x.defaut && x.ecriture; })[0]; if (defaut) f.calendrier.value = defaut.id;
    f.portee = I.liste(PORTEES, "celle_ci");
    function heures() { f.de.hidden = f.a.hidden = journee; }
    var forme = el("div", "form defile");
    forme.appendChild(I.etiquette("Titre", [f.titre]));
    forme.appendChild(I.etiquette("Début", [el("div", "deux", null, [f.jour, f.de])]));
    forme.appendChild(I.etiquette("Fin", [el("div", "deux", null, [f.jourFin, f.a])]));
    forme.appendChild(I.ligne({ nom: "Journée entière", droite: f.journee, classe: "nu" }));
    forme.appendChild(I.etiquette("Lieu", [f.lieu])); forme.appendChild(I.etiquette("Alerte", [f.alerte]));
    if (!o) forme.appendChild(I.etiquette("Calendrier", [f.calendrier]));
    if (o && o.recurrent) forme.appendChild(I.etiquette("Appliquer à", [f.portee]));
    forme.appendChild(I.etiquette("Notes", [f.notes]));
    heures();
    c.appendChild(I.entete(o ? o.titre || "Sans titre" : "Nouvel événement", lecture ? [el("span", null, "Lecture seule")] : null));
    c.appendChild(forme);
    if (lecture) Object.keys(f).forEach(function (k) { f[k].disabled = true; });

    function moment(jour, heure) { return journee ? jour.lu() : jour.lu() + "T" + heure.lu(); }
    function enregistrer() {
      var titre = f.titre.value.trim();
      if (!titre) { f.titre.focus(); return I.dire("Titre manquant", "ko"); }
      if (!f.jour.lu() || !f.jourFin.lu() || (!journee && (!f.de.lu() || !f.a.lu()))) return I.dire("Date ou heure incorrecte", "ko");
      var a = { titre: titre, debut: moment(f.jour, f.de), lieu: f.lieu.value.trim(), notes: f.notes.value };
      if (moment(f.jourFin, f.a) >= a.debut) a.fin = moment(f.jourFin, f.a);
      var promesse;
      if (o) {
        a.id = o.id; a.alerteMin = f.alerte.value === "" ? null : +f.alerte.value;
        if (o.recurrent) a.portee = f.portee.value;
        promesse = I.demander("agenda_modifier", a);
      } else {
        a.journee = journee;
        if (f.alerte.value !== "") a.alerteMin = +f.alerte.value;
        if (f.calendrier.value) a.calendrier = f.calendrier.value;
        promesse = I.demander("agenda_ajouter", a);
      }
      return promesse.then(function (r) {
        if (!r.ok) return I.erreur(r);
        I.dire(r.occurrence && r.occurrence.enAttente ? "Envoi en attente" : "Événement enregistré", "bon");
        etat.jour = f.jour.lu(); etat.forme = null; charger();
      });
    }
    var pied = el("div", "pied"), gestes = el("div", "act", null, [I.bouton(lecture ? "Fermer" : "Annuler", "", fermer)]);
    if (o && !lecture) {
      pied.appendChild(I.deuxTemps(I.bouton("Supprimer", "danger", null, "corbeille"), "Supprimer ?", function () {
        var a = { id: o.id }; if (o.recurrent) a.portee = f.portee.value;
        I.demander("agenda_supprimer", a).then(function (r) { if (!r.ok) return I.erreur(r); I.dire("Événement supprimé", "bon"); etat.forme = null; charger(); });
      }));
    }
    if (!lecture) gestes.appendChild(I.bouton("Enregistrer", "or", I.unique(enregistrer)));
    pied.appendChild(gestes);
    c.appendChild(pied);
    f.titre.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && !lecture) enregistrer(); });
    if (!lecture) f.titre.focus();
  }

  I.page({
    occupee: function () { return !!etat.forme; },
    charger: function () { if (!dom.pret) construire(); charger(); },
    nouveau: function () { ouvrirForme(null); },
    fermer: function () { if (etat.forme) fermer(); },
  });
})();
