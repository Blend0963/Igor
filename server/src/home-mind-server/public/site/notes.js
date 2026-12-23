/*
 * La page « Notes » du site (conception « notes » du 10 décembre 2026, croquis 92 ; chantier « agenda et
 * notes », § 6) : la liste à gauche (recherche, épinglées, listes, communes, étiquettes, corbeille), la
 * note à droite (lecture avec cases à cocher, modification du Markdown, réglages, versions, « Me le
 * rappeler »). Routes : /site/api/notes (notes/routes.ts), /site/api/rappels (site/rappels-routes.ts).
 * Aucun HTML n'est fabriqué à partir d'une note : tout passe par textContent.
 */
(function () {
  "use strict";
  var C = window.Coeur, el = C.el, ico = C.ico, bouton = C.bouton, NT = window.NotesTitre;
  var IGOR = [["fermee", "Fermée à Igor", "lock-outline"], ["lecture", "Igor peut la lire", "eye-outline"], ["ajout", "Igor peut lire et ajouter", "pencil-outline"]];
  var IGOR_DE = {}; IGOR.forEach(function (x) { IGOR_DE[x[0]] = x; });
  var CASE = /^(\s*[-*+]) \[( |x|X)\] (.*)$/;
  var HEURE = 3600000, JOUR = 86400000;

  var c = C.cadre("notes", "Notes");
  var etat = { notes: [], moi: null, filtre: "toutes", q: "", ouverte: null, edition: false };

  /* ---- charger ---- */
  function charger() {
    // `depuis=0` : toutes, corbeille comprise (une seule lecture pour la liste et la corbeille).
    return C.api("GET", "/notes?depuis=0").then(function (d) {
      etat.notes = d.notes || [];
      if (etat.ouverte) etat.ouverte = trouver(etat.ouverte.id) || null;
      dessiner();
    }, function (e) { C.echec(c, e); });
  }
  function trouver(id) { for (var i = 0; i < etat.notes.length; i++) if (etat.notes[i].id === id) return etat.notes[i]; return null; }
  function remplacer(n) {
    var i = etat.notes.findIndex(function (x) { return x.id === n.id; });
    if (i >= 0) etat.notes[i] = n; else etat.notes.unshift(n);
    if (etat.ouverte && etat.ouverte.id === n.id) etat.ouverte = n;
  }
  function vivantes() { return etat.notes.filter(function (n) { return n.supprimee == null; }); }
  function aMoi(n) { return !etat.moi || n.proprietaire === etat.moi; }

  /* ---- ce qu'on montre d'une note ---- */
  function cases(n) { return n.corps.split("\n").filter(function (l) { return CASE.test(l); }); }
  function titre(n) { return n.titre || (n.sorte === "liste" ? "Liste sans titre" : "Note sans titre"); }
  function extrait(n) {
    if (n.sorte === "liste") {
      var k = cases(n), reste = k.filter(function (l) { return CASE.exec(l)[2] === " "; }).length;
      return k.length ? reste + " à prendre sur " + k.length : "liste vide";
    }
    var lignes = n.corps.split("\n").filter(function (l, i) { return l.trim() && !(i === 0 && /^#/.test(l)); });
    return lignes.map(function (l) { return l.replace(/^\s*([-*+] \[( |x|X)\] |[-*+] |\d+\. |#{1,6}\s+|>\s?)/, ""); }).join(" · ").replace(/\*\*|__|`/g, "").slice(0, 140);
  }
  function sansMarques(t) { return t.replace(/\*\*|__|`/g, ""); }

  /* ---- la colonne de gauche et la liste ---- */
  function dessiner() {
    C.vider(c.tri); C.vider(c.pied); C.vider(c.chips); C.vider(c.actions);
    if (!c.side.querySelector(".new")) {
      bouton("Nouvelle note", "go new", c.side, "plus", function () { nouvelle("note"); });
    }
    var vv = vivantes();
    var choisir = function (f) { return function () { etat.filtre = f; dessiner(); }; };
    C.filtre(c.tri, "Toutes", "note-text-outline", vv.length, etat.filtre === "toutes", choisir("toutes"));
    C.filtre(c.tri, "Épinglées", "pin-outline", vv.filter(function (n) { return n.epinglee; }).length, etat.filtre === "epinglees", choisir("epinglees"));
    C.filtre(c.tri, "Listes", "checkbox-marked-outline", vv.filter(function (n) { return n.sorte === "liste"; }).length, etat.filtre === "listes", choisir("listes"));
    C.filtre(c.tri, "Communes", "account-group-outline", vv.filter(function (n) { return n.commune; }).length, etat.filtre === "communes", choisir("communes"));
    var etiq = {};
    vv.forEach(function (n) { (n.etiquettes || []).forEach(function (t) { etiq[t] = (etiq[t] || 0) + 1; }); });
    var noms = Object.keys(etiq).sort(function (a, b) { return a.localeCompare(b, "fr"); });
    if (noms.length) {
      C.section(c.tri, "Étiquettes", "tag-outline");
      noms.forEach(function (t) { C.filtre(c.tri, t, "tag-outline", etiq[t], etat.filtre === "e:" + t, choisir("e:" + t)); });
    }
    C.section(c.tri, "");
    var corb = etat.notes.filter(function (n) { return n.supprimee != null; }).length;
    C.filtre(c.tri, "Corbeille · 30 jours", "delete-outline", corb, etat.filtre === "corbeille", choisir("corbeille"));
    var a = el("div", "", c.pied); ico("lock-outline", 13, a);
    a.appendChild(document.createTextNode(" Igor ne lit une note que si vous la lui ouvrez."));

    c.titre.textContent = etat.filtre === "corbeille" ? "Corbeille" : etat.filtre.indexOf("e:") === 0 ? etat.filtre.slice(2) : "Notes";
    var nl = vv.filter(function (n) { return n.sorte === "liste"; }).length;
    C.chip(c.chips, (vv.length - nl) + (vv.length - nl > 1 ? " notes" : " note"));
    C.chip(c.chips, nl + (nl > 1 ? " listes" : " liste"));
    var conflits = vv.filter(function (n) { return n.conflit; }).length;
    if (conflits) C.chip(c.chips, conflits + (conflits > 1 ? " copies de conflit" : " copie de conflit"), "amb", "alert-outline");
    bouton("Nouvelle liste", "", c.actions, "checkbox-marked-outline", function () { nouvelle("liste"); });

    liste();
    panneau();
  }

  function visibles() {
    var f = etat.filtre, q = C.plie(etat.q.trim());
    var l = f === "corbeille" ? etat.notes.filter(function (n) { return n.supprimee != null; }) : vivantes().filter(function (n) {
      if (f === "epinglees") return n.epinglee;
      if (f === "listes") return n.sorte === "liste";
      if (f === "communes") return n.commune;
      if (f.indexOf("e:") === 0) return (n.etiquettes || []).indexOf(f.slice(2)) >= 0;
      return true;
    });
    if (q) l = l.filter(function (n) { return C.plie(n.corps + " " + (n.etiquettes || []).join(" ")).indexOf(q) >= 0; });
    return l.sort(function (x, y) { return f === "corbeille" ? y.supprimee - x.supprimee : (y.epinglee - x.epinglee) || (y.modifiee - x.modifiee); });
  }

  function liste() {
    C.vider(c.contenu);
    var outil = el("div", "outil", c.contenu);
    var champ = el("label", "champ", outil); ico("magnify", 17, champ);
    var rq = el("input", "", champ); rq.type = "search"; rq.placeholder = "Chercher dans les notes"; rq.value = etat.q; rq.setAttribute("aria-label", "Chercher dans les notes");
    var compte = el("span", "compte", champ);
    var boite = el("div", "", c.contenu);
    var remplir = function () {
      C.vider(boite);
      var l = visibles();
      compte.textContent = etat.q ? l.length + (l.length > 1 ? " trouvées" : " trouvée") : "";
      if (!etat.notes.length) return vide(boite);
      if (!l.length) { el("div", "vide", boite, etat.filtre === "corbeille" ? "La corbeille est vide." : "Aucune note ici."); return; }
      l.forEach(function (n) { ligne(n, boite); });
    };
    rq.addEventListener("input", function () { etat.q = rq.value; remplir(); });
    remplir();
  }

  function vide(parent) {
    var v = el("div", "vide", parent);
    C.oeil(40, v);
    el("h3", "", v, "Aucune note");
    el("div", "", v, "Écrivez-en une ici, ou dites à Igor : « prends une note : rappeler Paul pour le devis ».");
    var b = el("div", "", v); b.style.marginTop = "18px";
    bouton("Nouvelle note", "go", b, "plus", function () { nouvelle("note"); });
  }

  function ligne(n, parent) {
    var l = el("div", "ligne" + (etat.ouverte && etat.ouverte.id === n.id ? " on" : ""), parent);
    l.tabIndex = 0;
    var i = el("div", "ico" + (n.conflit ? " amb" : ""), l);
    ico(n.sorte === "liste" ? "checkbox-marked-outline" : "note-text-outline", 18, i);
    var m = el("div", "m", l);
    var t = el("div", "t", m);
    if (n.epinglee) { var p = ico("pin-outline", 14, t); p.style.marginRight = "4px"; p.style.verticalAlign = "-2px"; }
    C.surligne(t, titre(n), etat.q.trim());
    var s = el("div", "s", m);
    el("span", "", s, extrait(n));
    var mt = el("div", "s", m);
    el("span", "", mt, n.supprimee != null ? "supprimée " + C.quand(n.supprimee) : C.quand(n.modifiee) + (n.par === "igor" ? " · par Igor" : n.par === "telephone" ? " · du téléphone" : ""));
    if (n.commune) el("span", "", mt, "· commune" + (aMoi(n) ? "" : " (" + n.proprietaire + ")"));
    if (n.igor !== "fermee") { el("span", "", mt, "·"); ico(IGOR_DE[n.igor][2], 12, mt); el("span", "", mt, n.igor === "ajout" ? "Igor lit et ajoute" : "Igor lit"); }
    if (n.local) el("span", "", mt, "· modèle local seulement");
    if (n.conflit) el("span", "amb", mt, "· copie de conflit");
    var et = el("div", "etq", l);
    (n.etiquettes || []).slice(0, 3).forEach(function (x) { C.chip(et, x, "", "tag-outline"); });
    var ouvrir = function () { etat.ouverte = n; etat.edition = false; history.replaceState(null, "", "#" + n.id); dessiner(); };
    l.addEventListener("click", ouvrir);
    l.addEventListener("keydown", function (e) { if (e.key === "Enter") ouvrir(); });
  }

  /* ---- la note ouverte ---- */
  function fermerNote() { etat.ouverte = null; etat.edition = false; history.replaceState(null, "", location.pathname); dessiner(); }

  function panneau() {
    var p = c.panneau, n = etat.ouverte;
    C.vider(p);
    p.hidden = !n;
    if (!n) return;
    p.classList.add("note-p");
    var ph = el("div", "ph", p);
    el("div", "etiq", ph, n.sorte === "liste" ? "Liste" : "Note");
    var outils = el("div", "", ph); outils.style.display = "flex";
    if (n.supprimee == null) {
      if (!etat.edition) { var bm = bouton("", "ib", outils, "pencil-outline", function () { etat.edition = true; panneau(); }); bm.setAttribute("aria-label", "Modifier"); bm.title = "Modifier"; }
      var bp = bouton("", "ib", outils, "pin-outline", function () { regler(n, { epinglee: !n.epinglee }, n.epinglee ? "Détachée." : "Épinglée."); });
      bp.setAttribute("aria-label", n.epinglee ? "Détacher" : "Épingler"); bp.title = n.epinglee ? "Détacher" : "Épingler"; if (n.epinglee) bp.style.color = "var(--red)";
      var bd = bouton("", "ib", outils, "dots-horizontal", function () { menuNote(bd, n); }); bd.setAttribute("aria-label", "Que faire de cette note");
    }
    var bf = bouton("", "ib", outils, "close", fermerNote); bf.setAttribute("aria-label", "Fermer la note");

    if (n.conflit) {
      var bd2 = el("div", "bandeau", p); ico("alert-outline", 18, bd2);
      var bt = el("div", "", bd2); el("div", "", bt, "Copie faite par un conflit");
      el("div", "s", bt, "Deux changements se sont croisés : rien n'est perdu. Gardez ce qui vous sert, puis supprimez la copie.");
    }
    if (n.supprimee != null) {
      el("h3", "", p, titre(n));
      el("p", "mute", p, "Dans la corbeille depuis " + C.quand(n.supprimee) + " ; elle disparaît au bout de 30 jours.");
      var bb = el("div", "btns", p);
      bouton("Restaurer", "go", bb, "restore", function () {
        C.api("POST", "/notes/" + encodeURIComponent(n.id) + "/restaurer").then(function (r) { remplacer(r.note); C.toast("Note restaurée."); etat.filtre = "toutes"; dessiner(); }, function (e) { C.toast(e.message); });
      });
      return;
    }
    if (etat.edition) return edition(p, n);
    lecture(p, n);
    reglages(p, n);
  }

  /** La note lue : titres, paragraphes, puces et cases à cocher (cochées au clic, sans passer en édition). */
  function lecture(p, n) {
    var corps = el("div", "md", p);
    var lignes = n.corps.split("\n"), code = false, pre = null;
    lignes.forEach(function (l, i) {
      if (/^\s*```/.test(l)) { code = !code; pre = code ? el("pre", "", corps) : null; return; }
      if (code) { pre.appendChild(document.createTextNode((pre.firstChild ? "\n" : "") + l)); return; }
      var m;
      if ((m = /^\s{0,3}(#{1,6})\s+(.*)$/.exec(l))) { el(m[1].length === 1 ? "h3" : "h4", "", corps, sansMarques(m[2])); return; }
      if ((m = CASE.exec(l))) {
        var lab = el("label", "case" + (m[2] !== " " ? " faite" : ""), corps);
        var cb = el("input", "", lab); cb.type = "checkbox"; cb.checked = m[2] !== " ";
        el("span", "", lab, sansMarques(m[3]));
        cb.addEventListener("change", function () { cocher(n, i, cb.checked, cb); });
        return;
      }
      if ((m = /^\s*([-*+]|\d+\.) (.*)$/.exec(l))) { var li = el("div", "puce", corps); el("span", "b", li, /\d/.test(m[1]) ? m[1] : "•"); el("span", "", li, sansMarques(m[2])); return; }
      if ((m = /^>\s?(.*)$/.exec(l))) { el("div", "quote", corps, sansMarques(m[1])); return; }
      if (!l.trim()) { el("div", "blanc", corps); return; }
      el("p", "", corps, sansMarques(l));
    });
    if (!n.corps.trim()) el("p", "mute", corps, "Note vide. Touchez le crayon pour écrire.");
    if (n.sorte === "liste") {
      var aj = el("form", "ajout", p);
      var inp = el("input", "", aj); inp.placeholder = "Ajouter : « deux litres de lait et du pain »"; inp.maxLength = 2000; inp.setAttribute("aria-label", "Ajouter à la liste");
      bouton("Ajouter", "", aj, "plus").type = "submit";
      aj.addEventListener("submit", function (e) {
        e.preventDefault();
        var phrase = inp.value.trim(); if (!phrase) return;
        C.api("POST", "/notes/" + encodeURIComponent(n.id) + "/dicter", { phrase: phrase }).then(function (r) {
          remplacer(r.note); inp.value = "";
          var na = (r.ajoutes || []).length, nd = (r.deja || []).length;
          C.toast(na ? na + (na > 1 ? " ajoutés" : " ajouté") + (nd ? ", " + nd + " déjà dans la liste" : "") + "." : "Déjà dans la liste.");
          dessiner();
        }, function (er) { C.toast(er.message); });
      });
      var faites = cases(n).filter(function (l) { return CASE.exec(l)[2] !== " "; }).length;
      if (faites) bouton("Vider le panier (" + faites + ")", "", el("div", "btns", p), "delete-sweep-outline", function () {
        C.api("POST", "/notes/" + encodeURIComponent(n.id) + "/ops", { ops: [{ op: "vide_panier" }] }).then(function (r) { remplacer(r.note); dessiner(); }, function (e) { C.toast(e.message); });
      });
    }
  }

  /** Coche ou décoche la case de la ligne `i` : la note entière renvoyée avec sa version (fusion par le cœur). */
  function cocher(n, i, coche, cb) {
    var lignes = n.corps.split("\n"), m = CASE.exec(lignes[i] || "");
    if (!m) return;
    lignes[i] = m[1] + " [" + (coche ? "x" : " ") + "] " + m[3];
    cb.disabled = true;
    envoyer(n, lignes.join("\n")).then(function () { dessiner(); }, function (e) { cb.checked = !coche; cb.disabled = false; C.toast(e.message); });
  }

  function envoyer(n, corps) {
    return C.api("PUT", "/notes/" + encodeURIComponent(n.id), { corps: corps, base: n.version }).then(function (r) {
      remplacer(r.note);
      if (r.copie) { remplacer(r.copie); C.toast("Changée ailleurs entre-temps : votre version est gardée en copie."); }
      else if (r.fusion === "fusionnee") C.toast("Fusionnée avec un changement fait ailleurs.");
      return r;
    });
  }

  function edition(p, n) {
    // Le titre choisi est le « # … » de tête : un champ à lui ; vidé, le titre redevient automatique.
    var parts = NT.separer(n.corps);
    el("label", "l", p, "Titre");
    var ti = el("input", "titre-champ", p); ti.value = parts.titre; ti.maxLength = 80; ti.setAttribute("aria-label", "Le titre de la note");
    ti.placeholder = "Vide : choisi par Igor si la note lui est ouverte, sinon sa première ligne";
    el("label", "l", p, "Le texte (Markdown : « ## Partie », « - [ ] case »)");
    var ta = el("textarea", "edit", p); ta.value = parts.texte; ta.rows = 18; ta.setAttribute("aria-label", "Le texte de la note");
    var err = el("div", "erreur", p);
    var bb = el("div", "btns", p);
    bouton("Annuler", "", bb, null, function () { etat.edition = false; panneau(); });
    var go = bouton("Enregistrer", "go", bb, "check", function () {
      go.disabled = true;
      envoyer(n, NT.assembler(ti.value, ta.value)).then(function () { etat.edition = false; C.toast("Enregistrée."); dessiner(); }, function (e) { go.disabled = false; err.textContent = e.message; });
    });
    var raccourci = function (e) { if (e.key === "s" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go.click(); } };
    ta.addEventListener("keydown", raccourci); ti.addEventListener("keydown", raccourci);
    setTimeout(function () { ta.focus(); }, 0);
  }

  /** Étiquettes, accès d'Igor, partage. Seul l'auteur change l'accès d'Igor et le partage. */
  function reglages(p, n) {
    el("div", "etiq", p, "Étiquettes");
    var et = el("div", "etq", p);
    (n.etiquettes || []).forEach(function (x) { C.chip(et, x, "", "tag-outline"); });
    var be = bouton((n.etiquettes || []).length ? "Changer" : "Ajouter", "lien", et, "pencil-outline", function () { etiquettes(n); });
    be.style.minHeight = "26px"; be.style.fontSize = "13px";
    if (!aMoi(n)) {
      el("p", "mute", p, "Liste commune de " + n.proprietaire + " : vous la lisez, la cochez et la complétez ; l'accès d'Igor se règle par son auteur.");
      return;
    }
    el("div", "etiq", p, "Igor et cette note");
    var seg = el("div", "seg", p);
    IGOR.forEach(function (x) {
      var b = bouton(x[1], x[0] === n.igor ? "on" : "", seg, x[2], function () { if (n.igor !== x[0]) regler(n, { igor: x[0] }, x[0] === "fermee" ? "Fermée à Igor." : "Ouverte à Igor."); });
      b.setAttribute("aria-pressed", x[0] === n.igor ? "true" : "false");
    });
    var ll = el("label", "coche", p), lc = el("input", "", ll); lc.type = "checkbox"; lc.checked = !!n.local;
    el("span", "", ll, "Seulement le modèle local d'Igor (rien de son texte ne part en ligne)");
    lc.addEventListener("change", function () { regler(n, { local: lc.checked }); });
    if (n.sorte === "liste") {
      var lm = el("label", "coche", p), cm = el("input", "", lm); cm.type = "checkbox"; cm.checked = !!n.commune;
      el("span", "", lm, "Liste commune : chacun de la maison la lit, la coche et la complète");
      cm.addEventListener("change", function () { regler(n, { commune: cm.checked }); });
    }
    el("div", "mute petit", p, "Version " + n.version + " · créée " + C.quand(n.cree));
  }

  function regler(n, corps, msg) {
    C.api("PATCH", "/notes/" + encodeURIComponent(n.id), corps).then(function (r) { remplacer(r.note); if (msg) C.toast(msg); dessiner(); }, function (e) { C.toast(e.message); dessiner(); });
  }

  function etiquettes(n) {
    C.dialogue(function (d, fermer) {
      el("h3", "", d, "Étiquettes");
      el("p", "", d, "Cinq au plus, séparées par des virgules.");
      var inp = el("input", "", d); inp.value = (n.etiquettes || []).join(", "); inp.setAttribute("aria-label", "Étiquettes");
      var pied = el("div", "dfoot", d);
      bouton("Annuler", "", pied, null, fermer);
      bouton("Enregistrer", "go", pied, null, function () {
        var l = inp.value.split(",").map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 5);
        fermer(); regler(n, { etiquettes: l });
      });
    });
  }

  function menuNote(ancre, n) {
    C.menu(ancre, [
      ["Me le rappeler…", "bell-outline", function () { rappeler(n); }, "", "dans 1 h · ce soir · demain"],
      ["Versions…", "undo-variant", function () { versions(n); }, "", "les 20 dernières"],
      aMoi(n) ? ["Supprimer", "delete-outline", function () { supprimer(n); }, "no", "corbeille, 30 jours"] : null,
    ]);
  }

  function supprimer(n) {
    C.api("DELETE", "/notes/" + encodeURIComponent(n.id)).then(function () {
      n.supprimee = Date.now(); etat.ouverte = null; history.replaceState(null, "", location.pathname);
      C.toast("Mise à la corbeille."); charger();
    }, function (e) { C.toast(e.message); });
  }

  function versions(n) {
    C.api("GET", "/notes/" + encodeURIComponent(n.id) + "/versions").then(function (r) {
      C.dialogue(function (d, fermer) {
        el("h3", "", d, "Versions de « " + titre(n) + " »");
        el("p", "", d, "Revenir à une version en fait une nouvelle : rien n'est perdu.");
        var PAR = { site: "site", telephone: "téléphone", igor: "Igor" };
        (r.versions || []).slice().reverse().forEach(function (v) {
          var l = el("div", "ligne", d); l.style.cursor = "default";
          var m = el("div", "m", l);
          el("div", "t", m, "Version " + v.version + (v.version === n.version ? " (actuelle)" : ""));
          el("div", "s", m, C.quand(v.modifiee) + " · " + (PAR[v.par] || v.par));
          if (v.version !== n.version) bouton("Revenir", "", l, "restore", function () {
            C.api("POST", "/notes/" + encodeURIComponent(n.id) + "/revenir", { version: v.version }).then(function (x) { remplacer(x.note); fermer(); C.toast("Revenue à la version " + v.version + "."); dessiner(); }, function (e) { C.toast(e.message); });
          });
        });
        var pied = el("div", "dfoot", d);
        bouton("Fermer", "go", pied, null, fermer);
      });
    }, function (e) { C.toast(e.message); });
  }

  function aDeux(x) { return String(x).padStart(2, "0"); }
  function dateLocale(d) { return d.getFullYear() + "-" + aDeux(d.getMonth() + 1) + "-" + aDeux(d.getDate()); }
  function a(jourDecale, h) { var d = new Date(); d.setDate(d.getDate() + jourDecale); d.setHours(h, 0, 0, 0); return d.getTime(); }

  /**
   * Le texte proposé pour le rappel : le titre, sauf pour une note privée ou fermée à Igor
   * (ce texte est relu ensuite par le modèle en ligne, dans la liste des rappels).
   */
  function texteRappel(n) { return n.local ? "Note privée" : n.igor === "fermee" ? "Votre note" : titre(n); }

  /** « Me le rappeler » : un rappel (K5) qui porte cette note ; la notification ouvrira la note. */
  function rappeler(n) {
    var soir = a(0, 19) > Date.now() + 10 * 60000 ? a(0, 19) : a(1, 19);
    var CHOIX = [["heure", "Dans 1 h", Date.now() + HEURE], ["soir", soir === a(0, 19) ? "Ce soir, 19 h" : "Demain soir, 19 h", soir], ["matin", "Demain matin, 8 h", a(1, 8)], ["date", "Une date…", null]];
    C.dialogue(function (d, fermer) {
      el("h3", "", d, "Me le rappeler");
      el("p", "", d, "Toucher la notification ouvrira la note." + (n.sorte === "liste" ? " Elle dira seulement le nombre d'articles, jamais lesquels." : ""));
      el("label", "l", d, "Le texte");
      var texte = el("input", "", d); texte.maxLength = 200; texte.value = texteRappel(n); texte.setAttribute("aria-label", "Le texte du rappel");
      el("label", "l", d, "Quand");
      var v = { choix: "heure" };
      var seg = el("div", "seg", d);
      var r = el("div", "rangee", d); r.hidden = true;
      var date = el("input", "", r); date.type = "date"; date.value = dateLocale(new Date(Date.now() + JOUR)); date.setAttribute("aria-label", "Le jour");
      var hre = el("input", "", r); hre.type = "time"; hre.value = "09:00"; hre.setAttribute("aria-label", "L'heure");
      CHOIX.forEach(function (k) {
        var b = bouton(k[1], k[0] === v.choix ? "on" : "", seg, null, function () {
          v.choix = k[0]; seg.querySelectorAll("button").forEach(function (x) { x.classList.remove("on"); }); b.classList.add("on"); r.hidden = k[0] !== "date";
        });
      });
      var err = el("div", "erreur", d);
      var pied = el("div", "dfoot", d);
      bouton("Annuler", "", pied, null, fermer);
      var go = bouton("Créer le rappel", "go", pied, "bell-outline", function () {
        var quand = v.choix === "date" ? new Date(date.value + "T" + (hre.value || "09:00") + ":00").getTime() : CHOIX.filter(function (k) { return k[0] === v.choix; })[0][2];
        if (!texte.value.trim()) { err.textContent = "Écrivez le texte du rappel."; return; }
        if (!(quand > Date.now())) { err.textContent = "Choisissez un moment à venir."; return; }
        go.disabled = true;
        C.api("POST", "/rappels", { texte: texte.value.trim(), quand: quand, note: n.id }).then(function () {
          fermer(); C.toast("Rappel créé : " + C.quand(quand) + ".");
        }, function (e) { go.disabled = false; err.textContent = e.message; });
      });
    });
  }

  /** Une nouvelle note ou liste : créée tout de suite, ouverte en modification. */
  /** Une nouvelle note ou liste : titre facultatif ; vide, aucune ligne « # Nouvelle note » n'est écrite. */
  function nouvelle(sorte) {
    C.dialogue(function (d, fermer) {
      el("h3", "", d, sorte === "liste" ? "Nouvelle liste" : "Nouvelle note");
      el("label", "l", d, "Titre (facultatif)");
      var inp = el("input", "", d); inp.maxLength = 80; inp.setAttribute("aria-label", "Titre");
      el("p", "aide", d, sorte === "liste" ? "Laissez vide : la liste s'appellera « Liste »." : "Laissez vide : Igor le choisira si la note lui est ouverte, sinon sa première ligne.");
      var pied = el("div", "dfoot", d);
      bouton("Annuler", "", pied, null, fermer);
      var go = bouton("Créer", "go", pied, null, function () {
        go.disabled = true;
        C.api("POST", "/notes", { corps: NT.corpsNouvelle(sorte, inp.value), sorte: sorte }).then(function (r) {
          fermer();
          remplacer(r.note); etat.ouverte = r.note; etat.edition = sorte !== "liste"; etat.filtre = "toutes";
          history.replaceState(null, "", "#" + r.note.id); dessiner();
        }, function (e) { go.disabled = false; C.toast(e.message); });
      });
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); go.click(); } });
      setTimeout(function () { inp.focus(); }, 0);
    });
  }

  // L'adresse « /site/notes#<id> » ouvre la note (le lien d'un rappel).
  C.api("GET", "/me").then(function (me) { etat.moi = me && me.user || null; }, function () { etat.moi = null; }).then(function () {
    return charger();
  }).then(function () {
    var id = decodeURIComponent((location.hash || "").slice(1));
    if (id && trouver(id)) { etat.ouverte = trouver(id); dessiner(); }
    // « #nouveau » ouvre une nouvelle note (« Écrire » du mur).
    else if (id === "nouveau") { history.replaceState(null, "", location.pathname); nouvelle("note"); }
  });
})();
