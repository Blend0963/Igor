  // ===== la page Machines du mur (croquis 197) : toute l'architecture =====
  // Le modèle vient du site (GET /homelab/machines : VLAN et éléments découverts, corrections du propriétaire), le dessin
  // de toile-machines-dessin.js, la maquette de toile-maquette.js. Ici : la tête, la maquette et ses noms, ce qu'il y a
  // dessous, et « Modifier » (ranger en glissant, ajouter, renommer). La fiche d'un élément : toile-machines-fiche.js ;
  // les échanges et le pare-feu : toile-machines-reseau.js ; les vues en blocs : toile-machines-blocs.js. Une image n'est dessinée que si quelque chose change ; la
  // page se relit toutes les 30 s quand elle est montrée, jamais pendant une modification.
  // Les corrections (`page.C`) s'appliquent tout de suite au modèle montré (`page.M`) et ne partent qu'à « Terminé ».
  var MACHINES_RELIRE_MS = 30000;
  var MACHINES_OR = "background: linear-gradient(180deg,#f0bd63,#cf9434); color: #1a1408;";
  var TOILE_MACHINES_CSS = [
    ".mc-page { position: absolute; inset: 0; overflow: hidden; } .mc-page[hidden] { display: none; }",
    ".mc-page::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 640px; pointer-events: none; background: radial-gradient(90% 100% at 50% 0, rgba(58,92,76,.42), transparent 72%); }",
    ".mc-page button { min-height: 0; min-width: 0; margin: 0; } .mc-page svg { flex: none; }",
    ".mc-page .mc-tete { position: absolute; left: 48px; right: 48px; top: 52px; min-height: 80px; display: flex; align-items: center; justify-content: space-between; gap: 20px; z-index: 3; }",
    ".mc-page .mc-tete h2 { margin: 0; flex: 1; min-width: 0; font: 300 58px var(--t-font); color: var(--t-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".mc-page .mc-tete span { display: flex; gap: 14px; align-items: center; flex: none; }",
    ".mc-page .mc-pil { display: flex; align-items: center; justify-content: center; gap: 14px; height: 72px; padding: 0 30px; border-radius: 36px; font: 500 25px var(--t-font); cursor: pointer; white-space: nowrap; " + MATIERE.pilule + " }",
    ".mc-page .mc-pil svg { width: 28px; height: 28px; } .mc-page .mc-pil.fort, .mc-page .mc-pil.sel { " + MACHINES_OR + " } .mc-page .mc-pil:disabled { opacity: .5; }",
    ".mc-page .mc-arch, .mc-page .mc-noms { position: absolute; left: 0; width: 1080px; top: 140px; height: 960px; } .mc-page .mc-noms { pointer-events: none; }",
    ".mc-page .vn { position: absolute; left: 0; top: 0; max-width: 340px; box-sizing: border-box; white-space: nowrap; pointer-events: auto; cursor: pointer; height: 46px; padding: 0 18px; border-radius: 23px; display: flex; align-items: center; gap: 10px; font: 500 21px var(--t-font); color: #ece7de; background: linear-gradient(180deg,rgba(66,66,66,.8),rgba(30,30,30,.88)); box-shadow: 0 8px 20px rgba(0,0,0,.5); }",
    ".mc-page .vn b { font-weight: 500; min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; } .mc-page .vn i { width: 10px; height: 10px; border-radius: 50%; background: rgb(var(--c)); box-shadow: 0 0 12px rgb(var(--c)); flex: none; } .mc-page .vn u { text-decoration: none; color: #a29c92; font-weight: 400; flex: none; }",
    ".mc-page .vn.cible { box-shadow: 0 0 0 3px #e2a94a, 0 0 40px rgba(226,169,74,.6); } .mc-page .vn.m { flex-direction: column; gap: 0; height: 68px; justify-content: center; border-radius: 22px; line-height: 1.25; } .mc-page .vn.m u { color: rgb(var(--c)); }",
    ".mc-page .mc-bas { position: absolute; left: 48px; right: 48px; top: 1116px; display: flex; flex-direction: column; gap: 20px; }",
    ".mc-page .mc-ca { padding: 24px 30px; " + MATIERE.carte + " } .mc-page .mc-et { font-size: 18px; margin-bottom: 10px; " + MATIERE.etiquette + " }",
    ".mc-page .mc-li { width: 100%; box-sizing: border-box; display: flex; align-items: center; gap: 24px; min-height: 92px; padding: 0; text-align: left; background: none; border: 0; border-radius: 0; box-shadow: none; color: inherit; cursor: pointer; } .mc-page .mc-li + .mc-li { box-shadow: 0 -1px rgba(255,255,255,.055); } .mc-page .mc-li.absent { opacity: .55; }",
    ".mc-page .mc-ic { width: 56px; height: 56px; border-radius: 18px; display: grid; place-items: center; flex: none; color: rgb(var(--c,200,194,184)); background: rgba(var(--c,200,194,184),.13); } .mc-page .mc-ic svg { width: 32px; height: 32px; }",
    ".mc-page .mc-tx { flex: 1; min-width: 0; } .mc-page .mc-tx b { display: block; font: 500 27px/1.2 var(--t-font); color: #ece7de; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .mc-page .mc-tx i { display: block; font: 400 22px/1.2 var(--t-font); color: #a29c92; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".mc-page .mc-va { flex: none; font-size: 29px; color: #c9c3b8; " + MATIERE.num + " } .mc-page .mc-va svg { color: rgb(var(--c)); width: 32px; height: 32px; display: block; }",
    ".mc-page .mc-seg { display: flex; padding: 7px; border-radius: 40px; " + MATIERE.segment + " } .mc-page .mc-seg button { flex: 1; height: 62px; padding: 0; text-align: center; font: 400 25px var(--t-font); border-radius: 33px; color: #a29c92; background: transparent; border: 0; box-shadow: none; white-space: nowrap; } .mc-page .mc-seg button.on { " + MATIERE.segmentChoisi + " color: #ece7de; }",
    ".mc-page .mc-g3 { display: grid; grid-template-columns: repeat(3,1fr); gap: 20px; } .mc-page .mc-g3 .mc-pil { height: 88px; }",
    ".mc-page .mc-tuile { height: 150px; padding: 22px 24px; position: relative; text-align: left; display: block; cursor: pointer; " + MATIERE.verre + " color: rgb(var(--c)); } .mc-page .mc-tuile svg { width: 32px; height: 32px; position: absolute; left: 24px; top: 22px; } .mc-page .mc-tuile span { position: absolute; left: 24px; right: 16px; bottom: 18px; } .mc-page .mc-tuile b { display: block; font: 500 27px/1.2 var(--t-font); color: #ece7de; } .mc-page .mc-tuile i { display: block; font: 400 22px/1.2 var(--t-font); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".mc-page .mc-dim { color: #a29c92; font-size: 25px; } .mc-page .mc-dit { color: var(--t-amber); font-size: 25px; } .mc-page .mc-dit:empty { display: none; } .mc-page .mc-defile { max-height: 500px; overflow-y: auto; scrollbar-width: none; }",
    ".mc-page .mc-ranger { display: flex; gap: 18px; margin: 0 -30px; padding: 0 30px; overflow-x: auto; scrollbar-width: none; }",
    ".mc-page .mc-bac { flex: none; max-width: 420px; box-sizing: border-box; display: flex; align-items: center; gap: 18px; font: 400 26px var(--t-font); color: #ece7de; cursor: grab; padding: 6px 26px 6px 6px; border-radius: 50px; background: rgba(255,255,255,.045); touch-action: pan-x; user-select: none; } .mc-page .mc-bac span { flex: none; width: 76px; height: 76px; border-radius: 50%; display: grid; place-items: center; color: #ece7de; background: #3b3b3b; } .mc-page .mc-bac span svg { width: 32px; height: 32px; } .mc-page .mc-bac b { font-weight: 400; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".mc-page .mc-fantome { position: absolute; left: 0; top: 0; pointer-events: none; opacity: 0; z-index: 9; } .mc-page .mc-fantome .mc-bac { background: #333; box-shadow: 0 20px 40px rgba(0,0,0,.6); }",
    // Un appel en cours : la tête passe sous son bandeau (toile-telephone.js).
    ":host([data-appel]) .mc-page > .mc-tete { top: 164px; } :host([data-appel]) .mc-page > .mc-arch, :host([data-appel]) .mc-page > .mc-noms { top: 240px; height: 860px; } :host([data-appel]) .mc-page .mc-reseau { padding-top: 164px; }",
    // La liste, quand l'écran ne peut pas dessiner la maquette.
    ".mc-page .mc-secours { position: absolute; left: 48px; right: 48px; top: 150px; height: 930px; overflow-y: auto; padding: 24px 30px; box-sizing: border-box; scrollbar-width: none; " + MATIERE.carte + " }"
  ].join("\n");

  // « à 14:02 », « hier à 14:02 », « le 12 déc. à 14:02 ».
  function machinesQuand(ms) {
    var d = new Date(ms), n = new Date(), j = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
    var h = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    return (j === 0 ? "" : j === 1 ? "hier " : "le " + d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + " ") + "à " + h;
  }
  function machinesId(lettre) { var t = "", a = new Uint8Array(10); crypto.getRandomValues(a); a.forEach(function (x) { t += (x % 36).toString(36); }); return lettre + "_" + t; }
  function machinesLigne(parent, ic, titre, sous, valeur, couleur, clic) {
    var l = el(clic ? "button" : "div", "mc-li", parent), t;
    if (clic) { l.type = "button"; l.addEventListener("click", clic); } else l.style.cursor = "default";
    l.style.setProperty("--c", couleur || MACHINES_GRIS);
    if (ic) toileTrait(ic, el("span", "mc-ic", l));
    t = el("span", "mc-tx", l); el("b", "", t, titre); if (sous) el("i", "", t, sous);
    var v = el("span", "mc-va", l, valeur === "coche" ? "" : valeur || ""); if (valeur === "coche") toileTrait("coche", v);
    return l;
  }
  function machinesPil(parent, texte, clic, cls, trait) {
    var b = el("button", "mc-pil" + (cls ? " " + cls : ""), parent); b.type = "button";
    if (trait) toileTrait(trait, b);
    b.appendChild(document.createTextNode(texte));
    b.addEventListener("click", clic);
    return b;
  }
  function machinesSeg(parent, liste, choisi, clic) {
    var s = el("div", "mc-seg", parent);
    liste.forEach(function (x) { var b = el("button", x[0] === choisi ? "on" : "", s, x[1]); b.type = "button"; b.dataset.s = x[0]; b.addEventListener("click", function () { clic(x[0]); }); });
    return s;
  }
  // Un champ de texte du mur : son clavier s'ouvre au toucher (clavier-flottant.js).
  function machinesChamp(parent, valeur, libelle, max) {
    var c = el("input", "", parent);
    c.type = "text"; c.maxLength = max || 40; c.value = valeur || ""; c.placeholder = libelle; c.autocomplete = "off";
    c.setAttribute("aria-label", libelle); c.setAttribute("inputmode", "none");
    // Dans la fiche, la zone est la feuille entière : la toucher ne ferme pas le clavier (elle bougerait sous le doigt).
    if (!parent.closest("[data-clavier-zone]")) c.setAttribute("data-clavier-zone", "");
    c.addEventListener("pointerdown", function () { ouvrirClavier(c); });
    return c;
  }

  // `o.cartes(nom)` : ouvre un sous-écran fait des cartes du site (serveur, dns, monde, bavards).
  function toileMachines(parent, toile, o) {
    var boite = el("div", "mc-page", parent); boite.hidden = true;
    var tete = el("div", "mc-tete", boite), arch = el("div", "mc-arch", boite), noms = el("div", "mc-noms", boite), bas = el("div", "mc-bas", boite);
    var q = null, sansDessin = false, liste = false, D = null, secours = null, minuterie = 0, lecture = 0, visible = false, modif = false, garde = null, envoi = false, dessinee = "", dite = "", glisse = false;
    var page = {
      toile: toile, boite: boite, M: null, C: null, mode: "vlan", vue: null, choisi: null, bloc: "echanges", serveur: null,
      modif: function () { return modif; }, modifiable: function () { return !!page.M && page.M.modifiable; },
      element: function (id) { return page.M && page.M.elements.filter(function (e) { return e.id === id; })[0]; },
      zone: function (id) { return page.M && page.M.zones.filter(function (z) { return z.id === id; })[0]; },
      dire: function (t) { dite = t || ""; var d = bas.querySelector(".mc-dit"); if (d) d.textContent = dite; },
      tout: tout, disposer: disposer, enregistrer: enregistrer, lire: lire
    };

    // ----- les corrections : appliquées au modèle montré, et notées pour « Terminé » -----
    function corr(id) { return page.C.elements[id] || (page.C.elements[id] = {}); }
    // Les conteneurs d'une machine la suivent, sauf ceux dont le VLAN a été choisi.
    function suivre(e) { page.M.elements.forEach(function (k) { var c = page.C.elements[k.id]; if (k.type === "ct" && k.hote === e.id && !(c && (c.zone || c.retire))) k.zone = e.zone; }); }
    Object.assign(page, {
      renommer: function (e, n) { n = n.trim().slice(0, 40); if (!n || n === e.nom) return false; e.nom = n; corr(e.id).nom = n; return true; },
      placer: function (e, z) { var c = corr(e.id); e.zone = z; c.zone = z; delete c.retire; suivre(e); },
      retirer: function (e) {
        if (e.ajoute) {
          page.C.ajouts = page.C.ajouts.filter(function (a) { return a.id !== e.id; }); delete page.C.elements[e.id];
          page.M.elements = page.M.elements.filter(function (x) { return x !== e; });
          page.M.elements.forEach(function (x) { if (x.hote === e.id) { delete x.hote; delete corr(x.id).hote; } });
          return;
        }
        var c = corr(e.id); delete c.zone; c.retire = true; e.zone = null; suivre(e);
      },
      typer: function (e, t) { e.type = t; corr(e.id).type = t; },
      heberger: function (e, h) { if (h) e.hote = h; else delete e.hote; corr(e.id).hote = h || null; if (h && e.type === "ct" && !corr(e.id).zone) e.zone = page.element(h).zone; },
      relier: function (e, l) { e.entites = l; e.choisies = true; corr(e.id).entites = l.map(function (x) { return x.id; }); },
      fondre: function (e, dans) {
        corr(e.id).meme = dans.id;
        page.M.elements = page.M.elements.filter(function (x) { return x !== e; });
        page.M.elements.forEach(function (x) { if (x.hote === e.id) x.hote = dans.id; });
        ["adresse", "mac", "fabricant", "wifi", "vpn"].forEach(function (k) { if (dans[k] === undefined && e[k] !== undefined) dans[k] = e[k]; });
        dans.noeuds = (dans.noeuds || []).concat(e.noeuds || []);
      },
      ajouter: function (type, nom, zone) {
        var e = { id: machinesId("a"), nom: nom, type: type, zone: zone, etat: "inconnu", entites: [], ajoute: true };
        page.C.ajouts.push({ id: e.id, type: type }); page.C.elements[e.id] = { nom: nom, zone: zone }; page.M.elements.push(e);
        return e;
      },
      ajouterVlan: function (nom) {
        var z = { id: machinesId("v"), nom: nom, ajoute: true }, i = page.M.zones.findIndex(function (x) { return x.distant; });
        page.C.vlans.push({ id: z.id, nom: nom }); page.M.zones.splice(i < 0 ? page.M.zones.length : i, 0, z);
        return z;
      },
      renommerVlan: function (z, n) {
        n = n.trim().slice(0, 40); if (!n || n === z.nom) return false;
        z.nom = n; var v = page.C.vlans.filter(function (x) { return x.id === z.id; })[0];
        if (v) v.nom = n; else page.C.zones[z.id] = { nom: n };
        return true;
      },
      retirerVlan: function (z) {
        page.C.vlans = page.C.vlans.filter(function (x) { return x.id !== z.id; }); page.M.zones = page.M.zones.filter(function (x) { return x !== z; });
        page.M.elements.forEach(function (e) { if (e.zone === z.id) { e.zone = null; if (page.C.elements[e.id]) delete page.C.elements[e.id].zone; } });
      },
      // À ranger : sans VLAN. Un conteneur dont la machine est elle-même à ranger viendra avec elle.
      aRanger: function () { var i = machinesIndex(page.M); return page.M.elements.filter(function (e) { var h = e.hote && i[e.hote]; return !e.zone && !(e.type === "ct" && h && !h.zone); }); }
    });
    function photo() { return JSON.stringify([page.M, page.C]); }
    function enregistrer() {
      var c = page.C, propres = {};
      Object.keys(c.elements).forEach(function (k) { if (Object.keys(c.elements[k]).length) propres[k] = c.elements[k]; });
      return toile.demander_(toile.api + "/homelab/machines", { method: "PUT", headers: { "Content-Type": "application/json", "X-Igor-Site": "1" }, body: JSON.stringify({ rev: page.M.rev, corrections: Object.assign({}, c, { elements: propres }) }) }, 15000).then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); }).then(function (j) { if (page.M) page.M.rev = j.rev; });
    }
    page.refus = function (s) { return s === 403 ? "Réservé au propriétaire d'Igor." : s === 409 ? "Les machines ont changé ailleurs : annulez, puis recommencez." : "Pas enregistré. Réessayez."; };

    // ----- lire -----
    function lire(force) {
      if (!visible || lecture || envoi || ((modif || glisse || page.fiche.occupee()) && !force)) return;
      var n = ++page.tour; lecture = n;
      toile.demander_(toile.api + "/homelab/machines", {}, 16000).then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); }).then(function (m) {
        if (n !== page.tour || !visible || (!force && (modif || glisse || page.fiche.occupee()))) return;
        page.M = m; page.C = m.corrections; toilePanneOter(bas);
        if (page.vue && !machinesGroupes(m, page.mode).some(function (g) { return g.id === page.vue; })) entrer(null); else tout();
        page.fiche.rafraichir();
      }).catch(function (s) {
        if (n !== page.tour || !visible) return;
        toilePanne(bas, function () { lire(true); }, s === 403 ? "Les machines ne se lisent qu'avec la clé" : undefined);
      }).then(function () { if (lecture === n) lecture = 0; });
    }
    page.tour = 0;

    // ----- la maquette -----
    function monter() {
      if (q || sansDessin) return;
      q = maquette(arch, {
        plan: { cadre: MACHINES_CADRE, hauteur: 118, murs: [], meubles: [] }, seul: true, repos: { a: -.2, i: 1.16, z: .97 }, jour: .1, vif: [.36, .72, .5], vif2: [.95, .66, .26], portee: 210,
        apres: poserNoms, panne: function (oui) { liste = oui; if (vues().length) return; arch.hidden = noms.hidden = oui; enSecours(oui); }
      });
      if (!q) { sansDessin = liste = true; dessinee = ""; return; }
      q.lampes([{ id: "a", x: 400, y: 500, z: 330, on: true, force: .62, couleur: [255, 176, 92] }, { id: "b", x: 850, y: 800, z: 330, on: true, force: .5, couleur: [110, 200, 160] }, { id: "c", x: 420, y: 1250, z: 330, on: true, force: .5, couleur: [120, 165, 230] }]);
    }
    function poserNoms(ecran) {
      if (!D) return;
      var L = noms.offsetWidth, H = noms.offsetHeight, mis = [];
      D.noms.slice().sort(function (a, b) { return b.y - a.y; }).forEach(function (n) {
        if (!n.d) return;
        var p = ecran(n.x, n.y, n.z), px = Math.max(8, Math.min(L - n.w - 8, p[0] * L - n.w / 2)), py = p[1] * H - n.h / 2 + n.dy, y0 = py;
        mis.forEach(function (m) { if (px < m[0] + m[2] + 6 && px + n.w + 6 > m[0] && py < m[1] + m[3] + 6 && py + n.h + 6 > m[1]) py = m[1] - n.h - 6; });
        // Trop serré : un nom qui irait loin de son bloc se tait (il est dans la liste, et dans la fiche au toucher).
        var tu = !!n.petit && (py < 0 || y0 - py > 50);
        n.d.style.visibility = tu ? "hidden" : ""; if (tu) return;
        mis.push([px, py, n.w, n.h]); n.d.style.transform = "translate(" + px + "px," + py + "px)";
      });
    }
    // Le schéma du réseau (un cœur récent) : les blocs, ou la liste. Sans lui, et pendant « Modifier » : la maquette par VLAN.
    function vues() { return page.M && page.M.schema && !modif && !page.vue ? reseauBlocsVues(page.M) : []; }
    var enListe = false;
    function disposer() {
      if (!page.M || !visible) return;
      var l = vues();
      if (l.length) {
        if (page.bloc !== "liste" && !l.some(function (x) { return x[0] === page.bloc; })) page.bloc = l[0][0];
        arch.hidden = noms.hidden = true; if (q) q.montrer(false);
        enListe = page.bloc === "liste" || !page.blocs.montrer(); if (enListe) page.blocs.cacher();
        enSecours(enListe); return;
      }
      page.blocs.cacher(); if (enListe) { enListe = false; dessinee = ""; enSecours(false); }
      monter(); arch.hidden = noms.hidden = liste; if (q) q.montrer(true);
      var d = machinesDisposer(page.M, page), s = JSON.stringify([d.boites.map(function (b) { return b.map(Math.round); }), d.noms.map(function (n) { return [n.nom, n.dit, n.c]; }), page.choisi]);
      if (s === dessinee) { (D || d).places.forEach(function (p, i) { if (d.places[i]) { p.e = d.places[i].e; p.groupe = d.places[i].groupe; } }); return; }
      dessinee = s; D = d; noms.replaceChildren();
      d.noms.forEach(function (n) {
        var v = el("div", "vn" + (n.m && !n.petit ? " m" : ""), noms); v.style.setProperty("--c", n.c); v.setAttribute("role", "button");
        if (!(n.m && !n.petit)) el("i", "", v);
        el("b", "", v, n.nom); if (n.dit) el("u", "", v, n.dit);
        if (n.groupe) v.dataset.z = n.groupe;
        var id = n.e && n.e.id;
        v.addEventListener("click", function () { if (n.feu) page.reseau.ouvrir("echanges"); else if (n.groupe) entrer(n.groupe); else page.fiche.ouvrir(id); });
        n.d = v; n.w = v.offsetWidth; n.h = v.offsetHeight;
      });
      if (q) { q.boites.length = 0; d.boites.forEach(function (b) { q.boites.push(b); }); q.refaire(true); }
      if (liste) enSecours(true);
    }
    function enSecours(oui) {
      var garde2 = secours ? secours.scrollTop : 0;
      if (secours) { secours.remove(); secours = null; }
      if (!oui || !page.M) return;
      secours = el("div", "mc-secours", null); boite.insertBefore(secours, bas);
      machinesGroupes(page.M, page.mode).forEach(function (g) { machinesLigne(secours, g.hote ? "serveur" : "couches", g.nom, "", g.e.length ? String(g.e.length) : "vide", g.e.some(machinesVit) ? MACHINES_VERT : MACHINES_GRIS, function () { if (vues().length) page.blocs.ouvrir("z:" + g.id); else entrer(g.id); }).dataset.z = g.id; });
      secours.scrollTop = garde2;
    }
    // Ce qui est sous le doigt : un bloc d'abord, son plateau sinon.
    function sous(x, y) {
      var b = null;
      if (q && D) D.places.forEach(function (p) { var s = q.sol(x, y, p.haut * (p.e ? .6 : 1)); if (s && s[0] > p.r[0] && s[0] < p.r[2] && s[1] > p.r[1] && s[1] < p.r[3] && (!b || p.e)) b = p; });
      return b;
    }
    var dep = null;
    arch.addEventListener("pointerdown", function (e) { dep = [e.clientX, e.clientY]; });
    arch.addEventListener("click", function (e) {
      if (!dep || Math.hypot(e.clientX - dep[0], e.clientY - dep[1]) > 8) return;
      var p = sous(e.clientX, e.clientY);
      if (!p) page.fiche.fermer(); else if (p.e) page.fiche.ouvrir(p.e.id); else entrer(p.groupe.id);
    });
    function entrer(id) {
      page.fiche.fermer(); page.vue = id;
      var v = id ? [-.42, .92, .98] : [-.2, 1.16, .97];
      if (q) { q.repos({ a: v[0], i: v[1], z: v[2] }); q.aller(v[0], v[1], v[2]); }
      tout();
    }
    page.entrer = entrer;

    // ----- la tête et le bas -----
    function groupe() { return page.vue && machinesGroupes(page.M, page.mode).filter(function (g) { return g.id === page.vue; })[0]; }
    function dessinerTete(g) {
      tete.replaceChildren();
      if (g && modif && g.zone) {
        var c = machinesChamp(tete, g.nom, "Nom du VLAN"); c.className = "mc-nom";
        c.addEventListener("change", poser); c.addEventListener("valider", poser);
        c.addEventListener("input", function () { var n = c.value.trim(); if (n) page.renommerVlan(g.zone, n); });
      } else el("h2", "", tete, g ? g.nom : "Machines");
      function poser() { tout(); }
      var s = el("span", "", tete);
      if (g) machinesPil(s, "Tout voir", function () { entrer(null); }, "mc-retour");
      else if (modif) machinesPil(s, "Annuler", annuler, "mc-annule").disabled = envoi;
      if (modif) machinesPil(s, "Terminé", finir, "fort mc-modif").disabled = envoi;
      else if (page.modifiable()) machinesPil(s, "Modifier", commencer, "mc-modif", "reglages");
    }
    function sousTitre(e) {
      var h = e.hote && page.element(e.hote), n = e.entites.length;
      if (e.etat === "absent" && e.vu) return "dernière vue " + machinesQuand(e.vu);
      return e.type === "ct" ? "conteneur" + (h ? " sur " + h.nom : "") : machinesType(e).toLowerCase() + (n ? " · " + n + " entité" + (n > 1 ? "s" : "") : "");
    }
    page.ligne = function (parent, e, sous2, valeur) {
      var l = machinesLigne(parent, MACHINES_TYPES[e.type][1], e.nom, sous2 || sousTitre(e), valeur !== undefined ? valeur : machinesBloc(e) ? machinesEtat(e) : machinesVit(e) ? "coche" : machinesEtat(e), machinesCouleur(e), function () { page.fiche.ouvrir(e.id); });
      l.dataset.e = e.id; if (e.etat === "absent") l.classList.add("absent");
      return l;
    };
    function dessinerBas(g) {
      var pan = toilePanneDe(bas); bas.replaceChildren(); if (pan) bas.appendChild(pan);
      var c, M = page.M;
      if (modif) {
        c = el("div", "mc-ca", bas); el("div", "mc-et", c, "À ranger dans un VLAN");
        var l = page.aRanger();
        if (l.length) { var r = el("div", "mc-ranger", c); l.forEach(function (e) { bac(r, e); }); } else el("div", "mc-dim", c, "Tout est rangé.").style.cssText = "font-size:26px;padding:14px 0";
        c = el("div", "mc-g3", bas);
        [["el", "+ Élément"], ["vlan", "+ VLAN"], ["lien", "+ Entités"]].forEach(function (x) { machinesPil(c, x[1], function () { page.fiche.nouveau(x[0]); }).dataset.n = x[0]; });
        c = el("div", "mc-ca", bas);
        if (g && g.zone && g.zone.ajoute) {
          el("div", "", c, "Ce VLAN a été ajouté ici, à la main.").style.cssText = "font-size:26px;padding:6px 0 18px";
          machinesPil(c, "Retirer ce VLAN", function () { page.retirerVlan(g.zone); entrer(null); }, "mc-ote").style.color = "#f08a80";
        } else {
          var t = el("div", "", c, "Ce qu'Igor voit sur le réseau se range tout seul. Touchez un élément pour le renommer, le déplacer ou lui relier des entités : "); t.style.cssText = "font-size:26px;line-height:1.4;padding:6px 0";
          el("b", "", t, "votre choix est gardé").style.fontWeight = 500; t.appendChild(document.createTextNode("."));
        }
        el("div", "mc-dit", bas, dite);
        return;
      }
      if (g) {
        var z = g.zone, dit = z ? [z.numero ? "VLAN " + z.numero : "", z.reseau || "", z.passerelle ? "passerelle " + z.passerelle : "", z.ajoute ? "ajouté à la main" : ""].filter(Boolean).join(" · ") : g.hote ? [machinesType(g.hote), machinesEtat(g.hote)].filter(Boolean).join(" · ") : "";
        var rg = el("div", "mc-dim", bas); rg.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:26px;padding:0 6px;min-height:32px"; el("span", "", rg, dit);
        if (z && !z.ajoute) { var x = el("button", "mc-vers", rg, "Ses échanges"); x.type = "button"; x.style.cssText = "height:64px;margin:-16px 0;padding:0 10px;background:none;border:0;box-shadow:none;font:500 25px var(--t-font);color:#c9c3b8"; x.addEventListener("click", function () { page.reseau.ouvrir("echanges", { zone: z.id }); }); }
        c = el("div", "mc-defile", el("div", "mc-ca", bas));
        if (g.hote) page.ligne(c, g.hote);
        g.e.forEach(function (e) { page.ligne(c, e); });
        if (!g.e.length && !g.hote) el("div", "mc-dim", c, "Personne pour l'instant.").style.cssText = "font-size:27px;padding:18px 0";
        return;
      }
      var vs = vues();
      if (vs.length) machinesSeg(bas, vs.concat([["liste", "Liste"]]), page.bloc, function (m) { page.fiche.fermer(); page.bloc = m; tout(); }).classList.add("mc-mode");
      else machinesSeg(bas, [["vlan", "Par VLAN"], ["hote", "Par serveur"]], page.mode, function (m) { page.mode = m; tout(); }).classList.add("mc-mode");
      c = el("div", "mc-g3", bas);
      var s = M.resume.serveur, b = M.resume.bloques, n = M.elements.filter(function (e) { return e.type !== "ct"; }).length;
      tuile(c, "serveur", "Serveur", s ? Math.round(s.cpu) + " %" + (s.temperature !== undefined ? " · " + s.temperature + "°" : "") : "", s && s.cpu >= 80 ? MACHINES_AMBRE : MACHINES_VERT, function () { o.cartes("serveur"); });
      tuile(c, "boussole", "Réseau", n + " élément" + (n > 1 ? "s" : ""), MACHINES_BLEU, function () { page.reseau.ouvrir("elements"); });
      tuile(c, "bouclier", "Bloqués", b === undefined ? "" : b ? b + " au journal" : "aucun au journal", MACHINES_AMBRE, function () { page.reseau.ouvrir("refus"); });
      c = el("div", "mc-ca mc-voir", bas);
      var v = [["reseau", "OPNsense"], ["proxmox", "Proxmox"], ["docker", "Docker"]].filter(function (y) { return M.sources[y[0]] === "injoignable"; }).map(function (y) { return { titre: y[1] + " est indisponible", detail: "sa dernière vue est montrée" }; });
      if (M.abime) v.push({ titre: "Vos corrections ne se lisent plus", detail: "le fichier est abîmé : il n'est ni montré, ni écrasé" });
      v = v.concat(M.aVoir);
      // Rien à voir : les plus gros échanges du moment, comme sur le croquis 235.
      var ech = vs.length && page.bloc === "echanges" && !v.length ? (M.schema.echanges || []).slice(0, 2) : [];
      if (ech.length) { el("div", "mc-et", c, "En ce moment"); machinesEchanges(c, ech); }
      else {
      el("div", "mc-et", c, "À voir" + (v.length > 2 ? " · 2 sur " + v.length : ""));
      v.slice(0, 2).forEach(function (y) { voir(c, y); });
      if (v.length > 2) { c.style.cursor = "pointer"; c.firstChild.setAttribute("role", "button"); c.firstChild.addEventListener("click", function () { page.fiche.liste("À voir", function (p) { v.forEach(function (y) { voir(p, y); }); }); }); }
      if (!v.length) el("div", "mc-dim", c, "Aucune alerte.").style.cssText = "font-size:27px;padding:18px 0";
      }
      machinesSeg(bas, [["dns", "DNS"], ["monde", "Monde"], ["bavards", "Bavards"], ["feu", "Pare-feu"]], "", function (k) { if (k === "feu") page.reseau.ouvrir("echanges"); else o.cartes(k); }).classList.add("mc-plus");
    }
    function voir(parent2, y) { machinesLigne(parent2, "alerte", y.titre, y.detail, y.valeur, MACHINES_AMBRE, neuf(y) || (y.id ? function () { page.fiche.ouvrir(y.id); } : null)); }
    // « Machine ajoutée », « Appareil inconnu » : l'écran Modifier, sur la fiche du premier (nom, type, réseau).
    function neuf(y) {
      var n = page.M.nouveaux || [], l = (y.ids || (y.id ? [y.id] : [])).filter(page.element);
      if (!page.modifiable() || !l.length || !(l.some(function (i) { return n.indexOf(i) >= 0; }) || /^(Machine|Conteneur|Serveur) ajoutée?|^Appareil inconnu/.test(y.titre))) return null;
      return function () { if (!modif) commencer(); page.fiche.ouvrir(l[0]); };
    }
    function tuile(parent2, ic, titre, dit, c, clic) {
      var b = el("button", "mc-tuile", parent2), t; b.type = "button"; b.style.setProperty("--c", c); toileTrait(ic, b);
      t = el("span", "", b); el("b", "", t, titre); if (dit) el("i", "", t, dit);
      b.addEventListener("click", clic);
    }
    var basDit = "";
    function tout() {
      if (!page.M || !visible) return;
      disposer();
      var g = groupe(), s = JSON.stringify([page.M, modif, envoi, page.vue, page.mode, page.bloc]);
      if (s === basDit) return;
      basDit = s; var d = bas.querySelector(".mc-defile"), y = d ? d.scrollTop : 0;
      dessinerTete(g); dessinerBas(g);
      d = bas.querySelector(".mc-defile"); if (d && y) d.scrollTop = y;
    }

    // ----- modifier -----
    function commencer() { page.fiche.fermer(); garde = photo(); modif = true; dite = ""; page.mode = "vlan"; entrer(null); }
    function annuler() {
      if (!modif) return;
      var g = JSON.parse(garde); page.M = g[0]; page.C = g[1]; modif = false; dite = ""; garde = null;
      page.fiche.fermer(); basDit = ""; tout(); lire(true);
    }
    function finir() {
      if (envoi) return;
      page.fiche.fermer(); envoi = true; dite = ""; tout();
      enregistrer().then(function () { envoi = false; if (!modif) return; modif = false; garde = null; basDit = ""; page.vue ? entrer(null) : tout(); lire(true); }, function (s) { envoi = false; basDit = ""; dite = page.refus(s); tout(); });
    }
    // Glisser un élément à ranger sur un VLAN (vers le haut ; de côté, la rangée défile).
    var fantome = el("div", "mc-fantome", boite);
    function bac(parent2, e) {
      var b = el("div", "mc-bac", parent2), ev = null; b.dataset.e = e.id;
      toileTrait(MACHINES_TYPES[e.type][1], el("span", "", b)); el("b", "", b, e.nom);
      function zone() { var p = ev && sous(ev.clientX, ev.clientY); if (p) return p.groupe ? p.groupe.id : p.e.zone; var l = ev && boite.getRootNode().elementFromPoint(ev.clientX, ev.clientY); l = l && l.closest("[data-z]"); return l ? l.dataset.z : null; }
      function suit(x) {
        ev = x; var r = boite.getBoundingClientRect(), k = r.width / boite.offsetWidth || 1;
        fantome.style.transform = "translate(" + ((x.clientX - r.left) / k - 60) + "px," + ((x.clientY - r.top) / k - 90) + "px)";
        var z = zone(); Array.prototype.forEach.call(noms.children, function (n) { n.classList.toggle("cible", !!z && n.dataset.z === z); });
      }
      var debut = null;
      b.addEventListener("pointerdown", function (x) { if (envoi) return; debut = x; glisse = true; b.setPointerCapture(x.pointerId); fantome.replaceChildren(b.cloneNode(true)); fantome.style.opacity = 1; b.style.opacity = .3; suit(x); });
      b.addEventListener("pointermove", function (x) { if (ev) suit(x); });
      function fin(x) {
        if (!ev) return;
        ev = x; var z = x.type === "pointerup" ? zone() : null, touche = x.type === "pointerup" && Math.hypot(x.clientX - debut.clientX, x.clientY - debut.clientY) < 8;
        ev = null; glisse = false; fantome.style.opacity = 0; fantome.replaceChildren(); b.style.opacity = "";
        Array.prototype.forEach.call(noms.children, function (n) { n.classList.remove("cible"); });
        if (touche) page.fiche.ouvrir(e.id); else if (z && page.zone(z)) { page.placer(e, z); tout(); }
      }
      b.addEventListener("pointerup", fin); b.addEventListener("pointercancel", fin);
    }

    page.fiche = toileMachinesFiche(boite, page);
    page.blocs = toileMachinesBlocs(boite, page);
    page.reseau = toileMachinesReseau(boite, page);
    page.montrer = function () {
      if (visible) return;
      visible = true; boite.hidden = false; dessinee = basDit = "";
      if (page.M) tout(); else { dessinerTete(null); }
      clearInterval(minuterie); minuterie = setInterval(function () { lire(); }, MACHINES_RELIRE_MS); lire(true);
    };
    // Quitter sans « Terminé » : rien n'est gardé.
    page.cacher = function () {
      if (!visible) return;
      if (modif) { var g = JSON.parse(garde); page.M = g[0]; page.C = g[1]; modif = false; garde = null; dite = ""; }
      page.fiche.fermer(); page.reseau.fermer(); visible = false; page.tour++; lecture = 0; clearInterval(minuterie); minuterie = 0; if (q) q.montrer(false); page.blocs.cacher(); boite.hidden = true;
    };
    page.oublier = function () { page.cacher(); page.M = page.C = D = null; page.vue = page.choisi = null; page.mode = "vlan"; page.bloc = "echanges"; page.serveur = null; sansDessin = liste = enListe = false; page.blocs.oublier(); arch.hidden = noms.hidden = false; dessinee = basDit = ""; if (secours) { secours.remove(); secours = null; } if (q) { q.detruire(); q = null; } [tete, noms, bas].forEach(function (n) { n.replaceChildren(); }); page.reseau.oublier(); };
    page.hass = function () { if (visible) { page.fiche.valeurs(); page.blocs.valeurs(); page.reseau.valeurs(); } };
    page.images = function () { return q ? q.images() : 0; };
    return page;
  }
