// La page « Coûts » : ce qu'Igor a dépensé chez ses fournisseurs d'IA, par mois, par porte, par modèle ; les tarifs
// en lecture ; le seuil d'alerte, seul réglage modifiable d'ici.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, dom = {}, etat = { mois: null, c: null, tarifs: [] };
  var PORTES = { site: "Le site", telephone: "Le téléphone", mur: "Le mur", voix: "La voix", bureau: "Ce PC et les autres", autoradio: "La voiture", tablette: "La tablette", montre: "La montre", taches: "Les tâches d'Igor" };
  function eur(v) { return v === null || v === undefined ? "–" : I.nombre(v, 2) + " €"; }
  function construire() {
    var page = I.vider(document.getElementById("page"));
    dom.titre = el("h1", null, "Coûts"); dom.sous = el("p");
    page.appendChild(el("div", "tete", null, [el("div", null, null, [dom.titre, dom.sous]), el("div", "outils", null, [I.bouton("", "", function () { bouger(-1); }, "gauche"), I.bouton("", "", function () { bouger(1); }, "droite")])]));
    dom.corps = el("div", "deux");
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
  function barres(liste, nom) {
    var t = el("div", "table"), mx = Math.max.apply(null, liste.map(function (x) { return x.eur; }).concat([0.0001]));
    liste.forEach(function (x) { var j = el("div", "jauge", null, [el("div")]); j.firstChild.style.width = Math.round(100 * x.eur / mx) + "%"; t.appendChild(el("div", "rang", null, [el("b", null, nom(x)), j, el("span", "v", eur(x.eur))])); });
    if (!liste.length) t.appendChild(el("div", "rien", "Rien ce mois-ci."));
    return t;
  }
  function dessiner() {
    var c = etat.c, z = I.vider(dom.corps), m = c.mois ? new Date(+c.mois.slice(0, 4), +c.mois.slice(5) - 1, 1) : null;
    dom.titre.textContent = "Coûts" + (m ? " · " + I.MOIS[m.getMonth()] + " " + m.getFullYear() : "");
    dom.sous.textContent = c.appels + " appel" + (c.appels > 1 ? "s" : "") + " aux modèles" + (c.precedent !== null ? " · mois précédent : " + eur(c.precedent) : "");
    var g = el("div", "detail defile"), d = el("div", "agenda-cote");
    var depasse = c.alerte !== null && c.total >= c.alerte;
    g.appendChild(el("div", "carte", null, [el("div", "et", c.enCours ? "Depuis le début du mois" : "Total du mois"), el("div", "grand" + (depasse ? " bas" : ""), eur(c.total)),
      el("div", "mini", (c.enCours && c.projection !== null ? "Au même rythme : " + eur(c.projection) + " à la fin du mois. " : "") + (c.alerte !== null ? "Alerte à " + eur(c.alerte) + "." : "Aucun seuil d'alerte."))]));
    g.appendChild(el("div", "carte", null, [el("div", "et", "Par porte"), barres(c.parPorte, function (x) { return PORTES[x.porte] || x.porte; })]));
    g.appendChild(el("div", "carte", null, [el("div", "et", "Par modèle"), barres(c.parModele, function (x) { return x.modele + (x.local ? " (local, gratuit)" : x.sansTarif ? " (sans tarif)" : "") + " · " + x.appels; })]));
    var seuil = I.champ("number", "", "aucun"); seuil.min = "1"; seuil.max = "100000"; seuil.step = "1"; seuil.value = c.alerte !== null ? String(c.alerte) : "";
    function regler() {
      var v = seuil.value.trim() === "" ? null : Number(seuil.value);
      if (v !== null && !(v > 0 && v <= 100000)) return I.dire("Un montant entre 1 et 100 000 €, ou rien.", "ko");
      I.demander("couts_alerte", { eur: v }).then(function (r) { if (!r.ok) return I.erreur(r); I.dire(r.alerte === null ? "Plus de seuil d'alerte." : "Alerte à " + eur(r.alerte) + ".", "bon"); charger(); });
    }
    seuil.addEventListener("keydown", function (ev) { if (ev.key === "Enter") regler(); });
    d.appendChild(el("div", "form", null, [el("label", null, "Me prévenir au-delà de (€ par mois)", [seuil]), el("div", "pied", null, [I.bouton("Régler", "fort", regler, "ok")])]));
    d.appendChild(el("div", "et", "Douze mois"));
    d.appendChild(barres(c.douzeMois.slice().reverse(), function (x) { return I.MOIS[+x.mois.slice(5) - 1] + " " + x.mois.slice(0, 4); }));
    d.appendChild(el("div", "et", "Tarifs (lecture, € par million de jetons)"));
    var t = el("div", "defile creux table"); t.classList.add("porte");
    etat.tarifs.forEach(function (x) { t.appendChild(el("div", "rang", null, [el("b", null, x.modele + (x.vous ? " · réglé par vous" : "")), el("span", null, I.nombre(x.entree, 2) + " / " + I.nombre(x.sortie, 2))])); });
    d.appendChild(t);
    z.appendChild(g); z.appendChild(d);
  }
  I.page({ charger: function () { if (!dom.pret) construire(); charger(); } });
})();
