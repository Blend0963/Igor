  // ----- la réponse d'Igor autour de la maquette (croquis 193) -----
  // Une réponse sans pièce (une commande, un mot) : la question, la phrase en grand, la maison qui montre le résultat, les
  // boutons de suite et « Ce qui a changé ». Ces lignes comparent les états lus avant la demande à ceux d'après : rien n'est
  // déduit de la phrase. Une réponse avec des pièces garde la page de conversation.
  var TOILE_REPONSE_PLAN_CSS = [
    ".vue > .trou, .vue > .change { display: none; }",
    ":host([data-reponse-plan]) .haut > *:not(.fermer-conv):not(.statut) { visibility: hidden; }",
    ".vue.avec-plan { gap: 0; padding: 150px 48px 40px; } .vue.avec-plan > * { flex: none; } .vue.avec-plan > .dem:not([hidden]), .vue.avec-plan > .dem:not([hidden]) > div { display: contents; }",
    ".vue.avec-plan .dem .q { order: 1; font-size: 27px; line-height: normal; color: #a29c92; } .vue.avec-plan .dem .s { order: 8; margin: 24px 0 0; font-size: 21px; }",
    ".vue.avec-plan > .phrase { order: 2; box-sizing: border-box; min-height: 256px; margin: 22px 0 0; font: 300 54px/1.2 var(--t-font); } .vue.avec-plan > .phrase.longue { font-size: 40px; }",
    ".vue.avec-plan > .trou { order: 3; display: block; height: 840px; margin: 0 -48px 30px; }",
    ".vue.avec-plan > .suite { order: 4; position: static; justify-content: flex-start; margin: 0 0 20px; } .vue.avec-plan > .suite:empty { display: none; } .vue.avec-plan > .suite .p-boutons { justify-content: flex-start; gap: 16px; } .vue.avec-plan > .suite button { height: 72px; min-height: 72px; padding: 0 30px; border-radius: 36px; font-size: 25px; font-weight: 500; } .vue.avec-plan > .suite button::before { content: none; }",
    ".vue.avec-plan > .change:not([hidden]) { order: 5; display: block; padding: 24px 30px; " + MATIERE.carte + " } .change .et { margin-bottom: 10px; font-size: 18px; " + MATIERE.etiquette + " }",
    ".change .li { display: flex; align-items: center; gap: 24px; min-height: 92px; } .change .li + .li { box-shadow: 0 -1px rgba(255,255,255,.055); } .change .ic { width: 56px; height: 56px; border-radius: 18px; display: grid; place-items: center; flex: none; color: rgb(var(--c,200,194,184)); background: rgba(var(--c,200,194,184),.13); } .change .ic svg.i-t { width: 32px; height: 32px; }",
    ".change .tx { flex: 1; min-width: 0; } .change .tx b { display: block; font-weight: 500; font-size: 27px; color: #ece7de; } .change .tx i { font-style: normal; font-size: 22px; color: #a29c92; } .change .va { font: 300 29px var(--t-num); font-variant-numeric: tabular-nums; color: #c9c3b8; }",
    ".vue.avec-plan > .avant { order: 9; margin-top: 30px; } .vue.avec-plan > .pile { display: none; }"
  ].join("\n");
  function toileReponsePlan(t) {
    var trou = el("div", "trou", t.vue), carte = el("div", "change", t.vue), avant = null, dessine = "";
    carte.hidden = true;
    function plan() { return t.veille && t.veille.plan; }
    function lignes() {
      if (!t.vue.classList.contains("avec-plan") || !avant) return;
      var l = plan().change(avant).slice(0, 4), cle = JSON.stringify(l);
      if (cle === dessine) return;
      dessine = cle; carte.replaceChildren(); carte.hidden = !l.length;
      if (!l.length) return;
      el("div", "et", carte, "Ce qui a changé");
      l.forEach(function (x) {
        var n = el("div", "li", carte); if (x.couleur) n.style.setProperty("--c", x.couleur);
        toileTrait(x.icone, el("span", "ic", n));
        var tx = el("span", "tx", n); el("b", "", tx, x.nom); el("i", "", tx, x.avant + " avant");
        el("span", "va", n, x.apres);
      });
    }
    function quitter() { if (!t.vue.classList.contains("avec-plan")) return; t.vue.classList.remove("avec-plan"); delete t.dataset.reponsePlan; carte.hidden = true; dessine = ""; if (trou.contains(plan().el)) plan().cacher(); }
    return {
      // Au départ d'une demande : l'état de la maison à cet instant.
      demande: function () { quitter(); avant = plan() ? plan().photo() : null; },
      // La réponse est là : la maquette vient si elle n'a pas de pièce et si la maison a un plan.
      montrer: function (p) {
        var oui = !!plan() && plan().a() && !(Array.isArray(p.pieces) && p.pieces.length) && !!t.phrase.textContent;
        if (!oui) { quitter(); return; }
        t.vue.classList.add("avec-plan"); t.dataset.reponsePlan = "";
        t.phrase.classList.toggle("longue", t.phrase.textContent.length > 130);
        t.vue.scrollTop = 0;
        plan().poser(trou, "reponse");
        lignes();
        setTimeout(function () { t.lireMaison(); }, 900);
      },
      lignes: lignes, quitter: quitter
    };
  }
