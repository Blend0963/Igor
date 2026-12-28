// La page « Coûts » : ce qu'Igor a dépensé chez ses fournisseurs d'IA, par mois, par appareil, par modèle ; les tarifs
// en lecture ; le seuil d'alerte, seul réglage modifiable d'ici.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, dom = {}, etat = { mois: null, c: null, tarifs: [], saisie: false };
  var APPAREILS = { site: "Site", telephone: "Téléphone", mur: "Mur", voix: "Voix", bureau: "Ordinateur", autoradio: "Voiture", tablette: "Tablette", montre: "Montre", taches: "Tâches" };
  function eur(v) { return v === null || v === undefined ? "–" : I.nombre(v, 2) + " €"; }
  function rond(v) { return v === null || v === undefined ? "–" : I.nombre(v, v % 1 ? 2 : 0) + " €"; }
  function construire() {
    var page = I.vider(document.getElementById("page")), avant = I.bouton("", "", function () { bouger(-1); }, "gauche"), apres = I.bouton("", "", function () { bouger(1); }, "droite");
    avant.title = "Mois précédent"; apres.title = "Mois suivant";
    dom.titre = I.tete("Coûts", [avant, apres]);
    dom.corps = el("div", "grille g-couts");
    page.appendChild(dom.corps);
    dom.pret = true;
  }
  function bouger(n) {
    var m = etat.mois || (etat.c && etat.c.mois); if (!m) return;
    var d = new Date(+m.slice(0, 4), +m.slice(5) - 1 + n, 1);
    if (d > new Date()) return;
    etat.mois = d.getFullYear() + "-" + I.deux(d.getMonth() + 1); charger();
  }
  function charger() {
    if (!etat.tarifs.length) I.demander("couts_tarifs").then(function (r) { if (r.ok) { etat.tarifs = r.tarifs || []; if (etat.c) dessiner(); } });
    return I.demander("couts", etat.mois ? { mois: etat.mois } : {}).then(function (r) { if (r.ok) { etat.c = r; dessiner(); } });
  }
  function barres(liste, nom, valeur) {
    var z = el("div", "defile"), mx = Math.max.apply(null, liste.map(function (x) { return x.eur; }).concat([0.0001]));
    liste.forEach(function (x) {
      var j = el("div", null, null, [el("i")]); j.firstChild.style.width = Math.round(100 * x.eur / mx) + "%";
      var l = el("div", "barre", null, [el("span", null, nom(x)), j, el("b", null, valeur ? valeur(x) : eur(x.eur))]);
      l.title = nom(x) + (x.appels !== undefined ? " · " + x.appels + " appel" + (x.appels > 1 ? "s" : "") : "");
      z.appendChild(l);
    });
    if (!liste.length) z.appendChild(I.rien("Aucun coût"));
    return z;
  }
  function chiffre(nom, valeur, classe) { var c = I.carte(nom); c.appendChild(el("div", "gros2" + (classe ? " " + classe : ""), valeur)); return c; }
  function alerte(c) {
    var modifier = I.bouton("", "", function () { etat.saisie = !etat.saisie; dessiner(); }, "crayon"); modifier.title = "Modifier l'alerte";
    var k = I.carte("Alerte", [modifier], "alerte");
    k.firstChild.classList.add("haut");
    if (!etat.saisie) { k.appendChild(el("div", "gros2", c.alerte === null ? "Aucune" : rond(c.alerte))); return k; }
    var s = I.champ("number", "", "€ par mois"); s.min = "1"; s.max = "100000"; s.step = "1"; s.value = c.alerte !== null ? String(c.alerte) : ""; s.setAttribute("aria-label", "Alerte, en euros par mois");
    function enregistrer() {
      var v = s.value.trim() === "" ? null : Number(s.value);
      if (v !== null && !(v > 0 && v <= 100000)) return I.dire("Montant incorrect", "ko");
      I.demander("couts_alerte", { eur: v }).then(function (r) { if (!r.ok) return I.erreur(r); I.dire(r.alerte === null ? "Alerte désactivée" : "Alerte enregistrée", "bon"); etat.saisie = false; charger(); });
    }
    s.addEventListener("keydown", function (ev) { if (ev.key === "Enter") enregistrer(); });
    k.appendChild(el("div", "act", null, [s, I.bouton("Enregistrer", "or", enregistrer)]));
    return k;
  }
  function dessiner() {
    var c = etat.c, z = I.vider(dom.corps), m = c.mois ? new Date(+c.mois.slice(0, 4), +c.mois.slice(5) - 1, 1) : null;
    dom.titre.textContent = m ? I.MOIS[m.getMonth()] + " " + m.getFullYear() : "Coûts";
    var mois = chiffre(c.enCours ? "Ce mois" : "Total", eur(c.total), c.alerte !== null && c.total >= c.alerte ? "rge" : "");
    mois.classList.add("total"); mois.title = c.appels + " appel" + (c.appels > 1 ? "s" : "");
    z.appendChild(mois);
    z.appendChild(c.enCours ? chiffre("Prévision", eur(c.projection)) : chiffre("Mois précédent", eur(c.precedent)));
    z.appendChild(alerte(c)); if (etat.saisie) { var s = z.querySelector("input"); s.focus(); s.select(); }
    var a = I.carte("Par appareil", null, "appareils"); a.appendChild(barres(c.parPorte, function (x) { return APPAREILS[x.porte] || x.porte; })); z.appendChild(a);
    var o = I.carte("Par modèle", null, "modeles"), b = barres(c.parModele, function (x) { return x.modele; }, function (x) { return x.sansTarif ? "–" : eur(x.eur); }); o.appendChild(b);
    if (etat.tarifs.length) {
      b.appendChild(el("div", "sous", "Tarifs, € par million de jetons"));
      etat.tarifs.forEach(function (x) { var l = I.ligne({ nom: x.modele, sous: x.vous ? "Personnalisé" : null, droite: I.nombre(x.entree, 2) + " / " + I.nombre(x.sortie, 2), classe: "nu tarif" }); b.appendChild(l); });
    }
    z.appendChild(o);
    var h = I.carte("Historique", null, "historique"); h.appendChild(barres(c.douzeMois.slice().sort(function (x, y) { return x.mois < y.mois ? -1 : 1; }), function (x) { return I.MOIS[+x.mois.slice(5) - 1]; })); z.appendChild(h);
  }
  I.page({ charger: function () { if (!dom.pret) construire(); charger(); }, fermer: function () { if (etat.saisie) { etat.saisie = false; dessiner(); } } });
})();
