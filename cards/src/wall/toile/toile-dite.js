  // ===== la réponse dite (tâche 14) =====
  // Un plan `source: "voix"` : Igor a répondu sur les enceintes. La phrase n'est jamais affichée (elle a été dite) ;
  // on ne montre que les images : une pastille de 8 s, puis chaque pièce dans sa fenêtre, à sa place gardée. Si la
  // conversation est ouverte, les pièces s'y ajoutent, sans la phrase. Rien ne part au mur sans pièce : un plan sans
  // pièce ne montre que la pastille.
  //   o : fenetres, conversation, parent (où poser la pastille), ouvrir(piece, rang) (sinon fenetres.ouvrir direct).
  var TOILE_DITE_MS = 8000;
  var TOILE_DITE_CSS = [
    ".pastille-dite { position: absolute; z-index: 80; left: 50%; top: 24px; transform: translateX(-50%); max-width: 90%; display: flex; align-items: center; gap: 16px; padding: 14px 30px; background: var(--t-card2); border: 1px solid var(--t-line); border-radius: 40px; font-size: 28px; white-space: nowrap; box-shadow: 0 8px 30px rgba(0,0,0,0.5); animation: fondu 0.3s both; }",
    ".pastille-dite .oeil { width: 30px; height: 30px; border-width: 3px; } .pastille-dite .oeil i { width: 10px; height: 10px; }"
  ].join("\n");
  function toileDite(plan, o) {
    o = o || {};
    var pieces = (Array.isArray(plan && plan.pieces) ? plan.pieces : []).slice(0, 3);
    var parent = o.parent || (o.fenetres && o.fenetres.racine && o.fenetres.racine.parentNode) || null;
    if (parent) {
      var vieille = parent.querySelector && parent.querySelector(".pastille-dite");
      if (vieille) vieille.remove();
      var p = el("div", "pastille-dite", parent);
      p.setAttribute("role", "status");
      toileOeil(p, false);
      el("span", "", p, "Igor vous répond sur les enceintes");
      setTimeout(function () { p.remove(); }, TOILE_DITE_MS);
    }
    if (o.conversation && o.conversation.ouverte) { o.conversation.ajouterDites(pieces); return; }
    pieces.forEach(function (piece, i) {
      if (!piece || typeof piece !== "object") return;
      if (typeof o.ouvrir === "function") o.ouvrir(piece, i);
      else if (o.fenetres) o.fenetres.ouvrir(piece, toileTitre(piece), { recent_id: null, rang: i });
    });
  }
