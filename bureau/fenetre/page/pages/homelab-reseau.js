// Homelab, l'onglet « Réseau » : les échanges des dernières 24 heures, et le réseau en blocs (homelab-blocs.js, le module du
// mur, du téléphone et du PC). Sans WebGL, ou si le cœur d'Igor ne rend pas encore le schéma : les mêmes blocs, en liste.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat, dom = H.dom, NS = "http://www.w3.org/2000/svg";
  var VUES = [["echanges", "Échanges"], ["reseau", "Équipements"], ["serveur", "Serveur"], ["liste", "Liste"]];
  var L = 1000, HAUT = 100, blocs = null, sansWebgl = false, perdu = false, vise = null;

  // ----- la frise -----
  function svg(nom, attributs) { var n = document.createElementNS(NS, nom); Object.keys(attributs).forEach(function (k) { n.setAttribute(k, attributs[k]); }); return n; }
  function construireFrise() {
    var c = I.carte("Échanges, 24 heures", [dom.lg = el("div", "leg"), dom.dire = el("span", "dire")], "frise");
    dom.trace = svg("svg", { viewBox: "0 0 " + L + " " + HAUT, preserveAspectRatio: "none", role: "img", "aria-label": "Échanges reçus et envoyés, 24 heures" });
    dom.axe = el("div", "axe"); c.appendChild(dom.trace); c.appendChild(dom.axe); c.hidden = true;
    dom.trace.addEventListener("pointermove", function (ev) {
      var r = dom.trace.getBoundingClientRect(), p = etat.trafic.points, t = p[0].t + (ev.clientX - r.left) / r.width * (p[p.length - 1].t - p[0].t), pres = 0;
      p.forEach(function (x, i) { if (Math.abs(x.t - t) < Math.abs(p[pres].t - t)) pres = i; });
      vise = pres; dessinerInstant();
    });
    dom.trace.addEventListener("pointerleave", function () { vise = null; dessinerInstant(); });
    return c;
  }
  function dessinerFrise() {
    var p = etat.trafic && etat.trafic.etat === "ok" ? etat.trafic.points : null;
    dom.frise.hidden = !p;
    if (!p) return;
    if (vise !== null && vise >= p.length) vise = null;
    if (dom.points !== p) {
      dom.points = p;
      // Reçu au-dessus de la ligne, envoyé en dessous, à la même échelle.
      var maxi = 0, bas = 0, a = p[0].t, duree = p[p.length - 1].t - a || 1, pas = [];
      p.forEach(function (x, i) { maxi = Math.max(maxi, x.recu); bas = Math.max(bas, x.envoye); if (i) pas.push(x.t - p[i - 1].t); });
      var k = (HAUT - 4) / (maxi + bas || 1), z = Math.max(8, Math.min(HAUT - 8, maxi * k + 1)), trou = 3 * (pas.slice().sort(function (u, v) { return u - v; })[Math.floor(pas.length / 2)] || duree);
      dom.x = function (i) { return (p[i].t - a) / duree * L; };
      I.vider(dom.trace);
      // Un relevé manquant laisse un trou : aucune valeur n'est inventée entre les deux.
      var morceaux = [[]];
      p.forEach(function (x, i) { if (i && x.t - p[i - 1].t > trou) morceaux.push([]); morceaux[morceaux.length - 1].push(i); });
      morceaux.forEach(function (m) {
        var fin = dom.x(m[m.length - 1]).toFixed(1), debut = dom.x(m[0]).toFixed(1);
        function trace(f) { return m.map(function (i) { return "L" + dom.x(i).toFixed(1) + " " + f(p[i]).toFixed(1); }).join(""); }
        var recu = trace(function (x) { return z - x.recu * k; });
        dom.trace.appendChild(svg("path", { "class": "recu", d: "M" + debut + " " + z + recu + "L" + fin + " " + z + "Z" }));
        dom.trace.appendChild(svg("path", { "class": "trait", d: "M" + recu.slice(1) }));
        dom.trace.appendChild(svg("path", { "class": "envoye", d: "M" + debut + " " + (z + 2) + trace(function (x) { return z + 2 + x.envoye * k; }) + "L" + fin + " " + (z + 2) + "Z" }));
      });
      dom.trace.appendChild(dom.curseur = svg("path", { "class": "curseur", d: "" }));
      I.vider(dom.axe);
      [0, 0.25, 0.5, 0.75, 1].forEach(function (f) { var t = a + f * duree; dom.axe.appendChild(el("span", null, f === 1 && Date.now() - t < 900000 ? "maintenant" : f ? I.heure(t) : I.quand(t).toLowerCase().replace(",", ""))); });
    }
    dessinerInstant();
  }
  function dessinerInstant() {
    var p = etat.trafic.points, x = p[vise === null ? p.length - 1 : vise], direct = etat.h && etat.h.schema && etat.h.schema.routeur && etat.h.schema.routeur.debit;
    if (vise === null && direct) x = { t: x.t, recu: direct.recu, envoye: direct.envoye };
    I.vider(dom.lg).appendChild(H.legende([["recu", "Reçu ", H.mbits(x.recu)], ["envoye", "Envoyé ", H.mbits(x.envoye)]]));
    dom.dire.textContent = vise === null ? (direct ? "En direct" : I.heure(x.t)) : I.heure(x.t);
    dom.dire.classList.toggle("vif", vise === null && !!direct); dom.dire.classList.toggle("pas", vise !== null);
    dom.curseur.setAttribute("d", vise === null ? "" : "M" + dom.x(vise).toFixed(1) + " 0V" + HAUT);
  }

  // ----- les blocs -----
  // Les vues qui ont de quoi se montrer ; sans schéma (un cœur plus ancien), toutes, en liste.
  function vues() {
    if (!etat.h.schema) return VUES;
    var l = window.IgorBlocs.vues(H.donnees()).map(function (v) { return v[0]; });
    return VUES.filter(function (v) { return v[0] === "liste" || l.indexOf(v[0]) >= 0; });
  }
  function choixVues() {
    var l = vues(), cle = l.map(function (v) { return v[0]; }).join();
    if (!l.some(function (v) { return v[0] === etat.bloc; })) etat.bloc = l[0][0];
    if (dom.choixVues === cle) return;
    dom.choixVues = cle;
    var s = I.segments(l, etat.bloc, function (v) { etat.bloc = v; dom.liste.scrollTop = 0; H.dessiner(); });
    dom.segments.replaceWith(s); dom.segments = s;
  }
  function enBlocs() { return etat.bloc !== "liste" && !sansWebgl && !!etat.h.schema; }
  function eteindre() { if (blocs) { blocs.detruire(); blocs = null; } }
  function dessinerBlocs() {
    var voulu = enBlocs(), oui = voulu;
    if (oui && !blocs) {
      perdu = false; I.vider(dom.scene); dom.scene.hidden = false;
      try { blocs = window.IgorBlocs.reseauBlocs(dom.scene, { vue: etat.bloc, 
        choisir: function (id) { etat.edite = false; etat.choix = id || null; I.vider(dom.droite); H.dessiner(); },
        panne: function (p) { perdu = p; setTimeout(H.dessiner, 0); }      /* le dessin perdu, puis rendu : la liste en attendant */ }); } catch (e) { blocs = null; }
      if (!blocs || !blocs.dessine) { sansWebgl = true; eteindre(); voulu = oui = false; }
    }
    if (perdu) oui = false;
    dom.scene.hidden = !oui; dom.liste.hidden = oui; dom.flux.classList.toggle("en-blocs", oui);
    if (!voulu) eteindre();
    if (!oui) return false;
    if (dom.vus !== etat.h) { dom.vus = etat.h; blocs.donnees(H.donnees()); }
    var s = etat.bloc === "serveur" ? H.serveur() : null, vue = etat.bloc + (s ? s.id : "");
    if (dom.vue !== vue) { dom.vue = vue; if (s) blocs.vue("serveur", s.id); else blocs.vue(etat.bloc); }
    blocs.choisi(etat.choix); blocs.montrer(true);
    return true;
  }

  // ----- la liste -----
  function rang(b, id, nom, sous, droite, classe) { b.appendChild(H.cle(I.ligne({ nom: nom, sous: sous || null, droite: el("span", "d" + (classe ? " " + classe : ""), droite || ""), classe: "sel", choisie: etat.choix === id, action: function () { H.choisir(id); } }), "b" + id)); }
  function titre(b, t) { b.appendChild(el("div", "sous", t)); }
  function listeBlocs(b) {
    var h = etat.h, s = h.schema || { internet: h.tunnel ? { tunnel: { nom: "Tunnel", etat: "inconnu" } } : {}, reseaux: h.zones.map(function (z) { return { id: z.id, nom: H.nomZone(z), appareils: h.elements.filter(function (e) { return e.zone === z.id && !H.docker(e); }).length }; }), equipements: h.elements.filter(function (e) { return e.type === "reseau"; }), routeur: h.sources.reseau === "absente" ? undefined : { nom: "OPNsense" } };
    if (etat.bloc === "serveur") {
      [H.serveur()].filter(Boolean).forEach(function (e) {
        rang(b, e.id, e.nom, "Serveur", H.pct(e.cpu), e.etat === "alerte" ? "rge" : "");
        H.machines(e.id).forEach(function (m) { rang(b, m.id, m.nom, H.ETATS[m.etat], H.pct(m.cpu), m.etat === "alerte" ? "rge" : ""); });
      });
      if (!b.firstChild) b.appendChild(I.rien("Aucun serveur"));
      return;
    }
    titre(b, "Internet");
    ["fibre", "mobile", "tunnel"].forEach(function (c) { var x = s.internet[c]; if (x) rang(b, "s:" + c, x.nom, x.etat === "off" ? "Coupé" : x.etat === "lent" ? "Lente" : x.active === false && c === "mobile" ? "Ligne de secours" : "", x.debit ? H.mbits(H.total(x.debit)) : "", x.etat === "off" ? "rge" : ""); });
    if (s.routeur) rang(b, "opn", s.routeur.nom, "Routeur et pare-feu", s.routeur.debit ? H.mbits(H.total(s.routeur.debit)) : "");
    if (etat.bloc === "reseau") {
      titre(b, "Équipements");
      if (s.wifi) rang(b, "wifi", "Wi-Fi", H.pluriel(s.wifi.n, "appareil"), "");
      s.equipements.forEach(function (e) { rang(b, e.id, e.nom, null, H.ETATS[e.etat], e.etat === "on" ? "vert" : ""); });
      window.IgorBlocs.serveurs({ schema: s }).forEach(function (x) { rang(b, x.id, x.nom, H.pluriel(x.machines, "machine"), H.pct(x.cpu)); });
    }
    titre(b, "Réseaux");
    s.reseaux.forEach(function (z) { rang(b, "z:" + z.id, z.nom, H.pluriel(z.appareils, "appareil"), z.debit ? H.mbits(H.total(z.debit)) : ""); });
    if (!s.reseaux.length) b.appendChild(I.rien("Aucun réseau"));
  }
  function listeEchanges(b) {
    var r = etat.r;
    if (!r) { b.appendChild(I.rien("Chargement")); return; }
    var l = r.echanges.filter(function (x) { return H.contient(etat.q, [x.de, x.vers].concat(x.ports)); });
    l.forEach(function (x) { b.appendChild(I.ligne({ nom: x.de + " vers " + x.vers, sous: x.ports.join(", ") || null, droite: H.octets(x.octets) })); });
    if (!l.length) b.appendChild(I.rien(etat.q ? "Aucun résultat" : r.etat === "ok" ? "Aucun échange" : "OPNsense hors ligne"));
  }

  H.vues.reseau = {
    construire: function (gauche) {
      dom.points = dom.vus = dom.vue = dom.choixVues = null; vise = null;
      gauche.appendChild(dom.frise = construireFrise());
      var c = I.recherche(function (q) { etat.q = q; H.dessiner(); }); c.champ.value = etat.q;
      dom.filtre = c;
      dom.flux = I.carte(dom.segments = el("div", "seg"), [dom.serveurs = el("div", "choix-serveur"), c], "flux avec-outils");
      dom.flux.appendChild(dom.scene = el("div", "scene")); dom.flux.appendChild(dom.liste = el("div", "defile"));
      gauche.appendChild(dom.flux);
    },
    dessiner: function () {
      dessinerFrise(); choixVues();
      H.poserServeurs(dom.serveurs, etat.bloc === "serveur");
      dom.filtre.hidden = etat.bloc !== "liste";
      if (!dessinerBlocs()) H.remplir(dom.liste, etat.bloc === "liste" ? listeEchanges : listeBlocs);
    },
    quitter: eteindre,
  };
})();
