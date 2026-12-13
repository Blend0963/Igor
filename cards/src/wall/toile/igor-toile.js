  // ===== <igor-toile> : la page du mur (croquis 89) =====
  // Le site décide de la scène (GET api/toile/etat, toutes les 2 s) : verrou, alarme,
  // toile (le plan d'Igor : une phrase et au plus 3 pièces) ou veille. Sans réponse
  // depuis 30 s, la page se verrouille d'elle-même (une panne n'ouvre jamais). Elle
  // renouvelle sa session toutes les 5 min (POST renouveler) ; refusée, elle affiche
  // « Reconnexion… » et repart par /ouvrir (le kiosque redemande un lien à l'agent).
  // Tactile seul : « Accueil » en bas ramène la veille d'un seul toucher, quoi qu'il y
  // ait d'ouvert ; chaque pièce a sa croix et se ferme en la glissant vers le bas.
  var TOILE_CSS = [
    ":host { display: block; position: fixed; inset: 0; overflow: hidden; background: var(--t-bg); --barre-h: 164px; }",
    ".haut { position: absolute; left: 48px; right: 48px; top: 0; height: 104px; display: flex; align-items: center; gap: 20px; }",
    ".haut .marque { font-family: var(--t-font); font-weight: 600; font-size: 30px; letter-spacing: 0.18em; }",
    ".haut .statut { margin-left: auto; display: flex; align-items: center; gap: 14px; font-size: 26px; color: var(--t-dim); }",
    ".haut .statut i { width: 14px; height: 14px; border-radius: 50%; background: var(--t-green); }",
    ".haut .statut.compose { color: var(--t-blue); } .haut .statut.compose i { background: var(--t-blue); animation: pouls 1.2s ease-in-out infinite; }",
    "@keyframes pouls { 50% { opacity: 0.3; } }",
    ".vue { position: absolute; top: 104px; left: 40px; right: 40px; bottom: var(--barre-h); display: flex; flex-direction: column; gap: 22px; padding-bottom: 16px; }",
    ".dem { flex: none; display: flex; gap: 22px; align-items: flex-start; }",
    ".dem svg { flex: none; width: 44px; height: 44px; fill: var(--t-fg); margin-top: 6px; }",
    ".dem .q { font-size: 40px; line-height: 1.22; }",
    ".dem .s { color: var(--t-mute); font-size: 22px; margin-top: 8px; }",
    ".phrase { flex: none; font-size: 36px; line-height: 1.3; margin: 0; }",
    ".phrase:empty { display: none; }",
    ".pile { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 20px; }",
    ".piece { flex: 0 1 auto; min-height: 200px; display: flex; flex-direction: column; background: var(--t-card); border: 1px solid var(--t-line); border-radius: 24px; overflow: hidden; touch-action: none;",
    "  animation: arrive 0.45s cubic-bezier(.2,.7,.2,1) both; transition: transform 0.25s ease, opacity 0.25s ease; }",
    ".piece.tire { transition: none; }",
    ".piece.part { transform: translateY(110%) !important; opacity: 0 !important; }",
    "@keyframes arrive { from { opacity: 0; transform: translateY(24px); } }",
    ".piece[data-type=calculatrice] { flex: 1 1 auto; min-height: 560px; }",
    ".piece .tete { flex: none; display: flex; align-items: center; gap: 16px; padding: 10px 10px 6px 28px; min-height: 88px; }",
    ".piece .tete::before { content: ''; position: absolute; left: 50%; width: 64px; height: 5px; border-radius: 3px; background: var(--t-line); transform: translate(-50%, -34px); }",
    ".piece .badge { flex: none; font-size: 21px; border: 1px solid currentColor; border-radius: 20px; padding: 3px 14px; color: var(--t-green); opacity: 0.9; }",
    ".piece .badge.composee { color: var(--t-turq, #4cc4b4); }",
    ".piece .badge.question { color: var(--t-amber); }",
    ".piece .p-boutons { flex: none; padding: 0 28px 22px; --igor-zoom: 2; }",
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
    ".attente { flex: none; height: 220px; border: 2px dashed var(--t-line); border-radius: 24px; display: grid; place-items: center; color: var(--t-mute); font-size: 28px; animation: pouls 1.6s ease-in-out infinite; }",
    // Le menu d'appui long, sur un voile qui ne couvre jamais la barre du bas.
    ".voile { position: absolute; left: 0; right: 0; top: 0; bottom: var(--barre-h); z-index: 120; background: rgba(0,0,0,0.5); animation: fondu 0.2s both; }",
    "@keyframes fondu { from { opacity: 0; } }",
    ".menu { position: absolute; left: 140px; right: 140px; z-index: 130; background: var(--t-card2); border: 1px solid var(--t-line); border-radius: 20px; overflow: hidden; animation: fondu 0.2s both; }",
    ".menu .t { color: var(--t-dim); font-size: 24px; padding: 22px 28px; border-bottom: 1px solid var(--t-line); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".menu button { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 92px; padding: 0 28px; border-radius: 0; background: transparent; font-size: 30px; text-align: left; border-bottom: 1px solid var(--t-line); }",
    ".menu button:last-child { border-bottom: 0; color: var(--t-dim); }",
    // Le champ « Demander à Igor », posé au-dessus du clavier (ou de la barre).
    ".demander { position: absolute; left: 24px; right: 24px; bottom: calc(var(--barre-h) + var(--clavier-h, 0px) + 12px); z-index: 140; background: var(--t-card); border: 1px solid var(--t-line); border-radius: 24px; padding: 22px 24px; display: flex; flex-direction: column; gap: 16px; }",
    ".demander .sur { color: var(--t-dim); font-size: 24px; }",
    ".demander .champ { font: inherit; font-size: 34px; color: var(--t-fg); background: var(--t-card2); border: 2px solid var(--t-line); border-radius: 16px; padding: 14px 18px; min-height: 120px; resize: none; outline: none; user-select: text; -webkit-user-select: text; }",
    ".demander .champ:focus { border-color: var(--t-dim); }",
    ".demander .bt { display: flex; gap: 16px; justify-content: flex-end; }",
    ".demander .bt button { font-size: 28px; padding: 0 34px; height: 80px; border-radius: 40px; }",
    ".demander .envoyer { background: var(--t-red); color: #fff; }",
    "igor-clavier { position: absolute; left: 0; right: 0; bottom: var(--barre-h); z-index: 145; animation: monte 0.22s ease-out both; }",
    "@keyframes monte { from { transform: translateY(40px); opacity: 0; } }",
    ".reco { position: absolute; inset: 0; z-index: 300; background: #000; display: grid; place-items: center; color: var(--t-dim); font-size: 40px; }",
    "@media (prefers-reduced-motion: reduce) { .piece, .voile, .menu, igor-clavier, .attente, .haut .statut.compose i { animation: none; } .piece { transition: none; } }"
  ].join("\n");
  var TOILE_MICRO = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11z'/></svg>";

  class IgorToile extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this.pieces = []; this.cle = null; this.ecarte = null; this.doigt = null; this.garde = 0; this.hassCourant = null;
    }
    connectedCallback() { if (!this.r) this.construire(); }
    construire() {
      var r = this.shadowRoot;
      this.r = r;
      el("style", "", r, [TOILE_VARS, TOILE_OEIL_CSS, TOILE_CSS, PIECES_BOUTONS_CSS, TOILE_VERROU_CSS, TOILE_BARRE_CSS, TOILE_SON_CSS,
        // Écrans du mur (B1).
        TOILE_ECRANS_CSS, TOILE_ACCUEIL_CSS, TOILE_MAISON_CSS, TOILE_RECENTS_CSS, TOILE_NUIT_CSS, TOILE_EXPLORER_CSS, TOILE_REPONSES_CSS].join("\n"));
      // Le haut : l'œil, IGOR, et ce que fait l'IA.
      this.haut = el("div", "haut", r);
      toileOeil(this.haut, false);
      el("span", "marque", this.haut, "IGOR");
      this.statut = el("div", "statut", this.haut);
      el("i", "", this.statut);
      this.statutTx = el("span", "", this.statut, "Vous êtes là");
      // La toile : la demande, la phrase d'Igor, la pile de pièces.
      this.vue = el("div", "vue", r);
      this.dem = el("div", "dem", this.vue);
      this.dem.innerHTML = TOILE_MICRO;
      var dq = el("div", "", this.dem);
      this.demQ = el("div", "q", dq); this.demS = el("div", "s", dq);
      this.phrase = el("p", "phrase", this.vue);
      this.pile = el("div", "pile", this.vue);
      // Les boutons de suite de la réponse (contrat des pièces, § 3), sous les pièces.
      this.suite = el("div", "suite", this.vue);
      this.suite.style.setProperty("--igor-zoom", "2");
      // Écrans du mur (B1, toile-ecrans.js) : accueil, Maison, Explorer, Récents, Nuit, à la place de la veille.
      this.veille = toileEcrans(r, this);
      this.barre = toileBarre(r, { accueil: () => this.accueil(), demander: () => this.ouvrirDemande(null) });
      // Le son de la maison : un bouton de la barre et son panneau (toile-son.js).
      this.son = toileSonMaison(r, this.barre.gauche, {
        api: () => this.api,
        demander: (chemin, init) => this.demander_(chemin, init),
        poster: (chemin, corps) => this.poster(chemin, corps),
        avantOuvrir: () => this.fermerTout(),
      });
      // B2 : Bureau, Pages et lecture, mini-lecteur de musique (toile-b2.js ; window.IgorToileB2).
      this.b2 = toileB2(this);
      // Le menu d'appui long et son voile.
      this.voile = el("div", "voile", r); this.voile.hidden = true;
      this.menu = el("div", "menu", r); this.menu.hidden = true;
      this.voile.addEventListener("click", () => this.fermerMenu());
      // Le champ « Demander à Igor ».
      this.demander = el("div", "demander", r); this.demander.hidden = true;
      this.demander.setAttribute("data-clavier-zone", "");
      this.sur = el("div", "sur", this.demander, "Votre question à Igor");
      this.champ = el("textarea", "champ", this.demander);
      this.champ.setAttribute("inputmode", "none");
      this.champ.setAttribute("maxlength", "500");
      this.champ.setAttribute("rows", "2");
      this.champ.setAttribute("aria-label", "Votre question à Igor");
      this.champ.addEventListener("pointerdown", () => ouvrirClavier(this.champ));
      this.champ.addEventListener("valider", () => this.envoyer());
      var bt = el("div", "bt", this.demander);
      var fd = el("button", "fermer-demande", bt, "Fermer"); fd.type = "button";
      fd.addEventListener("click", () => this.fermerDemande());
      var en = el("button", "envoyer", bt, "Envoyer"); en.type = "button";
      en.addEventListener("click", () => this.envoyer());
      this.clavier = el("igor-clavier", "", r);
      r.addEventListener("clavier-change", () => this.placerChamp());
      this.verrou = toileVerrou(r);
      // Un geste sur la toile la garde (POST touche), au plus une fois toutes les 10 s.
      this.vue.addEventListener("pointerdown", () => this.touche());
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
    poster(chemin, corps, entetes) {
      return this.demander_(chemin, { method: "POST", headers: Object.assign({ "Content-Type": "application/json", "X-Igor-Site": "1" }, entetes || {}), body: JSON.stringify(corps || {}) }, 30000);
    }
    // Ce que les pièces savent faire ici : agir (⚡), relire la météo, envoyer un texte (✦, une réponse).
    contexte() {
      var api = this.api;
      return {
        agir: api + "/pieces/agir",
        meteo: function (lieu) { return api + "/toile/meteo?lieu=" + encodeURIComponent(lieu); },
        envoyer: (texte) => this.envoyerQuestion(texte),
        // Écrans du mur (B1) : « Plein écran » d'une pièce explorer ouvre l'écran Explorer.
        ouvrir: (cible) => { if (cible && cible.ecran === "explorer") { this.accueil(); this.veille.aller("explorer"); } },
      };
    }
    // ----- la boucle -----
    demarrer() {
      if (this.demarre) return;
      this.demarre = true;
      if (!this.r) this.construire();
      if (!customElements.get("ha-card")) customElements.define("ha-card", class extends HTMLElement {});
      this.dernierOk = Date.now();
      this.sonder();
      this.minuterie = setInterval(() => this.sonder(), 2000);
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
        if (x.status === 401 || x.status === 403) this.reconnexion();
      }).catch(() => {});
    }
    reconnexion() {
      if (this.reco) return;
      [this.minuterie, this.renouvellement, this.lecture, this.comptage].forEach(clearInterval);
      this.montrerMode("verrou");
      this.reco = el("div", "reco", this.r, "Reconnexion…");
      setTimeout(() => { window.location.replace(this.base + "/ouvrir"); }, 1500);
    }
    lireMaison() {
      if (this.mode !== "toile" && this.mode !== "veille") return;
      this.son.lire();
      this.demander_(this.api + "/states").then((x) => {
        if (x.status === 401) { this.reconnexion(); return null; }
        return x.ok ? x.json() : null;
      }).then((liste) => {
        if (!Array.isArray(liste) || (this.mode !== "toile" && this.mode !== "veille")) return;
        var states = {};
        liste.forEach(function (s) { if (s && s.entity_id) states[s.entity_id] = s; });
        var h = window.IgorSite && window.IgorSite.hass ? Object.assign(window.IgorSite.hass(), { states: states }) : { states: states, callService: function () { return Promise.reject(new Error("pas de site")); } };
        this.hassCourant = h;
        this.veille.hass(h);
        this.pieces.forEach(function (p) { if (p.contenu.localName === "igor-piece-carte") p.contenu.hass = h; });
      }).catch(() => {});
    }
    lireCompteur() {
      if (this.mode !== "toile" && this.mode !== "veille") return;
      this.demander_(this.api + "/toile/compteur").then((x) => (x.ok ? x.json() : null)).then((c) => { if (c) this.barre.compteur(c); }).catch(() => {});
    }
    touche() {
      if (this.mode !== "toile" || Date.now() - (this.derniereTouche || 0) < 10000) return;
      this.derniereTouche = Date.now();
      this.poster(this.api + "/toile/touche", {}).catch(() => {});
    }
    // ----- l'état venu du site -----
    appliquer(etat) {
      var m = etat.mode;
      if (m === "verrou" || m === "alarme") { this.montrerMode(m); return; }
      if (m === "toile" && etat.plan && typeof etat.plan === "object") {
        var cle = JSON.stringify(etat.plan);
        if (cle !== this.ecarte) {
          if (cle !== this.cle) this.afficherPlan(etat.plan, null);
          this.montrerMode("toile");
          return;
        }
      }
      // Veille (ou un plan déjà renvoyé par « Accueil ») : la toile reste tant qu'un
      // minuteur tourne, ou juste après une réponse à une demande faite ici.
      if (this.mode === "toile" && (Date.now() < this.garde || this.minuteurEnCours())) return;
      if (this.mode !== "veille") { this.vider(true); this.cle = null; }
      this.montrerMode("veille");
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
        this.vider(false);
        this.cle = null; this.plan = null;
        this.veille.cacher(); this.veille.oublier(); this.hassCourant = null;
        this.son.oublier();
      }
      this.verrou.montrer(m);
      this.haut.hidden = m !== "toile";
      this.vue.hidden = m !== "toile";
      this.barre.el.hidden = ferme;
      if (m === "veille") this.veille.montrer(); else this.veille.cacher();
      if (!ferme && (avant === "verrou" || avant === "alarme" || !avant)) { this.lireMaison(); this.lireCompteur(); }
    }
    // ----- le plan d'Igor -----
    afficherPlan(plan, question) {
      this.vider(true);
      this.plan = plan;
      this.cle = JSON.stringify(plan);
      this.doigt = null;
      this.composer(false);
      this.dem.hidden = !question;
      if (question) {
        this.demQ.textContent = "« " + question + " »";
        this.demS.textContent = "demandé au doigt · " + (plan.niveau === 1 ? "compris par Igor, sans Mistral" : "composé par Mistral");
      }
      this.phrase.textContent = String(plan.phrase || "").slice(0, 300);
      (Array.isArray(plan.pieces) ? plan.pieces : []).slice(0, 3).forEach((p, i) => this.poser(p, i, plan));
      // Écrans du mur (B1) : la suite au-dessus de la barre, 2 min (toile-reponses.js).
      toileReponses(this.suite, plan.suite, this.contexte());
    }
    poser(piece, i, plan) {
      var cadre = el("section", "piece", this.pile);
      cadre.dataset.type = String(piece && piece.type || "");
      cadre.style.animationDelay = (0.12 + i * 0.18) + "s";
      var tete = el("div", "tete", cadre);
      tete.style.position = "relative";
      // L'étiquette : la sorte de la pièce (contrat v1) ; l'ancien plan plat la déduit du type et du niveau.
      var sorte = piece && piece.sorte ? piecesSorte(piece) : (["meteo", "calculatrice", "minuteur", "homelab", "camera"].indexOf(piece && piece.type) >= 0 || (plan && plan.niveau === 1) ? "native" : "composee");
      el("span", "badge" + (sorte === "native" ? "" : " " + sorte), tete, sorte === "composee" ? "composée" : sorte);
      el("span", "titre", tete, toileTitre(piece));
      var croix = el("button", "fermer", tete, "×"); croix.type = "button";
      croix.setAttribute("aria-label", "Fermer la pièce");
      var contenu = el("div", "contenu", cadre);
      var ctx = this.contexte();
      var node = fabriquerPiece(piece, this.hassCourant, ctx);
      contenu.appendChild(node);
      piecesDessinerBoutons(cadre, piece && piece.boutons, piecesCtxDe(ctx, node), piece);
      var entree = { piece: piece, cadre: cadre, contenu: node };
      this.pieces.push(entree);
      croix.addEventListener("click", () => this.retirer(entree));
      this.glisser(entree);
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
      this.phrase.textContent = "";
      this.dem.hidden = true;
      this.composer(false);
    }
    composer(oui) {
      this.statut.classList.toggle("compose", !!oui);
      this.statutTx.textContent = oui ? "Je compose…" : "Vous êtes là";
    }
    // ----- Accueil : la veille, d'un seul toucher -----
    accueil() {
      this.fermerTout();
      if (this.cle) this.ecarte = this.cle;
      this.vider(true);
      this.cle = null; this.plan = null; this.doigt = null; this.garde = 0;
      this.montrerMode("veille");
      this.veille.accueil();
    }
    fermerTout() { this.fermerMenu(); this.fermerDemande(); if (this.son) this.son.fermer(); }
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
    // ----- « Demander à Igor » : le champ, le clavier, puis la demande -----
    ouvrirDemande(sur) {
      this.fermerMenu();
      this.son.fermer();
      this.sur.textContent = sur ? "Sur la ligne « " + sur + " »" : "Votre question à Igor";
      if (!sur && this.doigt && this.doigt.ligne) this.doigt = null;
      this.champ.value = "";
      this.demander.hidden = false;
      try { this.champ.focus({ preventScroll: true }); } catch (x) { /* rien */ }
      ouvrirClavier(this.champ);
      this.placerChamp();
    }
    fermerDemande() {
      this.demander.hidden = true;
      if (this.clavier && !this.clavier.hidden) this.clavier.fermer();
      this.placerChamp();
    }
    placerChamp() {
      // Le clavier flottant (clavier-flottant.js) ne pousse pas le champ.
      var h = this.clavier && !this.clavier.hidden && !this.clavier.flottant ? this.clavier.getBoundingClientRect().height : 0;
      this.style.setProperty("--clavier-h", Math.round(h) + "px");
    }
    envoyer() {
      var q = String(this.champ.value || "").trim().slice(0, 500);
      if (!q) return;
      clavierNoter(q);
      this.envoyerQuestion(q);
    }
    // Une demande à Igor : tapée, ou un bouton ✦ / un choix d'une question touchés sur la toile.
    envoyerQuestion(q) {
      q = String(q || "").trim().slice(0, 500);
      if (!q) return;
      var ecran = this.mode === "toile" ? resumeEcran(this.pieces.map(function (p) { return p.contenu; }), this.doigt) : "écran : veille";
      this.fermerDemande();
      if (this.cle) this.ecarte = this.cle;
      this.vider(true);
      this.cle = null; this.plan = null;
      this.garde = Date.now() + 60000;
      this.montrerMode("toile");
      this.dem.hidden = false;
      this.demQ.textContent = "« " + q + " »";
      this.demS.textContent = "demandé au doigt";
      this.composer(true);
      el("div", "attente", this.pile, "Igor compose…");
      var n = (this.envoi = (this.envoi || 0) + 1);
      this.poster(this.api + "/toile/demander", { question: q, ecran: ecran }, { "X-Igor-Pieces": IgorPieces.types().join(",") }).then((x) => {
        if (x.status === 401) { this.reconnexion(); return null; }
        if (x.status === 429) return { trop: true };
        return x.ok ? x.json() : null;
      }).catch(() => null).then((j) => {
        if (n !== this.envoi || this.mode !== "toile") return;
        if (!j || !j.plan || typeof j.plan !== "object") {
          this.composer(false);
          this.pile.replaceChildren();
          this.phrase.textContent = j && j.trop
            ? "Assez de demandes pour l'instant : réessayez plus tard."
            : "Igor n'a pas pu répondre pour l'instant.";
          this.garde = Date.now() + 8000;
          return;
        }
        this.ecarte = null;
        this.afficherPlan(j.plan, q);
        this.garde = Date.now() + 8000;
        this.lireCompteur();
      });
    }
  }
  if (!customElements.get("igor-toile")) customElements.define("igor-toile", IgorToile);
  window.IgorToile = { fabriquerPiece: fabriquerPiece, resumeEcran: resumeEcran, ouvrirClavier: ouvrirClavier, calculer: toileCalculer };
