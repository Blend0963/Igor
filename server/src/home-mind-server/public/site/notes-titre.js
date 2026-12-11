/*
 * Le champ « Titre » de la page Notes (conception « titre des notes » du 11 décembre 2026, § 1) : la
 * logique pure, essayée par site/notes-titre.test.ts. Exposé en `window.NotesTitre`.
 *
 * Le titre choisi vit dans le texte : c'est la première ligne non vide quand elle est un titre de niveau 1
 * « # … ». Rempli, le champ remplace ou ajoute cette ligne ; vidé, il la retire (le titre redevient
 * automatique : celui d'Igor si la note lui est ouverte, sinon sa première ligne).
 */
(function () {
  "use strict";
  var TETE = /^\s*#\s+(.*)$/;

  function propre(t) { return String(t == null ? "" : t).replace(/\s+/g, " ").trim(); }
  function premiere(lignes) { for (var i = 0; i < lignes.length; i++) if (lignes[i].trim() !== "") return i; return -1; }

  /** Le « # … » de tête, sinon "". */
  function titreDeTete(corps) {
    var lignes = String(corps || "").split("\n"), i = premiere(lignes);
    var m = i >= 0 ? TETE.exec(lignes[i]) : null;
    return m ? propre(m[1]) : "";
  }

  /** Le texte avec ce titre en tête : la ligne « # … » remplacée ou ajoutée ; titre vide : retirée. */
  function avecTitre(corps, titre) {
    var t = propre(titre), texte = String(corps || "");
    var lignes = texte.split("\n"), i = premiere(lignes);
    if (i >= 0 && TETE.test(lignes[i])) {
      if (t) { lignes[i] = "# " + t; return lignes.join("\n"); }
      lignes.splice(i, 1);
      if (i < lignes.length && lignes[i].trim() === "") lignes.splice(i, 1);
      return lignes.join("\n");
    }
    if (!t) return texte;
    return texte ? "# " + t + "\n\n" + texte : "# " + t + "\n";
  }

  /** Pour la modification : le titre (le champ) et le texte sans sa ligne de tête (la zone de texte). */
  function separer(corps) {
    var t = titreDeTete(corps);
    return { titre: t, texte: t ? avecTitre(corps, "") : String(corps || "") };
  }

  /** Le texte à enregistrer : le titre du champ en tête, s'il y en a un. */
  function assembler(titre, texte) {
    return propre(titre) ? avecTitre(texte, titre) : String(texte || "");
  }

  /** Le texte d'une nouvelle note : vide sans titre (aucune ligne « # Nouvelle note ») ; une liste garde « # Liste ». */
  function corpsNouvelle(sorte, titre) {
    var t = propre(titre);
    if (sorte === "liste") return "# " + (t || "Liste") + "\n";
    return t ? "# " + t + "\n\n" : "";
  }

  window.NotesTitre = { titreDeTete: titreDeTete, avecTitre: avecTitre, separer: separer, assembler: assembler, corpsNouvelle: corpsNouvelle };
})();
