  // ===== la conversation plein écran (tâche 13) =====
  // Une demande faite ici ouvre la conversation : elle couvre tout sauf la barre du bas, montre la question, « Igor
  // regarde… » et une silhouette grise, puis les pièces au fur et à mesure que le cœur les compose (la page relit
  // /toile/etat chaque seconde, `en_cours`) ; la publication finale n'ajoute que ce qui manque et ne refait rien.
  // Affiner : une pièce qui reprend l'id d'une pièce d'un échange d'avant porte le badge « recomposée » ; l'ancienne
  // reste, repliée en une ligne, dans le fil au-dessus. Sous chaque pièce : Épingler, Plein écran, Envoyer au téléphone
  // (quand on sait où). Repliée par la croix, ou après 2 min sans geste. L'affichage d'une pièce (cadre, badge, croix,
  // glissement) reste celui de la toile : ce morceau pose le cadre de la conversation, pas les pièces.
  //   ctx : tete (où va la croix), pile, phrase, poser(piece, rang, plan, opts) → entrée, remplacer(entree, piece),
  //         ids() (les ids des pièces des échanges d'avant), garder(plan, question), replier().
  var TOILE_CONVERSATION_MS = 120000;
  var TOILE_CONVERSATION_CSS = [
    // Sans fond propre : l'accueil est caché pendant une réponse, et la lueur de la maison (croquis 177) reste visible.
    ".vue { z-index: 70; left: 0; right: 0; top: 0; padding: 170px 48px 16px; }",
    ".haut { z-index: 71; }",
    // Pendant qu'Igor répond, sa zone (260 px) couvre le bas : la fin de la réponse se fait défiler au-dessus.
    ":host([data-ecoute=parle]) .vue { padding-bottom: 148px; } :host([data-ecoute=parle]) .vue { -webkit-mask-image: linear-gradient(to bottom, transparent 112px, #000 168px); mask-image: linear-gradient(to bottom, transparent 112px, #000 168px); }",
    ".haut .fermer-conv { flex: none; width: 72px; height: 72px; border-radius: 50%; " + MATIERE.rond + " display: grid; place-items: center; font-size: 30px; padding: 0; }",
    ".regarde { flex: none; display: flex; align-items: center; gap: 14px; color: var(--t-dim); font-size: 26px; }",
    ".regarde .oeil { width: 28px; height: 28px; border-width: 3px; } .regarde .oeil i { width: 9px; height: 9px; }",
    ".pile .silhouette { height: 520px; flex: none; " + MATIERE.creux + " opacity: 0.45; animation: brille 1.6s ease-in-out infinite; }",
    "@keyframes brille { 50% { opacity: 0.9; } } @media (prefers-reduced-motion: reduce) { .pile .silhouette { animation: none; } }",
    ".piece .p-actions { flex: none; display: flex; gap: 16px; flex-wrap: wrap; padding: 0 28px 26px; }",
    ".piece .p-actions button { min-height: 64px; padding: 0 26px; font-size: 24px; font-weight: 500; border-radius: 32px; " + MATIERE.pilule + " }",
    ".piece .p-actions button.on { " + MATIERE.actif + " }",
    ".piece .p-actions .p-etat { align-self: center; color: var(--t-dim); font-size: 22px; }",
    ".piece .badge.recomposee { color: var(--t-amber); }",
    "@media (prefers-reduced-motion: reduce) { .pile .silhouette { animation: none; } }"
  ].join("\n");

  // Où une pièce se trouve (pour « Envoyer au téléphone ») : le bout de l'itinéraire, sinon le centre de la carte.
  function toilePiecePosition(piece) {
    var d = piece && piece.donnees && typeof piece.donnees === "object" ? piece.donnees : {};
    var ok = function (v, m) { return typeof v === "number" && isFinite(v) && Math.abs(v) <= m; };
    var it = d.itineraire;
    if (it && Array.isArray(it.tracé) && it.tracé.length) {
      var seg = it.tracé[it.tracé.length - 1], c = seg && Array.isArray(seg.coords) ? seg.coords[seg.coords.length - 1] : null;
      if (c && ok(c[0], 180) && ok(c[1], 90)) return { lat: c[1], lon: c[0], nom: it.a ? String(it.a).slice(0, 80) : undefined };
    }
    var c2 = d.centre;
    if (c2 && ok(c2.lat, 90) && ok(c2.lon, 180)) return { lat: c2.lat, lon: c2.lon };
    return null;
  }

  // Un texte coupé à la fin d'un mot, jamais au milieu (« … 20 »), avec « … ».
  function toileCouper(s, n) {
    s = String(s == null ? "" : s);
    if (s.length <= n) return s;
    var c = s.slice(0, n), i = c.lastIndexOf(" ");
    if (i > n * 0.5) c = c.slice(0, i);
    var o = c.lastIndexOf("(");
    if (o >= 0 && c.indexOf(")", o) < 0) c = c.slice(0, o);
    return c.replace(/[\s,;:(\[—–-]+$/, "") + "…";
  }
  function toileNorm(s) { return String(s == null ? "" : s).replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").toLowerCase().replace(/[^a-z0-9à-ÿ]+/g, " ").trim(); }
  // La phrase du plan est-elle reprise par une pièce texte du même plan ? Alors on ne l'affiche pas deux fois.
  function toilePhraseDoublon(plan) {
    var p = toileNorm(plan && plan.phrase).slice(0, 80);
    if (p.length < 12) return false;
    return (Array.isArray(plan.pieces) ? plan.pieces : []).some(function (x) {
      if (!x || x.type !== "texte") return false;
      var c = (x.ref && x.ref.corps) || x.corps || (x.donnees && x.donnees.corps) || "";
      return toileNorm(c).indexOf(p) >= 0;
    });
  }

  // Le même tour ? Le site republie le plan sous une autre forme (champ « source », jetons refaits) : on le reconnaît à
  // ses pièces (mêmes identifiants, dans le même ordre) et à sa phrase, jamais à son texte JSON.
  function toilePlanMeme(a, b) {
    if (!a || !b) return false;
    var ids = function (p) { return (Array.isArray(p.pieces) ? p.pieces : []).map(function (x) { return x && x.id; }).join(","); };
    return ids(a) === ids(b) && toileNorm(a.phrase) === toileNorm(b.phrase);
  }

  // « Ouvre-moi une carte » : la réponse entière tient en une carte sans trajet, nouvelle dans le fil. Avec un texte à
  // côté, la carte reste dans le fil : ouvrir l'Explorer replierait la conversation et le texte avec elle.
  function toileCarteSeule(pieces, avant) {
    var p = pieces.length === 1 ? pieces[0] : null;
    return !!p && p.type === "explorer" && avant.indexOf(p.id) < 0 && !/itineraire/.test(JSON.stringify(p));
  }

  class ConversationMur {
    constructor(parent, ctx) {
      this.parent = parent; this.ctx = ctx || {};
      this.ouverte = false; this.tour = null; this.minuteur = null;
      this.croix = el("button", "fermer-conv", this.ctx.tete); toileTrait("croix", this.croix); this.croix.type = "button";
      this.croix.setAttribute("aria-label", "Fermer la conversation");
      this.croix.hidden = true;
      this.croix.addEventListener("click", () => this.replier());
      this.regarde = el("div", "regarde", null);
      toileOeil(this.regarde, false);
      el("span", "", this.regarde, "Igor regarde…");
      this.regarde.hidden = true;
      parent.insertBefore(this.regarde, this.ctx.phrase);
    }
    // Elle reste ouverte tant qu'on touche ; 2 min sans geste la replient.
    ouvrir() {
      this.ouverte = true;
      this.croix.hidden = false;
      this.geste();
    }
    geste() {
      if (!this.ouverte) return;
      clearTimeout(this.minuteur);
      this.minuteur = setTimeout(() => {
        // Un minuteur qui tourne garde la toile (comme avant) : on attend 2 min de plus.
        if (this.ctx.occupe && this.ctx.occupe()) { this.geste(); return; }
        this.replier();
      }, TOILE_CONVERSATION_MS);
    }
    // La croix, ou 2 min : tout part (les échanges sont aux Récents), la toile revient à l'accueil.
    replier() {
      if (!this.ouverte) return;
      this.remettre();
      if (typeof this.ctx.replier === "function") this.ctx.replier();
    }
    // Rien n'est ouvert (verrou, Accueil, mode qui change) : on oublie sans rien demander.
    remettre() {
      clearTimeout(this.minuteur); this.minuteur = null;
      this.ouverte = false; this.tour = null; this.dites = null;
      this.croix.hidden = true; this.regarde.hidden = true;
    }
    // Une question posée : « Igor regarde… » et la silhouette, jusqu'à la première pièce.
    demande(question) {
      this.ouverte = true; this.croix.hidden = false;
      clearTimeout(this.minuteur); this.minuteur = null; // tant qu'Igor répond, rien ne replie
      this.tour = { question: question, ids: new Map(), n: 0, vu: false };
      this.regarde.hidden = false;
      this.ctx.pile.replaceChildren();
      var s = el("div", "attente silhouette", this.ctx.pile, "Igor réfléchit…");
      s.setAttribute("role", "status");
    }
    silhouette() { var s = this.ctx.pile.querySelector(".silhouette"); if (s) s.remove(); }
    // Les pièces de `en_cours` : seules celles dont l'id est nouveau s'ajoutent.
    ajouterPieces(enCours) {
      if (!this.tour || !enCours || !Array.isArray(enCours.pieces)) return 0;
      var avant = this.ctx.ids ? this.ctx.ids() : [], ajoutees = 0;
      enCours.pieces.slice(0, 3).forEach((p) => {
        if (!p || typeof p !== "object" || typeof p.id !== "string" || this.tour.ids.has(p.id)) return;
        this.silhouette();
        var e = this.ctx.poser(p, this.tour.n++, { niveau: 2 }, { recomposee: avant.indexOf(p.id) >= 0 });
        this.tour.ids.set(p.id, e);
        ajoutees++;
      });
      return ajoutees;
    }
    // La fin du tour : le plan fait foi. Ce qui est déjà là reste (refait seulement si son contenu a changé), ce qui
    // manque s'ajoute, ce que le plan n'a pas retenu part. Faux quand aucune pièce n'était arrivée : la toile
    // affiche alors le plan comme d'habitude.
    publier(plan, question) {
      var tour = this.tour;
      if (!tour || !tour.ids.size) return false;
      var avant = this.ctx.ids ? this.ctx.ids() : [];
      var pieces = (Array.isArray(plan.pieces) ? plan.pieces : []).slice(0, 3);
      var gardes = {};
      pieces.forEach((p, i) => {
        var id = p && typeof p.id === "string" ? p.id : null;
        var e = id ? tour.ids.get(id) : null;
        if (e) {
          if (JSON.stringify(e.piece) !== JSON.stringify(p)) e = this.ctx.remplacer(e, p);
          gardes[id] = e; tour.ids.set(id, e);
        } else {
          this.silhouette();
          var n = this.ctx.poser(p, i, plan, { recomposee: id !== null && avant.indexOf(id) >= 0 });
          if (id) { tour.ids.set(id, n); gardes[id] = n; }
        }
      });
      tour.ids.forEach((e, id) => { if (!gardes[id]) this.ctx.oter(e); });
      this.silhouette();
      this.regarde.hidden = true;
      this.tour = null;
      this.ctx.garder(plan, question);
      if (toileCarteSeule(pieces, avant)) this.ouvrirCarte();
      return true;
    }
    // Une réponse dite pendant que la conversation est ouverte : ses pièces s'ajoutent (celles dont l'id est nouveau),
    // sans la phrase (toile-dite.js). `rang` : leur rang dans le plan dit.
    ajouterDites(pieces) {
      this.dites = this.dites || new Set();
      var avant = this.ctx.ids ? this.ctx.ids() : [], ajoutees = 0;
      pieces.forEach((p, i) => {
        if (!p || typeof p !== "object" || typeof p.id !== "string" || this.dites.has(p.id) || (this.tour && this.tour.ids.has(p.id))) return;
        this.dites.add(p.id); ajoutees++;
        this.silhouette();
        this.ctx.poser(p, i, { niveau: 1 }, { recomposee: avant.indexOf(p.id) >= 0 });
      });
      this.geste();
      if (ajoutees && toileCarteSeule(pieces, avant)) this.ouvrirCarte();
    }
    ouvrirCarte() { if (this.ctx.ouvrirCarte) setTimeout(() => { if (this.ouverte) this.ctx.ouvrirCarte(); }, 500); }
    // Fin d'un tour sans plan (erreur) ou plan montré tel quel par la toile : plus de « Igor regarde… ».
    fini() { this.tour = null; this.regarde.hidden = true; this.silhouette(); }
    // Sous une pièce : Épingler, Plein écran, Envoyer au téléphone. `agir` : {epingler(), plein(), envoyer(pos)}.
    actions(cadre, piece, agir) {
      // Les cartes (itinéraire, carte native) ont leur propre rangée (Ouvrir l'Explorer, Envoyer au téléphone) : rien dessous.
      if (piece && (piece.type === "explorer" || piece.type === "carte")) return null;
      // 0.90.2 : plus de « Plein écran » nulle part ; « Épingler » seul.
      var ligne = el("div", "p-actions", cadre);
      var etat = el("span", "p-etat", null);
      var epingle = el("button", "epingler", ligne, "Épingler"); epingle.type = "button";
      epingle.addEventListener("click", () => agir.epingler(epingle, etat));
      ligne.appendChild(etat);
      return ligne;
    }
  }
