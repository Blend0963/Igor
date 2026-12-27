// La page « Notes » : la liste (extraits), une note en grand (lue en texte riche, écrite en texte brut), créer,
// épingler, étiqueter, corbeille et « restaurer ». Cocher une case d'une liste = réécrire sa ligne.
// Une note de plus de 12 Kio se lit ici mais se modifie sur le site ou le téléphone.
(function () {
  "use strict";
  var I = window.Igor, el = I.el;
  var dom = {}, etat = { notes: [], ouverte: null, note: null, edition: false, q: "", corbeille: false, sale: false };

  function construire() {
    var page = I.vider(document.getElementById("page"));
    dom.cherche = I.champ("text", "", "Filtrer les notes");
    dom.cherche.addEventListener("input", function () { etat.q = dom.cherche.value.trim().toLowerCase(); dessinerListe(); });
    dom.liste = el("div", "defile"); dom.detail = el("div", "detail");
    dom.corbeille = I.bouton("Corbeille", "", function () { etat.corbeille = !etat.corbeille; dom.corbeille.classList.toggle("on", etat.corbeille); dessinerListe(); }, "corbeille");
    page.appendChild(el("div", "tete", null, [el("div", null, null, [el("h1", null, "Notes"), el("p", null, "Vos notes et vos listes, les mêmes que sur le téléphone.")]),
      el("div", "outils", null, [dom.corbeille, I.bouton("Liste", "", function () { creer("liste"); }, "ok"), I.bouton("Nouvelle note", "fort", function () { creer("note"); }, "plus")])]));
    page.appendChild(el("div", "deux", null, [el("div", "liste", null, [dom.cherche, dom.liste]), dom.detail]));
    dom.pret = true;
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
    if (!v.length) l.appendChild(el("div", "rien", etat.corbeille ? "La corbeille est vide." : etat.q ? "Aucune note ne contient cela." : "Aucune note pour le moment."));
    v.forEach(function (n) {
      var b = el("button", "lg" + (n.id === etat.ouverte ? " on" : ""), null, [
        el("div", "h", null, [n.epinglee ? I.ic("epingle") : null, n.sorte === "liste" ? el("span", "puce", "Liste") : null, el("b", null, n.titre || "(sans titre)"), el("em", null, I.ilYA(n.modifiee))]),
        el("i", null, n.extrait.replace(/[-*] \[( |x|X)\] ?/g, "").replace(/[#*`]/g, "").trim() || (n.etiquettes.length ? n.etiquettes.join(" · ") : "…")),
      ]);
      b.type = "button";
      b.addEventListener("click", function () { ouvrir(n.id); });
      l.appendChild(b);
    });
  }
  function vide() { I.vider(dom.detail).appendChild(el("div", "seul", null, [el("b", null, "Aucune note ouverte"), el("i", null, "Ctrl + N : une nouvelle note.")])); }

  function ouvrir(id) {
    if (etat.sale && etat.note && id !== etat.note.id) { I.dire("Gardez ou annulez d'abord ce que vous écrivez.", "ko"); return Promise.resolve(); }
    etat.ouverte = id; etat.edition = false; etat.sale = false; dessinerListe();
    return I.demander("note", { id: id }).then(function (r) {
      if (etat.ouverte !== id) return;
      if (!r.ok) { I.vider(dom.detail).appendChild(el("div", "seul", null, [el("b", null, "Cette note ne s'ouvre pas"), el("i", null, I.ERREURS[r.erreur] || I.ERREURS.erreur)])); return; }
      etat.note = r.note; dessinerNote();
    });
  }
  function recue(r, mot) {
    if (!r.ok) { I.erreur(r); return false; }
    if (r.note) etat.note = r.note;
    if (r.fusion === "fusionnee") I.dire("Gardé. La note avait changé ailleurs : les deux versions sont fusionnées.", "bon");
    else if (r.fusion === "copie") I.dire("La note avait changé ailleurs : votre version est gardée dans une copie.", "ko");
    else if (mot) I.dire(mot, "bon");
    etat.edition = false; etat.sale = false; dessinerNote(); lister();
    return true;
  }

  function dessinerNote() {
    var n = etat.note, d = I.vider(dom.detail), outils = el("div", "outils");
    if (n.corbeille) {
      outils.appendChild(I.bouton("Restaurer", "fort", function () { I.demander("note_restaurer", { id: n.id }).then(function (r) { if (recue(r, "Note restaurée.")) { etat.corbeille = false; dom.corbeille.classList.remove("on"); } }); }, "ok"));
    } else {
      var ep = I.bouton("", n.epinglee ? "on" : "", function () { I.demander("note_regler", { id: n.id, epinglee: !n.epinglee }).then(function (r) { recue(r); }); }, "epingle");
      ep.title = n.epinglee ? "Ne plus épingler" : "Épingler";
      outils.appendChild(ep);
      if (n.modifiable && !etat.edition) outils.appendChild(I.bouton("Écrire", "", function () { etat.edition = true; dessinerNote(); }, "crayon"));
      outils.appendChild(I.deuxTemps(I.bouton("Jeter", "danger", null, "corbeille"), "Jeter ?", function () {
        I.demander("note_jeter", { id: n.id }).then(function (r) { if (!r.ok) return I.erreur(r); I.dire("Dans la corbeille. Elle peut être restaurée.", "bon"); etat.ouverte = null; etat.note = null; etat.sale = false; lister(); });
      }));
    }
    d.appendChild(el("div", "tete", null, [el("div", null, null, [el("h1", null, n.titre || "(sans titre)"),
      el("p", null, (n.corbeille ? "Dans la corbeille · " : "") + "modifiée " + I.ilYA(n.modifiee) + (n.commune ? " · commune" : "") + (n.conflit ? " · copie née d'un conflit" : ""))]), outils]));
    if (!n.modifiable && !n.corbeille) d.appendChild(el("div", "note-fixe creux", null, [I.ic("notes"), el("span", null, "Cette note est trop longue pour être modifiée d'ici : elle se modifie sur le site ou le téléphone.")]));
    if (etat.edition) {
      var t = I.champ("textarea", "note-corps");
      t.value = n.corps; dom.texte = t;
      t.addEventListener("input", function () { etat.sale = true; });
      function garder() {
        if (new Blob([t.value]).size > 12 * 1024) return I.dire("Trop long pour être envoyé d'ici (12 Kio au plus).", "ko");
        I.demander("note_ecrire", { id: n.id, corps: t.value, base: n.version }).then(function (r) { recue(r, "Gardé."); });
      }
      dom.garder = garder;
      t.addEventListener("keydown", function (ev) {
        if (ev.ctrlKey && ev.key === "Enter") { ev.preventDefault(); garder(); }
        if (ev.key === "Tab") { ev.preventDefault(); t.setRangeText("  ", t.selectionStart, t.selectionEnd, "end"); etat.sale = true; }
      });
      d.appendChild(t);
      d.appendChild(el("div", "pied", null, [I.bouton("Garder", "fort", garder, "ok"), I.bouton("Annuler", "plat", function () { etat.edition = false; etat.sale = false; dessinerNote(); }),
        el("span", "mini", "Ctrl + S garde · « - [ ] » fait une case · « # » un titre")]));
      setTimeout(function () { t.focus(); }, 0);
    } else {
      var corps = el("div", "note-corps creux riche");
      corps.appendChild(I.riche(n.corps, n.modifiable ? { cocher: function (ligne, coche) {
        var lignes = n.corps.split("\n");
        if (ligne >= lignes.length) return;
        lignes[ligne] = lignes[ligne].replace(/\[( |x|X)\]/, coche ? "[x]" : "[ ]");
        I.demander("note_ecrire", { id: n.id, corps: lignes.join("\n"), base: n.version }).then(function (r) { recue(r); });
      } } : null));
      if (!n.corps.trim()) corps.appendChild(el("div", "rien", "Cette note est vide."));
      d.appendChild(corps);
      if (!n.corbeille) d.appendChild(etiquettes(n));
    }
  }
  function etiquettes(n) {
    var z = el("div", "etiquettes");
    n.etiquettes.forEach(function (e) {
      var b = I.bouton(e + "  ×", "plat", function () { I.demander("note_regler", { id: n.id, etiquettes: n.etiquettes.filter(function (x) { return x !== e; }) }).then(function (r) { recue(r); }); });
      b.classList.add("puce"); b.title = "Retirer cette étiquette";
      z.appendChild(b);
    });
    var c = I.champ("text", "", "Ajouter une étiquette"); c.maxLength = 40;
    c.addEventListener("keydown", function (ev) {
      var v = c.value.trim();
      if (ev.key === "Enter" && v && n.etiquettes.indexOf(v) < 0 && n.etiquettes.length < 20) I.demander("note_regler", { id: n.id, etiquettes: n.etiquettes.concat([v]) }).then(function (r) { recue(r); });
    });
    z.appendChild(c);
    return z;
  }
  function creer(sorte) {
    if (etat.sale) return I.dire("Gardez ou annulez d'abord ce que vous écrivez.", "ko");
    I.demander("note_creer", { corps: sorte === "liste" ? "# Nouvelle liste\n\n- [ ] " : "# Nouvelle note\n\n", sorte: sorte }).then(function (r) {
      if (!r.ok) return I.erreur(r);
      etat.corbeille = false; dom.corbeille.classList.remove("on"); etat.ouverte = r.note.id; etat.note = r.note; etat.edition = r.note.modifiable; dessinerNote(); lister();
    });
  }

  // Ctrl + S garde la note en cours d'écriture, où que soit le curseur dans la fenêtre.
  document.addEventListener("keydown", function (ev) {
    if (ev.ctrlKey && !ev.altKey && (ev.key === "s" || ev.key === "S")) { ev.preventDefault(); if (etat.edition && dom.texte && dom.texte.isConnected) dom.garder(); }
  });

  I.page({
    charger: function () { if (!dom.pret) construire(); if (!etat.sale) lister(); },
    nouveau: function () { creer("note"); },
    chercher: function () { dom.cherche.focus(); dom.cherche.select(); },
    fermer: function () { if (etat.edition && !etat.sale) { etat.edition = false; dessinerNote(); } },
  });
})();
