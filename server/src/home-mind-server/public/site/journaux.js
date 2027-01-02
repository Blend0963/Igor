/*
 * La page « Journaux » (chantier du 17 décembre 2026) : les catégories des journaux du cœur à gauche,
 * les 100 dernières lignes de la catégorie choisie à droite (les plus récentes en haut), et
 * « Télécharger » qui enregistre ces lignes en texte. Propriétaire d'Igor seulement.
 * Routes : /site/api/journaux (journal/routes.ts).
 */
(function () {
  "use strict";
  var C = window.Coeur, el = C.el, bouton = C.bouton;
  var c = C.cadre("journaux", "Journaux");
  var etat = { cats: [], cat: null, lignes: [] };
  var NIV = { info: "", warn: "amb", error: "err" };

  function deux(n) { return String(n).padStart(2, "0"); }
  function horodate(ms) { var d = new Date(ms); return C.jourCourt ? C.jourCourt(ms) + " " + deux(d.getHours()) + ":" + deux(d.getMinutes()) + ":" + deux(d.getSeconds()) : d.toLocaleString("fr-FR"); }

  function charger() {
    return C.api("GET", "/journaux").then(function (d) {
      etat.cats = d.categories || [];
      if (!etat.cat && etat.cats.length) etat.cat = etat.cats[0].nom;
      dessinerCote();
      if (etat.cat) return ouvrir(etat.cat);
    }, function (e) { C.echec(c, e); });
  }

  function ouvrir(nom) {
    etat.cat = nom;
    dessinerCote();
    return C.api("GET", "/journaux/" + encodeURIComponent(nom)).then(function (d) {
      etat.lignes = d.lignes || [];
      dessiner();
    }, function (e) { C.echec(c, e); });
  }

  function dessinerCote() {
    C.vider(c.tri); C.vider(c.pied);
    C.section(c.tri, "Catégories");
    etat.cats.forEach(function (k) {
      C.filtre(c.tri, k.nom, null, k.alertes ? k.n + " · " + k.alertes + " ⚠" : k.n, k.nom === etat.cat, function () { ouvrir(k.nom); });
    });
    el("div", "lg", c.pied, "Les 100 dernières lignes de chaque catégorie, depuis le dernier démarrage d'Igor.");
    el("div", "who", c.pied, "Vous · propriétaire");
  }

  function texte() {
    return etat.lignes.map(function (l) { return new Date(l.a).toISOString() + " " + (l.niveau === "error" ? "ERREUR" : l.niveau === "warn" ? "AVERT" : "INFO ") + " " + l.texte; }).join("\n") + "\n";
  }

  function telecharger() {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([texte()], { type: "text/plain;charset=utf-8" }));
    a.download = "igor-" + etat.cat + ".txt";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function dessiner() {
    C.vider(c.chips); C.vider(c.actions); C.vider(c.contenu);
    c.titre.textContent = etat.cat || "Journaux";
    C.chip(c.chips, etat.lignes.length + " ligne" + (etat.lignes.length > 1 ? "s" : ""), "", "text-box-outline");
    bouton("Actualiser", "", c.actions, "refresh", charger);
    bouton("Télécharger", "", c.actions, "download", telecharger).disabled = !etat.lignes.length;
    var liste = el("div", "journal", c.contenu);
    liste.style.fontFamily = "var(--mono, ui-monospace, monospace)";
    liste.style.fontSize = "13px";
    etat.lignes.slice().reverse().forEach(function (l) {
      var ligne = el("div", NIV[l.niveau] || "", liste);
      ligne.style.padding = "4px 0"; ligne.style.borderBottom = "1px solid var(--line, #333)"; ligne.style.whiteSpace = "pre-wrap"; ligne.style.wordBreak = "break-word";
      el("span", "lg", ligne, horodate(l.a) + "  ");
      el("span", "", ligne, l.texte);
    });
    if (!etat.lignes.length) el("div", "note", c.contenu, "Rien dans cette catégorie pour l'instant.");
  }

  charger();
})();
