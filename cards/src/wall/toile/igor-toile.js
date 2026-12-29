  // ===== <igor-toile> : la page du mur (croquis 89) =====
  // Le site décide de la scène (GET api/toile/etat, toutes les 2 s) : verrou, alarme,
  // toile (le plan d'Igor : une phrase et au plus 3 pièces) ou veille. Sans réponse
  // depuis 30 s, la page se verrouille d'elle-même (une panne n'ouvre jamais). Elle
  // renouvelle sa session toutes les 5 min (POST renouveler) ; refusée, elle affiche
  // « Reconnexion… » et repart par /ouvrir (le kiosque redemande un lien à l'agent).
  // Tactile seul : « Accueil » en bas ramène la veille d'un seul toucher, quoi qu'il y
  // ait d'ouvert ; chaque pièce a sa croix et se ferme en la glissant vers le bas.
  // Réparation du 13 décembre 2026 : une demande à Igor amène toujours là où la réponse se voit (le Bureau, les
  // Pages et la lecture se ferment), l'attente se voit (« Igor réfléchit… », la question posée), une erreur dit
  // sa cause et reste jusqu'au toucher (« Réessayer »), la réponse reste 2 min sans toucher, et la vue garde un
  // fil court : les échanges d'avant, résumés au-dessus (un toucher en remontre un), remis à zéro par « Accueil ».
  var TOILE_CSS = [
    ":host { display: block; position: fixed; inset: 0; overflow: hidden; background: var(--t-fond); --barre-h: 164px; }",
    ".haut { position: absolute; left: 48px; right: 48px; top: 52px; height: 72px; display: flex; align-items: center; gap: 14px; }",
    ".haut .marque { font: 500 22px var(--t-font); letter-spacing: .42em; color: var(--t-dim); margin-left: 2px; } .haut > .oeil { width: 38px; height: 38px; border-width: 2.5px; } .haut > .oeil i { width: 13px; height: 13px; }",
    ".haut .statut { margin-left: auto; display: flex; align-items: center; gap: 14px; font-size: 22px; color: var(--t-dim); }",
    ".haut .statut i { width: 14px; height: 14px; border-radius: 50%; background: var(--t-green); }",
    ".haut .statut.compose { color: var(--t-blue); } .haut .statut.compose i { background: var(--t-blue); animation: pouls 1.2s ease-in-out infinite; }",
    "@keyframes pouls { 50% { opacity: 0.3; } }",
    ".vue { position: absolute; top: 104px; left: 40px; right: 40px; bottom: var(--barre-h); display: flex; flex-direction: column; gap: 22px; padding-bottom: 32px; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; }",
    // Le fil court : les échanges d'avant (la question à droite, la phrase d'Igor et le nom de ses pièces à gauche).
    // La matière (croquis 175, planche D) : la question est une bulle en relief ; le fil défile en gardant la place des
    // ombres (pièce commune `debord`, d'où sa hauteur augmentée d'autant).
    ".avant { flex: 0 1 auto; min-height: 0; max-height: 480px; overflow-y: auto; touch-action: pan-y; display: flex; flex-direction: column; gap: 18px; " + MATIERE.debord + " }",
    ".avant:empty { display: none; }",
    ".avant .ech { flex: none; display: flex; flex-direction: column; gap: 8px; width: 100%; min-height: 64px; padding: 0; background: transparent; border-radius: 0; text-align: left; font-size: 26px; line-height: 1.25; color: var(--t-dim); }",
    ".avant .moi { align-self: flex-end; max-width: 82%; " + MATIERE.bouton + " border-radius: 22px 22px 6px 22px; padding: 10px 20px; color: var(--t-dim); }",
    ".avant .lui { align-self: flex-start; max-width: 90%; display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }",
    ".avant .lui i { font-style: normal; font-size: 22px; " + MATIERE.lisere + " border-radius: 16px; padding: 2px 14px; color: var(--t-mute); }",
    // La question en cours : une bulle à droite.
    ".dem { flex: none; align-self: flex-end; max-width: 760px; " + MATIERE.bouton + " border-radius: 30px 30px 8px 30px; padding: 21px 29px; }",
    ".dem .q { font-size: 32px; line-height: 38px; }",
    ".dem .s { color: var(--t-dim); font-size: 21px; line-height: 25px; margin-top: 4px; }",
    // Une erreur : sa cause, « Réessayer », « Fermer » ; elle reste jusqu'au toucher.
    ".erreur { flex: none; display: flex; flex-direction: column; gap: 20px; " + MATIERE.panne + " color: var(--t-fg); border-radius: var(--t-r-carte); padding: 28px 32px; }",
    ".erreur .m { font-size: 34px; line-height: 1.3; }",
    ".erreur .bt { display: flex; gap: 18px; }",
    ".erreur button { min-height: 88px; padding: 0 36px; font-size: 28px; font-weight: 500; border-radius: 44px; " + MATIERE.pilule + " }",
    ".erreur .re { " + MATIERE.principal + " }",
    ".phrase { flex: none; font: 300 44px/1.32 var(--t-font); margin: 18px 0 0; }",
    ".phrase:empty { display: none; }",
    // Le Markdown de la phrase (tableaux compris, mdrRendre) et du résumé d'un échange d'avant.
    MDR_CSS(".phrase"), MDR_CSS(".avant .lui .md"),
    ".avant .lui .md { display: block; max-width: 100%; }",
    ".pile { flex: 1 0 auto; min-height: 0; display: flex; flex-direction: column; gap: 20px; }",
    ".piece { flex: 0 1 auto; min-height: 200px; display: flex; flex-direction: column; " + MATIERE.carte + " overflow: hidden; touch-action: none;",
    "  animation: arrive 0.45s cubic-bezier(.2,.7,.2,1) both; transition: transform 0.25s ease, opacity 0.25s ease; }",
    ".piece.tire { transition: none; }",
    ".piece.part { transform: translateY(110%) !important; opacity: 0 !important; }",
    "@keyframes arrive { from { opacity: 0; transform: translateY(24px); } }",
    ".piece[data-type=calculatrice] { flex: 1 1 auto; min-height: 560px; }",
    ".piece[data-type=tableau] { max-height: 1000px; }",
    ".piece .tete { flex: none; display: flex; align-items: center; gap: 16px; padding: 10px 10px 6px 28px; min-height: 88px; }",
    ".piece .tete::before { content: ''; position: absolute; left: 50%; width: 64px; height: 5px; border-radius: 3px; background: var(--t-poignee); transform: translate(-50%, -34px); }",
    ".piece .badge { flex: none; font-size: 21px; border: 1px solid currentColor; border-radius: 20px; padding: 3px 14px; color: var(--t-green); opacity: 0.9; }",
    ".piece .badge.composee { color: var(--t-teal); }",
    ".piece .badge.question { color: var(--t-amber); }",
    ".piece .p-boutons { flex: none; padding: 0 28px 22px; --igor-zoom: 2; }",
    // Les boutons d'une pièce, de la suite et d'une fenêtre (pieces-boutons.js) : des pilules en relief ; « oui » : à risque.
    ".piece .p-boutons button, .suite .p-boutons button, .fenetre .p-boutons button { font-weight: 500; " + MATIERE.pilule + " }",
    ".piece .p-boutons button.oui, .suite .p-boutons button.oui, .fenetre .p-boutons button.oui { " + MATIERE.danger + " }",
    ".suite { flex: none; }",
    ".suite:empty { display: none; }",
    ".piece .titre { flex: 1; min-width: 0; font-size: 26px; color: var(--t-fg); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".piece .fermer { flex: none; width: 72px; height: 72px; border-radius: 50%; background: transparent; color: var(--t-dim); font-size: 40px; line-height: 1; }",
    ".piece .contenu { flex: 1; min-height: 0; padding: 0 28px 24px; display: flex; flex-direction: column; --igor-zoom: 2; }",
    ".piece .contenu > * { flex: 1; min-height: 0; }",
    "igor-piece-carte { display: flex; flex-direction: column; gap: 16px; --igor-zoom: 2; --igor-text: 1; --igor-font: var(--t-font); --ha-card-background: transparent; --ha-card-border-width: 0px; --ha-card-border-radius: 0px;",
    "  --primary-text-color: var(--t-fg); --secondary-text-color: var(--t-dim); --disabled-text-color: var(--t-mute); --divider-color: var(--t-line); --card-background-color: transparent; --primary-color: var(--t-blue); }",
    "igor-piece-carte > [data-carte] { display: block; min-height: 300px; flex: 1; }",
    "igor-piece-carte[data-type=meteo] > [data-carte] { min-height: 400px; }",
    "igor-piece-carte[data-type=camera] > [data-carte] { min-height: 540px; }",
    ".attente { flex: none; height: 220px; border: 2px dashed var(--t-line); border-radius: var(--t-r-carte); display: grid; place-items: center; color: var(--t-mute); font-size: 28px; animation: pouls 1.6s ease-in-out infinite; }",
    // Le menu d'appui long, sur un voile qui ne couvre jamais la barre du bas.
    ".voile { position: absolute; left: 0; right: 0; top: 0; bottom: var(--barre-h); z-index: 120; background: var(--t-voile); " + toileFondu("56px", "0px") + " animation: fondu 0.2s both; }",
    "@keyframes fondu { from { opacity: 0; } }",
    ".menu { position: absolute; left: 140px; right: 140px; z-index: 130; " + MATIERE.flottantDense + " border-radius: var(--t-r-bloc); overflow: hidden; animation: fondu 0.2s both; }",
    ".menu .t { color: var(--t-dim); font-size: 24px; padding: 22px 28px; border-bottom: 1px solid var(--t-line); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".menu button { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 92px; padding: 0 28px; border-radius: 0; background: transparent; font-size: 30px; text-align: left; border-bottom: 1px solid var(--t-line); }",
    ".menu button:last-child { border-bottom: 0; color: var(--t-dim); }",
    // Le champ « Demander à Igor », posé au-dessus du clavier (ou de la barre).
    // Le champ « Demander à Igor » : posé sur la zone d'Igor étirée (toile-ecoute.js, état « ecrit »), qui porte le verre et l'œil.
    ".demander { position: absolute; left: 24px; right: 24px; bottom: 22px; z-index: 161; box-sizing: border-box; padding: 14px 21px 14px 125px; display: flex; align-items: flex-end; gap: 14px; color: var(--t-fg); animation: m-fondu 220ms ease 220ms backwards; }",
    ".demander .saisie { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 6px; }",
    ".demander .sur { padding-left: 24px; opacity: .8; font-size: 22px; line-height: 28px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".demander .sur.err { color: var(--t-amber); opacity: 1; }",
    ".demander .champ { display: block; box-sizing: border-box; width: 100%; height: 70px; font: inherit; font-size: 32px; line-height: 42px; " + MATIERE.champ + " border-radius: 35px; padding: 13px 24px; resize: none; outline: none; user-select: text; -webkit-user-select: text; scrollbar-width: none; }",
    ".demander .champ:focus { border-color: var(--t-dim); }",
    ".demander .bt { flex: none; display: flex; gap: 12px; }",
    ".demander .bt button { font-size: 27px; font-weight: 500; padding: 0 30px; height: 72px; border-radius: 36px; " + MATIERE.pilule + " }",
    ".demander .bt .fermer-demande { width: 72px; padding: 0; display: grid; place-items: center; font-size: 30px; }",
    ".demander .bt .envoyer { " + MATIERE.igor + " }",
    "igor-clavier { position: absolute; left: 0; right: 0; bottom: calc(var(--barre-h) + var(--ecrit-plus, 0px)); z-index: 145; animation: monte 0.22s ease-out both; }",
    ".page-vide { min-height: 760px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; color: var(--t-dim); font-size: 26px; } .page-vide .oeil { width: 84px; height: 84px; margin-bottom: 20px; } .page-vide b { font-weight: 500; font-size: 40px; color: var(--t-fg); }",
    // Le clavier flotte par-dessus l'écran : verre foncé et flouté, comme la barre ; ses touches restent en relief.
    "@supports (backdrop-filter: blur(1px)) { :host(:not([data-verre=plein])) igor-clavier { background: var(--t-verre), rgba(24,24,24,.66); " + MATIERE.flou + " } }",
    "@keyframes monte { from { transform: translateY(40px); opacity: 0; } }",
    // 0.94.1 : une session perdue ne masque plus l'écran : un bandeau discret en haut, l'écran reste (l'agent du mur
    // relance le navigateur avec un lien neuf, ou la sonde retrouve la session et la page se recharge).
    ".reco { position: absolute; top: 24px; left: 50%; transform: translateX(-50%); z-index: 300; padding: 14px 32px; border-radius: 40px; " + MATIERE.flottant + " color: var(--t-dim); font-size: 26px; pointer-events: none; }",
    "@media (prefers-reduced-motion: reduce) { .piece, .voile, .menu, igor-clavier, .attente, .haut .statut.compose i { animation: none; } .piece { transition: none; } }"
  ].join("\n");
  var TOILE_RETOUR_AUTO_MS = 300000;
  // Une réponse demandée ici reste 2 min sans toucher ; une demande à Igor attend au plus 90 s.
  var TOILE_REPONSE_MS = 120000;
  var TOILE_DEMANDE_MS = 90000;
  // Pourquoi la demande n'a pas eu de réponse, dit à quelqu'un : pas le droit, plafond, injoignable, trop long.
  function toileErreurDemande(r) {
    var s = r.statut, j = r.j || {};
    if (r.delai) return "Igor met trop de temps à répondre. Vous pouvez réessayer.";
    if (s === 0) return "Igor est injoignable : le mur ne joint plus la maison.";
    if (s === 403) return "Ce mur n'a pas le droit de demander cela à Igor.";
    if (s === 429) return j.error === "plafond" ? "Le plafond de demandes du jour est atteint. Igor répondra de nouveau demain." : "Trop de demandes à la suite : réessayez dans une minute.";
    if (s === 400) return "Cette demande n'a pas pu être envoyée telle quelle.";
    if (s === 502 && typeof j.phrase === "string" && j.phrase) return piecesTexte(j.phrase, 200);
    if (s === 502 || s === 503 || s === 504) return "Igor est injoignable pour l'instant.";
    return "Igor n'a pas pu répondre (erreur " + s + ").";
  }

  // Le moteur qui a répondu, dit par le cœur : « · parole locale », « · Mistral (la parole locale n'a pas su) »… ; rien sans lui.
  function toileMoteurLibelle(m) {
    var t = m && typeof m === "object" && typeof m.libelle === "string" ? m.libelle.trim() : "";
    return t ? " · " + t.slice(0, 100) : "";
  }
  class IgorToile extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this.pieces = []; this.cle = null; this.ecarte = null; this.ecarteSite = null; this.dernierSite = null; this.doigt = null; this.garde = 0; this.hassCourant = null;
      // Le fil court (les échanges d'avant), la question en cours, les demandes parties et pas encore revenues.
      this.fil = []; this.question = ""; this.envoi = 0; this.attendues = 0; this.ici = false; this.recentId = null; this.nFiche = 0;
    }
    connectedCallback() { if (!this.r) this.construire(); }
    construire() {
      var r = this.shadowRoot;
      this.r = r;
      el("style", "", r, [TOILE_VARS, MATIERE_CSS, MOUVEMENT_CSS, TOILE_LUEURS_CSS, TOILE_OEIL_CSS, TOILE_TRAITS_CSS, TOILE_PANNE_CSS, TOILE_CSS, PIECES_BOUTONS_CSS, TOILE_VERROU_CSS, TOILE_BARRE_CSS, TOILE_DISCUSSION_CSS, TOILE_PAGE_CSS, TOILE_SON_CSS, TOILE_VEILLE_CSS,
        // Écrans du mur (B1).
        TOILE_ECRANS_CSS, TOILE_OBJET_CSS, TOILE_PLAN_CSS, TOILE_PLACER_CSS, TOILE_ACCUEIL_CSS, TOILE_CHIFFRES_CSS, TOILE_ACTUALITES_CSS, TOILE_REVEIL_CSS, TOILE_MAISON_CSS, TOILE_HOMELAB_CSS, TOILE_MACHINES_CSS, TOILE_MACHINES_FICHE_CSS, TOILE_MACHINES_RESEAU_CSS, TOILE_MACHINES_BLOCS_CSS, TOILE_RECENTS_CSS, TOILE_NOIR_CSS, TOILE_EXPLORER_CSS, TOILE_REPONSES_CSS, TOILE_FENETRES_CSS, TOILE_CONVERSATION_CSS, TOILE_REPONSE_PLAN_CSS, TOILE_DITE_CSS, TOILE_VITRE_CSS, TOILE_ECOUTE_CSS, TOILE_SOURDINE_CSS, TOILE_INVITE_CSS,
        // « Tout » : les onglets du mur et la météo détaillée (L4).
        TOILE_ONGLETS_CSS, TOILE_METEO_CSS, TOILE_MAJ_CSS, TOILE_BOURSE_CSS, TOILE_MINUTEUR_PAGE_CSS, TOILE_SPORT_SCENE_CSS, TOILE_SPORT_CSS, TOILE_LECTURE_CSS, TOILE_LECTURE_SOI_CSS, METEO_SCENE_CSS, METEO_DOUX_CSS, TOILE_FONDU_CSS,
        // Les notifications : la cloche de la barre et son panneau (L8).
        TOILE_NOTIFS_CSS,
        // Le téléphone du propriétaire : sa page et le bandeau d'appel (0.90.6).
        TOILE_TEL_CSS].join("\n"));
      // Tout bouton du mur s'enfonce sous le doigt (toile-mouvement.js, croquis 176).
      mouvementAppui(this);
      // Les lueurs du fond (toile-lueurs.js) : derrière tout, elles disent la maison (lampes, musique, alerte).
      this.lueurs = toileLueursPoser(r, this);
      // Le haut : l'œil, IGOR, et ce que fait l'IA.
      this.haut = el("div", "haut", r);
      toileOeil(this.haut, false);
      el("span", "marque", this.haut, "IGOR");
      this.statut = el("div", "statut", this.haut);
      el("i", "", this.statut);
      this.statutTx = el("span", "", this.statut, "Igor réfléchit…");
      this.statut.hidden = true;
      // « Mode maison » / « Mode invité » et la puce « seul » (toile-invite.js) : ici et dans l'en-tête de l'accueil.
      this.presence = toilePresence(this);
      this.presence.puce(this.haut);
      // La toile : la demande, la phrase d'Igor, la pile de pièces.
      this.vue = el("div", "vue", r);
      this.avant = el("div", "avant", this.vue);
      this.dem = el("div", "dem", this.vue);
      var dq = el("div", "", this.dem);
      this.demQ = el("div", "q", dq); this.demS = el("div", "s", dq);
      this.phrase = el("div", "phrase", this.vue);
      this.pile = el("div", "pile", this.vue);
      // Les boutons de suite de la réponse (contrat des pièces, § 3), sous les pièces.
      this.suite = el("div", "suite", this.vue);
      this.suite.style.setProperty("--igor-zoom", "2");
      // La conversation plein écran (toile-conversation.js) : couvre tout sauf la barre ; l'affichage des pièces reste ici.
      this.conversation = new ConversationMur(this.vue, {
        tete: this.haut, pile: this.pile, phrase: this.phrase,
        poser: (piece, rang, plan, opts) => this.poser(piece, rang, plan, opts),
        remplacer: (entree, piece) => this.remplacerPiece(entree, piece),
        oter: (entree) => this.oterPiece(entree),
        ids: () => this.idsDuFil(),
        garder: (plan, q) => this.garderPlan(plan, q),
        ouvrirCarte: () => this.contexte().ouvrir({ ecran: "explorer" }),
        occupe: () => this.minuteurEnCours(),
        replier: () => this.replierConversation(),
      });
      // L'écran Homelab (toile-homelab.js) : une grande fenêtre au-dessus des écrans, jamais sur la barre.
      this.homelab = toileHomelab(r, this);
      // Écrans du mur (B1, toile-ecrans.js) : accueil, Maison, Explorer, Récents, Nuit, à la place de la veille.
      this.veille = toileEcrans(r, this);
      // La réponse d'Igor autour de la maquette (toile-reponse-plan.js, croquis 193).
      this.reponsePlan = toileReponsePlan(this);
      this.veille.plan.quand(() => this.reponsePlan.lignes());
      this.barre = toileBarre(r, { accueil: () => this.accueil(), maison: () => { this.accueil(); this.veille.aller("maison"); }, demander: () => this.parlerAIgor(), tout: () => { if (this.onglets) this.onglets.basculerGrille(); } });
      // Le mode discussion (toile-discussion.js, croquis 160) : l'appui long sur « Demander à Igor ».
      this.discussion = toileDiscussion(this, this.barre.demande, this.barre.el);
      el("span", "invite-t", this.barre.demande);
      // La vitre (toile-vitre.js, croquis 168) et la zone d'écoute A2 (toile-ecoute.js) qui remplace le voile d'avant.
      this.vitre = toileVitre(r, this, this.barre.el);
      this.ecouteZone = toileZoneEcoute(this);
      // La page ouverte sur l'ordinateur du mur : sa pastille dans la barre (toile-page.js).
      this.page = toilePage(this, this.barre);
      // Le son de la maison : un bouton de la barre et sa page (toile-son.js), autour de la maquette.
      this.son = toileSonMaison(this.barre.gauche, {
        pan: this.veille.pan("son"),
        ouvrirPage: () => { this.accueil(); this.veille.aller("son"); },
        fermerPage: () => { if (this.veille.ecran() === "son") this.accueil(); },
        api: () => this.api,
        demander: (chemin, init) => this.demander_(chemin, init),
        poster: (chemin, corps) => this.poster(chemin, corps),
      });
      this.veille.brancherSon(this.son);
      // La sourdine (toile-sourdine.js, croquis 167) : un bouton micro de la barre.
      this.sourdine = toileSourdine(this, this.barre.gauche, this.barre.demande, this.barre.el);
      // « Éteindre l'écran » : à côté du son (toile-veille.js).
      toileBoutonVeille(this.barre.gauche, { noir: () => this.veille.noir(), api: () => this.api, poster: (chemin, corps) => this.poster(chemin, corps) });
      // Les notifications (toile-notifications.js) : la cloche, à gauche de « Demander à Igor », et sa page.
      this.cloche = toileCloche(r, this.barre.gauche, {
        api: () => this.api,
        demander: (chemin, init) => this.demander_(chemin, init),
        poster: (chemin, corps) => this.poster(chemin, corps),
        avantOuvrir: () => this.fermerTout(),
        ouvrirOnglet: (id) => { if (window.igorMur && window.igorMur.ouvrirOnglet) window.igorMur.ouvrirOnglet(id); },
      });
      // Le téléphone du propriétaire (toile-telephone.js) : son bouton, sa page, le bandeau d'appel (relu toutes les 2 s).
      this.telephone = toileTelephone(r, this.barre.gauche, {
        api: () => this.api,
        demander: (chemin, init) => this.demander_(chemin, init),
        poster: (chemin, corps) => this.poster(chemin, corps),
        avantOuvrir: () => this.fermerTout(),
        actif: () => this.demarre && (this.mode === "toile" || this.mode === "veille"),
      });
      // Règle F : les confirmations floutent le mur derrière elles (les notifications sont une page, croquis 193).
      this.vitre.suivreDialogues("confirmer-voile", {});
      // B2 : Bureau, Pages et lecture, mini-lecteur de musique (toile-b2.js ; window.IgorToileB2).
      this.b2 = toileB2(this);
      // La Musique du mur (toile-musique.js) : l'écran au doigt, le mini-lecteur de l'accueil.
      toileMusique(this, this.b2);
      // Les fenêtres (toile-fenetres.js) : les pièces hors conversation, au-dessus de l'écran, jamais sur la barre.
      this.fenetres = new FenetresMur(r, {
        hautBarre: () => parseFloat(getComputedStyle(this).getPropertyValue("--barre-h")) || 164,
        fabriquer: (piece, corps) => this.fabriquerFenetre(piece, corps),
        versRecents: (piece, jete, meta) => this.versRecents(piece, jete, meta),
      });
      // Le menu d'appui long et son voile.
      this.voile = el("div", "voile", r); this.voile.hidden = true;
      this.menu = el("div", "menu", r); this.menu.hidden = true;
      this.voile.addEventListener("click", () => this.fermerMenu());
      // Le champ « Demander à Igor ».
      this.demander = el("div", "demander", r); this.demander.hidden = true;
      this.demander.setAttribute("data-clavier-zone", "");
      var sa = el("div", "saisie", this.demander);
      this.sur = el("div", "sur", sa, "Votre question à Igor");
      this.champ = el("textarea", "champ", sa);
      this.champ.setAttribute("inputmode", "none");
      this.champ.setAttribute("maxlength", "500");
      this.champ.setAttribute("rows", "1");
      this.champ.setAttribute("aria-label", "Votre question à Igor");
      this.champ.addEventListener("pointerdown", () => ouvrirClavier(this.champ));
      this.champ.addEventListener("input", () => { this.placerChamp(); this.conversation.geste(); });
      this.champ.addEventListener("valider", () => this.envoyer());
      var bt = el("div", "bt", this.demander);
      var fd = el("button", "fermer-demande", bt); fd.type = "button"; toileTrait("croix", fd); fd.setAttribute("aria-label", "Fermer");
      fd.addEventListener("click", () => this.quitterChamp());
      var en = el("button", "envoyer", bt, "Envoyer"); en.type = "button";
      en.addEventListener("click", () => this.envoyer());
      this.clavier = el("igor-clavier", "", r);
      // « Tout » (toile-onglets.js) : la grille, la grande fenêtre d'un onglet, window.igorMur, la pièce `onglet`.
      this.onglets = toileOnglets(this);
      this.verrou = toileVerrou(r);
      // Un geste sur la toile la garde (POST touche), au plus une fois toutes les 10 s.
      this.vue.addEventListener("pointerdown", () => { this.conversation.geste(); if (this.ici && isFinite(this.garde)) this.garde = Date.now() + TOILE_REPONSE_MS; this.touche(); });
      this.vue.addEventListener("piece-appui-long", (e) => this.appuiLong(e));
      this.montrerMode("verrou");
    }
    get base() { return String(window.IGOR_MUR_BASE || "/site/app/mur").replace(/\/$/, ""); }
    get api() { return String(window.IGOR_API_BASE || this.base + "/api").replace(/\/$/, ""); }
    demander_(chemin, init, ms) {
      var c = new AbortController(), t = setTimeout(function () { c.abort(); }, ms || 8000);
      init = Object.assign({ credentials: "same-origin", cache: "no-store", signal: c.signal }, init || {});
      return fetch(chemin, init).finally(function () { clearTimeout(t); });
    }
    poster(chemin, corps, entetes, ms) {
      return this.demander_(chemin, { method: "POST", headers: Object.assign({ "Content-Type": "application/json", "X-Igor-Site": "1" }, entetes || {}), body: JSON.stringify(corps || {}) }, ms || 30000);
    }
    // Ce que les pièces savent faire ici : agir (⚡), relire la météo, envoyer un texte (✦, une réponse).
    contexte() {
      var api = this.api;
      return {
        agir: api + "/pieces/agir",
        meteo: function (lieu) { return api + "/toile/meteo?lieu=" + encodeURIComponent(lieu); },
        envoyer: (texte) => this.envoyerQuestion(texte),
        // Écrans du mur (B1) : « Plein écran » d'une pièce explorer ouvre l'écran Explorer.
        ouvrir: (cible) => {
          if (!cible || cible.ecran !== "explorer") return;
          this.accueil(); this.veille.aller("explorer");
          // L'Explorer du mur dessine ce trajet (toile-explorer.js écoute « trajet-mur »).
          if (cible.itineraire) this.r.dispatchEvent(new CustomEvent("trajet-mur", { detail: { itineraire: cible.itineraire } }));
        },
        // Les fiches (tuiles de la mosaïque, réponses « ouvrir: {ecran: "fiche", ref}  ») : relue au toucher, ouverte en fenêtre.
        ouvrirFiche: (ref) => this.ouvrirFiche(ref),
        fiche: (ref) => this.demander_(api + "/toile/fiche?ref=" + encodeURIComponent(String(ref || ""))).then(function (x) { return x.ok ? x.json() : null; }),
        // La pièce « explorer » (itinéraire) : un lien de la carte au téléphone ; les passages : annuler le réglage, relire.
        envoyerLieu: (corps) => this.poster(api + "/toile/envoyer", corps).then(function (x) { return x.ok; }),
        annulerPassages: () => this.poster(api + "/toile/passages/annuler", {}).then(function (x) { return x.ok; }),
        passages: () => this.demander_(api + "/toile/passages").then(function (x) { return x.ok ? x.json() : null; }),
      };
    }
    // ----- la boucle -----
    demarrer() {
      if (this.demarre) return;
      this.demarre = true;
      if (!this.r) this.construire();
      if (!customElements.get("ha-card")) customElements.define("ha-card", class extends HTMLElement {});
      this.dernierOk = Date.now();
      clavierChargerMots(this);
      this.sonder();
      this.minuterie = setInterval(() => this.sonder(), 2000);
      // Retour seul à l'accueil : 5 min sans aucun toucher (tout écran, onglet ou fenêtre ouvert se range comme avec « Accueil »).
      this.dernierToucher = Date.now(); this.retourFait = false;
      var touche = () => { this.dernierToucher = Date.now(); this.retourFait = false; };
      this.r.addEventListener("pointerdown", touche, true); this.r.addEventListener("keydown", touche, true);
      this.retourAuto = setInterval(() => this.retourSeul(), 1000);
      this.renouvellement = setInterval(() => this.renouveler(), 5 * 60000);
      this.lecture = setInterval(() => this.lireMaison(), 5000);
      this.comptage = setInterval(() => this.lireCompteur(), 30000);
    }
    sonder() {
      if (Date.now() - this.dernierOk > 30000) this.montrerMode("verrou");
      if (this.sondeEnCours) return;
      this.sondeEnCours = true;
      this.demander_(this.api + "/toile/etat").then((x) => {
        if (x.status === 401) { this.reconnexion(); return null; }
        // La session est revenue (coupure courte, Igor redémarré) : la page repart d'elle-même, avec son cookie.
        if (x.ok && this.reco) { window.location.reload(); return null; }
        if (x.status === 403) { this.dernierOk = Date.now(); this.appliquer({ mode: "verrou" }); return null; }
        return x.ok ? x.json() : null;
      }).then((etat) => {
        if (!etat || typeof etat !== "object") return;
        this.dernierOk = Date.now();
        this.appliquer(etat);
      }).catch(() => {}).finally(() => { this.sondeEnCours = false; });
    }
    renouveler() {
      this.demander_(this.base + "/renouveler", { method: "POST", headers: { "X-Igor-Site": "1" } }).then((x) => {
        if (x.status === 401) this.reconnexion();
      }).catch(() => {});
    }
    reconnexion() {
      // 0.94.1 : avant, la page partait sur « /ouvrir » sans lien, refusé à chaque fois : le mur bouclait sur
      // « Le mur se reconnecte » jusqu'au chien de garde. Maintenant elle reste où elle est : seule la sonde continue
      // (le site voit ainsi la session absente et l'agent relance le navigateur avec un lien neuf en 20 s au plus).
      if (this.reco) return;
      [this.renouvellement, this.lecture, this.comptage].forEach(clearInterval);
      this.reco = el("div", "reco", this.r, "Reconnexion…");
      if (this.lueurs) this.lueurs.revoir();
    }
    lireMaison() {
      if (this.mode !== "toile" && this.mode !== "veille") return;
      // Les lueurs du fond : sans lecture réussie depuis trop longtemps (maison injoignable), elles s'éteignent.
      if (this.lueurs) this.lueurs.revoir();
      this.son.lire();
      if (this.cloche) this.cloche.lire();
      // 0.90.2 : jamais deux lectures de tous les états en même temps (la réponse est lourde), ni onglet caché.
      if (this.lectureEnCours || document.hidden) return;
      this.lectureEnCours = true;
      this.demander_(this.api + "/states").then((x) => {
        if (x.status === 401) { this.reconnexion(); return null; }
        return x.ok ? x.json() : null;
      }).then((liste) => {
        if (!Array.isArray(liste) || (this.mode !== "toile" && this.mode !== "veille")) return;
        if (this.lueurs) this.lueurs.donner(liste);
        var states = {};
        liste.forEach(function (s) { if (s && s.entity_id) states[s.entity_id] = s; });
        // Les registres de Home Assistant (Proxmox, Docker) : relus au plus une fois par minute (site-hass.js).
        if (window.IgorSite && window.IgorSite.registers) window.IgorSite.registers();
        var h = window.IgorSite && window.IgorSite.hass ? Object.assign(window.IgorSite.hass(), { states: states }) : { states: states, callService: function () { return Promise.reject(new Error("pas de site")); } };
        this.hassCourant = h;
        this.veille.hass(h);
        if (this.homelab) this.homelab.hass(h);
        this.pieces.forEach(function (p) { if (p.contenu.localName === "igor-piece-carte") p.contenu.hass = h; });
        this.fenetres.chaque(function (n) { if (n.localName === "igor-piece-carte") n.hass = h; });
      }).catch(() => {}).then(() => { this.lectureEnCours = false; });
    }
    // Le compteur du jour a quitté la barre du mur (0.90.0, croquis 134) : il se lit dans Réglages › Le mur.
    lireCompteur() {}
    touche() {
      if (this.mode !== "toile" || Date.now() - (this.derniereTouche || 0) < 10000) return;
      this.derniereTouche = Date.now();
      this.poster(this.api + "/toile/touche", {}).catch(() => {});
    }
    // ----- l'état venu du site -----
    appliquer(etat) {
      var m = etat.mode;
      // Le mode discussion (toile-discussion.js) : le bouton suit l'état rapporté par l'oreille.
      if (this.discussion) this.discussion.appliquer(etat);
      // La sourdine, le mode invité, la puce « seul », la voix reconnue et la discussion dans la zone d'écoute.
      if (this.sourdine) this.sourdine.appliquer(etat);
      if (this.presence) this.presence.appliquer(etat);
      if (this.ecouteZone) this.ecouteZone.appliquer(etat);
      // La conversation vocale de l'oreille (toile-vocal.js) : la page d'une demande écrite, avec la phrase entendue.
      if (toileVocal(this, etat)) return;
      // Une réponse dite (source « voix ») : jamais sa phrase, seulement ses pièces en fenêtres (toile-dite.js).
      if (m === "toile" && etat.plan && typeof etat.plan === "object" && etat.plan.source === "voix") {
        if (this.mode === "verrou" || this.mode === "alarme" || !this.mode) this.montrerMode("veille");
        var cleV = JSON.stringify(etat.plan);
        this.dernierSite = cleV;
        if (cleV !== this.cleDite) { this.cleDite = cleV; this.dite(etat.plan, typeof etat.recent_id === "string" ? etat.recent_id : null); }
        return;
      }
      if (typeof etat.recent_id === "string" && etat.recent_id) this.recentId = etat.recent_id;
      // Pendant une demande faite ici : les pièces que le cœur a déjà composées s'ajoutent à la conversation.
      if (this.attendues && this.mode === "toile" && etat.en_cours && typeof etat.en_cours === "object") { if (this.conversation.ajouterPieces(etat.en_cours) && this.ecouteZone) this.ecouteZone.ecritArrive(); }
      if (m === "verrou" || m === "alarme") { this.montrerMode(m); return; }
      if (m === "toile" && etat.plan && typeof etat.plan === "object") {
        var cle = JSON.stringify(etat.plan);
        this.dernierSite = cle;
        // Tant qu'une demande faite ici n'est pas revenue (en attente, ou abandonnée par « Accueil »), le plan que
        // le site publie n'est pas montré par la sonde : c'est la réponse à la demande qui le montre, ou l'écarte.
        if (cle !== this.ecarte && cle !== this.ecarteSite && !this.attendues) {
          // Le plan du tour qu'on regarde déjà, republié sous une autre forme : rien à refaire (sinon sa phrase se double).
          if (cle !== this.cle && this.plan && toilePlanMeme(this.plan, etat.plan)) { this.cle = cle; this.plan = etat.plan; }
          else if (cle !== this.cle) this.afficherPlan(etat.plan, null);
          this.montrerMode("toile");
          return;
        }
      }
      // Veille (ou un plan déjà renvoyé par « Accueil ») : la toile reste tant qu'un
      // minuteur tourne, ou juste après une réponse à une demande faite ici.
      if (this.mode === "toile" && (Date.now() < this.garde || this.minuteurEnCours())) return;
      if (this.mode !== "veille") { this.vider(true); this.viderFil(); this.cle = null; this.plan = null; this.ici = false; }
      this.montrerMode("veille");
    }
    // Pas de retour pendant une réponse attendue, un minuteur ou une saisie (clavier ouvert, champ actif).
    retourSeul() {
      if (this.retourFait || Date.now() - this.dernierToucher < TOILE_RETOUR_AUTO_MS) return;
      var actif = this.r.activeElement, saisie = !!(actif && /^(input|textarea)$/i.test(actif.localName || "")) || !!(this.clavier && !this.clavier.hidden);
      if (this.attendues || this.minuteurEnCours() || saisie) return;
      this.retourFait = true;
      this.accueil();
    }
    minuteurEnCours() { return toileMinuteursEnCours() || this.pieces.some(function (p) { return p.contenu.localName === "igor-piece-minuteur" && p.contenu.enCours(); }); }
    montrerMode(m) {
      if (this.mode === m && !(m === "verrou" && this.pieces.length)) return;
      var avant = this.mode;
      this.mode = m;
      this.dataset.mode = m;
      var ferme = m === "verrou" || m === "alarme";
      if (ferme) {
        // Rien de la maison ne reste à l'écran : pièces, veille, menus, clavier, états.
        this.fermerTout();
        if (this.onglets) this.onglets.fermer();
        this.fenetres.oublier();
        this.envoi++;
        this.vider(false); this.viderFil();
        this.cle = null; this.plan = null; this.ici = false;
        this.veille.cacher(); this.veille.oublier(); this.hassCourant = null;
        if (this.lueurs) this.lueurs.oublier();
        if (this.homelab) this.homelab.oublier();
        this.son.oublier();
        if (this.cloche) this.cloche.oublier();
        if (this.telephone) this.telephone.oublier();
        if (this.ecouteZone) this.ecouteZone.oublier();
        if (this.presence) this.presence.oublier();
        if (this.vitre) this.vitre.oublier();
      }
      if (m !== "toile") { this.conversation.remettre(); this.reponsePlan.quitter(); }
      // Une réponse d'Igor passe devant la page d'un onglet (une pièce `onglet` la rouvre ensuite).
      else if (this.onglets) this.onglets.fermer();
      this.verrou.montrer(m);
      this.haut.hidden = m !== "toile";
      this.vue.hidden = m !== "toile";
      this.barre.el.hidden = ferme;
      if (m === "veille") this.veille.montrer(); else this.veille.cacher();
      if (ferme) { if (this.page) this.page.oublier(); }
      else if (this.page) this.page.reveiller();
      if (!ferme && (avant === "verrou" || avant === "alarme" || !avant)) { this.lireMaison(); this.lireCompteur(); }
      if (this.presence) this.presence.rafraichir();
      if (this.lueurs) this.lueurs.revoir();
    }
    // ----- le plan d'Igor -----
    afficherPlan(plan, question) {
      // Le même tour redonné (autre forme du même plan) : il ne monte pas dans le fil à côté de lui-même.
      if (this.plan && toilePlanMeme(this.plan, plan)) { question = question || this.question; this.plan = null; }
      this.conversation.fini();
      // Les pages Notifications et Téléphone couvrent tout : elles s'effacent devant la réponse.
      if (this.cloche) this.cloche.ceder();
      if (this.telephone) this.telephone.fermer();
      this.archiver();
      this.vider(true);
      this.plan = plan;
      this.question = question || "";
      this.ici = false;
      this.cle = JSON.stringify(plan);
      this.doigt = null;
      this.composer(false);
      this.dem.hidden = !question;
      if (question) {
        this.demQ.textContent = "« " + question + " »";
        // 0.94.0 : le libellé du moteur qui a vraiment répondu vient du cœur (`moteur.libelle`) ; sans lui, rien après « demandé au doigt ».
        this.demS.textContent = "demandé au doigt" + toileMoteurLibelle(this.moteurDe);
      }
      mdrRendre(this.phrase, toilePhraseDoublon(plan) ? "" : toileCouper(plan.phrase, 300));
      (Array.isArray(plan.pieces) ? plan.pieces : []).slice(0, 3).forEach((p, i) => this.poser(p, i, plan));
      // Écrans du mur (B1) : la suite au-dessus de la barre, 2 min (toile-reponses.js).
      toileReponses(this.suite, plan.suite, this.contexte());
      this.enVue(() => this.reponsePlan.montrer(plan));
      this.conversation.ouvrir();
    }
    // Une réponse peut être préparée avant que son écran soit montré (la sonde, un Récent rouvert) : la maquette n'y vient qu'après.
    enVue(f) { if (this.mode === "toile") f(); else setTimeout(() => { if (this.mode === "toile") f(); }, 0); }
    // GET /toile/fiche?ref= puis une fenêtre portant la pièce `fiche` (dessinée par shared/pieces/piece-fiche.js). Rend la fenêtre, ou null.
    ouvrirFiche(ref) {
      if (!ref || typeof ref !== "string") return Promise.resolve(null);
      return this.demander_(this.api + "/toile/fiche?ref=" + encodeURIComponent(ref)).then((x) => (x.ok ? x.json() : null)).then((j) => {
        if (!j || typeof j !== "object") return null;
        var piece = j.piece && typeof j.piece === "object" && j.piece.type === "fiche" ? j.piece : { id: "pFICHE" + String(++this.nFiche).padStart(5, "0"), type: "fiche", sorte: "native", titre: String(j.titre || "Fiche").slice(0, 60), ref: {}, donnees: j };
        return this.ouvrirFenetre(piece, null, null);
      }).catch(function () { return null; });
    }
    dite(plan, recentId) {
      toileDite(plan, { fenetres: this.fenetres, conversation: this.conversation, parent: this.r, ouvrir: (p, i) => this.ouvrirFenetre(p, i, recentId) });
    }
    // La fin d'un tour dont les pièces sont déjà à l'écran : le plan, sa phrase et sa suite, sans rien refaire.
    garderPlan(plan, question) {
      this.plan = plan;
      this.question = question || "";
      this.cle = JSON.stringify(plan);
      this.doigt = null;
      this.composer(false);
      mdrRendre(this.phrase, toilePhraseDoublon(plan) ? "" : toileCouper(plan.phrase, 300));
      if (this.suite) this.suite.replaceChildren();
      toileReponses(this.suite, plan.suite, this.contexte());
    }
    idsDuFil() {
      var ids = [];
      this.fil.forEach(function (x) { (Array.isArray(x.plan && x.plan.pieces) ? x.plan.pieces : []).forEach(function (p) { if (p && typeof p.id === "string") ids.push(p.id); }); });
      return ids;
    }
    // Replier la conversation (la croix, 2 min sans geste) : les échanges sont aux Récents, la toile revient à l'accueil.
    replierConversation() {
      this.envoi++;
      this.fermerTout();
      this.ecarter();
      this.vider(true); this.viderFil();
      this.cle = null; this.plan = null; this.question = ""; this.doigt = null; this.garde = 0; this.ici = false;
      this.montrerMode("veille");
      this.veille.accueil();
    }
    // Un geste sous une pièce de la conversation.
    actionsDe(piece, rang) {
      var self = this;
      return {
        epingler: function (bouton, etat) {
          if (!self.recentId) { etat.textContent = "Igor n'a pas fini : réessayez dans un instant."; return; }
          var oui = !bouton.classList.contains("on");
          self.poster(self.api + "/toile/recents/epingle", { id: self.recentId, oui: oui }).then(function (x) {
            if (x.status === 409) { etat.textContent = "6 épingles au plus."; return; }
            if (!x.ok) { etat.textContent = "L'épingle n'a pas tenu."; return; }
            bouton.classList.toggle("on", oui); bouton.textContent = oui ? "Désépingler" : "Épingler"; etat.textContent = "";
          }).catch(function () { etat.textContent = "L'épingle n'a pas tenu."; });
        },
        plein: function () { self.ouvrirFenetre(piece, rang, self.recentId, { plein: true }); },
        envoyer: function (pos, etat) {
          var corps = { lat: pos.lat, lon: pos.lon }; if (pos.nom) corps.nom = pos.nom;
          self.poster(self.api + "/toile/envoyer", corps).then(function (x) { etat.textContent = x.ok ? "" : "Aucun téléphone joignable."; }).catch(function () { etat.textContent = "L'envoi n'est pas passé."; });
        },
      };
    }
    // Une pièce de la conversation, sans la faire passer par « Accueil » quand c'est la dernière.
    oterPiece(entree) {
      var i = this.pieces.indexOf(entree);
      if (i < 0) return;
      this.pieces.splice(i, 1);
      if (entree.contenu.fermer) entree.contenu.fermer();
      entree.cadre.remove();
    }
    // Même id, contenu changé pendant un même tour : la pièce est refaite à sa place, sans badge.
    remplacerPiece(entree, piece) {
      var i = this.pieces.indexOf(entree);
      var n = this.poser(piece, entree.rang, this.plan || { niveau: 2 }, {});
      this.pieces.splice(this.pieces.indexOf(n), 1);
      if (i >= 0) this.pieces.splice(i, 1, n); else this.pieces.push(n);
      entree.cadre.parentNode.insertBefore(n.cadre, entree.cadre);
      if (entree.contenu.fermer) entree.contenu.fermer();
      entree.cadre.remove();
      return n;
    }
    poser(piece, i, plan, opts) {
      var cadre = el("section", "piece", this.pile);
      cadre.dataset.type = String(piece && piece.type || "");
      cadre.style.animationDelay = (0.12 + i * 0.18) + "s";
      var tete = el("div", "tete", cadre);
      tete.style.position = "relative";
      // L'étiquette : la sorte de la pièce (contrat v1) ; l'ancien plan plat la déduit du type et du niveau.
      var sorte = piece && piece.sorte ? piecesSorte(piece) : (["meteo", "calculatrice", "minuteur", "homelab", "camera"].indexOf(piece && piece.type) >= 0 || (plan && plan.niveau === 1) ? "native" : "composee");
      el("span", "badge" + (sorte === "native" ? "" : " " + sorte), tete, sorte === "composee" ? "composée" : sorte);
      if (opts && opts.recomposee) el("span", "badge recomposee", tete, "recomposée");
      el("span", "titre", tete, toileTitre(piece));
      var croix = el("button", "fermer", tete, "×"); croix.type = "button";
      croix.setAttribute("aria-label", "Fermer la pièce");
      var contenu = el("div", "contenu", cadre);
      var ctx = this.contexte();
      var node = fabriquerPiece(piece, this.hassCourant, ctx);
      contenu.appendChild(node);
      piecesDessinerBoutons(cadre, piece && piece.boutons, piecesCtxDe(ctx, node), piece);
      // Sous la pièce : Épingler, Plein écran, Envoyer au téléphone (toile-conversation.js).
      this.conversation.actions(cadre, piece, this.actionsDe(piece, i));
      var entree = { piece: piece, cadre: cadre, contenu: node, rang: i };
      this.pieces.push(entree);
      croix.addEventListener("click", () => this.retirer(entree));
      this.glisser(entree);
      return entree;
    }
    // ----- les fenêtres : une pièce hors conversation -----
    // `rang` : le rang de la pièce dans plan.pieces, `recentId` : le Récent du plan d'où elle vient (absent : jamais jetée côté site).
    ouvrirFenetre(piece, rang, recentId, opts) {
      var f = this.fenetres.ouvrir(piece, toileTitre(piece), { recent_id: typeof recentId === "string" && recentId ? recentId : null, rang: Number.isInteger(rang) && rang >= 0 && rang <= 2 ? rang : null });
      if (opts && opts.plein && f.rangee !== "plein") this.fenetres.basculerPlein(f);
      return f;
    }
    fabriquerFenetre(piece, corps) {
      var ctx = this.contexte();
      var node = fabriquerPiece(piece, this.hassCourant, ctx);
      corps.appendChild(node);
      piecesDessinerBoutons(corps.parentNode, piece && piece.boutons, piecesCtxDe(ctx, node), piece);
      return node;
    }
    // La croix et « Accueil » rangent aux Récents (le plan y est déjà) ; la corbeille appelle le site, si l'on connaît le Récent.
    versRecents(piece, jete, meta) {
      if (!jete || !meta || !meta.recent_id) return;
      var corps = { recent_id: meta.recent_id };
      if (meta.rang !== null && meta.rang !== undefined) corps.piece = meta.rang;
      this.poster(this.api + "/toile/recents/jeter", corps).catch(function () {});
    }
    // Glisser une pièce vers le bas la ferme (au-delà de 160 px) ; en deçà, elle revient.
    glisser(entree) {
      var c = entree.cadre, x0 = 0, y0 = 0, id = null, tire = false, dy = 0, avale = false;
      c.addEventListener("pointerdown", (e) => {
        var chemin = e.composedPath ? e.composedPath() : [];
        // Dans une zone qui défile (tableau, texte), le doigt fait défiler.
        if (chemin.some(function (n) { return n.classList && n.classList.contains("defile") && n.scrollHeight > n.clientHeight + 2; })) return;
        id = e.pointerId; x0 = e.clientX; y0 = e.clientY; tire = false; dy = 0;
      });
      c.addEventListener("pointermove", (e) => {
        if (e.pointerId !== id) return;
        var mx = e.clientX - x0, my = e.clientY - y0;
        if (!tire && my > 14 && my > Math.abs(mx) * 1.2) { tire = true; c.classList.add("tire"); try { c.setPointerCapture(id); } catch (x) { /* déjà relâché */ } }
        if (tire) { dy = Math.max(0, my); c.style.transform = "translateY(" + dy + "px)"; c.style.opacity = String(Math.max(0.25, 1 - dy / 700)); }
      });
      var fin = (e) => {
        if (e.pointerId !== id) return;
        id = null;
        if (!tire) return;
        tire = false; avale = true;
        c.classList.remove("tire");
        if (dy > 160) this.retirer(entree);
        else { c.style.transform = ""; c.style.opacity = ""; }
        setTimeout(function () { avale = false; }, 0);
      };
      c.addEventListener("pointerup", fin);
      c.addEventListener("pointercancel", fin);
      c.addEventListener("click", function (e) { if (avale) { e.stopPropagation(); e.preventDefault(); } }, true);
    }
    retirer(entree) {
      var i = this.pieces.indexOf(entree);
      if (i < 0) return;
      this.pieces.splice(i, 1);
      if (this.doigt && this.doigt.piece === i) this.doigt = null;
      else if (this.doigt && this.doigt.piece > i) this.doigt.piece--;
      if (entree.contenu.fermer) entree.contenu.fermer();
      entree.cadre.classList.add("part");
      setTimeout(function () { entree.cadre.remove(); }, 260);
      if (!this.pieces.length && this.plan && (this.plan.pieces || []).length) this.accueil();
    }
    vider(oublier) {
      this.pieces.forEach(function (p) { if (oublier && p.contenu.fermer) p.contenu.fermer("accueil"); });
      this.pieces = [];
      this.pile.replaceChildren();
      if (this.suite) this.suite.replaceChildren();
      this.phrase.replaceChildren();
      this.dem.hidden = true;
      this.composer(false);
    }
    composer(oui) {
      this.statut.classList.toggle("compose", !!oui);
      this.statut.hidden = !oui;
    }
    // ----- le fil court : les échanges d'avant -----
    // L'échange affiché (une réponse d'Igor) monte dans le fil quand un autre le remplace ; 6 au plus.
    archiver() {
      if (!this.plan) return;
      var plan = this.plan;
      this.fil.push({ q: this.question || "", phrase: toilePhraseDoublon(plan) ? "" : toileCouper(plan.phrase, 300), plan: plan, titres: (Array.isArray(plan.pieces) ? plan.pieces : []).slice(0, 3).map(toileTitre).filter(Boolean) });
      if (this.fil.length > 6) this.fil.shift();
      this.plan = null;
      this.dessinerFil();
    }
    dessinerFil() {
      this.avant.replaceChildren();
      this.fil.forEach((x) => {
        // Jamais le texte du tour en cours deux fois : un échange du fil qui est ce tour-ci n'est pas dessiné.
        if (this.plan && toilePlanMeme(x.plan, this.plan)) return;
        var b = el("button", "ech", this.avant); b.type = "button";
        b.setAttribute("aria-label", "Revoir cette réponse");
        if (x.q) el("span", "moi", b, x.q);
        var l = el("span", "lui", b);
        if (x.phrase) mdrRendre(el("span", "md", l), x.phrase, { max: 300 });
        x.titres.forEach(function (t) { el("i", "", l, toileCouper(t, 40)); });
        b.addEventListener("click", () => this.revoir(x));
      });
      this.avant.scrollTop = this.avant.scrollHeight;
    }
    viderFil() { this.fil = []; if (this.avant) this.avant.replaceChildren(); }
    // Un échange d'avant, touché : il redevient l'échange affiché (le plan gardé, sans rappeler Igor).
    revoir(x) {
      var i = this.fil.indexOf(x);
      if (i < 0) return;
      this.fil.splice(i, 1);
      this.ecarter();
      this.afficherPlan(x.plan, x.q || null);
      this.resterIci();
    }
    // Le plan affiché, et le dernier que le site a publié (ce n'est pas le même après « revoir »), ne reviennent
    // pas par la sonde.
    ecarter() { if (this.cle) this.ecarte = this.cle; if (this.dernierSite) this.ecarteSite = this.dernierSite; }
    // Une réponse demandée ici reste tant qu'on ne touche pas « Accueil », et 2 min sans toucher.
    resterIci() { this.ici = true; this.garde = Date.now() + TOILE_REPONSE_MS; }
    // ----- Accueil : la veille, d'un seul toucher -----
    // Ferme absolument tout calque : le Bureau, les Pages, la lecture et la Musique (B2), les feuilles, les
    // panneaux, le clavier, une confirmation (comme « Annuler ») ; une demande en vol est abandonnée (sa réponse,
    // publiée par le site, ne reviendra pas par la sonde). Le mode Travail du site, lui, ne change pas.
    accueil() {
      this.envoi++;
      this.fermerTout();
      if (this.onglets) this.onglets.fermer();
      if (this.homelab) this.homelab.fermer();
      if (this.b2) this.b2.fermer();
      toileConfirmerAnnuler();
      this.fenetres.toutRanger();
      this.conversation.remettre();
      // Une confirmation restée ouverte dans un écran (Maison) : comme « Annuler ».
      [].forEach.call(this.r.querySelectorAll(".ecrans .p-confirmer button:not(.oui)"), function (b) { b.click(); });
      this.ecarter();
      this.vider(true); this.viderFil();
      this.cle = null; this.plan = null; this.question = ""; this.doigt = null; this.garde = 0; this.ici = false;
      this.montrerMode("veille");
      this.veille.accueil();
    }
    // Les panneaux légers (menu d'appui long, champ et clavier, panneau du son). B2 et les confirmations : « Accueil ».
    fermerTout() { this.fermerMenu(); this.fermerDemande(); if (this.cloche) this.cloche.fermer(); if (this.telephone) this.telephone.fermer(); if (this.onglets) this.onglets.fermerGrille(); }
    // ----- l'appui long : « Demander à Igor sur cette ligne » -----
    appuiLong(e) {
      var i = this.pieces.findIndex(function (p) { return p.contenu === e.target; });
      if (i < 0 || !e.detail) return;
      var nom = String((e.detail.ligne || [])[0] || "").slice(0, 80);
      this.doigt = { piece: i, ligne: nom, a: Date.now() };
      this.menu.replaceChildren();
      el("div", "t", this.menu, "Appui long sur « " + nom + " »");
      var q = el("button", "", this.menu); q.type = "button";
      toileOeil(q, false);
      el("span", "", q, "Demander à Igor sur cette ligne");
      q.addEventListener("click", () => this.ouvrirDemande(nom));
      var f = el("button", "", this.menu, "Fermer"); f.type = "button";
      f.addEventListener("click", () => this.fermerMenu());
      this.voile.hidden = false; this.menu.hidden = false;
      var y = Math.max(140, Math.min(Number(e.detail.y || 600) + 60, 1920 - 164 - 360));
      this.menu.style.top = y + "px";
    }
    fermerMenu() { this.menu.hidden = true; this.voile.hidden = true; }
    // ----- « Demander à Igor » : l'oreille écoute, comme à son nom ; le clavier sur demande (23 décembre 2026) -----
    // Le mur n'a pas de micro : le bouton prévient l'oreille (POST /toile/ecouter). Sans oreille, on écrit.
    parlerAIgor() {
      this.fermerMenu();
      if (!this.ecouteZone || !this.discussion.etat().presente) { this.ouvrirDemande(null); this.sur.textContent = "L'oreille n'est pas là : écrivez votre question"; return; }
      this.ecouteZone.appeler();
      this.poster(this.api + "/toile/ecouter", { actif: true }).then((x) => { if (x.ok) this.sonder(); else throw new Error(String(x.status)); }).catch(() => {
        if (this.ecouteZone.etat() === "appel") { this.ouvrirDemande(null); this.sur.textContent = "Igor ne peut pas écouter : écrivez votre question"; }
      });
    }
    // Le bouton clavier de la zone : l'oreille renonce, la page de conversation s'ouvre avec le champ.
    ecrireAuClavier() {
      this.poster(this.api + "/toile/ecouter", { actif: false }).catch(function () {});
      // La phrase de cette écoute, si elle arrive quand même, n'ouvre plus rien.
      if (typeof this.vocalEcoute === "number") this.vocalFini = this.vocalEcoute;
      this.ouvrirDemande(null);
    }
    // La grande page de conversation, vide, sous le champ ; une réponse déjà affichée y reste.
    ouvrirPageDemande() {
      if (this.mode === "toile") return;
      if (this.b2 && this.b2.ouvert()) this.b2.fermer();
      toileConfirmerAnnuler();
      this.vider(true);
      this.cle = null; this.plan = null; this.question = ""; this.ici = true;
      this.garde = Infinity;
      this.montrerMode("toile");
      var v = el("div", "page-vide", this.pile);
      toileOeil(v, false);
      el("b", "", v, "Que voulez-vous savoir ?");
      el("span", "", v, "La réponse d'Igor s'affichera ici.");
      this.conversation.ouvrir();
    }
    // Un texte commencé, ou le clavier ouvert : la voix n'y touche pas.
    ecritEnCours() { return !this.demander.hidden && (!this.clavier.hidden || !!this.champ.value.trim()); }
    // La croix du champ : la barre revient ; sur une page restée vide, l'accueil.
    quitterChamp() { if (this.pile.querySelector(".page-vide")) this.accueil(); else this.fermerDemande(); }
    // Après la réponse à une demande écrite : le champ est là pour la suite, clavier fermé.
    champPourLaSuite() {
      if (this.mode !== "toile" || !this.auClavier) { this.ecouteZone.ecritFini(); return; }
      this.sur.textContent = "Votre question à Igor"; this.sur.classList.remove("err");
      this.champ.value = "";
      this.ecouteZone.ecrire();
      this.demander.hidden = false;
      this.placerChamp();
    }
    // ----- le champ, le clavier, puis la demande -----
    ouvrirDemande(sur) {
      this.fermerMenu();
      this.sur.textContent = sur ? "Sur la ligne « " + sur + " »" : "Votre question à Igor";
      this.sur.classList.remove("err");
      if (!sur && this.doigt && this.doigt.ligne) this.doigt = null;
      this.champ.value = "";
      this.auClavier = true;
      this.ouvrirPageDemande();
      if (this.ecouteZone) this.ecouteZone.ecrire();
      this.demander.hidden = false;
      try { this.champ.focus({ preventScroll: true }); } catch (x) { /* rien */ }
      ouvrirClavier(this.champ);
      this.placerChamp();
    }
    fermerDemande() {
      this.auClavier = false;
      this.cacherDemande();
      if (this.ecouteZone) this.ecouteZone.fermerEcrit();
    }
    // Le champ et le clavier seuls (la zone d'Igor passe à la suite d'elle-même).
    cacherDemande() {
      if (this.demander) this.demander.hidden = true;
      if (this.clavier && !this.clavier.hidden) this.clavier.fermer();
      this.style.removeProperty("--ecrit-plus");
    }
    // Une à trois lignes, puis le champ défile ; la zone grandit avec lui et le clavier monte d'autant.
    placerChamp() {
      if (this.demander.hidden) return;
      this.champ.style.height = "";
      var h = Math.max(70, Math.min(154, this.champ.scrollHeight + 2));
      this.champ.style.height = h + "px";
      this.champ.scrollTop = this.champ.scrollHeight;
      this.style.setProperty("--ecrit-plus", (h - 70) + "px");
      if (this.ecouteZone) this.ecouteZone.hauteurEcrit(132 + h - 70);
    }
    envoyer() {
      var q = String(this.champ.value || "").trim().slice(0, 500);
      if (!q) {
        // Un champ vide : le dire, au lieu de ne rien faire.
        this.sur.textContent = "Écrivez votre demande";
        this.sur.classList.add("err");
        this.sur.setAttribute("role", "status");
        return;
      }
      clavierNoter(q);
      // Écrite dans la zone d'Igor : elle y reste, et suit ce tour-là (son numéro) jusqu'à la réponse.
      if (this.ecouteZone) this.ecouteZone.ecritPart(q);
      this.envoyerQuestion(q);
      this.ecritTour = this.envoi; this.auClavier = true;
    }
    // Une demande à Igor : tapée, ou un bouton ✦ / un choix d'une question touchés sur la toile.
    envoyerQuestion(q) {
      q = String(q || "").trim().slice(0, 500);
      if (!q) return;
      var ecran = this.mode === "toile" ? resumeEcran(this.pieces.map(function (p) { return p.contenu; }), this.doigt) : "écran : veille";
      this.fermerDemande();
      // Toujours là où la réponse se voit : le Bureau, les Pages, la lecture, la Musique se ferment (un plan qui
      // vise le Bureau le rouvre, toile-b2.js), une confirmation restée ouverte est annulée.
      if (this.b2 && this.b2.ouvert()) this.b2.fermer();
      toileConfirmerAnnuler();
      this.archiver();
      this.ecarter();
      this.vider(true);
      this.cle = null; this.plan = null; this.question = q; this.ici = true;
      this.reponsePlan.demande();
      this.garde = Infinity;
      this.montrerMode("toile");
      this.dem.hidden = false;
      this.demQ.textContent = "« " + q + " »";
      this.demS.textContent = "demandé au doigt";
      this.composer(true);
      // La conversation : « Igor regarde… », la silhouette, puis les pièces au fil de /toile/etat (chaque seconde).
      this.recentId = null;
      this.conversation.demande(q);
      var n = ++this.envoi;
      this.attendues++;
      this.rapide = this.rapide || setInterval(() => { if (this.attendues) this.sonder(); else { clearInterval(this.rapide); this.rapide = null; } }, 1000);
      this.poster(this.api + "/toile/demander", { question: q, ecran: ecran }, { "X-Igor-Pieces": IgorPieces.types().join(",") }, TOILE_DEMANDE_MS).then((x) => {
        return x.json().catch(function () { return {}; }).then(function (j) { return { statut: x.status, j: j && typeof j === "object" ? j : {} }; });
      }, function (e) { return { statut: 0, delai: !!(e && e.name === "AbortError"), j: {} }; }).then((r) => {
        this.attendues = Math.max(0, this.attendues - 1);
        if (n === this.ecritTour && this.ecouteZone && this.ecouteZone.etat() !== "ecrit") this.champPourLaSuite();
        if (!this.attendues && this.rapide) { clearInterval(this.rapide); this.rapide = null; }
        if (r.statut === 401) { this.reconnexion(); return; }
        var plan = r.statut === 200 && r.j.plan && typeof r.j.plan === "object" ? r.j.plan : null;
        if (n !== this.envoi || this.mode !== "toile") {
          // Abandonnée (« Accueil », verrou, une autre demande) : son plan, publié par le site, ne revient pas par la sonde.
          if (plan) { var k = JSON.stringify(plan); this.dernierSite = k; if (k !== this.cle) this.ecarteSite = k; }
          return;
        }
        if (!plan) {
          this.composer(false);
          this.conversation.fini();
          this.montrerErreur(toileErreurDemande(r), q);
          return;
        }
        this.ecarte = null; this.ecarteSite = null;
        this.dernierSite = JSON.stringify(plan);
        if (typeof r.j.recent_id === "string" && r.j.recent_id) this.recentId = r.j.recent_id;
        // Les pièces déjà arrivées pendant le tour restent (rien n'est doublé) ; sinon la toile montre le plan.
        this.moteurDe = r.j.moteur;
        if (!this.conversation.publier(plan, q)) this.afficherPlan(plan, q);
        else { this.demS.textContent = "demandé au doigt" + toileMoteurLibelle(r.j.moteur); this.conversation.ouvrir(); }
        this.moteurDe = null;
        this.resterIci();
        this.lireCompteur();
      });
    }
    // Une demande sans réponse : la cause, « Réessayer » (la même question), « Fermer ». Reste jusqu'au toucher.
    montrerErreur(message, q) {
      this.reponsePlan.quitter();
      this.pile.replaceChildren();
      var e = el("div", "erreur", this.pile);
      e.setAttribute("role", "alert");
      el("div", "m", e, message);
      var bt = el("div", "bt", e);
      var re = el("button", "re", bt, "Réessayer"); re.type = "button";
      re.addEventListener("click", () => this.envoyerQuestion(q));
      var f = el("button", "", bt, "Fermer"); f.type = "button";
      f.addEventListener("click", () => this.accueil());
      this.garde = Infinity;
    }
  }
  if (!customElements.get("igor-toile")) customElements.define("igor-toile", IgorToile);
  window.IgorToileEcrans = window.IgorToileEcrans || {};
  window.IgorToileEcrans.ouvrirFiche = function (ref) { var t = document.querySelector("igor-toile"); return t ? t.ouvrirFiche(ref) : Promise.resolve(null); };
  window.IgorToile = { fabriquerPiece: fabriquerPiece, resumeEcran: resumeEcran, ouvrirClavier: ouvrirClavier, calculer: toileCalculer };
