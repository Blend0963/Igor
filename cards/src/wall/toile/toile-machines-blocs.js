  // ===== la page Machines du mur, en blocs (Homelab 0.129) =====
  // « Échanges », « Équipements » et « Serveur » : le module partagé avec le PC (toile-reseau-blocs.js), posé à la place de
  // l'ancienne maquette quand le site donne le schéma du réseau. Ici : la scène, le choix du serveur quand il y en a plusieurs,
  // et la fiche des blocs qui ne sont pas une machine (une sortie, OPNsense, le Wi-Fi, un réseau). Une machine garde sa fiche
  // (toile-machines-fiche.js). Aucun terminal sur le mur.
  var TOILE_MACHINES_BLOCS_CSS = [
    ".mc-page .mc-blocs { position: absolute; left: 0; width: 1080px; top: 140px; height: 960px; } .mc-page .mc-blocs.plusieurs { top: 232px; height: 868px; } .mc-page .mc-blocs[hidden], .mc-page .mc-serveurs[hidden] { display: none; }",
    ".mc-page .mc-serveurs { position: absolute; left: 48px; right: 48px; top: 150px; } .mc-page .mc-serveurs button { min-width: 0; padding: 0 14px; overflow: hidden; text-overflow: ellipsis; }",
    ":host([data-appel]) .mc-page > .mc-blocs { top: 240px; height: 860px; } :host([data-appel]) .mc-page > .mc-blocs.plusieurs { top: 332px; height: 768px; } :host([data-appel]) .mc-page > .mc-serveurs { top: 250px; }",
    ".mc-page .mc-feuille.basse { max-height: 860px; } .mc-page .mc-feuille.basse .mc-corps { padding-bottom: 60px; -webkit-mask-image: linear-gradient(#000 calc(100% - 64px), transparent); mask-image: linear-gradient(#000 calc(100% - 64px), transparent); } .mc-page .mc-feuille .mc-va.bon { color: rgb(127,199,154); } .mc-page .mc-feuille .mc-va.alerte { color: rgb(226,169,74); }"
  ].join("\n");
  // « Relancer le tunnel » : seulement si le script existe (shared/relance-tunnel.js) ; la porte du mur pose la question.
  // Rend la clé de ce qui est montré, "" sans script.
  function machinesRelance(parent, page) {
    var h = page.toile.hassCourant, r = relanceTunnel(h && h.states); if (!r) return "";
    var l = machinesLigne(parent, "", r.nom, r.encours ? "Internet est coupé pendant la relance" : r.quand ? "dernière relance " + machinesQuand(r.quand) : "Internet sera coupé quelques secondes", r.encours ? "en cours" : "›", MACHINES_BLEU, function () {
      if (l.disabled) return;
      l.disabled = true;
      lancerRelance(page.toile.hassCourant, r.id).then(function () { dire("lancé"); }, function (e) { dire(/cancelled/.test(String(e && e.message)) ? "›" : "refusé"); }).then(function () { l.disabled = false; });
    });
    l.dataset.k = "relance"; l.disabled = r.encours;
    function dire(t) { l.querySelector(".mc-va").textContent = t; }
    return cleRelance(r);
  }
  // Les échanges en cours, du plus gros au plus petit.
  function machinesEchanges(parent, l) { l.forEach(function (x) { machinesLigne(parent, "", x.de + " vers " + x.vers, x.sous || "", reseauBlocsDit(x.debit), MACHINES_BLEU); }); }

  function toileMachinesBlocs(boite, page) {
    var S = el("div", "mc-serveurs", boite), Z = el("div", "mc-blocs", boite), scene = null, sans = false, relance = "", vus = "", suivi = false; S.hidden = Z.hidden = true;
    // Une fiche ouverte cache le bas de la scène : elle se resserre au-dessus, le bloc choisi reste visible.
    function serrer() { var h = page.fiche ? page.fiche.haut() : null; Z.style.height = h == null || Z.offsetTop + Z.offsetHeight <= h && !Z.style.height ? "" : Math.min(Z.classList.contains("plusieurs") ? 868 : 960, Math.max(480, h - 12 - Z.offsetTop)) + "px"; }
    var observe = new ResizeObserver(function () { if (!Z.hidden) serrer(); });
    function serveurs() { return reseauBlocsServeurs(page.M); }
    function ici() { var l = serveurs(); return l.filter(function (s) { return s.id === page.serveur; })[0] || l[0]; }
    // Toucher un bloc : la fiche d'une machine, ou la sienne.
    function choisir(id) { if (id == null) page.fiche.fermer(); else if (page.element(id)) page.fiche.ouvrir(id); else ouvrir(id); }
    function ouvrir(id) {
      var M = page.M, f = reseauBlocsFiche(M, id), z = /^z:/.test(id) && page.zone(id.slice(2)), app = reseauBlocsAppareils(M, id);
      if (!f && z) f = { titre: z.nom, sous: app.length ? app.length + " appareil" + (app.length > 1 ? "s" : "") : "Aucun appareil", lignes: [] };
      if (!f) { page.fiche.fermer(); return; }
      page.fiche.bloc(id, f.titre, f.sous, function (b) {
        f.lignes.forEach(function (x) { machinesLigne(b, "", x.nom, "", x.valeur).querySelector(".mc-va").className = "mc-va" + (x.ton ? " " + x.ton : ""); });
        relance = id === "s:tunnel" || id === "opn" ? machinesRelance(b, page) : "";
        var e = ((M.schema && M.schema.echanges) || []).filter(function (x) { return id === "opn" || (z && x.sous === z.nom); }).slice(0, id === "opn" ? 8 : 4);
        if (e.length) { el("div", "mc-et", b, "En ce moment"); machinesEchanges(b, e); }
        if (app.length) el("div", "mc-et", b, "Appareils");
        app.forEach(function (x) { page.ligne(b, x, undefined, id === "wifi" ? x.wifi.signal + " dBm" : undefined); });
        if (id === "opn" || (z && !z.ajoute)) { var p = el("div", "mc-pt", b); p.style.marginTop = "18px"; machinesPil(p, id === "opn" ? "Pare-feu" : "Ses échanges", function () { page.fiche.fermer(); page.reseau.ouvrir("echanges", z ? { zone: z.id } : null); }, "mc-echanges").style.cssText = "height:72px;padding:0 30px"; }
      });
    }
    function choixServeur() {
      var l = page.bloc === "serveur" ? serveurs() : [], cle = JSON.stringify([l.map(function (s) { return [s.id, s.nom]; }), l.length && ici().id]);
      S.hidden = l.length < 2; Z.classList.toggle("plusieurs", l.length > 1);
      if (cle === vus) return;
      vus = cle; S.replaceChildren();
      if (l.length > 1) machinesSeg(S, l.map(function (s) { return [s.id, s.nom]; }), ici().id, function (id) { page.fiche.fermer(); page.serveur = id; page.tout(); });
    }
    return {
      // Faux : pas de WebGL, ou le dessin est perdu.
      possible: function () { return scene ? scene.dessine : !sans; },
      // Montre la scène à jour ; faux quand elle ne se dessine pas (la page montre alors la liste).
      montrer: function () {
        if (!scene && !sans) {
          Z.hidden = false;
          scene = reseauBlocs(Z, { vue: page.bloc, format: "haut", choisir: choisir, lisible: 16, panne: function () { setTimeout(page.tout, 0); } });
          if (!scene.dessine) { scene.detruire(); scene = null; sans = true; }
        }
        if (!scene || !scene.dessine) { Z.hidden = S.hidden = true; return false; }
        if (!suivi) { suivi = true; observe.observe(boite.querySelector(".mc-feuille")); }
        Z.hidden = false; choixServeur(); serrer(); scene.vue(page.bloc, page.bloc === "serveur" && ici() ? ici().id : null); scene.donnees(page.M); scene.choisi(page.choisi); scene.montrer(true);
        return true;
      },
      cacher: function () { Z.hidden = S.hidden = true; if (scene) scene.montrer(false); },
      ouvrir: ouvrir,
      // Un nouvel état : seule la relance du tunnel en dépend.
      valeurs: function () { var h = page.toile.hassCourant; if (relance && page.fiche.sorte() === "bloc" && cleRelance(relanceTunnel(h && h.states)) !== relance) page.fiche.rafraichir(); },
      oublier: function () { if (scene) scene.detruire(); scene = null; sans = false; vus = relance = ""; S.replaceChildren(); Z.replaceChildren(); Z.hidden = S.hidden = true; }
    };
  }
