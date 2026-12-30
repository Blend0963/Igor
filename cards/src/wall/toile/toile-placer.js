  // ----- « Placer » (croquis 193) : mettre les lampes, les appareils et les meubles là où ils sont vraiment -----
  // Une pastille se glisse sur la maquette, la lumière suit le doigt ; hors du plan, elle retourne au bac. Un meuble se
  // glisse et se tourne ; les murs, la cuisine et la salle de bain (`fixe`) ne bougent pas. « Terminé » enregistre
  // (PUT /toile/plan, le propriétaire seulement), « Annuler » remet tout comme avant.
  var TOILE_PLACER_HAUTEURS = [["Au plafond", 165], ["Posée", 90], ["Au sol", 20]];
  var TOILE_PLACER_CSS = [
    ".ecrans .pan.placer { padding: 0; overflow: hidden; -webkit-mask-image: none; mask-image: none; }",
    ".placer .tete-page { position: absolute; left: 48px; right: 48px; top: 52px; } .placer .trou { position: absolute; left: 0; right: 0; top: 240px; height: 980px; }",
    ".seg-p { display: flex; padding: 7px; border-radius: 40px; " + MATIERE.segment + " } .seg-p button { flex: 1; min-width: 0; min-height: 0; height: 62px; padding: 0; text-align: center; font: 400 25px var(--t-font); border-radius: 33px; color: #a29c92; background: transparent; border: 0; box-shadow: none; } .seg-p button.on { " + MATIERE.segmentChoisi + " color: #ece7de; }",
    ".placer > .seg-p { position: absolute; left: 48px; right: 48px; top: 158px; }",
    ".placer .bas-p { position: absolute; left: 48px; right: 48px; top: 1240px; display: flex; flex-direction: column; gap: 20px; z-index: 2; } .placer .bas-p > div { padding: 22px 28px; " + MATIERE.carte + " } .placer .p-bac { min-height: 196px; } .placer .p-choix { min-height: 210px; }",
    ".placer .et { font-size: 18px; " + MATIERE.etiquette + " } .placer .dit { font-size: 25px; line-height: 1.4; margin-top: 14px; color: #c9c3b8; }",
    ".placer .p-reste { display: flex; align-items: center; gap: 34px; margin: 16px -28px 0; padding: 0 28px; overflow-x: auto; scrollbar-width: none; } .placer .p-reste .fini { font-size: 25px; line-height: 88px; color: #a29c92; }",
    ".bac { flex: none; display: flex; align-items: center; gap: 18px; font-size: 26px; cursor: grab; padding: 6px 26px 6px 6px; border-radius: 50px; background: rgba(255,255,255,.045); touch-action: pan-x; } .bac > span { width: 76px; height: 76px; border-radius: 50%; display: grid; place-items: center; color: #1a1408; background: radial-gradient(circle at 40% 30%,#fff3d8,rgb(var(--c))); }",
    ".placer .l { display: flex; align-items: center; justify-content: space-between; } .placer .l.app { margin-bottom: 20px; } .placer .nom { font: 300 38px var(--t-font); } .placer .ou { font-size: 25px; margin-left: 10px; color: #a29c92; }"
  ].join("\n");
  function toilePlacer(pan, toile, p, retour) {
    pan.classList.add("placer");
    var tete = el("div", "tete-page", pan); el("h2", "", tete, "Placer");
    var droite = el("span", "etat", tete), etat = el("span", "p-etat", droite), bAnnule = el("button", "pil annule", droite, "Annuler"), bFini = el("button", "pil fort fini", droite, "Terminé");
    var seg = el("div", "seg-p", pan), trou = el("div", "trou", pan), bas = el("div", "bas-p", pan), bac = el("div", "p-bac", bas), choix = el("div", "p-choix", bas);
    [bAnnule, bFini].forEach(function (b) { b.type = "button"; });
    var outil = "appareils", choisi = null, meuble = null, garde = null, prochaine = 0, dehors = false, ouvert = false;
    var glisser = mouvementSelecteur();
    var segs = [["appareils", "Lampes et appareils"], ["meubles", "Meubles"]].map(function (x) {
      var b = el("button", "", seg, x[1]); b.type = "button"; b.dataset.o = x[0];
      b.addEventListener("click", function () { outil = x[0]; meuble = null; choisir(null); });
      return b;
    });
    function cadre() { return p.plan().cadre; }
    function entre(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function piece(x, y) { var l = (p.plan().pieces || []).filter(function (r) { return x > r.boite[0] && x < r.boite[2] && y > r.boite[1] && y < r.boite[3]; })[0]; return l ? l.nom : ""; }
    function dire(t) { var o = choix.querySelector(".ou"); if (o) o.textContent = t; }
    function lampe(id) { return p.appareils()[id] && p.appareils()[id].domaine === "light"; }
    function poserSous(id, e, dec) {
      var o = p.places()[id], s = o && p.moteur().sol(e.clientX, e.clientY, o.z), c = cadre();
      if (!s) return;
      o.x = entre(s[0] + dec[0], c[0] + 24, c[2] - 23); o.y = entre(s[1] + dec[1], c[1] + 18, c[3] - 22);
      dehors = Math.hypot(o.x - s[0] - dec[0], o.y - s[1] - dec[1]) > 130;
      if (lampe(id) && !prochaine) prochaine = requestAnimationFrame(function () { prochaine = 0; if (p.places()[id]) p.moteur().bouger(id, o.x, o.y, o.z, true); });
      p.moteur().redessine();
      dire(dehors ? "lâchez pour le retirer" : piece(o.x, o.y));
    }
    function lacher(id) {
      cancelAnimationFrame(prochaine); prochaine = 0;
      var o = p.places()[id];
      if (dehors) { delete p.places()[id]; dehors = false; choisi = null; }
      else if (o && lampe(id)) p.moteur().bouger(id, o.x, o.y, o.z, false);
      choisir(choisi);
    }
    // Une pastille posée : le doigt la prend où il la touche, sans la faire sauter sous lui.
    function saisir(id, noeud, e) {
      if (outil !== "appareils") return;
      choisir(id);
      var o = p.places()[id], s = p.moteur().sol(e.clientX, e.clientY, o.z), dec = [o.x - s[0], o.y - s[1]];
      noeud.setPointerCapture(e.pointerId);
      suivre(noeud, e, function (ev) { poserSous(id, ev, dec); }, function () { lacher(id); });
    }
    function suivre(noeud, e, bouge, fin) {
      function mv(ev) { if (ev.pointerId === e.pointerId) bouge(ev); }
      function f(ev) { if (ev.pointerId !== e.pointerId) return; ["pointermove", "pointerup", "pointercancel"].forEach(function (n) { noeud.removeEventListener(n, n === "pointermove" ? mv : f); }); fin(ev); }
      noeud.addEventListener("pointermove", mv); noeud.addEventListener("pointerup", f); noeud.addEventListener("pointercancel", f);
    }
    function duBac(id, parent) {
      var a = p.appareils()[id], b = el("div", "bac", parent);
      b.dataset.entite = id; b.style.setProperty("--c", a.domaine === "light" ? (a.teinteVue || [255, 196, 130]).join(",") : planTeinte(a));
      planDessin(a, el("span", "", b)); b.appendChild(document.createTextNode(a.nom));
      b.addEventListener("pointerdown", function (e) {
        var parti = false, c = cadre(), z = a.domaine === "light" ? 165 : a.domaine === "vacuum" ? 20 : 90;
        if (e.pointerType !== "touch") b.setPointerCapture(e.pointerId);
        b.style.opacity = .35;
        suivre(b, e, function (ev) {
          var s = p.moteur().sol(ev.clientX, ev.clientY, z);
          if (!s) return;
          if (!parti && s[1] < c[3] - 10 && s[1] > c[1] - 12) { parti = true; p.places()[id] = { x: s[0], y: s[1], z: z }; choisi = id; p.relire(); }
          if (parti) poserSous(id, ev, [0, 0]);
        }, function () { b.style.opacity = 1; if (parti) lacher(id); });
      });
    }
    function choisir(id) {
      choisi = id;
      p.relire();
      segs.forEach(function (b) { b.classList.toggle("on", b.dataset.o === outil); if (b.dataset.o === outil) glisser(seg, b, outil); });
      bac.replaceChildren(); choix.replaceChildren();
      if (outil === "meubles") {
        el("div", "et", bac, "Les murs"); el("div", "dit", bac, "Les murs, la cuisine et la salle de bain viennent de votre plan : ils ne bougent pas ici.");
        if (meuble === null) { el("div", "et", choix, "Un meuble"); el("div", "dit", choix, "Touchez un meuble et faites-le glisser."); return; }
        var lm = el("div", "l", choix); el("span", "nom", lm, p.plan().meubles[meuble].nom);
        var bt = el("button", "pil tourne", lm); bt.type = "button"; toileTrait("repetition", bt); bt.appendChild(document.createTextNode("Tourner"));
        bt.addEventListener("click", tourner);
        return;
      }
      el("div", "et", bac, "À placer · faites glisser sur le plan");
      var reste = el("div", "p-reste", bac), l = p.ordre().filter(function (x) { return !p.places()[x]; });
      if (!l.length) el("span", "fini", reste, "Tout est placé. Un nouvel appareil de la maison apparaîtra ici.");
      l.forEach(function (x) { duBac(x, reste); });
      var o = id && p.places()[id];
      if (!o) { el("div", "et", choix, "Un appareil"); el("div", "dit", choix, "Faites glisser une pastille là où elle est vraiment. La lumière se recalcule en suivant votre doigt."); return; }
      var la = el("div", "l app", choix), g = el("span", "", la); el("span", "nom", g, p.appareils()[id].nom); el("span", "ou", g, piece(o.x, o.y));
      var br = el("button", "pil retire", la, "Retirer"); br.type = "button";
      br.addEventListener("click", function () { delete p.places()[id]; choisir(null); });
      var sh = el("div", "seg-p", choix);
      TOILE_PLACER_HAUTEURS.forEach(function (h) {
        var b = el("button", o.z === h[1] ? "on" : "", sh, h[0]); b.type = "button";
        b.addEventListener("click", function () { o.z = h[1]; choisir(id); });
      });
    }
    // ----- les meubles -----
    function boiteDe(g) { var l = p.plan().meubles[g].boites; function m(f, k) { return Math[f].apply(null, l.map(function (b) { return b[k]; })); } return [m("min", 0), m("min", 1), m("max", 2), m("max", 3), m("max", 5)]; }
    function bouger(g, dx, dy) {
      var b = boiteDe(g), c = cadre();
      dx = Math.max(c[0] + 48 - b[0], Math.min(c[2] - 47 - b[2], dx)); dy = Math.max(c[1] + 48 - b[1], Math.min(c[3] - 48 - b[3], dy));
      p.plan().meubles[g].boites.forEach(function (m) { m[0] += dx; m[2] += dx; m[1] += dy; m[3] += dy; });
    }
    function tourner() {
      var b = boiteDe(meuble), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
      p.plan().meubles[meuble].boites.forEach(function (m) { var a = m.slice(0, 4); m[0] = cx - (a[3] - cy); m[2] = cx - (a[1] - cy); m[1] = cy + (a[0] - cx); m[3] = cy + (a[2] - cx); });
      bouger(meuble, 0, 0); p.moteur().refaire(true);
    }
    function prise(e) {
      if (outil !== "meubles") return false;
      var q = p.moteur(), g = -1;
      p.plan().meubles.forEach(function (x, i) {
        if (x.fixe) return;
        var b = boiteDe(i);
        [0, b[4] * .5, b[4]].forEach(function (z) { var s = q.sol(e.clientX, e.clientY, z); if (s && s[0] > b[0] - 8 && s[0] < b[2] + 8 && s[1] > b[1] - 8 && s[1] < b[3] + 8) g = i; });
      });
      if (g < 0) return false;
      meuble = g; choisir(null);
      var av = q.sol(e.clientX, e.clientY);
      q.el.setPointerCapture(e.pointerId);
      suivre(q.el, e, function (ev) { var s = q.sol(ev.clientX, ev.clientY); if (!s) return; bouger(g, s[0] - av[0], s[1] - av[1]); av = s; q.refaire(false); }, function () { if (p.moteur() === q) q.refaire(true); });
      return true;
    }
    // ----- entrer, garder, remettre -----
    function photo() { return { o: JSON.stringify(p.places()), m: p.plan().meubles.map(function (x) { return x.boites.map(function (b) { return b.slice(0, 4); }); }) }; }
    function remettre(f) {
      var o = JSON.parse(f.o), l = p.places();
      Object.keys(l).forEach(function (k) { delete l[k]; }); Object.assign(l, o);
      p.plan().meubles.forEach(function (x, i) { x.boites.forEach(function (b, k) { f.m[i][k].forEach(function (n, j) { b[j] = n; }); }); });
      if (p.moteur()) p.moteur().refaire(true);
    }
    function dit(t, err) { etat.textContent = t; etat.className = "p-etat" + (err ? " err" : ""); }
    function sortir() { ouvert = false; garde = null; choisi = null; meuble = null; p.confier(null); }
    bAnnule.addEventListener("click", function () { retour(); });
    bFini.addEventListener("click", function () {
      if (!garde || bFini.disabled) return;
      var f = photo();
      bFini.disabled = true; dit("");
      toile.demander_(toile.api + "/toile/plan", { method: "PUT", headers: { "Content-Type": "application/json", "X-Igor-Site": "1" }, body: JSON.stringify({ rev: p.revision(), emplacements: p.places(), meubles: f.m }) }).then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).then(function (j) {
        bFini.disabled = false;
        p.garde(j.rev);
        if (!ouvert) return;
        sortir(); retour();
      }).catch(function (s) {
        bFini.disabled = false;
        dit(s === 403 ? "Réservé au propriétaire d'Igor." : s === 409 ? "Le plan a changé : annulez, puis recommencez." : "Pas enregistré. Réessayez.", true);
        if (s === 409 && ouvert) garde.perime = true;
      });
    });
    return {
      trou: trou, api: { saisir: saisir, prise: prise, choisi: function () { return choisi; }, outil: function () { return outil; } },
      ouvrir: function () { garde = photo(); outil = "appareils"; meuble = null; ouvert = true; dit(""); p.confier(this.api); choisir(null); },
      // Quitter sans « Terminé » (Annuler, la barre, cinq minutes sans toucher) : tout est remis.
      quitter: function () { if (!ouvert) return; var perime = garde.perime; if (p.plan()) remettre(garde); sortir(); if (perime) p.relirePlan(); }
    };
  }
