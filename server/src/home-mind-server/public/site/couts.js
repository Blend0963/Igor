/*
 * La page « Coûts » du site (croquis 71, contrat K6) : ce qu'Igor a coûté, par mois calendaire, en
 * euros ; par jour, par porte d'entrée, par sorte, par modèle ; les douze derniers mois ; les tarifs
 * utilisés et l'alerte (pas de plafond). Routes : /site/api/couts (site/couts-routes.ts).
 */
(function () {
  "use strict";
  var C = window.Coeur, el = C.el, ico = C.ico, bouton = C.bouton;
  var SVG = "http://www.w3.org/2000/svg";
  var PORTES = {
    site: ["Fils du site", "forum-outline"], voix: ["Voix de la maison", "microphone-outline"], telephone: ["Téléphone", "cellphone"],
    autoradio: ["Autoradio", "car"], pc: ["PC", "laptop"], taches: ["Tâches programmées", "calendar-clock"], assist: ["Home Assistant", "home-outline"],
  };
  var SORTES = {
    conversation: "Conversations", titres: "Titres des fils", memoire: "Mémoire (ce qu'Igor retient)", ocr: "Lecture de documents (OCR)",
    recherche: "Recherche sur le web", voix: "Voix (transcription, synthèse)",
  };

  var c = C.cadre("couts", "Coûts");
  var etat = { vue: "mois", mois: null, courant: null, an: null, d: null };

  function charger(mois) {
    return C.api("GET", "/couts" + (mois ? "?mois=" + encodeURIComponent(mois) : "")).then(function (d) {
      if (!etat.courant) { etat.courant = d.mois; etat.an = d.douzeMois; }
      if (d.mois === etat.courant) etat.an = d.douzeMois;
      etat.mois = d.mois; etat.d = d; etat.vue = "mois";
      dessiner();
    }, function (e) { C.echec(c, e); });
  }

  /** Relit le mois affiché sans quitter la vue (« les 12 derniers mois » reste ouverte). */
  function recharger() {
    var vue = etat.vue;
    return charger(etat.mois).then(function () { if (vue === "an") { etat.vue = "an"; dessiner(); } });
  }

  function decaler(mois, n) {
    var p = mois.split("-"), d = new Date(Number(p[0]), Number(p[1]) - 1 + n, 1);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  }

  function dessinerCote() {
    C.vider(c.tri); C.vider(c.pied);
    var an = etat.an || [], total = an.reduce(function (a, m) { return a + m.eur; }, 0);
    C.filtre(c.tri, "Les 12 derniers mois", "chart-bar", "≈ " + C.euros(total), etat.vue === "an", function () { etat.vue = "an"; dessiner(); });
    C.section(c.tri, "Par mois");
    an.slice().reverse().forEach(function (m) {
      var b = C.filtre(c.tri, C.majuscule(m.mois === etat.courant ? C.moisNom(m.mois) : C.moisNom(m.mois).split(" ")[0] + (m.mois.slice(0, 4) !== etat.courant.slice(0, 4) ? " " + m.mois.slice(0, 4) : "")),
        null, C.euros(m.eur), etat.vue === "mois" && etat.mois === m.mois, function () { charger(m.mois); });
      if (m.mois === etat.courant) {
        var lb = b.querySelector("span:not(.n)");
        lb.style.display = "flex"; lb.style.flexDirection = "column"; lb.style.alignItems = "flex-start";
        el("span", "amb", lb, "en cours").style.fontSize = "12px";
      }
    });
    el("div", "lg", c.pied, "Estimation aux tarifs publics, en euros.");
    bouton("Les tarifs utilisés", "lien", c.pied, "information-outline", tarifs);
    var al = etat.d && etat.d.alerte;
    bouton(al ? "Alerte à " + C.euros(al) + " par mois" : "Pas d'alerte : en régler une", "lien", c.pied, "bell-outline", alerte);
    el("div", "who", c.pied, "Vous · propriétaire");
  }

  function dessiner() {
    dessinerCote();
    C.vider(c.chips); C.vider(c.actions); C.vider(c.contenu);
    if (etat.vue === "an") return dessinerAn();
    var d = etat.d, nom = C.majuscule(C.moisNom(d.mois));
    c.titre.textContent = nom;
    if (d.enCours) C.chip(c.chips, "en cours · du 1er au " + d.parJour.length, "amb", "calendar-month-outline");
    else C.chip(c.chips, "mois terminé", "ok", "check");
    if (d.alerte && d.total >= d.alerte) C.chip(c.chips, "alerte de " + C.euros(d.alerte) + " dépassée", "amb", "alert-outline");
    var prec = bouton("", "ib", c.actions, "chevron-left", function () { charger(decaler(d.mois, -1)); });
    prec.setAttribute("aria-label", "Mois précédent");
    prec.disabled = !(etat.an || []).some(function (m) { return m.mois === decaler(d.mois, -1); });
    var suiv = bouton("", "ib", c.actions, "chevron-right", function () { charger(decaler(d.mois, 1)); });
    suiv.setAttribute("aria-label", "Mois suivant"); suiv.disabled = d.mois >= etat.courant;

    if (d.sansTarif && d.sansTarif.appels) {
      var bd = el("div", "bandeau", c.contenu); ico("alert-outline", 20, bd);
      var bm = el("div", "", bd);
      el("div", "", bm, C.nombre(d.sansTarif.appels) + " appel" + (d.sansTarif.appels > 1 ? "s" : "") + " sur un modèle sans tarif connu (" + d.sansTarif.modeles.join(", ") + ")");
      el("div", "s", bm, "Ils ne sont pas dans le total. Donnez leur prix dans les tarifs, il vaudra aussi pour ces appels.");
      var bt = bouton("Donner un prix", "", bd, null, tarifs); bt.style.marginLeft = "auto";
    }

    var tu = el("div", "tuiles", c.contenu);
    var moisSeul = nom.split(" ")[0].toLowerCase();
    tuile(tu, d.enCours ? "Depuis le 1er " + moisSeul : nom, "≈ " + C.euros(d.total), C.nombre(d.appels) + " appels" + ecart(d), true);
    if (d.enCours && d.projection != null) tuile(tu, "À ce rythme, fin " + moisSeul, "≈ " + C.euros(d.projection), "une moyenne, pas une promesse");
    var mp = decaler(d.mois, -1);
    if (d.enCours) tuile(tu, C.majuscule(C.moisNom(mp).split(" ")[0]) + ", en entier", C.euros(d.precedent), "");
    else if (d.jourLePlusCher) tuile(tu, "Le jour le plus cher", C.euros(d.jourLePlusCher.eur), jourNom(d.jourLePlusCher.jour));

    var g = el("div", "graphe", c.contenu), gt = el("div", "gt", g);
    el("span", "", gt, "Coût par jour"); el("span", "", gt, "€");
    var jours = new Date(Number(d.mois.slice(0, 4)), Number(d.mois.slice(5, 7)), 0).getDate();
    var vals = [];
    for (var i = 0; i < jours; i++) {
      var pj = d.parJour[i];
      vals.push({ lb: String(i + 1), v: pj ? pj.eur : 0, accent: d.enCours && i === d.parJour.length - 1, vide: !pj });
    }
    var tous = window.innerWidth < 760 ? 5 : 2;
    barres(g, vals, function (i) { return tous === 2 ? i % 2 === 0 : i === 0 || (i + 1) % 5 === 0; });

    var deux = el("div", "deux", c.contenu);
    var t1 = table(deux, ["Par porte d'entrée", "Coût"]);
    if (!d.parPorte.length) ligneVide(t1, 2);
    d.parPorte.forEach(function (p) {
      var k = PORTES[p.porte] || [p.porte, "information-outline"], tr = el("tr", "", t1), td = el("td", "", tr);
      ico(k[1], 15, td); td.appendChild(document.createTextNode(k[0]));
      el("td", "r", tr, C.euros(p.eur));
    });
    var t2 = table(deux, ["Par modèle", "Appels", "Coût"]);
    if (!d.parModele.length) ligneVide(t2, 3);
    d.parModele.forEach(function (m) {
      var tr = el("tr", m.local ? "dim" : m.sansTarif ? "sans" : "", t2), td = el("td", "", tr, m.local ? m.modele + " (modèle local)" : m.modele);
      if (m.jetonsEntree || m.jetonsSortie) el("span", "sj num", td, C.nombre(m.jetonsEntree) + " jetons envoyés · " + C.nombre(m.jetonsSortie) + " reçus");
      el("td", "r", tr, C.nombre(m.appels));
      el("td", "r", tr, m.local ? "gratuit" : m.sansTarif && !m.eur ? "sans tarif" : C.euros(m.eur));
    });
    var t3 = table(el("div", "", c.contenu), ["Par sorte", "Coût"]);
    t3.parentNode.parentNode.style.marginTop = "10px";
    d.parSorte.forEach(function (s) {
      var tr = el("tr", s.eur ? "" : "dim", t3);
      el("td", "", tr, SORTES[s.sorte] || s.sorte); el("td", "r", tr, C.euros(s.eur));
    });
    el("div", "note", c.contenu, "Comptés : les conversations, les titres des fils, la mémoire, la lecture de documents (OCR), la recherche sur le web de Mistral et la voix. Le modèle local est gratuit et hors du total. Une estimation aux tarifs publics, pas une facture.");
  }

  function ecart(d) {
    if (d.enCours || !d.precedent) return "";
    var p = Math.round(((d.total - d.precedent) / d.precedent) * 100);
    return " · " + (p >= 0 ? "+" : "") + p + " % sur le mois d'avant";
  }
  function jourNom(j) { var p = j.split("-"); var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])); return ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"][d.getDay()] + " " + d.getDate(); }

  function tuile(parent, lb, v, s, grand) {
    var t = el("div", "tuile" + (grand ? " grand" : ""), parent);
    el("div", "lb", t, lb); el("div", "v", t, v); if (s) el("div", "s", t, s);
  }
  function table(parent, entetes) {
    var b = el("div", "tableau", parent), t = el("table", "", b), tr = el("tr", "", t);
    entetes.forEach(function (h, i) { el("th", i ? "r" : "", tr, h); });
    return t;
  }
  function ligneVide(t, n) { var tr = el("tr", "dim", t), td = el("td", "", tr, "Rien ce mois-ci."); td.colSpan = n; }

  /** Des barres (SVG fait de nœuds) : la dernière en ambre si elle est en cours. */
  function barres(parent, vals, etiquette) {
    var W = Math.max(300, Math.min(900, parent.clientWidth - 28 || 640)), H = 130, bas = 16, haut = 8, max = Math.max.apply(null, vals.map(function (x) { return x.v; }).concat([0]));
    var s = document.createElementNS(SVG, "svg");
    s.setAttribute("viewBox", "0 0 " + W + " " + H); s.setAttribute("role", "img");
    s.setAttribute("aria-label", vals.map(function (x) { return x.lb + " : " + C.euros(x.v); }).join(", "));
    var pas = W / vals.length, larg = Math.max(2, pas * 0.6);
    var ligne = document.createElementNS(SVG, "line");
    ligne.setAttribute("x1", 0); ligne.setAttribute("x2", W); ligne.setAttribute("y1", H - bas); ligne.setAttribute("y2", H - bas);
    ligne.setAttribute("stroke", "#2c2a27"); s.appendChild(ligne);
    vals.forEach(function (x, i) {
      var h = max > 0 ? ((H - bas - haut) * x.v) / max : 0;
      if (x.v > 0 && h < 1.5) h = 1.5;
      var r = document.createElementNS(SVG, "rect");
      r.setAttribute("x", i * pas + (pas - larg) / 2); r.setAttribute("width", larg);
      r.setAttribute("y", H - bas - h); r.setAttribute("height", h); r.setAttribute("rx", 1.5);
      r.setAttribute("fill", x.accent ? "#e2a94a" : x.clair ? "#ece7de" : "#6b665e");
      var ti = document.createElementNS(SVG, "title"); ti.textContent = x.lb + " : " + C.euros(x.v); r.appendChild(ti);
      s.appendChild(r);
      if (etiquette(i)) {
        var t = document.createElementNS(SVG, "text");
        t.setAttribute("x", i * pas + pas / 2); t.setAttribute("y", H - 3); t.setAttribute("text-anchor", "middle");
        t.textContent = x.lb; s.appendChild(t);
      }
    });
    parent.appendChild(s);
    if (max > 0) el("div", "s mute", parent, "jusqu'à " + C.euros(max)).style.fontSize = "11.5px";
  }

  function dessinerAn() {
    var an = etat.an || [];
    c.titre.textContent = "Les 12 derniers mois";
    var total = an.reduce(function (a, m) { return a + m.eur; }, 0);
    C.chip(c.chips, "≈ " + C.euros(total) + " en tout");
    var g = el("div", "graphe", c.contenu), gt = el("div", "gt", g);
    el("span", "", gt, "Par mois"); el("span", "", gt, "€ · le mois en cours en ambre");
    barres(g, an.map(function (m) { return { lb: C.MOIS_C[Number(m.mois.slice(5, 7)) - 1], v: m.eur, accent: m.mois === etat.courant }; }), function () { return true; });
    var t = table(c.contenu, ["Mois", "Coût"]);
    an.slice().reverse().forEach(function (m) {
      var tr = el("tr", "clic", t);
      el("td", "", tr, C.majuscule(C.moisNom(m.mois))); el("td", "r", tr, C.euros(m.eur));
      tr.tabIndex = 0;
      tr.addEventListener("click", function () { charger(m.mois); });
      tr.addEventListener("keydown", function (e) { if (e.key === "Enter") charger(m.mois); });
    });
    el("div", "note", c.contenu, "Les coûts repartent de zéro avec la VM d'Igor ; ils sont gardés douze mois.");
  }

  /* ---- les tarifs utilisés ---- */
  function tarifs() {
    var p = C.vider(c.panneau); p.hidden = false;
    var ph = el("div", "ph", p);
    el("h3", "", ph, "Les tarifs utilisés");
    bouton("", "ib", ph, "close", function () { p.hidden = true; C.vider(p); }).setAttribute("aria-label", "Fermer");
    var charge = el("div", "dim", p, "…");
    C.api("GET", "/couts/tarifs").then(function (t) {
      p.removeChild(charge);
      el("p", "dim", p, "Euros par million de jetons. Le cache compte pour " + Math.round(t.cache * 100) + " % de l'entrée. Un modèle absent n'est jamais compté gratuit : il reste « sans tarif ».").style.fontSize = "13px";
      var tb = table(p, ["Modèle", "Entrée", "Sortie"]);
      var champs = [];
      var lignes = t.tarifs.slice();
      (t.sansTarif || []).forEach(function (m) { if (!lignes.some(function (x) { return x.modele === m; })) lignes.unshift({ modele: m, entree: null, sortie: null, origine: "sans" }); });
      lignes.forEach(function (x) {
        var tr = el("tr", x.origine === "sans" ? "sans" : "", tb), td = el("td", "", tr, x.modele);
        if (x.origine === "vous") el("span", "sj", td, "donné par vous");
        var e = el("input", "num", el("td", "r", tr)), s = el("input", "num", el("td", "r", tr));
        [e, s].forEach(function (i, k) {
          i.type = "number"; i.min = "0"; i.max = "1000"; i.step = "0.01"; i.inputMode = "decimal";
          var v = k ? x.sortie : x.entree; i.value = v == null ? "" : String(v);
          i.setAttribute("aria-label", (k ? "Sortie" : "Entrée") + " · " + x.modele);
        });
        champs.push({ x: x, e: e, s: s });
      });
      el("div", "note", p, "Autres prix : OCR " + C.euros(t.ocr) + " les 1 000 pages ; recherche sur le web " + C.euros(t.recherche) + " les 1 000 ; transcription " + C.euros(t.transcriptionMinute) + " la minute. Le prix donné vaut aussi pour les appels déjà passés ce mois-ci.");
      var err = el("div", "erreur", p);
      var b = el("div", "btns", p); b.style.justifyContent = "flex-end";
      var ok = bouton("Enregistrer", "go", b, null, function () {
        var change = {}, n = 0;
        for (var i = 0; i < champs.length; i++) {
          var k = champs[i], ve = k.e.value.trim(), vs = k.s.value.trim();
          var avantE = k.x.entree == null ? "" : String(k.x.entree), avantS = k.x.sortie == null ? "" : String(k.x.sortie);
          if (ve === avantE && vs === avantS) continue;
          if (ve === "" && vs === "" && k.x.origine === "vous") { change[k.x.modele] = null; n++; continue; }
          var e = Number(ve.replace(",", ".")), s = Number(vs.replace(",", "."));
          if (ve === "" || vs === "" || !isFinite(e) || !isFinite(s) || e < 0 || s < 0) { err.textContent = "« " + k.x.modele + " » : deux prix en euros, entrée et sortie."; return; }
          change[k.x.modele] = [e, s]; n++;
        }
        if (!n) { err.textContent = "Rien n'a changé."; return; }
        ok.disabled = true; err.textContent = "";
        C.api("PUT", "/couts/tarifs", { tarifs: change }).then(function () { C.toast("Tarifs enregistrés."); tarifs(); recharger(); },
          function (x) { ok.disabled = false; err.textContent = x.message; });
      });
      el("div", "note", p, "Videz les deux prix d'un modèle « donné par vous » pour revenir au tarif par défaut.");
    }, function (e) { charge.textContent = e.message; charge.className = "erreur"; });
  }

  /* ---- l'alerte : prévenir, jamais couper ---- */
  function alerte() {
    C.dialogue(function (d, fermer) {
      el("h3", "", d, "Alerte du mois");
      el("p", "", d, "Igor vous prévient une fois quand le mois dépasse ce montant. Il ne coupe rien.");
      var i = el("input", "num", d); i.type = "number"; i.min = "1"; i.step = "1"; i.inputMode = "decimal"; i.setAttribute("aria-label", "Montant en euros");
      i.placeholder = "Par exemple 20"; if (etat.d && etat.d.alerte) i.value = String(etat.d.alerte);
      var err = el("div", "erreur", d);
      var pied = el("div", "dfoot", d);
      if (etat.d && etat.d.alerte) {
        var rt = bouton("Retirer l'alerte", "no", pied, null, function () { envoyer(null); }); rt.style.marginRight = "auto";
      }
      bouton("Annuler", "", pied, null, fermer);
      bouton("Enregistrer", "go", pied, null, function () {
        var v = Number(i.value.replace(",", "."));
        if (!(v > 0)) { err.textContent = "Un montant en euros, plus grand que zéro."; return; }
        envoyer(v);
      });
      function envoyer(v) {
        C.api("PUT", "/couts/alerte", { eur: v }).then(function () { fermer(); C.toast(v ? "Alerte à " + C.euros(v) + "." : "Alerte retirée."); recharger(); },
          function (e) { err.textContent = e.message; });
      }
    });
  }

  charger();
})();
