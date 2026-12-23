  // ===== l'écran Homelab du mur (lot L2 du mur complet) =====
  // Une grande fenêtre au-dessus de l'écran, jamais sur la barre du bas. Sa page est « Machines » (croquis 197,
  // toile-machines.js) : toute l'architecture, le réseau et le pare-feu. Quatre sous-écrans s'ouvrent depuis elle :
  // Serveur (Proxmox et Docker), DNS (AdGuard en direct), Monde (où vont les connexions) et Bavards (les appareils les
  // plus actifs). Ce sont les cartes du site (`src/system/igor-*-card.js`), réutilisées telles quelles
  // dans une pièce « carte » (`igor-piece-carte`) : même source que le site, aucune copie. Leurs lectures passent par
  // la porte du Homelab du mur (site/mur/homelab.ts, clé en place seulement) via site-hass.js.
  // Ouvrir : `window.IgorToileHomelab.ouvrir("dns")` (sous-écran facultatif ; « machines » par défaut, « reseau » : les
  // échanges et le pare-feu), `fermer()`, `ouvert()`. Clé retirée ou verrou : la toile appelle `oublier()`, tout disparaît.
  var TOILE_HOMELAB_ONGLETS = [["serveur", "Serveur"], ["dns", "DNS"], ["monde", "Monde"], ["bavards", "Bavards"]];
  var TOILE_HOMELAB_CARTES = {
    serveur: [{ type: "custom:igor-proxmox-card", title: "proxmox" }, { type: "custom:igor-docker-card", title: "docker" }],
    dns: [{ type: "custom:igor-dns-card", title: "dns · en direct", interval: 5 }],
    monde: [{ type: "custom:igor-map-card", title: "le monde · 15 min", minutes: 15, interval: 30, animate: false }],
    bavards: [{ type: "custom:igor-talkers-card", title: "les plus actifs" }]
  };
  var TOILE_HOMELAB_CSS = [
    // La matière (croquis 175, déduite de la Maison : non dessinée) : « Retour » est une pilule en relief, les
    // sous-onglets un segment en creux (celui qui est choisi voilé de clair), chaque carte du site une plaque en
    // relief. Les terres de « Monde » prennent la teinte de la matière (plus de brun). Le corps garde la place des
    // ombres et s'efface en haut et en bas.
    ".homelab { --land: #505050; --land-line: #969696; --land-w: 1.2; position: absolute; left: 0; right: 0; top: 0; bottom: 0; z-index: 90; background: var(--t-fond); display: flex; flex-direction: column; padding: 40px 48px calc(var(--barre-h) + 16px); box-sizing: border-box; " + mouvementEntree("m-page") + " }",
    ".homelab .hl-haut[hidden], .homelab .hl-onglets[hidden], .homelab .hl-corps[hidden] { display: none !important; }",
    ".homelab .hl-haut { flex: none; display: flex; align-items: center; gap: 18px; min-height: 92px; margin-bottom: 26px; }",
    ".homelab .hl-haut h2 { " + TOILE_TITRE + " flex: 1; }",
    ".homelab .hl-retour { order: 2; display: flex; align-items: center; gap: 12px; height: 80px; padding: 0 32px 0 24px; font-size: 26px; font-weight: 500; border-radius: 40px; " + MATIERE.pilule + " }",
    ".homelab .hl-onglets { flex: none; align-self: flex-start; display: inline-flex; flex-wrap: wrap; gap: 6px; max-width: 100%; margin-bottom: 0; padding: 6px; border-radius: 40px; " + MATIERE.segment + " }",
    ".homelab .hl-onglets button { height: 64px; min-width: 64px; padding: 0 28px; font-size: 24px; font-weight: 500; border-radius: 32px; background: transparent; border: 0; box-shadow: none; color: var(--t-dim); }",
    ".homelab .hl-onglets button.on { " + MATIERE.segmentChoisi + " }",
    ".homelab .hl-corps { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 28px; overflow-y: auto; overflow-x: hidden; " + MATIERE.debord + " }",
    "div.homelab > .hl-corps { margin-top: 0; margin-bottom: 0; padding-top: 28px; " + toileFonduDeux("28px", "48px") + " }",
    ".homelab .hl-corps > igor-piece-carte { padding: 22px 26px; " + MATIERE.carte + " }",
    ".homelab .hl-corps > igor-piece-carte { flex: 1 1 auto; min-height: 0; }",
    ".homelab .hl-corps.seul > igor-piece-carte { flex: 1 1 0; }",
    ".homelab .hl-corps > igor-piece-carte > [data-carte] { min-height: 0; height: 100%; }",
    ".homelab .hl-corps.multiple > igor-piece-carte { flex: none; }",
    ".homelab .hl-corps.multiple > igor-piece-carte > [data-carte] { height: auto; min-height: 300px; }"
  ].join("\n");
  function toileHomelab(parent, toile) {
    var boite = el("div", "homelab", parent);
    boite.hidden = true;
    var haut = el("div", "hl-haut", boite);
    var retour = el("button", "hl-retour", haut); retour.type = "button"; toileTrait("chevron", retour).style.transform = "scaleX(-1)"; el("span", "", retour, "Retour");
    el("h2", "", haut, "Homelab");
    var onglets = el("div", "hl-onglets", boite);
    var corps = el("div", "hl-corps", boite);
    var sous = "machines", cartes = [];
    var machines = toileMachines(boite, toile, { cartes: function (nom) { choisir(nom); } });
    function hassFrais() {
      var base = toile.hassCourant, site = window.IgorSite && window.IgorSite.hass ? window.IgorSite.hass() : null;
      if (!site) return base || null;
      return base && base.states ? Object.assign(site, { states: base.states }) : site;
    }
    function vider() { cartes.forEach(function (c) { c.remove(); }); cartes = []; corps.replaceChildren(); }
    var glisser = mouvementSelecteur();
    function dessinerOnglets() {
      onglets.replaceChildren();
      TOILE_HOMELAB_ONGLETS.forEach(function (o) {
        var b = el("button", o[0] === sous ? "on" : "", onglets, o[1]); b.type = "button";
        b.dataset.onglet = o[0];
        b.addEventListener("click", function () { choisir(o[0]); });
      });
      glisser(onglets, onglets.querySelector(".on"), sous);
    }
    function choisir(nom) {
      if (nom !== "reseau" && !TOILE_HOMELAB_CARTES[nom]) nom = "machines";
      sous = nom;
      vider();
      var page = !TOILE_HOMELAB_CARTES[nom];
      haut.hidden = onglets.hidden = corps.hidden = page;
      if (page) { machines.montrer(); if (nom === "reseau") machines.reseau.ouvrir("echanges"); else machines.reseau.fermer(); return; }
      machines.cacher();
      dessinerOnglets();
      var liste = TOILE_HOMELAB_CARTES[nom];
      corps.className = "hl-corps " + (liste.length > 1 ? "multiple" : "seul");
      var h = hassFrais();
      liste.forEach(function (cfg) {
        var c = document.createElement("igor-piece-carte");
        c.setAttribute("data-type", "carte");
        c.setPiece({ type: "carte", config: cfg });
        corps.appendChild(c);
        if (h) c.hass = h;
        cartes.push(c);
      });
      // Les registres (Proxmox, Docker) arrivent un instant après : les cartes reçoivent alors le « hass » à jour.
      if (window.IgorSite && window.IgorSite.registers) window.IgorSite.registers().then(function () { api.hass(hassFrais()); });
    }
    retour.addEventListener("click", function () { choisir("machines"); mouvementRetour(toile.r); });
    var api = {
      ouvrir: function (nom) {
        // Au-dessus de tout le reste des écrans : on ferme ce qui est ouvert au-dessus (menu, champ, son).
        if (toile.fermerTout) toile.fermerTout();
        boite.hidden = false;
        choisir(typeof nom === "string" ? nom : "machines");
        return true;
      },
      fermer: function () { if (boite.hidden) return; boite.hidden = true; vider(); machines.cacher(); },
      ouvert: function () { return !boite.hidden; },
      sousOnglet: function () { return boite.hidden ? null : sous; },
      hass: function (h) { machines.hass(); cartes.forEach(function (c) { try { c.hass = h; } catch (e) { /* une carte fautive reste seule */ } }); },
      oublier: function () { api.fermer(); machines.oublier(); },
      machines: machines
    };
    window.IgorToileHomelab = api;
    // Le contrat des onglets du mur : l'événement `igor-mur-onglet` {id: "homelab"} et `igorMur.ouvrirOnglet("homelab")`
    // passent par toile-onglets.js (qui vérifie le verrou), qui appelle cet écran ; pas d'écouteur ici (sinon deux ouvertures).
    return api;
  }
