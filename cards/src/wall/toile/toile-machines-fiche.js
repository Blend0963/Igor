  // ===== la fiche d'un élément de la page Machines (croquis 197) : son VLAN, son serveur, ses entités =====
  // Une feuille de verre, posée au-dessus de la barre. Hors de « Modifier », elle montre et relie des entités (gardé
  // aussitôt) ; pendant « Modifier », elle renomme, déplace, héberge ailleurs, confond deux éléments ou retire.
  // Un bouton relié passe par la porte `/service` du mur (site-hass.js), et une question est toujours posée : celle du
  // site quand l'action est lourde (`demande`), celle d'ici sinon ; jamais deux. Ni serrure ni alarme ne deviennent un bouton.
  var MACHINES_ENTITES_MAX = 12;
  var TOILE_MACHINES_FICHE_CSS = [
    ".mc-page .mc-feuille { position: absolute; left: 24px; right: 24px; bottom: calc(var(--barre-h) + 2px); max-height: 1380px; box-sizing: border-box; display: flex; flex-direction: column; border-radius: 44px; padding: 34px 44px 40px; z-index: 5; background: linear-gradient(180deg,rgba(56,56,56,.9),rgba(30,30,30,.95)); border: 1px solid rgba(255,255,255,.09); box-shadow: 0 30px 70px rgba(0,0,0,.65); transform: translateY(130%); visibility: hidden; transition: transform " + MOUVEMENT.feuille + "ms " + MOUVEMENT.courbe + ", visibility " + MOUVEMENT.feuille + "ms; }",
    "@supports (backdrop-filter: blur(1px)) { :host(:not([data-verre=plein])) .mc-page .mc-feuille { backdrop-filter: blur(26px); } }",
    ".mc-page .mc-feuille.ouverte { transform: none; visibility: visible; } .mc-page.clavier .mc-feuille { bottom: calc(var(--barre-h) + 590px); max-height: 1000px; } @media (prefers-reduced-motion: reduce) { .mc-page .mc-feuille { transition: none; } }",
    ".mc-page .mc-feuille .mc-li { min-height: 84px; } .mc-page .mc-feuille .mc-et { margin: 22px 0 10px; } .mc-page .mc-corps { min-height: 0; overflow-y: auto; scrollbar-width: none; margin: 0 -44px -30px; padding: 0 44px 30px; } .mc-page .mc-corps > .mc-pil { margin-top: 18px; }",
    ".mc-page .mc-titre { flex: none; display: flex; align-items: center; gap: 22px; } .mc-page .mc-titre > b { font: 300 44px var(--t-font); flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #ece7de; }",
    ".mc-page .mc-titre input, .mc-page .mc-tete .mc-nom { flex: 1; min-width: 0; font: 300 44px var(--t-font); color: #ece7de; background: none; border: 0; border-bottom: 2px solid rgba(255,255,255,.18); border-radius: 0; box-shadow: none; outline: 0; padding: 4px 0; } .mc-page .mc-tete .mc-nom { font-size: 58px; } .mc-page .mc-titre input::placeholder, .mc-page .mc-cherche::placeholder { color: #7d776e; opacity: 1; }",
    ".mc-page .mc-cherche { width: 100%; box-sizing: border-box; height: 76px; margin: 18px 0 8px; padding: 0 30px; font: 400 27px var(--t-font); border-radius: 38px; outline: 0; color: #ece7de; " + MATIERE.creux + " }",
    ".mc-page .mc-pt { display: flex; gap: 14px; flex-wrap: wrap; padding: 2px; } .mc-page .mc-pt .mc-pil { height: 64px; padding: 0 24px; max-width: 440px; display: block; overflow: hidden; text-overflow: ellipsis; } .mc-page .mc-pt.long { max-height: 238px; overflow-y: auto; scrollbar-width: none; }",
    ".mc-page .mc-inter { width: 84px; height: 48px; border-radius: 24px; background: #171717; box-shadow: inset 0 3px 7px rgba(0,0,0,.6); position: relative; flex: none; } .mc-page .mc-inter::after { content: ''; position: absolute; left: 5px; top: 5px; width: 38px; height: 38px; border-radius: 50%; background: #8d877d; transition: transform .25s; } .mc-page .mc-inter.on { background: rgba(127,199,154,.55); } .mc-page .mc-inter.on::after { transform: translateX(36px); background: #ece7de; }",
    ".mc-page .mc-go { width: 100%; height: 104px; flex: none; margin-top: 30px; border: 0; border-radius: 52px; font: 500 34px var(--t-font); cursor: pointer; box-shadow: 0 14px 30px rgba(0,0,0,.4); " + MACHINES_OR + " }"
  ].join("\n");
  // L'état d'une entité, en français ; vide quand personne ne le donne.
  function machinesValeur(id, nom, s) {
    var v = s ? String(s.state) : "", a = (s && s.attributes) || {}, d = id.slice(0, id.indexOf(".")), u = a.unit_of_measurement;
    if (!v || v === "unavailable" || v === "unknown") return "";
    if (/^\d{4}-\d\d-\d\dT/.test(v)) { var q = Date.parse(v); return isNaN(q) ? "" : machinesQuand(q).replace(/^à /, ""); }
    if (/^-?\d+(\.\d+)?$/.test(v)) { var n = Number(v); return toileNombre(Math.round(n * (Math.abs(n) < 10 ? 10 : 1)) / (Math.abs(n) < 10 ? 10 : 1)) + (u ? (/^°/.test(u) ? "°" : " " + String(u).slice(0, 8)) : ""); }
    var mots = d === "binary_sensor" ? { connectivity: ["connecté", "déconnecté"], presence: ["présent", "absent"], occupancy: ["présent", "absent"], motion: ["mouvement", "calme"], door: ["ouverte", "fermée"], window: ["ouverte", "fermée"], opening: ["ouvert", "fermé"], problem: ["problème", "aucun"], update: ["à faire", "à jour"], battery: ["faible", "bonne"] }[a.device_class] || (nom === "État" || a.device_class === "running" || a.device_class === "power" ? ["en marche", "arrêté"] : ["oui", "non"]) : ["allumé", "éteint"];
    if (v === "on") return mots[0]; if (v === "off") return mots[1];
    return { running: "en marche", exited: "arrêté", stopped: "arrêté", paused: "en pause", healthy: "bonne", unhealthy: "mauvaise", starting: "démarre", home: "présent", not_home: "absent", open: "ouvert", closed: "fermé", locked: "verrouillé", unlocked: "déverrouillé" }[v] || v.slice(0, 28);
  }
  function toileMachinesFiche(boite, page) {
    var F = el("div", "mc-feuille", boite), ici = null, refaire = null, change = false, vals = [], cherche = 0, tour = 0; F.setAttribute("data-clavier-zone", "");
    page.toile.r.addEventListener("clavier-change", function (e) { boite.classList.toggle("clavier", !!(e.detail && e.detail.ouvert) && F.classList.contains("ouverte")); });
    function etat(id) { var h = page.toile.hassCourant; return h && h.states ? h.states[id] : null; }
    function fermerClavier() { var k = boite.getRootNode().querySelector("igor-clavier"); if (k && !k.hidden) k.fermer(); boite.classList.remove("clavier"); }
    function ouvre(sorte) { tour++; clearTimeout(cherche); vals = []; ici = sorte; F.replaceChildren(); F.classList.add("ouverte"); F.classList.toggle("basse", sorte === "bloc"); return F; }
    function titre(texte, bouton, clic, champ) {
      var t = el("div", "mc-titre", F), r = null;
      if (champ) r = champ(t); else el("b", "", t, texte);
      machinesPil(t, bouton, clic, "mc-x");
      return r;
    }
    function fermer() {
      if (!ici) return;
      ici = null; tour++; clearTimeout(cherche); vals = []; F.classList.remove("ouverte"); fermerClavier();
      if (page.choisi) { page.choisi = null; page.disposer(); }
      // Des entités reliées hors de « Modifier » : gardées en fermant.
      if (change) { change = false; page.enregistrer().then(function () { page.lire(true); }, function (s) { page.fiche.liste("Pas enregistré", function (p) { el("div", "mc-dim", p, page.refus(s)); }); page.lire(true); }); }
      page.tout();
    }
    function agir(x, l) {
      var d = x.id.split(".")[0], s = etat(x.id), service = d === "button" || d === "input_button" ? "press" : x.genre === "bouton" ? "turn_on" : s && s.state === "on" ? "turn_off" : "turn_on";
      var h = page.toile.hassCourant; if (!h || l.disabled) return;
      l.disabled = true;
      var oui = (x.demande || []).indexOf(service) >= 0 ? Promise.resolve(true) : window.IgorConfirmer ? window.IgorConfirmer((service === "turn_off" ? "Éteindre" : service === "turn_on" && x.genre === "bascule" ? "Allumer" : "Lancer") + " « " + x.nom + " » ?") : Promise.resolve(false);
      Promise.resolve(oui).then(function (ok) { if (ok) return h.callService(d, service, { entity_id: x.id }).then(function () { dire(l, "fait"); }); }).catch(function (e) { if (!/cancelled/.test(String(e && e.message))) dire(l, "refusé"); }).then(function () { l.disabled = false; });
    }
    function dire(l, t) { var v = l.querySelector(".mc-va"); if (v) v.textContent = t; }
    function ouvrir(id) {
      var e = page.element(id); if (!e) return;
      ouvre("fiche"); page.choisi = id; page.disposer();
      var modif = page.modif(), z = e.zone && page.zone(e.zone), h = e.hote && page.element(e.hote), t = el("div", "mc-titre", F), ic = el("span", "mc-ic", t), c;
      ic.style.setProperty("--c", machinesCouleur(e)); toileTrait(MACHINES_TYPES[e.type][1], ic);
      if (modif) { var champ = machinesChamp(t, e.nom, "Nom"); champ.addEventListener("input", function () { page.renommer(e, champ.value); }); champ.addEventListener("change", function () { page.disposer(); }); champ.addEventListener("valider", function () { page.disposer(); }); } else el("b", "", t, e.nom);
      machinesPil(t, "Fermer", fermer, "mc-x");
      var s = el("div", "mc-dim", F, [machinesType(e), z ? z.nom + (z.numero ? " (VLAN " + z.numero + ")" : "") : "à ranger", h ? "sur " + h.nom : "", e.etat === "absent" && e.vu ? "dernière vue " + machinesQuand(e.vu) : ""].filter(Boolean).join(" · ")); s.style.cssText = "margin-top:14px;flex:none";
      var v = e.vpn, r = [e.adresse, e.mac, e.fabricant, e.wifi ? "Wi-Fi" + (e.wifi.nom ? " " + e.wifi.nom : "") + (e.wifi.signal !== undefined ? " " + e.wifi.signal + " dBm" : "") : "", v ? (v.enLigne ? "connecté au VPN" : "VPN : pas connecté") + (v.depuis ? " depuis " + v.depuis : "") : "", v && !v.enLigne && v.contact !== undefined ? "dernier contact il y a " + (v.contact < 3600 ? Math.round(v.contact / 60) + " min" : v.contact < 86400 ? Math.round(v.contact / 3600) + " h" : Math.round(v.contact / 86400) + " j") : "", v && (v.recu || v.envoye) ? "reçu " + human(v.recu) + ", envoyé " + human(v.envoye) : ""].filter(Boolean);
      if (r.length) el("div", "mc-dim mc-faits", F, r.join(" · ")).style.cssText = "margin-top:6px;flex:none;font-size:22px;line-height:1.35;overflow-wrap:anywhere";
      var b = el("div", "mc-corps", F);
      el("div", "mc-et", b, "Ses entités");
      e.entites.forEach(function (x) {
        var agit = x.genre !== "valeur", l = machinesLigne(b, "", x.nom, "", "", "", agit ? function () { agir(x, l); } : null); l.dataset.k = x.id;
        if (x.genre === "bascule") { l.querySelector(".mc-va").remove(); var i = el("span", "mc-inter", l); vals.push(function () { var y = etat(x.id); i.classList.toggle("on", !!y && y.state === "on"); }); }
        else if (agit) dire(l, "›"); else vals.push(function () { dire(l, machinesValeur(x.id, x.nom, etat(x.id))); });
      });
      if (!e.entites.length) el("div", "mc-dim", b, "Aucune pour l'instant.");
      valeurs();
      var p = el("div", "mc-pt", b); p.style.marginTop = "18px";
      if (page.modifiable()) machinesPil(p, "+ Relier une entité", function () { relier(e); }, "mc-relier").style.cssText = "height:72px;padding:0 30px";
      if ((e.noeuds || []).length && !modif) machinesPil(p, "Ses échanges", function () { fermer(); page.reseau.ouvrir("echanges", { element: e.id }); }, "mc-echanges").style.cssText = "height:72px;padding:0 30px";
      if (!modif) return;
      el("div", "mc-et", b, "VLAN"); c = el("div", "mc-pt long", b);
      page.M.zones.forEach(function (y) { machinesPil(c, y.nom, function () { page.placer(e, y.id); encore(e); }, y.id === e.zone ? "sel" : "").dataset.z = y.id; });
      el("div", "mc-et", b, "C'est"); c = el("div", "mc-pt", b);
      TYPES(e.type, function (k) { page.typer(e, k); encore(e); });
      if (e.type === "vm" || e.type === "ct") {
        el("div", "mc-et", b, "Sur"); c = el("div", "mc-pt long", b);
        machinesPil(c, "Aucun serveur", function () { page.heberger(e, null); encore(e); }, h ? "" : "sel");
        page.M.elements.filter(function (y) { return y !== e && (y.type === "hote" || (e.type === "ct" && y.type === "vm")) && y.hote !== e.id; }).forEach(function (y) { machinesPil(c, y.nom, function () { page.heberger(e, y.id); encore(e); }, e.hote === y.id ? "sel" : "").dataset.h = y.id; });
      }
      function TYPES(ici2, clic) { Object.keys(MACHINES_TYPES).forEach(function (k) { machinesPil(c, MACHINES_TYPES[k][0], function () { clic(k); }, k === ici2 ? "sel" : "").dataset.t = k; }); }
      p = el("div", "mc-pt", b); p.style.marginTop = "22px";
      if (!e.ajoute) machinesPil(p, "C'est la même machine que…", function () { choisir("La même machine que", e, function (y) { page.fondre(e, y); page.disposer(); ouvrir(y.id); }, function () { ouvrir(e.id); }); }, "mc-meme");
      machinesPil(p, e.ajoute ? "Supprimer" : "Retirer de la page", function () { page.retirer(e); fermer(); }, "mc-ote").style.color = "#f08a80";
    }
    // La fiche d'un bloc qui n'est pas une machine (toile-machines-blocs.js) : plus basse, le bloc choisi reste visible.
    function bloc(id, t, sous, remplir) {
      ouvre("bloc"); refaire = function () { page.blocs.ouvrir(id); }; page.choisi = id; page.disposer();
      titre(t, "Fermer", fermer); if (sous) el("div", "mc-dim", F, sous).style.cssText = "margin-top:8px;flex:none";
      remplir(el("div", "mc-corps", F));
    }
    function encore(e) { var y = F.querySelector(".mc-corps").scrollTop; page.disposer(); ouvrir(e.id); F.querySelector(".mc-corps").scrollTop = y; }
    // Les entités de Home Assistant : celles de l'élément d'abord, les autres en cherchant.
    function relier(e) {
      ouvre("relier"); page.choisi = e.id;
      titre(e.nom, "Fermer", function () { fermerClavier(); page.disposer(); ouvrir(e.id); });
      el("div", "mc-et", F, "Entités de Home Assistant");
      var c = machinesChamp(F, "", "Rechercher une entité", 60); c.className = "mc-cherche"; c.style.flex = "none";
      var dit = el("div", "mc-dit", F), b = el("div", "mc-corps mc-defile", F), n = tour;
      function lister() {
        page.toile.demander_(page.toile.api + "/homelab/machines/entites?element=" + encodeURIComponent(e.id) + "&nom=" + coder(e.nom) + "&q=" + coder(c.value.trim()), {}, 16000).then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); }).then(function (j) {
          if (n !== tour) return;
          b.replaceChildren(); dit.textContent = "";
          var la = {}; j.entites.forEach(function (x) { la[x.id] = 1; });
          (c.value.trim() ? [] : e.entites.filter(function (x) { return !la[x.id]; })).concat(j.entites).forEach(function (x) {
            var l = machinesLigne(b, "", x.nom, x.genre === "valeur" ? "capteur" : "demandera confirmation", "", "", function () {
              var lies = e.entites.slice(), i = lies.findIndex(function (y) { return y.id === x.id; });
              if (i >= 0) lies.splice(i, 1); else if (lies.length >= MACHINES_ENTITES_MAX) { dit.textContent = "Douze entités au plus par élément."; return; } else lies.push({ id: x.id, nom: court(x.nom, e.nom), genre: x.genre, demande: x.demande });
              page.relier(e, lies); if (!page.modif()) change = true; dit.textContent = "";
              s.classList.toggle("on", i < 0);
            });
            l.dataset.k = x.id; l.querySelector(".mc-va").remove(); var s = el("span", "mc-inter" + (e.entites.some(function (y) { return y.id === x.id; }) ? " on" : ""), l);
          });
          if (!b.children.length) el("div", "mc-dim", b, c.value.trim() ? "Aucun résultat." : "Aucune entité proposée.").style.padding = "18px 0";
          if (j.autres) el("div", "mc-dim", b, j.autres + " de plus : précisez.").style.padding = "18px 0";
        }).catch(function () { if (n === tour) dit.textContent = "Home Assistant est indisponible."; });
      }
      c.addEventListener("input", function () { clearTimeout(cherche); cherche = setTimeout(lister, 350); });
      lister();
    }
    // Comme le site (machines-modele.ts, nomEntite) : sans le nom de l'élément.
    function court(ami, nom) { var n = ami.toLowerCase().indexOf(nom.toLowerCase()) === 0 ? ami.slice(nom.length).replace(/^[\s:·_-]+/, "") : ami; return n ? n.charAt(0).toUpperCase() + n.slice(1) : ami; }
    // Le Nginx du mur ne laisse passer que des lettres sans apostrophe ni parenthèse.
    function coder(t) { return encodeURIComponent(t).replace(/[!'()*]/g, function (x) { return "%" + x.charCodeAt(0).toString(16).toUpperCase(); }); }
    function choisir(quoi, sauf, clic, retour) {
      ouvre("choix"); titre(quoi, "Fermer", retour);
      var c = machinesChamp(F, "", "Rechercher", 40), b = el("div", "mc-corps mc-pt", F); c.className = "mc-cherche"; c.style.flex = "none"; b.style.maxHeight = "500px";
      function lister() { b.replaceChildren(); var m = nu(c.value); page.M.elements.filter(function (e) { return e !== sauf && (!m || nu(e.nom).indexOf(m) >= 0); }).forEach(function (e) { machinesPil(b, e.nom, function () { fermerClavier(); clic(e); }).dataset.e = e.id; }); }
      c.addEventListener("input", lister); lister();
    }
    function nu(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }
    function nouveau(k, type, zone, nom) {
      var c, b, go;
      if (k === "lien") { choisir("Relier des entités", null, relier, fermer); return; }
      ouvre("nouveau");
      if (k === "vlan") {
        c = titre("", "Annuler", fermer, function (t) { return machinesChamp(t, "", "Nom du VLAN"); });
        el("div", "mc-dim", F, "Le VLAN s'ajoute à cette page. Il se crée toujours dans OPNsense ; une fois créé, il apparaît ici tout seul.").style.cssText = "line-height:1.4;margin:22px 0 0";
        go = el("button", "mc-go", F, "Ajouter"); go.type = "button";
        go.addEventListener("click", function () { var n = c.value.trim(); if (!n) { ouvrirClavier(c); return; } page.ajouterVlan(n); fermer(); });
        return;
      }
      type = type || "vm"; zone = zone || (page.zone(page.vue) ? page.vue : (page.M.zones[0] || {}).id);
      c = titre("", "Annuler", fermer, function (t) { return machinesChamp(t, nom || "", "Nom"); });
      var corps = el("div", "mc-corps", F);
      el("div", "mc-et", corps, "C'est"); b = el("div", "mc-pt", corps);
      Object.keys(MACHINES_TYPES).forEach(function (x) { machinesPil(b, MACHINES_TYPES[x][0], function () { nouveau(k, x, zone, c.value); }, x === type ? "sel" : "").dataset.t = x; });
      el("div", "mc-et", corps, "Dans"); b = el("div", "mc-pt long", corps);
      page.M.zones.forEach(function (z) { machinesPil(b, z.nom, function () { nouveau(k, type, z.id, c.value); }, z.id === zone ? "sel" : "").dataset.z = z.id; });
      go = el("button", "mc-go", F, "Ajouter, puis relier ses entités"); go.type = "button";
      go.addEventListener("click", function () { var n = c.value.trim(); if (!n || !zone) { ouvrirClavier(c); return; } fermerClavier(); var e = page.ajouter(type, n, zone); page.tout(); relier(e); });
    }
    function valeurs() { vals.forEach(function (f) { f(); }); }
    return {
      ouvrir: ouvrir, fermer: fermer, nouveau: nouveau, valeurs: valeurs, relier: relier,
      // Une question ou un choix en cours : le modèle n'est pas relu dessous.
      occupee: function () { return change || (!!ici && ici !== "fiche" && ici !== "liste" && ici !== "bloc"); },
      bloc: bloc, haut: function () { return F.classList.contains("ouverte") ? F.offsetTop : null; }, sorte: function () { return ici; },
      rafraichir: function () { if (ici === "bloc") { var c = F.querySelector(".mc-corps"), y = c ? c.scrollTop : 0; refaire(); c = F.querySelector(".mc-corps"); if (c) c.scrollTop = y; return; } if (ici !== "fiche" || page.modif()) return; if (page.element(page.choisi)) encore(page.element(page.choisi)); else fermer(); },
      liste: function (t, remplir) { ouvre("liste"); titre(t, "Fermer", fermer); remplir(el("div", "mc-corps", F)); }
    };
  }
