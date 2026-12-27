// Le mode « Placer » de la fenêtre « Maison » (planche 6) : faire glisser les pastilles et les meubles non fixes.
// Réservé à l'administrateur : le bouton n'existe que si le site répond `modifiable`. La lumière suit (`bouger`,
// `refaire` du moteur). « Terminé » n'envoie QUE ce qui a bougé (`maison_placer`, 16 Kio au plus) ; le service le pose
// sur le plan qu'il a lu et l'envoie avec son `rev`. Si le plan a changé ailleurs (le mur, le téléphone) : « conflit »,
// rien n'est écrasé, la fenêtre le dit et relit. « Annuler » rend le plan lu. Les murs ne bougent jamais d'ici.
window.IgorPlacer = function (A) {
  "use strict";
  var D = A.D, el = D.el, E = A.E, P = null;      // P : { places, bouges, meubles (rangs bougés), appareils, avant: l'angle }
  var HAUTEUR = { lampe: 150 };
  function actif() { return !!P; }
  function rond(v) { return Math.round(v * 10) / 10; }
  function entrer() {
    if (P || !A.peutAgir() || !E.modifiable || !A.moteur) return;
    A.fermerFiche(); E.aide = false; E.piece = null;
    var m = A.moteur, g = m.angle();
    P = { places: JSON.parse(JSON.stringify(E.plan.emplacements)), bouges: {}, meubles: {}, appareils: [], avant: g };
    var boite = A.$("maq"); m.viser(); m.foyer(); m.aller(boite.clientHeight > boite.clientWidth ? 0 : -Math.PI / 2, 1.5, .84);   // vu de dessus, couché dans une fenêtre large : on pose juste
    A.rendre();
    A.demander({ commande: "maison_appareils" }).then(function (r) { if (P && r.ok) { P.appareils = D.appareils(r.appareils); A.rendre(); } });
  }
  function quitter(relire) {
    var avant = P ? P.avant : null;
    P = null;
    // Le plan lu est rendu tel quel : le moteur est refait d'après lui (les meubles glissés reviennent).
    E.plan = E.planTexte && E.planTexte !== "null" ? JSON.parse(E.planTexte) : null;
    A.monter();
    if (A.moteur && avant) A.moteur.aller(avant[0], avant[1], 1);
    A.nourrir(); A.rendre();
    if (relire) A.lire(true);
  }
  function terminer() {
    if (!P || !A.peutAgir()) return;
    var changements = { commande: "maison_placer", rev: E.rev, emplacements: {}, meubles: [] }, lu = JSON.parse(E.planTexte);
    Object.keys(P.bouges).forEach(function (id) { var p = P.places[id]; changements.emplacements[id] = p ? { x: rond(p.x), y: rond(p.y), z: rond(p.z) } : null; });
    Object.keys(P.meubles).forEach(function (m) { E.plan.meubles[m].boites.forEach(function (b, k) { var a = lu.meubles[m].boites[k]; if (a[0] !== b[0] || a[1] !== b[1]) changements.meubles.push({ m: +m, b: k, boite: b.slice(0, 4).map(rond) }); }); });
    if (!Object.keys(changements.emplacements).length && !changements.meubles.length) { quitter(false); return; }
    A.agir(changements).then(function (r) {
      if (r.ok) { A.dire("Les places sont enregistrées : le mur et le téléphone les voient aussi."); quitter(true); }
      else if (r.erreur === "conflit") { A.dire("Le plan a changé ailleurs entre-temps (le mur ou le téléphone) : rien n'a été écrasé. Voici le plan à jour.", true); quitter(true); }
    });
  }
  // Une pastille (ou un appareil du bac) suit la souris ; lâchée hors de la maquette, elle retourne dans « À placer ».
  function saisir(ev, id, noeud) {
    if (!P || ev.button !== 0) return;
    ev.preventDefault();
    var m = A.moteur, t = A.tuileDe(id), a = P.appareils.filter(function (x) { return x.id === id; })[0], type = t ? t.type : a ? a.type : "prise";
    var z = P.places[id] ? P.places[id].z : (HAUTEUR[type] || 90), c = E.plan.cadre, lampe = type === "lampe" && !!t;
    noeud.setPointerCapture(ev.pointerId); noeud.classList.add("tenue");
    function dedans(e) { var r = m.el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; }
    function suivre(e, vite) {
      var s = dedans(e) ? m.sol(e.clientX, e.clientY, z) : null;
      if (!s) return false;
      var p = { x: Math.max(c[0], Math.min(c[2], s[0])), y: Math.max(c[1], Math.min(c[3], s[1])), z: z }, neuve = !P.places[id];
      P.places[id] = p; P.bouges[id] = true;
      if (neuve) { A.nourrir(); A.rendrePastilles(); } else if (lampe) m.bouger(id, p.x, p.y, p.z, vite); else m.redessine();
      return true;
    }
    function bouge(e) { suivre(e, true); }
    function lache(e) {
      noeud.removeEventListener("pointermove", bouge); noeud.removeEventListener("pointerup", lache); noeud.removeEventListener("pointercancel", lache);
      noeud.classList.remove("tenue");
      if (!suivre(e, false) && P.places[id]) { delete P.places[id]; P.bouges[id] = true; }
      A.nourrir(); A.rendre();
    }
    noeud.addEventListener("pointermove", bouge); noeud.addEventListener("pointerup", lache); noeud.addEventListener("pointercancel", lache);
  }
  // Un meuble non fixe sous le pointeur : il glisse au sol, dans le cadre. Rend vrai si le geste est pris (le moteur ne tourne pas).
  function prise(ev) {
    if (!P) return false;
    if (ev.button !== 0) return true;
    var m = A.moteur, s = m.sol(ev.clientX, ev.clientY, 0), rang = -1, c = E.plan.cadre;
    if (s) E.plan.meubles.forEach(function (x, i) { if (!x.fixe && x.boites.some(function (b) { return s[0] >= b[0] && s[0] <= b[2] && s[1] >= b[1] && s[1] <= b[3]; })) rang = i; });
    if (rang < 0) return false;      // dans le vide : on tourne la maquette, comme d'habitude
    var boites = E.plan.meubles[rang].boites, depart = boites.map(function (b) { return b.slice(0, 4); }), o = s;
    var x0 = Math.min.apply(null, depart.map(function (b) { return b[0]; })), y0 = Math.min.apply(null, depart.map(function (b) { return b[1]; })), x1 = Math.max.apply(null, depart.map(function (b) { return b[2]; })), y1 = Math.max.apply(null, depart.map(function (b) { return b[3]; }));
    m.el.setPointerCapture(ev.pointerId);
    function suivre(e, fin) {
      var q = m.sol(e.clientX, e.clientY, 0);
      if (q) {
        var dx = Math.max(c[0] - x0, Math.min(c[2] - x1, q[0] - o[0])), dy = Math.max(c[1] - y0, Math.min(c[3] - y1, q[1] - o[1]));
        boites.forEach(function (b, k) { b[0] = rond(depart[k][0] + dx); b[1] = rond(depart[k][1] + dy); b[2] = rond(depart[k][2] + dx); b[3] = rond(depart[k][3] + dy); });
        P.meubles[rang] = true;
      }
      m.refaire(!!fin);
    }
    function bouge(e) { suivre(e, false); }
    function lache(e) { m.el.removeEventListener("pointermove", bouge); m.el.removeEventListener("pointerup", lache); m.el.removeEventListener("pointercancel", lache); suivre(e, true); }
    m.el.addEventListener("pointermove", bouge); m.el.addEventListener("pointerup", lache); m.el.addEventListener("pointercancel", lache);
    return true;
  }
  function rendre() {
    var bandeau = D.vider(A.$("bandeau")), bac = D.vider(A.$("bac"));
    bandeau.hidden = bac.hidden = !P;
    if (!P) return;
    if (!A.peutAgir()) { quitter(false); return; }      // la maison n'est plus joignable : on sort, rien n'est envoyé
    A.$("titre-texte").textContent = "Maison · placer";
    var annuler = A.pilule("Annuler", "", "", function () { quitter(false); }), fini = A.pilule("Terminé", "", "or", terminer);
    bandeau.appendChild(D.icone("cadenas")); bandeau.appendChild(el("b", "", "Placer les lampes et les meubles"));
    bandeau.appendChild(el("span", "dim", "Faites glisser une pastille ou un meuble là où il est vraiment. La lumière se recalcule en suivant la souris."));
    bandeau.appendChild(annuler); bandeau.appendChild(fini);
    var reste = P.appareils.filter(function (a) { return !P.places[a.id]; });
    bac.appendChild(el("span", "", reste.length ? "À placer" : "Tout est placé"));
    reste.slice(0, 8).forEach(function (a) {
      var n = el("button", "pa place", null, D.icone(a.type)), ligne = el("span", "ap", null, n, el("b", "", a.nom));
      n.type = "button"; n.addEventListener("pointerdown", function (ev) { saisir(ev, a.id, n); });
      bac.appendChild(ligne);
    });
    if (reste.length > 8) bac.appendChild(el("span", "dim", "+" + (reste.length - 8)));
  }
  return { actif: actif, entrer: entrer, saisir: saisir, prise: prise, rendre: rendre, places: function () { return P ? P.places : null; }, enPlus: function () { return P ? P.appareils : []; } };
};
