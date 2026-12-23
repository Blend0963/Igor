  // ===== les pièces de B2 (conception du 12 décembre 2026 : musique, agenda, listes, page, suivi) =====
  // musique (croquis 132 : A, grande pochette quand la pièce est seule et haute ; B, compacte sinon),
  // bibliotheque, enceintes, morceau, agenda, taches, courses, page, suivi. Le serveur remplit `donnees` ;
  // les images sont des identifiants que l'écran demande à SA porte de la musique (ctx.musique : au mur
  // « …/toile/musique », dans un fil « /site/api/musique/lecteur ») : jamais une adresse venue d'ailleurs.
  // « Deezer » est écrit en texte simple, sans logo ni couleur de marque. Tout texte passe par el() (textContent).
  // La musique sans Music Assistant trouvé (réponse 503 `non_reglee`) : ce qu'il faut faire, pas seulement le constat.
  var PIECES_MUSIQUE_NON_REGLEE = "La musique n'est pas réglée : Igor n'a pas trouvé Music Assistant dans Home Assistant. Vérifiez que l'intégration y est installée et chargée, ou saisissez son identifiant dans les Réglages d'Igor (« Musique : identifiant de Music Assistant »).";
  var B2_CSS = [
    ":host { display: block; min-height: 0; height: 100%; }",
    // Le corps défile en gardant la place des ombres de ses boutons, sur les côtés et en bas (pièce commune `debordCotes`).
    ".defile { height: var(--defile-h, 100%); overflow: auto; touch-action: pan-y; " + PIECES_MATIERE.debordCotes + " }",
    ".lignes { display: flex; flex-direction: column; gap: calc(6px * var(--p-z)); }",
    ".ligne { display: flex; align-items: center; gap: calc(10px * var(--p-z)); min-height: calc(32px * var(--p-z)); }",
    ".ligne .h { font-family: var(--p-num); color: var(--p-dim); min-width: calc(52px * var(--p-z)); }",
    ".ligne .x { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".ligne.passe { opacity: 0.5; } .ligne.encours .x { color: var(--p-turq); }",
    ".case { width: calc(20px * var(--p-z)); height: calc(20px * var(--p-z)); border: 2px solid var(--p-dim); border-radius: calc(5px * var(--p-z)); flex: none; }",
    ".case.on { background: var(--p-green); border-color: var(--p-green); }",
    ".coche .x { text-decoration: line-through; color: var(--p-mute); }",
    ".vide { color: var(--p-mute); }",
    ".btns { display: flex; flex-wrap: wrap; gap: calc(8px * var(--p-z)); margin-top: calc(8px * var(--p-z)); }",
    ".etat { color: var(--p-dim); font-size: calc(13px * var(--p-z)); }",
    ".etat.err { color: var(--p-amber); }",
    // La musique.
    ".mus { display: grid; grid-template-columns: calc(96px * var(--p-z)) 1fr; gap: calc(14px * var(--p-z)); align-items: center; }",
    ":host([grand]) .mus { grid-template-columns: 1fr; justify-items: center; text-align: center; }",
    ".poch { width: calc(96px * var(--p-z)); aspect-ratio: 1; border-radius: calc(12px * var(--p-z)); " + PIECES_MATIERE.creux + " object-fit: cover; display: grid; place-items: center; overflow: hidden; }",
    ":host([grand]) .poch { width: min(100%, calc(300px * var(--p-z))); }",
    ".poch img { width: 100%; height: 100%; object-fit: cover; }",
    ".poch i { width: 40%; aspect-ratio: 1; border-radius: 50%; border: calc(5px * var(--p-z)) solid var(--p-red); }",
    ".titre { font-size: calc(19px * var(--p-z)); font-weight: 600; overflow-wrap: anywhere; }",
    ".sous { color: var(--p-dim); overflow-wrap: anywhere; }",
    ".src { color: var(--p-mute); font-size: calc(12px * var(--p-z)); letter-spacing: 0.04em; }",
    ".barre { height: calc(5px * var(--p-z)); " + PIECES_MATIERE.creuxFin + " border-radius: 3px; margin: calc(8px * var(--p-z)) 0 calc(4px * var(--p-z)); overflow: hidden; width: 100%; }",
    ".barre b { display: block; height: 100%; background: var(--p-turq); width: 0; }",
    ".temps { display: flex; justify-content: space-between; font-family: var(--p-num); color: var(--p-mute); font-size: calc(12px * var(--p-z)); width: 100%; }",
    ".cmd { display: flex; gap: calc(10px * var(--p-z)); justify-content: center; margin-top: calc(10px * var(--p-z)); }",
    ".cmd button { min-width: calc(52px * var(--p-z)); font-size: calc(18px * var(--p-z)); display: inline-grid; place-items: center; }",
    ".cmd svg { width: calc(20px * var(--p-z)); height: calc(20px * var(--p-z)); fill: currentColor; display: block; }",
    // « Choisi » et « fort » : le style commun du mur (toile-style.js TOILE_CHOISI), sans inversion en blanc.
    ".cmd button.on { " + PIECES_MATIERE.actif + " }",
    ".vol-m { display: flex; align-items: center; gap: calc(10px * var(--p-z)); margin-top: calc(10px * var(--p-z)); font-size: calc(14px * var(--p-z)); }",
    ".vol-m input { flex: 1; accent-color: var(--p-fg); height: calc(28px * var(--p-z)); }",
    // Matière 175 : le bouton fort (et « lecture ») en ambre plein ; l'onglet choisi, plein et clair.
    ".cmd .lecture, button.fort { font-weight: 600; " + PIECES_MATIERE.principal + " }",
    ".onglets button.on { font-weight: 600; " + PIECES_MATIERE.choisi + " }",
    ".suivants { margin-top: calc(10px * var(--p-z)); }",
    ".suivants .t { color: var(--p-dim); font-size: calc(13px * var(--p-z)); margin-bottom: calc(4px * var(--p-z)); }",
    // La bibliothèque.
    ".onglets { display: flex; flex-wrap: wrap; gap: calc(6px * var(--p-z)); padding-bottom: calc(6px * var(--p-z)); }",
    ".onglets button { flex: none; }",
    ".grille { display: grid; grid-template-columns: repeat(auto-fill, minmax(calc(110px * var(--p-z)), 1fr)); gap: calc(10px * var(--p-z)); margin-top: calc(8px * var(--p-z)); }",
    ".tuile { display: flex; flex-direction: column; gap: calc(4px * var(--p-z)); background: transparent; box-shadow: none; padding: 0; text-align: left; min-height: calc(64px * var(--p-z)); }",
    ".tuile .poch { width: 100%; }",
    ".tuile { position: relative; } .tuile.charge { pointer-events: none; }",
    ".tuile .anneau { position: absolute; left: 0; top: 0; width: 100%; aspect-ratio: 1; border-radius: calc(12px * var(--p-z)); background: var(--p-voile); display: grid; place-items: center; }",
    ".tuile .anneau::after { content: ''; width: 34%; aspect-ratio: 1; border-radius: 50%; border: calc(6px * var(--p-z)) solid rgba(255,255,255,0.25); border-top-color: var(--p-red); animation: tourne 0.9s linear infinite; }",
    "@keyframes tourne { to { transform: rotate(360deg); } }",
    "@media (prefers-reduced-motion: reduce) { .tuile .anneau::after { animation: none; border-right-color: var(--p-red); } }",
    ".tuile .n { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; width: 100%; }",
    // Le suivi.
    ".suivi .v { font-family: var(--p-num); } .suivi .fait .v { color: var(--p-green); } .suivi .attention .v { color: var(--p-amber); }"
  ].join("\n");

  // Les commandes du lecteur, dessinées (elles ne dépendent pas de la police du système).
  var B2_ICONES = {
    precedent: "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M6 5h2.4v14H6zM20 5v14L9.6 12z'/></svg>",
    suivant: "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M15.6 5H18v14h-2.4zM4 5l10.4 7L4 19z'/></svg>",
    lecture: "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M7 4.5v15l12.5-7.5z'/></svg>",
    pause: "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M6.5 5h4v14h-4zM13.5 5h4v14h-4z'/></svg>",
    aleatoire: "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M16 4h4v4h-2V7.4l-3.3 3.3-1.4-1.4L16.6 6H16zM4 6.6 5.4 5.2 18.6 18.4V17h2v4h-4v-2h1.2zM4 17.4l4.3-4.3 1.4 1.4L5.4 18.8z'/></svg>",
    repetition: "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M7 7h10v3l4-4-4-4v3H5v6h2zM17 17H7v-3l-4 4 4 4v-3h12v-6h-2z'/></svg>",
    repetitionUn: "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M7 7h10v3l4-4-4-4v3H5v6h2zM17 17H7v-3l-4 4 4 4v-3h12v-6h-2zM11 9.5h1.6V15H11v-3.6l-1 .4v-1.3z'/></svg>"
  };
  function b2Icone(parent, nom, libelle, action, cls) {
    var b = b2Bouton(parent, "", action, cls);
    b.innerHTML = B2_ICONES[nom];
    b.dataset.icone = nom;
    b.setAttribute("aria-label", libelle);
    return b;
  }
  function b2Duree(s) {
    if (typeof s !== "number" || !isFinite(s) || s < 0) return "—";
    s = Math.round(s);
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }
  function b2Bouton(parent, texte, action, cls) {
    var b = el("button", cls || "", parent, texte);
    b.type = "button";
    if (action) b.addEventListener("click", action);
    return b;
  }
  // « Ouvrir sur l'ordinateur » : la réponse du mur (ouvert, refusé parce que l'adresse est privée…) s'écrit sous le bouton.
  function b2Lien(parent, texte, lien, url) {
    var b = b2Bouton(parent, texte, function () {
      var r = lien(url);
      if (r && typeof r.then === "function") r.then(function (t) { if (typeof t === "string") etat.textContent = t; });
    });
    var etat = el("div", "sous lien-etat", parent, "");
    return b;
  }
  // Le nom d'un lecteur à l'écran : le nom technique de la machine du son devient un nom de pièce (affichage seulement).
  function piecesNomLecteur(n) { return /^vm[ _-]?son$/i.test(String(n || "").trim()) ? "Salon" : piecesTexte(n, 40); }
  // Anneau de chargement (0.90.2) : posé sur une tuile ou un bouton tant que le site n'a pas répondu ; au-delà de 8 s, `tarde()`
  // dit que ça prend du temps. Rend `fin()` (à appeler quand la réponse arrive, bonne ou mauvaise). Une tuile déjà en charge ne repart pas.
  function piecesAnneau(cible, tarde) {
    var a = el("span", "anneau", cible);
    a.setAttribute("role", "status"); a.setAttribute("aria-label", "Chargement");
    cible.classList.add("charge"); cible.setAttribute("aria-busy", "true");
    var dit = false, t = setTimeout(function () { dit = true; if (tarde) tarde(true); }, 8000);
    return function fin() {
      clearTimeout(t); a.remove(); cible.classList.remove("charge"); cible.removeAttribute("aria-busy");
      if (dit && tarde) tarde(false);
    };
  }
  // Une pochette : l'image servie par la porte de la musique, sinon l'œil d'Igor.
  function b2Pochette(parent, url) {
    var p = el("div", "poch", parent);
    if (url) {
      var i = el("img", "", p);
      i.alt = ""; i.loading = "lazy"; i.src = url;
      i.addEventListener("error", function () { i.remove(); el("i", "", p); });
    } else el("i", "", p);
    return p;
  }

  class IgorPieceB2 extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.p = {}; this.d = {}; this.ctx = {}; }
    setPiece(p, ctx) {
      this.p = p || {};
      this.d = this.p.donnees && typeof this.p.donnees === "object" ? this.p.donnees : {};
      this.ref = this.p.ref && typeof this.p.ref === "object" ? this.p.ref : {};
      this.ctx = ctx || {};
      if (this.c) this.dessiner();
    }
    connectedCallback() {
      if (this.c) return;
      el("style", "", this.shadowRoot, PIECES_VARS + "\n" + B2_CSS);
      this.c = el("div", "defile", this.shadowRoot);
      this.etatTx = el("div", "etat", this.shadowRoot);
      if (window.ResizeObserver) {
        this.ro = new ResizeObserver(() => {
          var grand = this.getBoundingClientRect().height > 640;
          if (grand !== this.hasAttribute("grand")) this.toggleAttribute("grand", grand);
        });
        this.ro.observe(this);
      }
      this.dessiner();
      // La bibliothèque sans éléments donnés (l'écran Musique du mur) : son premier onglet se charge seul.
      if (this.p.type === "bibliotheque" && this.ctx.musique && !Array.isArray(this.d.elements) && this.d.onglet !== "reconnues") this.charger(B2_ONGLETS[0]);
      if (this.p.type === "musique" && this.ctx.musique) this.minuterie = setInterval(() => this.relire(), 5000);
      if (this.p.type === "musique") this.tic = setInterval(() => this.avancer(), 1000);
    }
    disconnectedCallback() { clearInterval(this.minuterie); clearInterval(this.tic); if (this.ro) this.ro.disconnect(); }
    fermer() { this.disconnectedCallback(); }
    dire(t, err) {
      // Sur l'écran Musique du mur : un seul message, sous le titre, au-dessus de « Ce qui joue » (jamais « … » pendant un geste).
      if (typeof this.d.dire === "function") { this.d.dire(t || "", !!err); return; }
      if (this.etatTx) { this.etatTx.textContent = t || ""; this.etatTx.className = "etat" + (err ? " err" : ""); }
    }
    poster(chemin, corps) {
      if (!this.ctx.musique) { this.dire("Pas de musique ici.", true); return Promise.resolve(null); }
      return piecesDemander(this.ctx.musique + chemin, corps || {}).then((r) => {
        if (r.status === 200) { if (this.enPanne) { this.enPanne = false; this.dire(""); } return r.corps; }
        this.dire(r.status === 403 ? "Ce n'est pas permis ici." : r.status === 503 ? PIECES_MUSIQUE_NON_REGLEE : r.status === 409 ? "Seulement pour le morceau qui joue." : "La musique ne répond pas.", true);
        return null;
      });
    }
    image(id) { return id && this.ctx.musique ? this.ctx.musique + "/image/" + encodeURIComponent(id) : ""; }
    dessiner() {
      var c = this.c;
      c.replaceChildren();
      var f = this["dessiner_" + String(this.p.type || "").replace(/-/g, "_")];
      if (typeof f === "function") f.call(this, c);
      else el("div", "vide", c, "Cette pièce n'existe pas encore ici.");
    }
    // ----- musique -----
    relire() {
      if (!this.ctx.musique || !this.isConnected || !this.getClientRects().length) return;
      var l = this.d.lecteur ? "?lecteur=" + encodeURIComponent(this.d.lecteur) : "";
      piecesDemander(this.ctx.musique + l).then((r) => {
        // Une panne se dit (et s'efface à la relecture suivante) : « rien ne joue » n'est pas « ne répond pas ».
        if (r.status !== 200 || !r.corps.etat) { if (r.status === 0 || r.status >= 500) { this.enPanne = true; this.dire(r.status === 503 ? PIECES_MUSIQUE_NON_REGLEE : "La musique ne répond pas.", true); } return; }
        if (this.enPanne) { this.enPanne = false; this.dire(""); }
        var avant = JSON.stringify(this.d.detail) + JSON.stringify(this.d.suivants);
        this.d = Object.assign({}, this.d, { detail: r.corps.etat, etat: r.corps.etat.etat, suivants: (r.corps.file && r.corps.file.suivants) || this.d.suivants || [] });
        if (avant !== JSON.stringify(this.d.detail) + JSON.stringify(this.d.suivants)) this.dessiner();
      });
    }
    avancer() {
      var e = this.d.detail;
      if (!e || e.etat !== "lecture" || typeof e.position !== "number") return;
      e.position = Math.min(e.duree || Infinity, e.position + 1);
      if (this.barreB) this.barreB.style.width = (e.duree ? Math.round((100 * e.position) / e.duree) : 0) + "%";
      if (this.posTx) this.posTx.textContent = b2Duree(e.position);
    }
    commande(c, valeur) {
      var corps = { commande: c };
      if (this.d.lecteur) corps.lecteur = this.d.lecteur;
      if (valeur != null) corps.valeur = valeur;
      this.poster("/commande", corps).then((r) => { if (r && r.etat) { this.d.detail = r.etat; this.d.etat = r.etat.etat; this.dessiner(); } });
    }
    dessiner_musique(c) {
      // `detail` : tout l'état ; sinon les champs à plat (titre, artiste, album, etat) de la pièce.
      var e = this.d.detail || { etat: this.d.etat, titre: this.d.titre, artiste: this.d.artiste, album: this.d.album };
      var m = el("div", "mus", c);
      var poch = e.pochette && this.ctx.musique ? this.ctx.musique + "/pochette?lecteur=" + encodeURIComponent(e.lecteur || this.d.lecteur || "") + "&v=" + encodeURIComponent(e.pochette) : "";
      b2Pochette(m, poch);
      var info = el("div", "", m);
      if (e.etat === "lecture" || e.etat === "pause") {
        el("div", "titre", info, piecesTexte(e.titre || "Sans titre", 120));
        el("div", "sous", info, [e.artiste, e.album].filter(Boolean).map(function (x) { return piecesTexte(x, 80); }).join(" · "));
        el("div", "src", info, [piecesNomLecteur(e.nom), e.source === "Deezer" ? "Deezer" : ""].filter(Boolean).join(" · "));
        var b = el("div", "barre", info);
        this.barreB = el("b", "", b);
        this.barreB.style.width = (e.duree ? Math.round((100 * (e.position || 0)) / e.duree) : 0) + "%";
        var t = el("div", "temps", info);
        this.posTx = el("span", "", t, b2Duree(e.position));
        el("span", "", t, b2Duree(e.duree));
      } else {
        el("div", "titre", info, e.etat === "indisponible" ? "Lecteur indisponible" : "Rien ne joue");
        el("div", "src", info, piecesNomLecteur(e.nom));
      }
      var cmd = el("div", "cmd", c);
      b2Icone(cmd, "precedent", "Précédent", () => this.commande("precedent"));
      b2Icone(cmd, e.etat === "lecture" ? "pause" : "lecture", e.etat === "lecture" ? "Pause" : "Lecture", () => this.commande("basculer"), "lecture");
      b2Icone(cmd, "suivant", "Suivant", () => this.commande("suivant"));
      // 0.97.0 : aléatoire et boucle (Music Assistant : shuffle_set, repeat_set off → all → one).
      var al = b2Icone(cmd, "aleatoire", e.aleatoire ? "Aléatoire : allumé" : "Aléatoire : éteint", () => this.commande("aleatoire"), e.aleatoire ? "on" : "");
      al.setAttribute("aria-pressed", e.aleatoire ? "true" : "false");
      var rep = e.repetition === "one" ? "repetitionUn" : "repetition";
      var bo = b2Icone(cmd, rep, e.repetition === "one" ? "Boucle : ce titre" : e.repetition === "all" ? "Boucle : toute la file" : "Boucle : éteinte", () => this.commande("repetition"), e.repetition === "one" || e.repetition === "all" ? "on" : "");
      bo.setAttribute("aria-pressed", e.repetition === "one" || e.repetition === "all" ? "true" : "false");
      // 0.90.1 : plus de − / + ; « Volume » ouvre la fenêtre des barres (toile-son.js) sur le mur.
      // 0.90.2 : là où l'écran Musique s'ouvre (la fenêtre du volume), « Ouvrir la musique » prend sa place : « Volume » n'y servait à rien.
      if (this.ctx.ouvrirMusique && !this.d.dansMusique) {
        b2Bouton(cmd, "Ouvrir la musique", () => this.ctx.ouvrirMusique()).className = "ouvrir-musique";
      } else {
        b2Bouton(cmd, "Volume", () => { try { window.dispatchEvent(new CustomEvent("igor-mur-volume")); } catch (e) { /* pas de fenêtre ici */ } }).setAttribute("aria-label", "Volume");
      }
      // 0.97.0 : le volume de la musique elle-même (le lecteur), pas la fenêtre des barres du mur.
      if (typeof e.volume === "number" && this.ctx.musique) {
        var vl = el("label", "vol-m", c);
        el("span", "", vl, "Volume");
        var cur = el("input", "", vl);
        cur.type = "range"; cur.min = "0"; cur.max = "100"; cur.step = "1"; cur.value = String(e.volume);
        cur.setAttribute("aria-label", "Volume de la musique");
        var vtx = el("span", "", vl, e.volume + " %");
        cur.addEventListener("input", function () { vtx.textContent = cur.value + " %"; });
        cur.addEventListener("change", () => this.commande("volume", Number(cur.value)));
      }
      if (!this.ctx.musique) cmd.querySelectorAll("button").forEach(function (x) { x.disabled = !(x.classList.contains("ouvrir-musique") && this.ctx.ouvrirMusique); }, this);
      var s = (Array.isArray(this.d.suivants) ? this.d.suivants : []).slice(0, this.hasAttribute("grand") ? 6 : 3);
      if (s.length) {
        var sv = el("div", "suivants", c);
        el("div", "t", sv, "À suivre");
        var l = el("div", "lignes", sv);
        s.forEach(function (x) { var li = el("div", "ligne", l); el("span", "x", li, piecesTexte(x.nom, 80) + (x.artiste ? " · " + piecesTexte(x.artiste, 60) : "")); });
      }
    }
    // ----- bibliothèque -----
    dessiner_bibliotheque(c) {
      var ONG = B2_ONGLETS;
      var actif = this.onglet || this.d.onglet || "pour-vous";
      var o = el("div", "onglets", c);
      ONG.forEach((x) => {
        var b = b2Bouton(o, x[1], () => { this.onglet = x[0]; this.charger(x); }, x[0] === actif ? "on" : "");
        b.setAttribute("aria-pressed", x[0] === actif ? "true" : "false");
      });
      this.grille = el("div", "grille", c);
      if (this.liste) this.tuiles(this.liste);
      else if (this.charge) el("div", "vide", this.grille, "…");
      else if (actif === (this.d.onglet || "pour-vous")) this.tuiles(this.d.onglet === "reconnues" ? (this.d.reconnues || []).map(function (r) { return { reconnue: r.id, nom: r.titre, artiste: r.artiste }; }) : this.d.elements || []);
    }
    charger(x) {
      this.liste = null;
      this.onglet = x[0];
      this.charge = !!this.ctx.musique;
      this.dessiner();
      if (!this.ctx.musique) return;
      var url = x[0] === "reconnues" ? "/reconnues" : "/bibliotheque?type=" + x[2];
      piecesDemander(this.ctx.musique + url).then((r) => {
        if (this.onglet !== x[0]) return;
        this.charge = false;
        if (r.status !== 200) { this.liste = []; this.dessiner(); this.grille.replaceChildren(); this.dire(x[0] === "reconnues" ? "Les reconnues ne s'ouvrent qu'avec la clé, sur le mur." : r.status === 503 ? PIECES_MUSIQUE_NON_REGLEE : r.status === 403 ? "Ce n'est pas permis ici." : "La musique ne répond pas.", true); return; }
        this.dire("");
        this.liste = x[0] === "reconnues" ? (r.corps.reconnues || []).map(function (m) { return { reconnue: m.id, nom: m.titre, artiste: m.artiste }; }) : r.corps.elements || [];
        this.dessiner();
      });
    }
    tuiles(liste) {
      var g = this.grille;
      if (!liste.length) { el("div", "vide", g, "Rien ici pour l'instant."); return; }
      liste.slice(0, 24).forEach((x) => {
        var t = b2Bouton(g, "", () => {
          if (t.classList.contains("charge")) return;
          var fin = piecesAnneau(t, (long) => this.dire(long ? "Ça prend du temps : la musique tarde à répondre." : ""));
          var fait = () => { fin(); };
          if (x.reconnue) this.poster("/reconnues/" + encodeURIComponent(x.reconnue) + "/jouer", {}).then(fait, fait);
          else this.poster("/jouer", Object.assign({ uri: x.uri, type: x.type }, this.d.lecteur ? { lecteur: this.d.lecteur } : {})).then(fait, fait);
        }, "tuile");
        b2Pochette(t, this.image(x.image));
        el("span", "n", t, piecesTexte(x.nom, 80));
        if (x.artiste) el("span", "n dim", t, piecesTexte(x.artiste, 60));
      });
    }
    // ----- enceintes -----
    dessiner_enceintes(c) {
      var l = el("div", "lignes", c);
      var tous = Array.isArray(this.d.lecteurs) ? this.d.lecteurs : [];
      if (!tous.length) { el("div", "vide", l, "Aucune enceinte de Music Assistant."); return; }
      var chef = tous[0];
      tous.forEach((x, i) => {
        var li = el("div", "ligne", l);
        el("span", "x", li, piecesTexte(x.nom, 40) + (x.etat === "lecture" && x.titre ? " · " + piecesTexte(x.titre, 60) : ""));
        if (i === 0) return;
        var dedans = (chef.groupe || []).indexOf(x.lecteur) >= 0;
        b2Bouton(li, dedans ? "Retirer" : "Avec " + piecesTexte(chef.nom, 20), () => {
          this.poster("/groupe", { lecteur: chef.lecteur, avec: [x.lecteur], action: dedans ? "quitter" : "joindre" }).then((r) => {
            if (!r) return;
            chef.groupe = dedans ? (chef.groupe || []).filter(function (g) { return g !== x.lecteur; }) : (chef.groupe || []).concat([x.lecteur]);
            this.dessiner();
          });
        });
      });
    }
    // ----- morceau -----
    dessiner_morceau(c) {
      var d = this.d;
      var m = el("div", "mus", c);
      b2Pochette(m, "");
      var info = el("div", "", m);
      el("div", "titre", info, piecesTexte(d.titre || "Morceau", 120));
      el("div", "sous", info, [d.artiste, d.album].filter(Boolean).map(function (x) { return piecesTexte(x, 80); }).join(" · "));
      el("div", "src", info, [d.dureeS ? b2Duree(d.dureeS) : "", d.source === "Deezer" ? "Deezer" : ""].filter(Boolean).join(" · "));
      // Les boutons ⚡ du serveur (là où l'écran a des jetons) passent avant : sinon, la porte de la musique.
      if ((Array.isArray(this.p.boutons) && this.p.boutons.length) || !this.ctx.musique || !d.media) return;
      var b = el("div", "btns", c);
      b2Bouton(b, "Jouer à la maison", () => this.poster("/jouer", d.deezer ? { uri: d.media, type: "track" } : { recherche: String(d.media).slice(0, 100), type: "track" }).then((r) => { if (r) this.dire(""); }));
      b2Bouton(b, "Mettre dans la file", () => this.poster("/jouer", Object.assign(d.deezer ? { uri: d.media } : { recherche: String(d.media).slice(0, 100) }, { type: "track", mode: "add" })).then((r) => { if (r) this.dire(""); }));
      b2Bouton(b, "Ajouter à mes favoris", () => this.poster("/favori", {}).then((r) => { if (r) this.dire(""); }));
    }
    // ----- agenda -----
    dessiner_agenda(c) {
      var ev = Array.isArray(this.d.evenements) ? this.d.evenements : [];
      var l = el("div", "lignes", c);
      if (!ev.length) { el("div", "vide", l, "Aucun rendez-vous."); return; }
      ev.forEach((x) => {
        var li = el("div", "ligne" + (x.passe ? " passe" : x.enCours ? " encours" : ""), l);
        el("span", "h", li, x.journee ? "Jour" : piecesTexte(x.debut, 5));
        el("span", "x", li, piecesTexte(x.titre, 120) + (x.lieu ? " · " + piecesTexte(x.lieu, 60) : ""));
        if (x.lien && this.ctx.lien && !x.passe) b2Lien(li, "Ouvrir le lien sur l'ordinateur", this.ctx.lien, String(x.lien));
      });
    }
    // ----- tâches et courses -----
    dessiner_taches(c) {
      var els = Array.isArray(this.d.elements) ? this.d.elements : [];
      var l = el("div", "lignes", c);
      if (!this.d.liste) {
        // Pas encore de liste à ce nom : sur le Bureau du mur, un bouton la crée (une note-liste, ouverte à Igor).
        var nomListe = piecesTexte(this.d.nom || "Travail", 40);
        el("div", "vide", l, "Pas encore de liste « " + nomListe + " ».");
        if (this.ctx.creerListe) {
          var bc = el("div", "btns", c);
          var cr = b2Bouton(bc, "Créer la liste " + nomListe, () => { cr.disabled = true; Promise.resolve(this.ctx.creerListe()).then((ok) => { if (!ok) cr.disabled = false; }); }, "fort creer-liste");
        }
        return;
      }
      if (!els.length) { el("div", "vide", l, "La liste est vide."); return; }
      els.forEach((x) => {
        var li = el("div", "ligne" + (x.coche ? " coche" : ""), l);
        var k = el("span", "case" + (x.coche ? " on" : ""), li);
        k.setAttribute("aria-hidden", "true");
        el("span", "x", li, piecesTexte(x.texte, 200));
        if (this.ctx.cocher) {
          li.style.cursor = "pointer";
          li.addEventListener("click", () => this.ctx.cocher(this.d.liste, x.ligne, !x.coche).then((ok) => { if (ok) { x.coche = !x.coche; this.dessiner(); } }));
        }
      });
    }
    dessiner_courses(c) { this.dessiner_taches(c); }
    // ----- page -----
    dessiner_page(c) {
      el("div", "titre", c, piecesTexte(this.p.titre || this.d.site || "Page", 120));
      el("div", "sous", c, piecesTexte(this.d.url || (this.ref && this.ref.url) || "", 300));
      var url = String(this.d.url || (this.ref && this.ref.url) || "");
      var b = el("div", "btns", c);
      // 0.94.0 : le mur n'a plus de lecteur (la page part à l'ordinateur) ; « Lire ici » ne se montre que là où il existe.
      if (this.ctx.lirePage) b2Bouton(b, "Lire ici", () => this.ctx.lirePage(url)).disabled = !/^https:\/\//.test(url);
      b2Lien(b, "Ouvrir sur l'ordinateur", (u) => this.ctx.lien(u), url).disabled = !this.ctx.lien || !/^https:\/\//.test(url);
    }
    // ----- suivi (épinglé : une ligne qui se déplie) -----
    dessiner_suivi(c) {
      var lignes = Array.isArray(this.d.lignes) ? this.d.lignes : [];
      var l = el("div", "lignes suivi", c);
      if (!lignes.length) { el("div", "vide", l, "Rien à suivre."); return; }
      var montrees = this.replie ? lignes.slice(0, 1) : lignes;
      montrees.forEach(function (x) {
        var li = el("div", "ligne " + (x.ton || ""), l);
        el("span", "x", li, piecesTexte(x.libelle, 120));
        if (x.valeur) el("span", "v", li, piecesTexte(x.valeur, 120));
      });
      if (lignes.length > 1) b2Bouton(c, this.replie ? "Tout voir ▾" : "Replier ▴", () => { this.replie = !this.replie; this.dessiner(); });
    }
    resume() {
      var t = this.p.type, d = this.d;
      if (t === "musique") return d.etat === "lecture" ? "musique : " + piecesTexte(d.titre, 60) + (d.artiste ? ", de " + piecesTexte(d.artiste, 40) : "") : "musique : rien ne joue";
      if (t === "agenda") return "agenda : " + (d.evenements || []).length + " rendez-vous";
      if (t === "taches" || t === "courses") return t + " : " + (d.elements || []).filter(function (x) { return !x.coche; }).length + " à faire";
      if (t === "morceau") return "morceau « " + piecesTexte(d.titre, 60) + " »";
      if (t === "suivi") return "suivi de " + (d.lignes || []).length + " lignes";
      return t || "pièce";
    }
  }
  var B2_ONGLETS = [["pour-vous", "Pour vous", "playlist"], ["playlists", "Playlists", "playlist"], ["favoris", "Favoris", "track&favori=1"], ["albums", "Albums", "album"], ["radios", "Radios", "radio"], ["reconnues", "Reconnues", ""]];
  if (!customElements.get("igor-piece-b2")) customElements.define("igor-piece-b2", IgorPieceB2);
  ["musique", "bibliotheque", "enceintes", "morceau", "agenda", "taches", "courses", "page", "suivi"].forEach(function (t) {
    piecesEnregistrer(t, function (p, hass, ctx) {
      var n = document.createElement("igor-piece-b2");
      n.setAttribute("data-type", t);
      n.setPiece(p, ctx);
      return n;
    });
  });
