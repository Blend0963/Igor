// Homelab, l'onglet « Réseau » du croquis 237 : les échanges des dernières 24 heures, et le flux (les réseaux, le routeur et le
// DNS, les sorties, unis par des traits à la mesure de ce qui y passe). Le bouton rond montre les mêmes échanges en blocs
// (homelab-blocs.js, le module du mur et du téléphone) ; sans WebGL, en liste.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat, dom = H.dom, svg = H.svg;
  var L = 1000, HAUT = 104, Z = 82, NOMS = { fibre: "Fibre", mobile: "4G", tunnel: "Tunnel VPN" }, NULLE = 0.05;
  var frise = { de: null, p: [] }, blocs = null, sansWebgl = false, perdu = false, dit = {};

  // ----- la frise -----
  // Au plus une centaine de points : au-delà, la courbe n'est plus qu'un grain.
  function points() {
    var t = etat.trafic, p = t && t.etat === "ok" ? H.liste(t.points).filter(function (x) { return H.num(x.recu) !== null && H.num(x.envoye) !== null; }) : [];
    if (frise.de === t) return frise.p;
    var n = Math.ceil(p.length / 120), r = [];
    for (var i = p.length; i > 0; i -= n) { var l = p.slice(Math.max(0, i - n), i); r.unshift({ t: l[l.length - 1].t, recu: moyenne(l, "recu"), envoye: moyenne(l, "envoye") }); }
    frise = { de: t, p: r };
    return r;
  }
  function moyenne(l, cle) { return l.reduce(function (s, x) { return s + x[cle]; }, 0) / l.length; }
  function heure(x, p) { return x === p[p.length - 1] ? "En direct" : H.heure(x.t); }
  function pres(p, t) { return p.reduce(function (a, x) { return Math.abs(x.t - t) < Math.abs(a.t - t) ? x : a; }, p[0]); }
  function vise(ev) { var p = points(), r = document.getElementById("frise").getBoundingClientRect(); return pres(p, p[0].t + (ev.clientX - r.left) / r.width * (p[p.length - 1].t - p[0].t)); }
  function quart(t) { return H.heure(Math.round(t / 900000) * 900000); }
  function carteFrise() {
    var p = points();
    if (p.length < 2) return null;
    var fin = p[p.length - 1], x0 = etat.instant === null ? fin : pres(p, etat.instant), s = x0 === fin ? null : x0, a = p[0].t, duree = fin.t - a || 1, pas = duree / (p.length - 1), r = H.routeur(), direct = r && r.debit.total !== null ? r.debit : null, v = s || direct || fin;
    var haut = Math.max.apply(null, p.map(function (x) { return x.recu; })) * 1.05 || 1, bas = Math.max.apply(null, p.map(function (x) { return x.envoye; }));
    // Reçu au-dessus de la ligne, envoyé en dessous, à la même échelle ; beaucoup d'envois remontent la ligne.
    var k = Math.min(Z / haut, HAUT / (haut + bas)), z = Math.max(20, Math.min(Z, haut * k)), x = function (q) { return ((q.t - a) / duree * L).toFixed(1); };
    // Un relevé manquant laisse un trou : aucune valeur n'est inventée entre les deux.
    var morceaux = [[]];
    p.forEach(function (q, i) { if (i && q.t - p[i - 1].t > 3 * pas) morceaux.push([]); morceaux[morceaux.length - 1].push(q); });
    function aire(m, f, base) { return "M" + x(m[0]) + " " + base + m.map(function (q) { return "L" + x(q) + " " + f(q).toFixed(1); }).join("") + "L" + x(m[m.length - 1]) + " " + base + "Z"; }
    function recu(q) { return z - q.recu * k; }
    function envoye(q) { return z + 2 + q.envoye * k; }
    function trace(f) { return morceaux.map(f).join(""); }
    var dessin = svg("svg", { viewBox: "0 0 " + L + " " + HAUT, preserveAspectRatio: "none", id: "frise", role: "img", "aria-label": "Échanges reçus et envoyés, 24 heures" }, [
      svg("path", { d: trace(function (m) { return aire(m, recu, z.toFixed(1)); }), fill: "rgba(var(--recu),.28)" }),
      svg("path", { d: trace(function (m) { return m.map(function (q, i) { return (i ? "L" : "M") + x(q) + " " + recu(q).toFixed(1); }).join(""); }), fill: "none", stroke: "rgb(var(--recu))", "stroke-width": "2", "vector-effect": "non-scaling-stroke" }),
      svg("path", { d: trace(function (m) { return aire(m, envoye, (z + 2).toFixed(1)); }), fill: "rgba(var(--envoye),.75)" }),
      svg("path", { d: "M" + x(s || fin) + " 0V" + HAUT, stroke: "#ece7de", "stroke-width": "1.5", "vector-effect": "non-scaling-stroke", opacity: s ? "1" : "0" })]);
    dessin.onclick = function (ev) { var q = vise(ev), l = points(); etat.instant = q === l[l.length - 1] ? null : q.t; H.dessiner(); };
    var bouton = H.cle(H.clic(el("button", "dire" + (s ? " pas" : ""), null, [s ? null : el("i"), document.createTextNode(heure(x0, p))]), function () { etat.instant = null; H.dessiner(); }), "direct");
    if (s) bouton.dataset.t = "Revenir au direct";
    var axe = [0, 0.25, 0.5, 0.75].map(function (f) { var t = a + f * duree; return el("span", null, (!f && new Date(t).toDateString() !== new Date().toDateString() ? "hier " : "") + quart(t)); }).concat(el("span", null, Date.now() - fin.t < 1800000 ? "maintenant" : quart(fin.t)));
    return H.cle(H.carte("frise", [H.tt("Échanges, 24 heures", [H.legende([["recu", "Reçu", H.deb(v.recu)], ["envoye", "Envoyé", H.deb(v.envoye), "Mbit/s"]]), bouton]), dessin, el("div", "axe", null, axe)]), "frise");
  }

  // ----- le flux -----
  function genre(c) { return !c ? "" : c === "opn" || c === "adguard" ? c : c.slice(0, 2) === "z:" ? "zone" : c.slice(0, 2) === "s:" ? "sortie" : ""; }
  // Un appareil choisi dans la fiche d'un réseau éclaire ce réseau.
  function eclaire() { var c = etat.choix, e = c && !genre(c) ? H.element(c) : null; return e && e.zone ? "z:" + e.zone : genre(c) ? c : null; }
  function classes(cle, principale) {
    var c = eclaire(), g = genre(c);
    if (!c) return "";
    if (c === cle) return " la";
    return (g === "zone" && (cle === "opn" || cle === principale)) || (g === "sortie" && cle === "opn") || c === "opn" ? "" : " loin";
  }
  // Par où passe un réseau, faute de le savoir mieux : la sortie principale en service.
  function principaleDe(l) { var x = H.trouver(l, function (s) { return s.genre !== "tunnel" && s.etat !== "off" && !s.secours; }); return x ? x.cle : null; }
  function bloc(cle, classe, enfants) { var n = H.clic(el("button", "bloc " + classe, null, enfants), function () { H.choisir(cle); }); n.dataset.b = cle; return H.cle(n, "b:" + cle); }
  function tete(nom, valeur, ton) { return el("div", "hd", null, [el("b", null, nom), valeur ? el("span", ton || "", valeur) : null]); }
  H.etatSortie = function (s) { return s.etat === "off" ? [s.genre === "tunnel" ? "Arrêté" : "Coupée", "rge"] : s.secours ? ["Secours", ""] : s.debit.total !== null ? [H.mbits(s.debit.total), s.etat === "lent" ? "amb" : "vert"] : s.etat === "lent" ? ["Lente", "amb"] : s.etat === "on" ? ["En marche", "vert"] : ["", ""]; };
  H.nomSortie = function (s) { return s.cle === "s:" + s.genre ? NOMS[s.genre] : s.nom || "Sortie"; };
  H.ms = function (v) { return H.num(v) === null ? "" : H.fr(v, v < 1 ? 1 : 0) + " ms"; };
  function nomme(nom, valeur) { return valeur ? el("span", null, null, [document.createTextNode(nom + " "), el("span", "chif", valeur)]) : null; }

  function cartes() {
    var l = H.zones(), sorties = H.sorties(), r = H.routeur(), a = H.adguard(), p = principaleDe(sorties), milieu = [];
    dit = { zones: l, sorties: sorties, principale: p };
    var zones = l.map(function (z) {
      var vide = z.total !== null ? z.total < NULLE : !z.appareils;
      return bloc("z:" + z.id, "rz" + (vide ? " vide" : "") + (z.coupe ? " coupe" : "") + classes("z:" + z.id, p), [el("b", null, z.nom), el("span", "num", z.coupe ? "Coupé" : z.total === null || vide ? "" : H.mbits(z.total))]);
    });
    if (r) milieu.push(bloc("opn", "gros" + classes("opn", p), [tete(r.nom, r.temperature === null ? "" : H.fr(r.temperature, 0) + " °C"), H.jg("Processeur", r.cpu), H.jg("Mémoire", r.memoire), r.connexions === null ? null : el("div", "bs", null, [el("span", null, "Connexions"), el("span", "chif", H.fr(r.connexions, 0))])]));
    if (a) {
      var reste = a.jusqua ? Math.max(1, Math.ceil((a.jusqua - Date.now()) / 60000)) + " min" : "";
      milieu.push(bloc("adguard", "gros" + classes("adguard", p), [tete("AdGuard", reste || (a.protection ? H.pct(a.part) : ""), reste ? "amb" : ""), el("div", "bs", null, [el("span", reste || a.protection ? "" : "amb", reste ? "Suspendu" : !a.protection ? "Protection arrêtée" : a.part === null ? "Protection en marche" : "Requêtes bloquées")])]));
    }
    var droite = sorties.map(function (s) {
      var e = H.etatSortie(s), d = H.delais(s);
      return bloc(s.cle, "gros" + classes(s.cle, p), [tete(H.nomSortie(s), e[0], e[1]), s.delai === null && d.length < 2 ? null : H.puls(d), s.delai === null && s.perte === null ? null : el("div", "bs", null, [nomme("Délai", H.ms(s.delai)), nomme("Perte", s.perte === null ? "" : H.fr(s.perte, s.perte < 10 ? 1 : 0) + " %")])]);
    });
    var traits = svg("svg", { "class": "fils", "aria-hidden": "true" }); traits.dataset.tenu = "1";
    // Au-delà de ce que la hauteur montre, la colonne défile ; les traits suivent.
    return [traits, l.length || milieu.length || droite.length ? null : el("p", "seul", "OPNsense absent ou hors ligne : aucun réseau à montrer"), H.cle(el("div", "cl ga" + (l.length > 14 ? " plein" : ""), null, zones), "ga"), H.cle(el("div", "cl mi", null, milieu), "mi"), H.cle(el("div", "cl dr", null, droite), "dr")];
  }
  // Les traits, d'un bloc à l'autre : leur épaisseur est celle de ce qui y passe.
  function relier() {
    var f = dom.gauche.querySelector(".flux"), s = f && f.querySelector(".fils");
    if (!s) return;
    var R = f.getBoundingClientRect(), tel = window.innerWidth <= 640, chemins = [], c = eclaire(), g = genre(c), ga = f.querySelector(".cl.ga"), G = ga.getBoundingClientRect(), defile = ga.classList.contains("plein") && !tel, places = {};
    f.querySelectorAll("[data-b]").forEach(function (n) { var q = n.getBoundingClientRect(); places[n.dataset.b] = { x: q.left - R.left, y: q.top - R.top, w: q.width, h: q.height }; });
    var o = places.opn || places.adguard;
    function epais(d) { return d === null || d < NULLE ? 1.5 : Math.min(13, 2 + Math.sqrt(d) * 2); }
    function trait(cle, a, b, d, inverse, vu) {
      var p = tel ? [a.x + a.w / 2, a.y, b.x + b.w / 2, b.y + b.h] : [a.x + a.w, a.y + a.h / 2, b.x, b.dy], q = p.map(function (n) { return n.toFixed(1); }), m = ((p[0] + p[2]) / 2).toFixed(1);
      var t = tel ? "M" + q[0] + " " + q[1] + "C" + q[0] + " " + (p[1] - 32).toFixed(1) + " " + q[2] + " " + (p[3] + 32).toFixed(1) + " " + q[2] + " " + q[3] : "M" + q[0] + " " + q[1] + "C" + m + " " + q[1] + " " + m + " " + q[3] + " " + q[2] + " " + q[3];
      var vide = d === null || d < NULLE, op = vu ? "1" : "0.12";
      chemins.push(H.cle(svg("path", { d: t, stroke: vide ? "#45443f" : "rgba(127,199,154,.34)", "stroke-width": epais(d).toFixed(2), opacity: op }), "f:" + cle));
      if (!vide) chemins.push(H.cle(svg("path", { "class": "cou" + (inverse ? " inv" : ""), d: t, stroke: "rgb(var(--vert3))", "stroke-width": Math.max(2, epais(d) * 0.4).toFixed(2), opacity: op }), "c:" + cle));
    }
    if (o) {
      dit.zones.forEach(function (z, i) {
        var cle = "z:" + z.id, a = places[cle], milieu = a && a.y + a.h / 2 + R.top;
        if (!a || (tel && i > 1) || (defile && (milieu < G.top + 12 || milieu > G.bottom - 12))) return;
        trait(cle, a, { x: o.x, y: o.y, w: o.w, h: o.h, dy: o.y + 14 + (o.h - 28) * (i + 0.5) / dit.zones.length }, z.coupe ? 0 : z.total, (z.recu || 0) > (z.envoye || 0), !c || c === "opn" || c === cle || (g === "sortie" && c === dit.principale));
      });
      dit.sorties.forEach(function (x, i) {
        var a = places[x.cle], d = x.etat === "off" || x.secours ? 0 : x.debit.total, inverse = (x.debit.recu || 0) >= (x.debit.envoye || 0), vu = !c || c === "opn" || c === x.cle || (g === "zone" && x.cle === dit.principale);
        if (!a) return;
        if (tel) trait(x.cle, o, a, d, inverse, vu); else trait(x.cle, { x: o.x, y: o.y + o.h * (i + 1) / (dit.sorties.length + 1) - o.h / 2, w: o.w, h: o.h }, { x: a.x, y: a.y, w: a.w, h: a.h, dy: a.y + a.h / 2 }, d, inverse, vu);
      });
    }
    H.poser(s, chemins);
    if (defile && !ga.suivi) { ga.suivi = true; ga.addEventListener("scroll", relier, { passive: true }); }
  }

  // ----- les mêmes échanges, en blocs -----
  var VUES = [["echanges", "Échanges"], ["reseau", "Équipements"], ["serveur", "Serveur"], ["liste", "Liste"]];
  function vues() {
    if (sansWebgl || !etat.h.schema) return [VUES[3]];
    var l = window.IgorBlocs.vues(H.donnees()).map(function (v) { return v[0]; });
    return VUES.filter(function (v) { return v[0] === "liste" || l.indexOf(v[0]) >= 0; });
  }
  function eteindre() { if (blocs) { blocs.detruire(); blocs = null; } }
  function enBlocs() {
    var l = vues();
    if (!l.some(function (v) { return v[0] === etat.bloc; })) etat.bloc = l[0][0];
    var liste = etat.bloc === "liste" || perdu, scene = H.cle(el("div", "scene"), "scene"); scene.dataset.tenu = "1";
    return [el("div", "tt", null, [H.segments(l, etat.bloc, function (v) { etat.bloc = v; H.dessiner(); }), etat.bloc === "serveur" ? H.choixServeur() : null]), liste ? H.cle(el("div", "lst", null, listeEchanges()), "liste") : scene];
  }
  function listeEchanges() {
    var r = etat.r, l = r ? H.liste(r.echanges) : [];
    if (!l.length) return [el("p", "dx", !r ? "Chargement" : r.etat === "ok" ? "Aucun échange" : r.etat === "nonlu" ? "Dernière lecture en échec" : "OPNsense hors ligne")];
    return l.map(function (x) { return H.l(x.de + " vers " + x.vers, H.liste(x.ports).join(", "), H.octets(x.octets)); });
  }
  function allumer() {
    var scene = dom.gauche.querySelector(".scene");
    if (!scene) return eteindre();
    if (blocs && blocs.scene !== scene) eteindre();
    if (!blocs) {
      // Le dessin perdu (la carte graphique s'est arrêtée) : la liste, jusqu'au prochain choix de vue.
      try { blocs = window.IgorBlocs.reseauBlocs(scene, { vue: etat.bloc, choisir: function (id) { etat.choix = id || null; H.dessiner(); }, panne: function (p) { if (p) setTimeout(function () { perdu = true; H.dessiner(); }, 0); } }); } catch (e) { blocs = null; }
      if (!blocs || !blocs.dessine) { sansWebgl = true; eteindre(); setTimeout(H.dessiner, 0); return; }
      blocs = { scene: scene, m: blocs, detruire: function () { this.m.detruire(); }, vus: null, vue: null };
    }
    if (blocs.vus !== etat.h) { blocs.vus = etat.h; blocs.m.donnees(H.donnees()); }
    var s = etat.bloc === "serveur" ? H.serveur() : null, v = etat.bloc + (s ? s.id : "");
    if (blocs.vue !== v) { blocs.vue = v; if (s) blocs.m.vue("serveur", s.id); else blocs.m.vue(etat.bloc); }
    blocs.m.choisi(etat.choix); blocs.m.montrer(true);
  }

  H.vues.reseau = {
    dessiner: function () {
      var change = H.rd(etat.blocs ? "echanges" : "blocs", etat.blocs ? "Voir les échanges" : "Voir en blocs", function () { etat.blocs = !etat.blocs; perdu = false; if (!etat.blocs) eteindre(); H.dessiner(); });
      change.classList.add("vue-blocs");
      var f = H.cle(el("div", "flux" + (etat.blocs ? " en-blocs" : ""), null, (etat.blocs ? enBlocs() : cartes()).concat(etat.blocs || H.zones().length ? change : [])), etat.blocs ? "blocs" : "flux");
      if (!etat.blocs) f.onclick = function (ev) { if (etat.choix && !ev.target.closest("button")) H.fermerFiche(); };      // à côté des blocs : la fiche se referme
      return [carteFrise(), f];
    },
    apres: function () { if (etat.blocs) allumer(); else relier(); },
    quitter: function () { eteindre(); perdu = false; },
    survol: function (ev) { var p = points(); if (p.length < 2) return; var x = vise(ev); H.bulle([heure(x, p) + " : ", el("b", null, H.deb(x.recu)), " reçus, ", el("b", null, H.deb(x.envoye)), " envoyés"], ev.clientX, document.getElementById("frise").getBoundingClientRect().top + 20); },
  };
})();
