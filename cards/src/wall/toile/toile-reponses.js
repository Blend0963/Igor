  // ----- les boutons de réponse de la toile (croquis 128 B) -----
  // La suite d'une réponse d'Igor (2 à 4 boutons, contrat des pièces § 3) : posée juste au-dessus de la barre du
  // bas, à portée de doigt, valable 2 minutes (ensuite elle s'efface : les jetons ⚡ seraient périmés).
  var TOILE_REPONSES_MS = 120000;
  var TOILE_REPONSES_CSS = [
    ".vue { padding-bottom: 128px; }",
    ".suite { position: absolute; left: 0; right: 0; bottom: 12px; z-index: 12; display: flex; gap: 14px; flex-wrap: wrap; justify-content: center; }",
    ".suite .p-boutons { display: flex; gap: 14px; flex-wrap: wrap; justify-content: center; }",
    ".suite button { min-height: 88px; min-width: 64px; padding: 0 30px; font-size: 28px; border-radius: 44px; }",
    ".suite { gap: 18px; } .suite .p-boutons { gap: 18px; }"
  ].join("\n");
  function toileReponses(boite, boutons, ctx) {
    clearTimeout(boite.minuteurReponses);
    boite.replaceChildren();
    var l = Array.isArray(boutons) ? boutons.slice(0, 4) : [];
    if (!l.length) return;
    piecesDessinerBoutons(boite, l, ctx, null);
    boite.minuteurReponses = setTimeout(function () { boite.replaceChildren(); }, TOILE_REPONSES_MS);
  }
