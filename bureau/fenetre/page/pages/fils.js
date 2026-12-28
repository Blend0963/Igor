// La page « Conversations » : la liste (Igor, Igor Code), une conversation en grand (texte riche, étapes des outils en
// une ligne), écrire, arrêter, renommer, épingler, supprimer (la question est posée par le service d'Igor, dans sa
// propre fenêtre, jamais ici). Igor Code travaille sur son serveur : d'ici ne part que du texte ; rien ne s'exécute.
(function () {
  "use strict";
  var I = window.Igor, el = I.el;
  var fils = [], ouvert = null, fil = null, q = "", code = false, brouillons = {}, enEnvoi = {}, dom = {};

  function construire() {
    var page = I.vider(document.getElementById("page"));
    dom.onglets = el("div");
    I.tete("Conversations", [dom.onglets, I.bouton("Nouvelle", "or", nouvelle, "plus")]);
    dom.cherche = I.recherche(function (v) { clearTimeout(dom.t); dom.t = setTimeout(function () { q = v; lister(); }, 300); });
    dom.liste = el("div", "defile");
    var gauche = I.carte(null, null, "liste");
    gauche.appendChild(dom.cherche); gauche.appendChild(dom.liste);
    dom.detail = I.carte(null, null, "detail");
    page.appendChild(el("div", "grille g-liste", null, [gauche, dom.detail]));
    onglets();
    dom.pret = true;
  }
  function onglets() {
    var s = I.segments([[false, "Igor"], [true, "Igor Code"]], code, function (v) {
      if (v === code) return;
      code = v; garderBrouillon(); ouvert = null; fil = null; dessinerListe(); ouvrirPremiere();
    });
    s.setAttribute("aria-label", "Afficher");
    dom.onglets.replaceWith(s); dom.onglets = s;
  }
  function visibles() { return fils.filter(function (f) { return !!f.code === code; }); }
  function ouvrirPremiere() { var v = visibles(); if (v.length && !q) ouvrir(v[0].id); else vide(); }

  function lister() {
    return I.demander("fils", q ? { q: q } : {}).then(function (r) {
      if (!r.ok) return;
      fils = Array.isArray(r.fils) ? r.fils : [];
      dessinerListe();
      if (!ouvert) ouvrirPremiere();
    });
  }
  function dessinerListe() {
    var l = I.vider(dom.liste), v = visibles();
    if (!v.length) l.appendChild(I.rien(q ? "Aucun résultat" : "Aucune conversation"));
    v.forEach(function (f) {
      var d = el("span", "d", null, [f.epingle ? I.ic("epingle") : null, el("span", null, f.enCours ? "En cours" : I.age(f.maj))]);
      l.appendChild(I.ligne({ nom: f.titre, sous: f.extrait || " ", droite: d, classe: "sel", choisie: f.id === ouvert, action: function () { ouvrir(f.id); } }));
    });
  }
  function vide() { dom.renommer = null; I.vider(dom.detail).appendChild(el("div", "seul", null, [I.rien("Aucune conversation ouverte")])); }

  function garderBrouillon() { if (ouvert && dom.texte) brouillons[ouvert] = dom.texte.value; }
  function ouvrir(id, avant) {
    if (!avant) { garderBrouillon(); ouvert = id; dessinerListe(); }
    return I.demander("fil", avant ? { id: id, avant: avant } : { id: id }).then(function (r) {
      if (ouvert !== id) return;
      if (!r.ok) { if (!avant) I.echec(dom.detail, r, function () { ouvrir(id); }); return; }
      if (avant && fil && fil.id === id) { fil.messages = r.fil.messages.concat(fil.messages); fil.avant = r.fil.avant; fil.saute = avant; }
      else { fil = r.fil; fil.saute = 0; }
      if (!!fil.code !== code) { code = !!fil.code; onglets(); dessinerListe(); }      // ouverte d'ailleurs (« montrer ») : son onglet suit
      dessinerFil(!!avant);
    });
  }

  // Ce qu'on peut presser dans une réponse : renvoyer une phrase, ou lancer une action que le SITE a préparée (il la
  // revérifie ; une action sensible se confirme sur le téléphone, jamais d'ici).
  var gestes = {
    libre: function () { if (fil && (enEnvoi[fil.id] || fil.enCours)) { I.dire("Réponse en cours"); return false; } return !!fil; },
    envoyer: function (texte) { envoyer(texte); },
    agir: function (jeton, b) {
      if (b.disabled) return;
      b.disabled = true;
      I.demander("piece_agir", { jeton: jeton }).then(function (r) { b.disabled = false; if (r.ok) I.dire(r.message || "Fait", "bon"); else I.erreur(r); });
    },
  };
  function bulle(m) {
    var b = el("div", "msg " + (m.moi ? "moi" : "igor"));
    if (m.moi) b.appendChild(document.createTextNode(m.texte));
    else {
      if (m.etapes && m.etapes.length) b.appendChild(el("div", "etapes", null, m.etapes.map(etape)));
      b.appendChild(el("div", "riche", null, [I.riche(m.texte, { gestes: gestes, enCours: m.enCours })]));
      if (m.composition) b.appendChild(I.blocs.composition(m.composition, gestes));
    }
    if (m.a) b.title = I.quand(m.a);
    return b;
  }
  function etape(e) { return el("div", "etape", null, [el("b", null, e.outil || "outil"), el("span", null, e.resume || "")]); }

  function dessinerFil(garderHaut) {
    var d = I.vider(dom.detail), resume = fils.filter(function (f) { return f.id === fil.id; })[0] || {};
    var titre = el("b", null, fil.titre), epingle = I.bouton("", resume.epingle ? "on" : "", function () {
      I.demander("fil_regler", { id: fil.id, epingle: !resume.epingle }).then(function (r) { if (r.ok) lister().then(function () { dessinerFil(); }); else I.erreur(r); });
    }, "epingle");
    epingle.title = resume.epingle ? "Désépingler" : "Épingler";
    var renommer = I.bouton("", "", function () {
      var c = I.champ("text", "", "Titre"); c.value = fil.titre; c.maxLength = 120;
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
    renommer.title = "Renommer";
    dom.renommer = renommer;
    var supprimer = I.bouton("", "", function () {
      // La confirmation est une fenêtre du SERVICE d'Igor, hors de cette page et de sa cloison : ici, on ne fait que demander.
      I.dire("Confirmation demandée");
      var id = fil.id;
      I.demander("fil_supprimer", { id: id }).then(function (r) {
        if (!r.ok) return I.erreur(r);
        I.dire("Conversation supprimée", "bon"); delete brouillons[id];
        if (ouvert === id) { ouvert = null; fil = null; dom.texte = null; vide(); }
        lister();
      });
    }, "corbeille");
    supprimer.title = "Supprimer";
    d.appendChild(I.entete(titre, [el("div", "act", null, [epingle, renommer, supprimer])]));
    if (fil.code) d.appendChild(el("div", "etat serveur", "Exécuté sur le serveur d'Igor Code"));
    dom.fil = el("div", "msgs");
    var precedents = fil.avant + (fil.avant > 1 ? " messages précédents" : " message précédent");
    if (fil.avant > 0 && fil.saute < 150) dom.fil.appendChild(I.bouton("Afficher " + precedents, "", function () { ouvrir(fil.id, fil.saute + 50); }));
    else if (fil.avant > 0) dom.fil.appendChild(I.rien(precedents + (fil.avant > 1 ? " non affichés" : " non affiché")));
    else if (fil.coupe) dom.fil.appendChild(I.rien("Messages précédents non affichés"));
    fil.messages.forEach(function (m) { dom.fil.appendChild(bulle(m)); });
    if (fil.enCours && !enEnvoi[fil.id]) dom.fil.appendChild(bulle({ moi: false, texte: fil.partiel || "…", etapes: [], enCours: true }));
    d.appendChild(dom.fil);
    dom.etat = el("div", "etat"); d.appendChild(dom.etat);
    etat(fil.enCours ? "Réponse en cours" : "");
    dom.texte = I.champ("textarea", "", "Message"); dom.texte.rows = 1; dom.texte.setAttribute("aria-label", "Message");
    dom.texte.maxLength = 2000; dom.texte.value = brouillons[fil.id] || "";
    dom.texte.addEventListener("input", hauteur);
    dom.texte.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); envoyer(); } });
    dom.envoyer = I.bouton("", "or", envoyer, "envoyer"); dom.envoyer.title = "Envoyer";
    dom.arreter = I.bouton("Arrêter", "danger", function () { I.demander("fil_arreter", { id: fil.id }).then(function (r) { if (!r.ok) I.erreur(r); }); }, "stop");
    d.appendChild(el("div", "saisie", null, [dom.texte, dom.arreter, dom.envoyer]));
    occupe(!!enEnvoi[fil.id] || fil.enCours); hauteur();
    if (!garderHaut) { dom.fil.scrollTop = dom.fil.scrollHeight; dom.texte.focus(); }
  }
  function etat(texte) { dom.etat.textContent = texte; dom.etat.hidden = !texte; }
  function hauteur() { dom.texte.style.height = "44px"; dom.texte.style.height = Math.min(144, Math.max(44, dom.texte.scrollHeight)) + "px"; }
  function occupe(oui) { dom.envoyer.hidden = oui; dom.arreter.hidden = !oui; }

  function envoyer(phrase) {
    var choisie = typeof phrase === "string", texte = (choisie ? phrase : dom.texte.value).trim(), id = fil && fil.id;
    if (!texte || !id || enEnvoi[id]) return;
    enEnvoi[id] = true;
    if (!choisie) { dom.texte.value = ""; hauteur(); delete brouillons[id]; }        // une phrase choisie ne touche pas au brouillon
    fil.messages.push({ moi: true, texte: texte, a: Date.now(), etapes: [] });
    dom.fil.appendChild(bulle(fil.messages[fil.messages.length - 1]));
    var reponse = { moi: false, texte: "", etapes: [] }, b = bulle({ moi: false, texte: "…", etapes: [] }), boite = dom.fil;
    boite.appendChild(b); occupe(true); etat("Réponse en cours");
    boite.scrollTop = boite.scrollHeight;
    function redessiner() {
      if (ouvert !== id || !b.isConnected) return;
      var bas = boite.scrollHeight - boite.scrollTop - boite.clientHeight < 60, n = bulle({ moi: false, texte: reponse.texte || "…", etapes: reponse.etapes, a: reponse.a, composition: reponse.composition, enCours: !reponse.a });
      b.replaceWith(n); b = n;
      if (bas) boite.scrollTop = boite.scrollHeight;
    }
    I.demander("fil_message", { id: id, texte: texte }, function (e) {
      if (typeof e.texte === "string") reponse.texte += e.texte;
      else if (e.etape && typeof e.etape === "object") reponse.etapes.push({ outil: String(e.etape.outil || ""), resume: String(e.etape.resume || "") });
      else if (typeof e.etat === "string" && ouvert === id) etat(e.etat);
      else if (typeof e.titre === "string" && ouvert === id) { fil.titre = e.titre; }
      if (reponse.texte.length < 40000) redessiner();
    }).then(function (r) {
      delete enEnvoi[id];
      if (r.ok) { reponse.texte = typeof r.reponse === "string" && r.reponse ? r.reponse : reponse.texte; reponse.a = Date.now(); if (r.composition) reponse.composition = r.composition; if (r.interrompu) reponse.texte += "\n\n*Réponse interrompue*"; }
      else {
        // Rien n'est renvoyé tout seul : le message revient dans la zone d'écriture.
        reponse.texte = reponse.texte || ("*" + (r.erreur === "igor_a_refuse" && typeof r.message === "string" && r.message ? r.message : (I.ERREURS[r.erreur] || I.ERREURS.erreur)) + "*");
        if (ouvert === id && dom.texte && !dom.texte.value) { dom.texte.value = texte; hauteur(); } else if (ouvert !== id) brouillons[id] = texte;
      }
      if (ouvert === id) { fil.messages.push(reponse); redessiner(); occupe(false); etat(""); }
      lister();
    });
  }

  function nouvelle() {
    I.demander("fil_nouveau", code ? { mode: "code" } : {}).then(function (r) {
      if (!r.ok) return I.erreur(r);
      q = ""; dom.cherche.champ.value = "";
      ouvrir(r.id).then(lister);
    });
  }

  I.page({
    charger: function () {
      if (!dom.pret) construire();
      lister().then(function () { if (ouvert && fil && !enEnvoi[ouvert] && fil.enCours) ouvrir(ouvert); });
    },
    nouveau: nouvelle,
    chercher: function () { dom.cherche.champ.focus(); dom.cherche.champ.select(); },
    fermer: function () { if (document.activeElement === dom.cherche.champ) { dom.cherche.champ.value = ""; q = ""; lister(); } },
    montrer: function (page, id) { if (page === "fils" && /^[0-9a-f-]{36}$/.test(id || "")) { if (!dom.pret) construire(); ouvrir(id); } },
  });
  document.addEventListener("keydown", function (ev) { if (ev.key === "F2" && dom.renommer && dom.renommer.isConnected) dom.renommer.click(); });
  // Une conversation en cours ailleurs : on la relit doucement tant qu'elle avance.
  setInterval(function () { if (ouvert && fil && fil.enCours && !enEnvoi[ouvert] && !document.hidden) ouvrir(ouvert); }, 4000);
})();
