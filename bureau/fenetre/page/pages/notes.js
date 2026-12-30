// La page « Notes » : la liste (extraits), une note en grand (lue en texte riche, écrite en texte brut), créer,
// épingler, étiqueter, corbeille et « restaurer ». Cocher une case d'une liste = réécrire sa ligne.
// Une note de plus de 12 Kio se lit ici mais se modifie sur le site ou le téléphone.
(function () {
  "use strict";
  var I = window.Igor, el = I.el;
  var dom = {}, etat = { notes: [], ouverte: null, note: null, edition: false, q: "", corbeille: false, sale: false };

  function construire() {
    var page = I.vider(document.getElementById("page"));
    dom.corbeille = I.bouton("Corbeille", "", function () { montrerCorbeille(!etat.corbeille); }, "corbeille");
    dom.corbeille.setAttribute("aria-pressed", "false");
    I.tete("Notes", [dom.corbeille, I.bouton("Nouvelle liste", "", function () { creer("liste"); }, "ok"), I.bouton("Nouvelle note", "or", function () { creer("note"); }, "plus")]);
    dom.cherche = I.recherche(function (v) { etat.q = v.toLowerCase(); dessinerListe(); });
    dom.liste = el("div", "defile"); dom.detail = I.carte(null, null, "detail");
    var gauche = I.carte(null, null, "liste"); gauche.appendChild(dom.cherche); gauche.appendChild(dom.liste);
    page.appendChild(el("div", "grille g-liste", null, [gauche, dom.detail]));
    dom.pret = true;
  }
  function poserCorbeille(oui) { etat.corbeille = oui; dom.corbeille.classList.toggle("on", oui); dom.corbeille.setAttribute("aria-pressed", oui ? "true" : "false"); }
  function montrerCorbeille(oui) {
    if (etat.sale) return I.dire("Modification non enregistrée", "ko");
    poserCorbeille(oui); etat.ouverte = null; etat.note = null; etat.edition = false;
    var p = visibles()[0]; if (p) ouvrir(p.id); else { dessinerListe(); vide(); }
  }
  function lister() {
    return I.demander("notes").then(function (r) {
      if (!r.ok) return;
      etat.notes = r.notes || [];
      dessinerListe();
      if (!etat.ouverte) { var p = visibles()[0]; if (p) ouvrir(p.id); else vide(); }
    });
  }
  function visibles() {
    return etat.notes.filter(function (n) { return n.corbeille === etat.corbeille && (!etat.q || (n.titre + " " + n.extrait + " " + n.etiquettes.join(" ")).toLowerCase().indexOf(etat.q) >= 0); });
  }
  function dessinerListe() {
    var l = I.vider(dom.liste), v = visibles();
    if (!v.length) l.appendChild(I.rien(etat.q ? "Aucun résultat" : "Aucune note"));
    v.forEach(function (n) {
      var extrait = n.extrait.replace(/[-*] \[( |x|X)\] ?/g, "").replace(/[#*`]/g, "").replace(/ · /g, n.sorte === "liste" ? ", " : " · ").trim() || n.etiquettes.join(", ") || " ";
      l.appendChild(I.ligne({ nom: n.titre || "Sans titre", sous: extrait, droite: el("span", "d", null, [n.epinglee ? I.ic("epingle") : null, el("span", null, I.age(n.modifiee))]), classe: "sel", choisie: n.id === etat.ouverte, action: function () { ouvrir(n.id); } }));
    });
  }
  function vide() { I.vider(dom.detail).appendChild(el("div", "seul", null, [I.rien("Aucune note ouverte")])); }

  function ouvrir(id) {
    if (etat.sale && etat.note && id !== etat.note.id) { I.dire("Modification non enregistrée", "ko"); return Promise.resolve(); }
    etat.ouverte = id; etat.edition = false; etat.sale = false; dessinerListe();
    return I.demander("note", { id: id }).then(function (r) {
      if (etat.ouverte !== id) return;
      if (!r.ok) return I.echec(dom.detail, r, function () { ouvrir(id); });
      etat.note = r.note; dessinerNote();
    });
  }
  function recue(r, mot) {
    if (!r.ok) { I.erreur(r); return false; }
    if (r.note) etat.note = r.note;
    if (r.fusion === "fusionnee") I.dire("Note modifiée ailleurs : versions fusionnées", "bon");
    else if (r.fusion === "copie") I.dire("Note modifiée ailleurs : votre version est dans une copie", "ko");
    else if (mot) I.dire(mot, "bon");
    etat.edition = false; etat.sale = false; dessinerNote(); lister();
    return true;
  }

  function dessinerNote() {
    var n = etat.note, d = I.vider(dom.detail), outils = el("div", "act");
    if (n.corbeille) {
      outils.appendChild(I.bouton("Restaurer", "or", function () { I.demander("note_restaurer", { id: n.id }).then(function (r) { if (r.ok) poserCorbeille(false); recue(r, "Note restaurée"); }); }));
    } else {
      var ep = I.bouton("", n.epinglee ? "on" : "", function () { I.demander("note_regler", { id: n.id, epinglee: !n.epinglee }).then(function (r) { recue(r); }); }, "epingle");
      ep.title = n.epinglee ? "Désépingler" : "Épingler";
      outils.appendChild(ep);
      if (n.modifiable && !etat.edition) { var ecrire = I.bouton("", "", function () { etat.edition = true; dessinerNote(); }, "crayon"); ecrire.title = "Modifier"; outils.appendChild(ecrire); }
      var supprimer = I.deuxTemps(I.bouton("", "", null, "corbeille"), "Supprimer ?", function () {
        I.demander("note_jeter", { id: n.id }).then(function (r) { if (!r.ok) return I.erreur(r); I.dire("Note placée dans la corbeille", "bon"); etat.ouverte = null; etat.note = null; etat.sale = false; lister(); });
      });
      supprimer.title = "Supprimer"; outils.appendChild(supprimer);
    }
    var titre = el("b", null, n.titre || "Sans titre"), marque = n.conflit ? "Copie" : n.commune ? "Commune" : "";
    if (marque) titre.appendChild(el("i", null, marque));
    titre.title = "Modifiée " + I.ilYA(n.modifiee);
    d.appendChild(I.entete(titre, [outils]));
    if (!n.modifiable && !n.corbeille) d.appendChild(el("div", "etat longue", "Note trop longue : lecture seule"));
    if (etat.edition) {
      var t = I.champ("textarea", "note-corps");
      t.value = n.corps; dom.texte = t; t.setAttribute("aria-label", "Note");
      t.addEventListener("input", function () { etat.sale = true; });
      function enregistrer() {
        if (new Blob([t.value]).size > 12 * 1024) return I.dire("Note trop longue", "ko");
        I.demander("note_ecrire", { id: n.id, corps: t.value, base: n.version }).then(function (r) { recue(r, "Note enregistrée"); });
      }
      dom.enregistrer = enregistrer;
      t.addEventListener("keydown", function (ev) {
        if (ev.ctrlKey && ev.key === "Enter") { ev.preventDefault(); enregistrer(); }
        if (ev.key === "Tab") { ev.preventDefault(); t.setRangeText("  ", t.selectionStart, t.selectionEnd, "end"); etat.sale = true; }
      });
      d.appendChild(t);
      d.appendChild(el("div", "pied", null, [el("div", "act", null, [I.bouton("Annuler", "", function () { etat.edition = false; etat.sale = false; dessinerNote(); }), I.bouton("Enregistrer", "or", enregistrer)])]));
      t.focus();
    } else {
      // La première ligne est le titre, déjà en tête : elle est laissée vide, pour que les numéros de ligne restent justes.
      var lignes = n.corps.split("\n"), corps = el("div", "note-corps riche");
      if (lignes[0].replace(/^#+\s*/, "").trim() === (n.titre || "").trim()) lignes[0] = "";
      corps.appendChild(I.riche(lignes.join("\n"), n.modifiable ? { cocher: function (ligne, coche) {
        var l = n.corps.split("\n");
        if (ligne >= l.length) return;
        l[ligne] = l[ligne].replace(/\[( |x|X)\]/, coche ? "[x]" : "[ ]");
        I.demander("note_ecrire", { id: n.id, corps: l.join("\n"), base: n.version }).then(function (r) { recue(r); });
      } } : null));
      if (!lignes.join("").trim()) corps.appendChild(I.rien("Aucun texte"));
      d.appendChild(corps);
      if (!n.corbeille) d.appendChild(etiquettes(n));
    }
  }
  function etiquettes(n) {
    var z = el("div", "etiquettes");
    n.etiquettes.forEach(function (e) {
      var b = el("button", null, null, [el("span", null, e), I.ic("fermer")]);
      b.type = "button"; b.title = "Supprimer l'étiquette";
      b.addEventListener("click", function () { I.demander("note_regler", { id: n.id, etiquettes: n.etiquettes.filter(function (x) { return x !== e; }) }).then(function (r) { recue(r); }); });
      z.appendChild(b);
    });
    var c = I.champ("text", "", "Étiquette"); c.maxLength = 40; c.setAttribute("aria-label", "Ajouter une étiquette");
    c.addEventListener("keydown", function (ev) {
      var v = c.value.trim();
      if (ev.key === "Enter" && v && n.etiquettes.indexOf(v) < 0 && n.etiquettes.length < 20) I.demander("note_regler", { id: n.id, etiquettes: n.etiquettes.concat([v]) }).then(function (r) { recue(r); });
    });
    z.appendChild(c);
    return z;
  }
  var creer = I.unique(function (sorte) {
    if (etat.sale) return I.dire("Modification non enregistrée", "ko");
    return I.demander("note_creer", { corps: sorte === "liste" ? "# Nouvelle liste\n\n- [ ] " : "# Nouvelle note\n\n", sorte: sorte }).then(function (r) {
      if (!r.ok) return I.erreur(r);
      poserCorbeille(false); etat.ouverte = r.note.id; etat.note = r.note; etat.edition = r.note.modifiable; dessinerNote(); lister();
    });
  });

  // Ctrl + S enregistre la note en cours d'écriture, où que soit le curseur dans la fenêtre.
  document.addEventListener("keydown", function (ev) {
    if (ev.ctrlKey && !ev.altKey && (ev.key === "s" || ev.key === "S")) { ev.preventDefault(); if (etat.edition && dom.texte && dom.texte.isConnected) dom.enregistrer(); }
  });

  I.page({
    occupee: function () { return etat.sale; },
    charger: function () { if (!dom.pret) construire(); if (!etat.sale) lister(); },
    nouveau: function () { creer("note"); },
    chercher: function () { dom.cherche.champ.focus(); dom.cherche.champ.select(); },
    fermer: function () { if (etat.edition && !etat.sale) { etat.edition = false; dessinerNote(); } },
  });
})();
