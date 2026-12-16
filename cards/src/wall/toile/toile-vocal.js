  // ===== la conversation vocale (l'oreille d'Igor parle au cœur sans Home Assistant) =====
  // `/toile/etat` rend `vocal: {id, phase, demande}` (site/mur/ecoute.ts). Aucun écran de plus : le tour dit passe par LA page
  // d'une demande écrite. « ecoute » : une pastille « Igor écoute… » ; « demande » : la page s'ouvre avec la phrase entendue
  // (comme après un envoi au clavier) et les pièces arrivent au fil du tour (`en_cours`) ; « fin » : le plan publié fait foi
  // (les pièces déjà posées restent, rien ne se double) ; « echec » : l'erreur d'une demande écrite, avec « Réessayer ».
  // « silence » (« tais-toi ») : la réponse affichée se ferme. Chaque tour (son `id`) n'est traité qu'une fois, quel que
  // soit le nombre de relectures.
  var TOILE_VOCAL_ERREUR = "Igor n'a pas pu répondre. Réessayez dans un instant.";
  function toileEcoute(t) {
    var parent = t.fenetres && t.fenetres.racine && t.fenetres.racine.parentNode;
    if (!parent) return;
    var vieille = parent.querySelector(".pastille-dite");
    if (vieille) vieille.remove();
    var p = el("div", "pastille-dite", parent);
    p.setAttribute("role", "status");
    toileOeil(p, false);
    el("span", "", p, "Igor écoute…");
    t.vocalPastille = p;
    setTimeout(function () { p.remove(); }, 20000);
  }
  function toileVocalDebut(t, id, q) {
    if (t.vocalPastille) { t.vocalPastille.remove(); t.vocalPastille = null; }
    t.fermerDemande();
    if (t.b2 && t.b2.ouvert()) t.b2.fermer();
    toileConfirmerAnnuler();
    t.archiver();
    t.ecarter();
    t.vider(true);
    t.cle = null; t.plan = null; t.question = q; t.ici = true;
    t.garde = Infinity;
    t.montrerMode("toile");
    t.dem.hidden = false;
    t.demQ.textContent = "« " + q + " »";
    t.demS.textContent = "dit à voix haute";
    t.composer(true);
    t.recentId = null;
    t.conversation.demande(q);
    t.envoi++;
    t.attendues++;
    t.vocalDemande = id;
    t.rapide = t.rapide || setInterval(function () { if (t.attendues) t.sonder(); else { clearInterval(t.rapide); t.rapide = null; } }, 1000);
  }
  function toileVocalFin(t) {
    t.attendues = Math.max(0, t.attendues - 1);
    if (!t.attendues && t.rapide) { clearInterval(t.rapide); t.rapide = null; }
  }
  // Rend vrai quand l'état a été entièrement traité ici (la suite de `appliquer` ne doit pas le refaire).
  function toileVocal(t, etat) {
    var v = etat.vocal;
    if (!v || typeof v !== "object" || typeof v.id !== "number" || (etat.mode !== "toile" && etat.mode !== "veille")) return false;
    var q = typeof v.demande === "string" ? v.demande : "";
    // « Tais-toi » (0.96.0) : la réponse d'Igor affichée ici se ferme, et l'on revient à l'accueil ; aucune page n'est
    // ouverte. Un écran que la personne regarde d'elle-même (rien demandé à Igor ici) ne bouge pas.
    if (v.phase === "silence") {
      if (t.vocalTaire !== v.id) {
        t.vocalTaire = v.id;
        if (t.vocalPastille) { t.vocalPastille.remove(); t.vocalPastille = null; }
        if (t.mode === "toile" && t.ici) t.accueil();
      }
      return true;
    }
    if (v.phase === "ecoute") {
      if (t.vocalEcoute !== v.id) { t.vocalEcoute = v.id; toileEcoute(t); }
      return false;
    }
    if (!q || (v.phase !== "demande" && v.phase !== "fin" && v.phase !== "echec")) return false;
    if (t.vocalDemande !== v.id && t.vocalFini !== v.id) toileVocalDebut(t, v.id, q);
    if (v.phase === "demande" || t.vocalFini === v.id) return false;
    // « fin » ou « echec » : une seule fois pour ce tour.
    t.vocalFini = v.id;
    toileVocalFin(t);
    var plan = v.phase === "fin" && etat.plan && typeof etat.plan === "object" ? etat.plan : null;
    if (!plan) {
      t.composer(false);
      t.conversation.fini();
      t.montrerErreur(TOILE_VOCAL_ERREUR, q);
      return true;
    }
    t.ecarte = null; t.ecarteSite = null;
    t.dernierSite = JSON.stringify(plan);
    if (typeof etat.recent_id === "string" && etat.recent_id) t.recentId = etat.recent_id;
    if (!t.conversation.publier(plan, q)) t.afficherPlan(plan, q);
    else t.conversation.ouvrir();
    t.resterIci();
    return true;
  }
