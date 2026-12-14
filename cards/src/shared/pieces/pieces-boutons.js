  // ----- les boutons d'une pièce et de la suite (contrat v1, § 3) -----
  // ⚡ action : POST <ctx.agir> {jeton} ; une action lourde répond {ok: false, confirmer} : la question est
  //   posée ici, et le même jeton repart avec confirme: true et le nonce de la réponse (30 s ; sans lui, le serveur
  //   repose la question). Le bouton ne porte jamais de commande.
  // ✦ demande : son texte part comme le message suivant de la personne (ctx.envoyer).
  // local : l'écran agit seul (ctx.local, par exemple changer le lieu d'une météo).
  // ouvrir : l'écran ouvre une de ses vues (ctx.ouvrir), sinon le bouton est grisé.
  // ctx : { agir: url, envoyer(texte), local(cible), ouvrir(cible), etats(liste) } ; tout est facultatif.
  var PIECES_ERREURS = {
    404: "Ce bouton n'est plus valable.", 403: "Ce n'est pas permis ici.", 429: "Trop de touches : attendez un peu.",
    502: "La maison ne répond pas.", 400: "Demande refusée.", 401: "Session expirée.", 0: "Le site ne répond pas."
  };
  function piecesErreur(r) {
    if (r.status === 403 && r.corps && r.corps.error === "clé absente") return "La clé n'est pas là.";
    return PIECES_ERREURS[r.status] || "L'action n'a pas abouti.";
  }
  // Touché un bouton ⚡ : rend une promesse, montre l'issue dans `etat` (un span), pose la confirmation au besoin.
  function piecesAgir(ctx, jeton, ligne, etat, confirme) {
    if (!ctx || !ctx.agir) { etat.textContent = "Pas d'action possible ici."; etat.className = "p-etat err"; return Promise.resolve(false); }
    etat.textContent = "…"; etat.className = "p-etat";
    var corps = { jeton: jeton };
    if (confirme) { corps.confirme = true; if (typeof confirme === "string") corps.nonce = confirme; }
    return piecesDemander(ctx.agir, corps).then(function (r) {
      var b = r.corps || {};
      if (r.status === 200 && b.ok) {
        // 0.90.2 : un toucher réussi ne produit aucun texte (seuls les échecs parlent).
        etat.textContent = ""; etat.className = "p-etat";
        if (Array.isArray(b.etats) && ctx.etats) { try { ctx.etats(b.etats); } catch (e) { igorFault(null, e); } }
        return true;
      }
      if (r.status === 200 && b.ok === false && typeof b.confirmer === "string") {
        etat.textContent = "";
        var q = el("span", "p-confirmer", ligne);
        el("span", "p-etat", q, piecesTexte(b.confirmer, 160) + " ");
        var oui = el("button", "oui", q, "Confirmer"); oui.type = "button";
        var non = el("button", "", q, "Annuler"); non.type = "button";
        non.addEventListener("click", function () { q.remove(); etat.textContent = "Rien n'a été fait."; });
        oui.addEventListener("click", function () { q.remove(); piecesAgir(ctx, jeton, ligne, etat, typeof b.nonce === "string" ? b.nonce : true); });
        return false;
      }
      etat.textContent = piecesErreur(r); etat.className = "p-etat err";
      return false;
    });
  }
  // Dessine une rangée de boutons dans `parent` ; `piece` (facultative) donne sa péremption (vit_jusqua).
  function piecesDessinerBoutons(parent, boutons, ctx, piece) {
    boutons = (Array.isArray(boutons) ? boutons : []).slice(0, 4);
    if (!boutons.length) return null;
    ctx = ctx || {};
    var ligne = el("div", "p-boutons", parent);
    var etat = el("span", "p-etat", null);
    var jusqua = piece && typeof piece.vit_jusqua === "number" ? piece.vit_jusqua : 0;
    boutons.forEach(function (b) {
      if (!b || typeof b !== "object") return;
      var genre = b.genre, n = el("button", genre === "action" || genre === "demande" ? genre : "", ligne, piecesTexte(b.libelle, 40));
      n.type = "button";
      if (genre === "action" && typeof b.jeton === "string") {
        n.addEventListener("click", function () {
          if (jusqua && Date.now() > jusqua) { etat.textContent = "Ce bouton n'est plus valable."; etat.className = "p-etat err"; n.disabled = true; return; }
          n.disabled = true;
          piecesAgir(ctx, b.jeton, ligne, etat, false).then(function () { n.disabled = false; });
        });
      } else if (genre === "demande" && typeof b.texte === "string") {
        if (!ctx.envoyer) n.disabled = true;
        n.addEventListener("click", function () { if (ctx.envoyer) ctx.envoyer(piecesTexte(b.texte, 200)); });
      } else if (genre === "local") {
        n.addEventListener("click", function () { if (ctx.local) ctx.local(b.cible || {}); });
      } else if (genre === "ouvrir") {
        if (!ctx.ouvrir) n.disabled = true;
        n.addEventListener("click", function () { if (ctx.ouvrir) ctx.ouvrir(b.cible || {}); });
      } else n.disabled = true;
    });
    ligne.appendChild(etat);
    return ligne;
  }
