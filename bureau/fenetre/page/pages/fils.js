// La page « Fils » : la liste, un fil en grand (texte riche, étapes des outils en une ligne), écrire, arrêter,
// renommer, épingler, supprimer (la question est posée par le service d'Igor, dans sa propre fenêtre, jamais ici), un fil d'Igor Code.
// Igor Code travaille sur la machine de code : d'ici ne partent que du texte ; rien de ce qu'un fil contient ne s'exécute.
(function () {
  "use strict";
  var I = window.Igor, el = I.el;
  var fils = [], ouvert = null, fil = null, q = "", brouillons = {}, enEnvoi = {}, dom = {};

  function construire() {
    var page = I.vider(document.getElementById("page"));
    dom.cherche = I.champ("text", "", "Chercher dans les fils");
    dom.cherche.addEventListener("input", function () { clearTimeout(dom.t); dom.t = setTimeout(function () { q = dom.cherche.value.trim(); lister(); }, 300); });
    dom.liste = el("div", "defile");
    dom.detail = el("div", "detail");
    page.appendChild(el("div", "tete", null, [
      el("div", null, null, [el("h1", null, "Fils de discussion"), el("p", null, "Les mêmes fils que sur le téléphone et le site.")]),
      el("div", "outils", null, [I.bouton("Nouveau fil", "fort", function () { nouveau(false); }, "plus"), I.bouton("Igor Code", "", function () { nouveau(true); }, "code")]),
    ]));
    page.appendChild(el("div", "deux", null, [el("div", "liste", null, [dom.cherche, dom.liste]), dom.detail]));
    dom.pret = true;
  }

  function lister() {
    return I.demander("fils", q ? { q: q } : {}).then(function (r) {
      if (!r.ok) return;
      fils = Array.isArray(r.fils) ? r.fils : [];
      dessinerListe();
      if (!ouvert && fils.length && !q) ouvrir(fils[0].id);
      else if (!fils.length && !ouvert) vide();
    });
  }
  function dessinerListe() {
    I.vider(dom.liste);
    if (!fils.length) dom.liste.appendChild(el("div", "rien", q ? "Aucun fil ne contient cela." : "Aucun fil pour le moment."));
    fils.forEach(function (f) {
      var b = el("button", "lg" + (f.id === ouvert ? " on" : ""), null, [
        el("div", "h", null, [f.epingle ? I.ic("epingle") : null, f.code ? el("span", "puce am", "Code") : null, el("b", null, f.titre), f.enCours ? el("span", "pt am") : null, el("em", null, I.ilYA(f.maj))]),
        el("i", null, f.extrait || "…"),
      ]);
      b.type = "button";
      b.addEventListener("click", function () { ouvrir(f.id); });
      dom.liste.appendChild(b);
    });
  }
  function vide() {
    I.vider(dom.detail).appendChild(el("div", "seul", null, [el("b", null, "Aucun fil ouvert"), el("i", null, "Ctrl + N : un nouveau fil. Entrée envoie, Maj + Entrée passe à la ligne.")]));
  }

  function garderBrouillon() { if (ouvert && dom.texte) brouillons[ouvert] = dom.texte.value; }
  function ouvrir(id, avant) {
    if (!avant) { garderBrouillon(); ouvert = id; dessinerListe(); }
    return I.demander("fil", avant ? { id: id, avant: avant } : { id: id }).then(function (r) {
      if (ouvert !== id) return;
      if (!r.ok) { if (!avant) { I.vider(dom.detail).appendChild(el("div", "seul", null, [el("b", null, "Ce fil ne s'ouvre pas"), el("i", null, I.ERREURS[r.erreur] || I.ERREURS.erreur)])); } return; }
      if (avant && fil && fil.id === id) { fil.messages = r.fil.messages.concat(fil.messages); fil.avant = r.fil.avant; fil.saute = avant; }
      else { fil = r.fil; fil.saute = 0; }
      dessinerFil(!!avant);
    });
  }

  function bulle(m) {
    var b = el("div", "msg " + (m.moi ? "moi" : "igor"));
    if (m.moi) b.appendChild(document.createTextNode(m.texte));
    else {
      if (m.etapes && m.etapes.length) b.appendChild(el("div", "etapes", null, m.etapes.map(etape)));
      b.appendChild(el("div", "riche", null, [I.riche(m.texte)]));
    }
    if (m.a) b.appendChild(el("time", null, I.quand(m.a)));
    return b;
  }
  function etape(e) { return el("div", "etape", null, [el("b", null, e.outil || "outil"), el("span", null, e.resume || "")]); }

  function dessinerFil(garderHaut) {
    var d = I.vider(dom.detail), resume = fils.filter(function (f) { return f.id === fil.id; })[0] || {};
    var titre = el("h1", null, fil.titre), epingle = I.bouton("", resume.epingle ? "on" : "", function () {
      I.demander("fil_regler", { id: fil.id, epingle: !resume.epingle }).then(function (r) { if (r.ok) lister().then(function () { dessinerFil(); }); else I.erreur(r); });
    }, "epingle");
    epingle.title = resume.epingle ? "Ne plus épingler" : "Épingler";
    var renommer = I.bouton("", "", function () {
      var c = I.champ("text", "", "Titre du fil"); c.value = fil.titre; c.maxLength = 120;
      titre.replaceWith(c); c.focus(); c.select();
      var fait = false;
      function finir(garder) {
        if (fait) return;           // retirer le champ le fait « perdre la main » : une seule fois
        fait = true;
        var t = c.value.trim();
        if (garder && t && t !== fil.titre) I.demander("fil_regler", { id: fil.id, titre: t }).then(function (r) { if (r.ok) { fil.titre = t; lister(); } else I.erreur(r); dessinerFil(); });
        else dessinerFil();
      }
      c.addEventListener("keydown", function (ev) { if (ev.key === "Enter") finir(true); if (ev.key === "Escape") { ev.stopPropagation(); finir(false); } });
      c.addEventListener("blur", function () { finir(true); });
    }, "crayon");
    renommer.title = "Renommer (F2)";
    dom.renommer = renommer;
    var supprimer = I.bouton("", "danger", function () {
      // La confirmation est une fenêtre du SERVICE d'Igor, hors de cette page et de sa cloison : ici, on ne fait que demander.
      I.dire("Confirmez dans la fenêtre qui s'ouvre.");
      var id = fil.id;
      I.demander("fil_supprimer", { id: id }).then(function (r) {
        if (!r.ok) return I.erreur(r);
        I.dire("Fil supprimé.", "bon"); delete brouillons[id];
        if (ouvert === id) { ouvert = null; fil = null; vide(); }
        lister();
      });
    }, "corbeille");
    supprimer.title = "Supprimer ce fil";
    d.appendChild(el("div", "tete", null, [el("div", null, null, [titre, el("p", null, fil.code ? "Fil d'Igor Code" : "Fil de discussion")]), el("div", "outils", null, [epingle, renommer, supprimer])]));
    if (fil.code) d.appendChild(el("div", "note-fixe creux", null, [I.ic("serveur"), el("span", null, "Igor Code s'exécute sur la machine de code, jamais sur ce portable. D'ici ne partent que vos messages.")]));
    dom.fil = el("div", "fil");
    if (fil.avant > 0 && fil.saute < 150) dom.fil.appendChild(I.bouton("Messages plus anciens", "plat", function () { ouvrir(fil.id, fil.saute + 50); }));
    else if (fil.coupe && fil.avant === 0) dom.fil.appendChild(el("div", "mini", "Les messages plus anciens se lisent sur le site ou le téléphone."));
    fil.messages.forEach(function (m) { dom.fil.appendChild(bulle(m)); });
    dom.cours = null;
    if (fil.enCours && !enEnvoi[fil.id]) { dom.cours = bulle({ moi: false, texte: fil.partiel || "…", etapes: [] }); dom.fil.appendChild(dom.cours); }
    d.appendChild(dom.fil);
    dom.etat = el("div", "etat", fil.enCours && !enEnvoi[fil.id] ? "Igor répond dans ce fil (depuis un autre appareil)…" : "");
    d.appendChild(dom.etat);
    dom.texte = I.champ("textarea", "", fil.code ? "Demander à Igor Code…" : "Écrire à Igor…");
    dom.texte.maxLength = 2000; dom.texte.value = brouillons[fil.id] || "";
    dom.texte.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); envoyer(); } });
    dom.envoyer = I.bouton("Envoyer", "fort", envoyer, "envoyer");
    dom.arreter = I.bouton("Arrêter", "danger", function () { I.demander("fil_arreter", { id: fil.id }).then(function (r) { if (!r.ok) I.erreur(r); }); }, "stop");
    d.appendChild(el("div", "ecrit", null, [dom.texte, dom.arreter, dom.envoyer]));
    occupe(!!enEnvoi[fil.id] || fil.enCours);
    if (!garderHaut) { dom.fil.scrollTop = dom.fil.scrollHeight; dom.texte.focus(); }
  }
  function occupe(oui) { dom.envoyer.hidden = oui; dom.arreter.hidden = !oui; }

  function envoyer() {
    var texte = dom.texte.value.trim(), id = fil && fil.id;
    if (!texte || !id || enEnvoi[id]) return;
    enEnvoi[id] = true; dom.texte.value = ""; delete brouillons[id];
    fil.messages.push({ moi: true, texte: texte, a: Date.now(), etapes: [] });
    dom.fil.appendChild(bulle(fil.messages[fil.messages.length - 1]));
    var reponse = { moi: false, texte: "", etapes: [] }, b = bulle({ moi: false, texte: "…", etapes: [] }), boite = dom.fil;
    boite.appendChild(b); occupe(true); dom.etat.textContent = "Igor réfléchit…";
    boite.scrollTop = boite.scrollHeight;
    function redessiner() {
      if (ouvert !== id || !b.isConnected) return;
      var bas = boite.scrollHeight - boite.scrollTop - boite.clientHeight < 60, n = bulle({ moi: false, texte: reponse.texte || "…", etapes: reponse.etapes });
      b.replaceWith(n); b = n;
      if (bas) boite.scrollTop = boite.scrollHeight;
    }
    I.demander("fil_message", { id: id, texte: texte }, function (e) {
      if (typeof e.texte === "string") reponse.texte += e.texte;
      else if (e.etape && typeof e.etape === "object") reponse.etapes.push({ outil: String(e.etape.outil || ""), resume: String(e.etape.resume || "") });
      else if (typeof e.etat === "string" && ouvert === id) dom.etat.textContent = e.etat;
      else if (typeof e.titre === "string" && ouvert === id) { fil.titre = e.titre; }
      if (reponse.texte.length < 40000) redessiner();
    }).then(function (r) {
      delete enEnvoi[id];
      if (r.ok) { reponse.texte = typeof r.reponse === "string" && r.reponse ? r.reponse : reponse.texte; reponse.a = Date.now(); if (r.interrompu) reponse.texte += "\n\n*(interrompu)*"; }
      else {
        // Rien n'est renvoyé tout seul : le message revient dans la zone d'écriture.
        reponse.texte = reponse.texte || ("*" + (r.erreur === "igor_a_refuse" && typeof r.message === "string" && r.message ? r.message : (I.ERREURS[r.erreur] || I.ERREURS.erreur)) + "*");
        if (ouvert === id && !dom.texte.value) dom.texte.value = texte; else if (ouvert !== id) brouillons[id] = texte;
      }
      if (ouvert === id) { fil.messages.push(reponse); redessiner(); occupe(false); dom.etat.textContent = ""; }
      lister();
    });
  }

  function nouveau(code) {
    I.demander("fil_nouveau", code ? { mode: "code" } : {}).then(function (r) {
      if (!r.ok) return I.erreur(r);
      q = ""; dom.cherche.value = "";
      ouvrir(r.id).then(lister);
    });
  }

  I.page({
    charger: function () {
      if (!dom.pret) construire();
      lister().then(function () { if (ouvert && fil && !enEnvoi[ouvert] && fil.enCours) ouvrir(ouvert); });
    },
    nouveau: function () { nouveau(false); },
    chercher: function () { dom.cherche.focus(); dom.cherche.select(); },
    fermer: function () { if (document.activeElement === dom.cherche) { dom.cherche.value = ""; q = ""; lister(); } },
    montrer: function (page, id) { if (page === "fils" && /^[0-9a-f-]{36}$/.test(id || "")) { if (!dom.pret) construire(); ouvrir(id); } },
  });
  document.addEventListener("keydown", function (ev) { if (ev.key === "F2" && dom.renommer && dom.renommer.isConnected) dom.renommer.click(); });
  // Un fil en cours ailleurs : on le relit doucement tant qu'il avance.
  setInterval(function () { if (ouvert && fil && fil.enCours && !enEnvoi[ouvert] && !document.hidden) ouvrir(ouvert); }, 4000);
})();
