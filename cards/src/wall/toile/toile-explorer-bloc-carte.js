  // ----- l'Explorer du mur : la carte du bloc de ville (croquis 196) -----
  // Le vrai mapbox-gl (le moteur et le jeton de la carte d'Igor : gpsMapbox et geo/mapbox), habillé en maquette
  // (toile-explorer-bloc-style.js), coupé en bloc (…-moteur.js), avec sa caméra (…-camera.js). Au choix, gardé sur le
  // mur : la maquette, le plan de Mapbox (Standard) ou le satellite, ces deux-là éclairés Auto, Jour ou Nuit.
  // Ce qui manque se dit simplement, et la page reste utilisable (recherche, listes, fiches, départs, trajets) :
  //  - pas de jeton Mapbox, ou refusé : la carte d'avant (igor-gps-card et ses autres fonds) prend la place ;
  //  - le service de la carte ou le réseau ne répond pas : un message et « Réessayer » ;
  //  - WebGL refusé : un message ; contexte perdu : la carte se refait seule, au même endroit (trois fois au plus en 10 min).
  var EXB_FOND = "igor.mur.explorer.fond", EXB_FONDS = [["maquette", "Maquette"], ["standard", "Plan Mapbox"], ["satellite", "Satellite"]];
  // Le logo et l'attribution de Mapbox : masqués, le choix de l'utilisateur (`hide_attribution`, CLAUDE.md).
  var EXB_SANS_ATTRIBUTION = true;
  var EXB_CSS = [
    ".explorer .carte-mur { position: absolute; left: 0; right: 0; top: 0; height: 1290px; z-index: 0; isolation: isolate; -webkit-mask: linear-gradient(#000 88%, transparent); mask: linear-gradient(#000 88%, transparent); }",
    ".explorer .exb-carte, .explorer .carte-mur igor-gps-card { position: absolute; inset: 0; display: block; width: 100%; height: 100%; }",
    // Le peu de la feuille de mapbox-gl dont la carte a besoin (la sienne ne traverse pas la racine d'ombre).
    ".exb-carte { overflow: hidden; -webkit-tap-highlight-color: transparent; } .exb-carte .mapboxgl-canvas-container { position: absolute; inset: 0; } .exb-carte .mapboxgl-canvas { position: absolute; left: 0; top: 0; outline: 0; }",
    ".exb-carte .mapboxgl-canvas-container.mapboxgl-interactive { cursor: grab; user-select: none; } .exb-carte .mapboxgl-canvas-container.mapboxgl-touch-zoom-rotate, .exb-carte .mapboxgl-canvas-container.mapboxgl-touch-zoom-rotate .mapboxgl-canvas { touch-action: none; }",
    ".exb-carte .mapboxgl-marker { position: absolute; left: 0; top: 0; will-change: transform; } .exb-carte .mapboxgl-control-container, .exb-carte .mapboxgl-canary { display: none; }",
    ".exb-carte.attribuee .mapboxgl-control-container { display: block; position: absolute; right: 24px; bottom: 170px; font-size: 16px; color: var(--t-mute); } .exb-carte.attribuee a { color: inherit; pointer-events: none; } .exb-carte.attribuee button { display: none; }",
    ".explorer .exb-bille { position: absolute; left: 50%; top: 50%; border-radius: 50%; pointer-events: none; opacity: 0; background: radial-gradient(circle at 34% 26%, rgba(255,240,215,.2), transparent 42%, rgba(0,0,0,.62) 96%); }",
    ".explorer .exb-noms { position: absolute; left: 0; top: 0; width: 1080px; height: 0; z-index: 1; }",
    ".explorer .exb-noms button { position: absolute; left: 0; top: 0; min-width: 0; min-height: 0; transition: opacity .25s; }",
    ".explorer .exb-noms .nom { display: flex; align-items: center; gap: 12px; white-space: nowrap; height: 54px; padding: 0 22px; border-radius: 27px; font-size: 23px; font-weight: 500; color: var(--t-fg); background: linear-gradient(180deg, rgba(70,70,70,.72), rgba(32,32,32,.84)); box-shadow: 0 10px 24px rgba(0,0,0,.5); backdrop-filter: blur(8px); }",
    ":host([data-verre=plein]) .explorer .exb-noms .nom { background: linear-gradient(180deg, #464646, #202020); backdrop-filter: none; }",
    // Le doigt a un peu plus que la pastille ; le point de lumière, au pied, est sur le lieu.
    ".explorer .exb-noms .nom { z-index: 1; } .explorer .exb-noms .nom::before { content: ''; position: absolute; inset: -8px -4px -18px; } .explorer .exb-noms .nom::after { content: ''; position: absolute; left: 50%; bottom: -13px; width: 8px; height: 8px; margin-left: -4px; border-radius: 50%; background: rgb(var(--c)); box-shadow: 0 0 14px rgb(var(--c)); }",
    ".explorer .exb-noms .nom svg { font-size: 26px; color: rgb(var(--c)); } .explorer .exb-noms .nom b { font: 600 22px var(--t-num); color: rgb(var(--c)); } .explorer .exb-noms .nom.choix { outline: 3px solid var(--t-fg); outline-offset: 3px; }",
    ".explorer .exb-noms .rep { width: 46px; height: 46px; padding: 0; border-radius: 50%; display: grid; place-items: center; font-size: 26px; color: #15181c; background: var(--t-fg); box-shadow: 0 6px 16px rgba(0,0,0,.55); } .explorer .exb-noms .rep::before { content: ''; position: absolute; inset: -10px; }",
    ".explorer .exb-dit { position: absolute; left: 48px; right: 48px; top: 164px; z-index: 3; display: flex; justify-content: center; pointer-events: none; } .explorer .exb-dit > div { display: flex; align-items: center; gap: 22px; max-width: 100%; padding: 14px 16px 14px 30px; border-radius: 40px; font-size: 25px; line-height: 1.3; pointer-events: auto; " + MATIERE.panne + " }",
    ".explorer .exb-dit.grand { top: 520px; } .explorer .exb-dit button { flex: none; height: 64px; padding: 0 28px; border-radius: 32px; font-size: 24px; " + MATIERE.pilule + " } .explorer .exb-dit > div > span { padding: 8px 14px 8px 0; }"
  ].join("\n");
  function exbFondGarde() { var v = exLire(EXB_FOND, "maquette"); return EXB_FONDS.some(function (f) { return f[0] === v; }) ? v : "maquette"; }
  // La lumière des fonds de Mapbox : tenue au doigt (igor.mur.lumiere, map/gps-mur.js), sinon le soleil, sinon l'heure.
  function exbLumiere(hass) {
    var v = gpsMurLumiere(), s = hass && hass.states && hass.states["sun.sun"], a = s && s.attributes, h = new Date().getHours();
    if (v !== "auto") return v;
    if (a && typeof a.elevation === "number") return a.elevation < -6 ? "night" : a.elevation < 6 ? (a.rising ? "dawn" : "dusk") : "day";
    return h < 6 || h >= 21 ? "night" : h < 8 ? "dawn" : h < 18 ? "day" : "dusk";
  }
  // `o` : toile, maison() → {lat, lon} | null, hass(), pret() (la carte est là, ou refaite), vue() (elle a bougé),
  // lieux() (les lieux montrés ont changé), toucher(lieu), etat() (la carte vient ou s'en va).
  function exbCarte(cadre, o) {
    var boite = null, bille = el("div", "exb-bille", cadre), couche = el("div", "exb-noms", cadre.parentNode), dit = el("div", "exb-dit", cadre.parentNode);
    var map = null, camera = null, images = null, bloc = null, secours = null, encours = false, pertes = [], reseau = false, fond = exbFondGarde(), vue = null, centree = false;
    var noms = exbNoms(), vus = [], cleVus = "", zVus = 0, partis = false, categorie = EXB_CATEGORIES[0], choix = null, force = null, lum = "", reperes = {}, throttle = 0;
    dit.hidden = true;
    // Un message : au milieu tant qu'il n'y a pas de carte, sous la recherche sinon.
    function dire(texte, bouton) {
      dit.replaceChildren(); dit.hidden = !texte;
      if (!texte) return;
      dit.classList.toggle("grand", !map && !secours);
      var d = el("div", "", dit); d.setAttribute("role", "status");
      el("span", "", d, texte);
      if (bouton) { var b = el("button", "", d, "Réessayer"); b.type = "button"; b.addEventListener("click", function () { pertes = []; refaire(); }); }
    }
    function defaire() {
      if (camera) camera.arreter();
      if (images) images.arreter();
      images = null;
      if (map) { try { vue = { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), deuxD: camera.deuxD() }; } catch (e) { vue = null; } var m = map; map = null; try { m.remove(); } catch (e) { /* le contexte est perdu */ } }
      if (boite) { cadre.parentNode.insertBefore(couche, cadre.nextSibling); boite.remove(); }
      if (secours) { secours.remove(); secours = null; }
      boite = null; camera = null; bloc = null; reseau = false; vus = []; cleVus = ""; dessinerNoms();
    }
    function refaire() { defaire(); creer(); }
    // Sans Mapbox : la carte d'Igor d'avant, avec ses autres fonds (TomTom, la carte de secours).
    function secourir(raison) {
      defaire();
      if (!customElements.get("igor-gps-card")) { dire("La carte n'est pas disponible ici.", true); return; }
      try {
        secours = document.createElement("igor-gps-card");
        // `local_gps: false` : la position du mur est la maison, jamais la géolocalisation du navigateur.
        secours.setConfig({ entity: "zone.home", mur: true, mapbox: false, heading_up: false, pitch: 0, zoom: 15, follow_pause: 0, controls: "dock", hide_attribution: EXB_SANS_ATTRIBUTION, local_gps: false });
        cadre.insertBefore(secours, bille);
        if (o.hass()) secours.hass = o.hass();
      } catch (e) { igorFault(null, e); if (secours) secours.remove(); secours = null; }
      dire(raison + (secours ? " : une carte simple à la place du bloc." : "."), true);
      o.etat();
    }
    function creer() {
      if (map || secours || encours) return;
      encours = true;
      o.toile.demander_(String(window.IGOR_GEO_BASE || o.toile.api + "/geo/") + "mapbox").then(function (x) { return x && x.ok ? x.json() : null; }).catch(function () { return null; }).then(function (cfg) {
        if (!cfg) { encours = false; dire("La carte ne répond pas. La recherche et les trajets restent là.", true); o.etat(); return null; }
        if (!cfg.ok || typeof cfg.token !== "string" || !/^pk\./.test(cfg.token)) { encours = false; secourir("Pas de jeton Mapbox dans les réglages de la carte"); return null; }
        // MapLibre déjà chargé dans la page (la carte de secours) : Mapbox ne peut plus y dessiner, la page repart une fois.
        if (Set._classRegistryKey || Error._classRegistryKey) {
          var der = 0; try { der = Number(sessionStorage.getItem("igor-mbx-reload")) || 0; } catch (e) { der = Date.now(); }
          encours = false;
          if (Date.now() - der > 120000) { try { sessionStorage.setItem("igor-mbx-reload", String(Date.now())); } catch (e) { /* une seule fois quand même */ } dire("La carte revient : la page se recharge…"); setTimeout(function () { window.location.reload(); }, 400); } else secourir("Une autre carte occupe la page");
          return null;
        }
        return gpsMapbox().then(function (mb) { encours = false; if (!map) ouvrir(mb, cfg.token); }, function () { encours = false; dire("Mapbox est injoignable : la carte attend le réseau.", true); o.etat(); });
      }).catch(function (e) { encours = false; igorFault(null, e); dire("La carte n'a pas pu s'ouvrir.", true); });
    }
    function styleDe() { return fond === "maquette" ? exbStyle() : fond === "satellite" ? GPS_MBX_SAT : GPS_MBX_STD; }
    function ouvrir(mb, jeton) {
      var m = o.maison(), v = vue || { center: m ? [m.lon, m.lat] : [2.5, 46.6], zoom: m ? EXB_VUES[0][0] : EXB_VUES[2][0], bearing: EXB_CAP, deuxD: false };
      centree = !!vue || !!m;
      boite = document.createElement("div"); boite.className = "exb-carte" + (EXB_SANS_ATTRIBUTION ? "" : " attribuee");
      cadre.insertBefore(boite, bille);
      try {
        map = new mb.Map(Object.assign({
          container: boite, accessToken: jeton, style: styleDe(), center: v.center, zoom: v.zoom, pitch: v.deuxD || v.zoom < 6.12 ? 0 : EXB_PENTE, bearing: v.bearing,
          minZoom: 1.7, maxZoom: 18, maxPitch: 62, antialias: true, attributionControl: !EXB_SANS_ATTRIBUTION, touchPitch: false, pitchWithRotate: false, fadeDuration: 0, language: "fr"
        }, fond === "maquette" ? {} : { config: { basemap: { lightPreset: exbLumiere(o.hass()) } } }));
      } catch (e) {
        map = null; boite.remove(); boite = null;
        dire("Cet écran refuse de dessiner la carte en 3D (WebGL). La recherche, les départs et les trajets restent là.", true);
        o.etat();
        return;
      }
      var ici = map;
      dire("");
      // Les noms vivent dans le cadre des gestes de la carte : glisser ou pincer à partir d'un nom bouge la carte.
      map.getCanvasContainer().appendChild(couche);
      camera = exbCamera(map); images = exbImages(map);
      if (v.deuxD) camera.mode(true);
      map.on("style.load", function () {
        if (map !== ici) return;
        try { map.setFog(null); } catch (e) { /* sans brume déjà */ }
        bloc = null;
        if (fond === "maquette") { bloc = exbBloc(images); map.addLayer(bloc); } else {
          // Les fonds de Mapbox n'ont pas nos tuiles : une couche invisible les amène, pour les lieux et les noms.
          try { map.addSource(EXB_SOURCE, { type: "vector", url: EXB_TUILES }); map.addLayer({ id: "exb-porteur", type: "circle", source: EXB_SOURCE, "source-layer": "poi_label", slot: "top", paint: { "circle-radius": 0, "circle-opacity": 0 } }); } catch (e) { /* sans lieux sur ce fond */ }
        }
        cleVus = ""; o.pret();
      });
      map.on("move", function () { placer(); etager(); if (!throttle) throttle = setTimeout(function () { throttle = 0; if (map) o.vue(); }, 120); });
      map.on("moveend", function () { if (map === ici && camera && !camera.suit()) foyers(); });
      map.on("idle", function () { if (map !== ici) return; noms.lire(map); foyers(); o.vue(); });
      // Le doigt ou la molette reprend la main : le recul rouvre le bloc peu à peu.
      map.on("dragstart", function () { choix = null; });
      ["wheel", "touchstart", "mousedown"].forEach(function (n) { map.on(n, function () { if (camera) camera.libre(); }); });
      map.on("click", function (e) { if (e.originalEvent && e.originalEvent.target !== map.getCanvas()) return; var l = sousLeDoigt(e.point); if (l) o.toucher(l); });
      map.on("data", function (e) { if (reseau && e.dataType === "source" && e.tile) { reseau = false; dire(""); } });
      map.on("error", function (e) {
        if (map !== ici) return;
        var x = e && e.error, s = x && x.status, m = String((x && x.message) || "");
        if ((s === 401 || s === 403) && /mapbox\.com/.test(String(x.url || "mapbox.com"))) { setTimeout(function () { if (map === ici) secourir("Mapbox refuse le jeton"); }, 0); return; }
        if (!s && /fetch|network|load failed/i.test(m) && !reseau) { reseau = true; dire("Le réseau ne répond pas : la carte montre ce qu'elle a déjà.", true); }
      });
      map.on("webglcontextlost", function () {
        if (map !== ici) return;
        var a = Date.now(); pertes = pertes.filter(function (t) { return a - t < 600000; }).concat([a]);
        var trop = pertes.length > 3;
        setTimeout(function () { if (map !== ici) return; defaire(); if (trop) { dire("L'écran perd la carte trop souvent : elle s'arrête là. Le reste de la page marche.", true); o.etat(); } else { dire("La carte revient…"); creer(); } }, 1200);
      });
      o.etat();
    }
    // Le trajet : à plat, par-dessus les toits (il se lit en entier) ; penché, sous le bloc, qui le coupe à son bord.
    var auDessus = false;
    function etager(force) {
      if (!bloc || !camera) return;
      var haut = camera.plat() > 0.995;
      if (haut === auDessus && !force) return;
      auDessus = haut;
      EX_COUCHES_TRAJET.forEach(function (id) { try { if (map.getLayer(id)) { if (haut) map.moveLayer(id); else map.moveLayer(id, "exb-bloc"); } } catch (e) { /* le style se recharge */ } });
    }
    // ----- ce qu'on montre -----
    // La distance au centre, en pixels d'une carte vue de dessus : le carré du bloc s'y mesure, quel que soit l'angle.
    function dedans(p, k) {
      var c = map.getCenter(), a = exbMerc(c.lng, c.lat), b = exbMerc(p.lon, p.lat), u = 512 * Math.pow(2, map.getZoom()), d = (bloc ? bloc.cote() : EXB_OUVERT) / 2 * (k || 1), q = map.project([p.lon, p.lat]);
      return Math.abs(a[0] - b[0]) * u < d && Math.abs(a[1] - b[1]) * u < d && q.x > 70 && q.x < 1010 && q.y > 230 && q.y < 1130;
    }
    function ecartes(a, b) { var p = map.project([a.lon, a.lat]), q = map.project([b.lon, b.lat]); return Math.abs(p.y - q.y) > 84 || Math.abs(p.x - q.x) > 270; }
    // De près, des lieux répartis : à un quart du bloc l'un de l'autre au moins, comptés au sol.
    function repartis(a, b) { var p = exbMerc(a.lon, a.lat), q = exbMerc(b.lon, b.lat); return Math.hypot(p[0] - q[0], p[1] - q[1]) * 512 * Math.pow(2, map.getZoom()) > (bloc ? bloc.cote() : EXB_OUVERT) / 4 && ecartes(a, b); }
    function centre() { var c = map.getCenter(); return { lat: c.lat, lon: c.lng }; }
    function tousLieux() {
      var l = [];
      [["poi_label", false], ["transit_stop_label", true]].forEach(function (s) {
        try { map.querySourceFeatures(EXB_SOURCE, { sourceLayer: s[0] }).forEach(function (f) { var p = f.geometry && f.geometry.type === "Point" ? exbLieu(f.properties || {}, f.geometry.coordinates, s[1]) : null; if (p) l.push(p); }); } catch (e) { /* ce fond n'a pas ces tuiles */ }
      });
      return l;
    }
    function choisis() {
      var z = map.getZoom();
      if (force) return [];
      // La ville qu'on regarde est déjà nommée sous la carte.
      var ici = z > 11 && z < 13.7 ? noms.ou(z, centre())[1] : "";
      if (z < 13.7) return exbChoisir(noms.deLoin(z).filter(function (p) { return p.name !== ici && dedans(p, 0.88); }), centre(), 7, ecartes).map(function (p) { return Object.assign({}, p, { va: z > 11 ? EXB_VUES[0][0] : EXB_VUES[1][0] }); });
      if (!categorie) return choix ? [choix] : [];
      var l = exbChoisir(tousLieux().filter(function (p) { return categorie[4].indexOf(p.sub) >= 0 && dedans(p, 0.93); }), centre(), 5, repartis);
      if (choix && !l.some(function (p) { return p.name === choix.name; })) l = [choix].concat(l.filter(function (p) { return ecartes(p, choix); })).slice(0, 5);
      return l;
    }
    function foyers() {
      if (!map) return;
      var l = choisis(), haut = map.getZoom() < 13.7, coul = haut ? "255,190,110" : (categorie || EXB_CATEGORIES[0])[3];
      var pts = force || l, cle = coul + JSON.stringify([pts.map(function (p) { return [p.name, p.lat, p.lon]; }), choix && choix.name, !!force]);
      zVus = map.getZoom();
      if (cle === cleVus && !partis) { placer(); return; }
      cleVus = cle; partis = false; vus = l;
      if (bloc) bloc.lieux(pts.map(function (p) { return [p.lon, p.lat]; }), coul.split(",").map(Number));
      dessinerNoms(haut, coul); placer(); o.lieux();
    }
    function dessinerNoms(haut, coul) {
      Array.from(couche.querySelectorAll(".nom")).forEach(function (n) { n.remove(); });
      vus.forEach(function (p) {
        var b = el("button", "nom" + (choix && choix.name === p.name ? " choix" : ""), couche); b.type = "button"; b.style.setProperty("--c", coul);
        if (!haut && categorie && categorie[2] && categorie[4].indexOf(p.sub) >= 0) { if (categorie[2] === "P") el("b", "", b, "P"); else toileTrait(categorie[2], b); }
        el("span", "", b, p.name.length > 26 ? p.name.slice(0, 25).trim() + "…" : p.name);
        b.addEventListener("click", function () {
          camera.libre();
          if (p.va) { choix = null; camera.voler({ center: [p.lon, p.lat], zoom: p.va, bearing: camera.deuxD() ? 0 : EXB_CAP, duration: 2600 }); } else { choix = p; camera.voler({ center: [p.lon, p.lat], zoom: Math.max(15.6, map.getZoom()), bearing: map.getBearing(), duration: 1400 }); }
          cleVus = ""; foyers();
        });
        p.d = b;
      });
    }
    function poser(d, p, dy) {
      var q = map.project([p.lon, p.lat]), w = d.offsetWidth / 2;
      d.style.transform = "translate(" + Math.max(24 + w, Math.min(1056 - w, q.x)) + "px," + (q.y - dy) + "px) translate(-50%,-100%)";
    }
    function placer() {
      if (!map) return;
      var z = map.getZoom(), loin = Math.abs(z - zVus) > 0.9;
      // Les noms et les lumières d'une échelle s'en vont dès qu'on en change.
      if (loin && !partis && bloc) bloc.lieux([], [0, 0, 0]);
      partis = partis || loin;
      vus.forEach(function (p) {
        if (!p.d) return;
        var oui = !partis && dedans(p);
        poser(p.d, p, 44); p.d.style.opacity = oui ? 1 : 0; p.d.style.pointerEvents = oui ? "auto" : "none";
      });
      Object.keys(reperes).forEach(function (k) {
        var r = reperes[k], oui = z >= 13.4 && dedans(r.p, 0.98);
        r.d.style.display = oui ? "" : "none";
        if (oui) { var q = map.project([r.p.lon, r.p.lat]); r.d.style.transform = "translate(" + (q.x + (r.dx || 0)) + "px," + q.y + "px) translate(-50%,-50%)"; }
      });
      // L'ombre de la Terre : un disque posé sur le globe, à sa taille apparente (sous le zoom 5, Mapbox donne au globe l'échelle de la latitude 45).
      var H = 1290, G = 512 * Math.pow(2, z) / (2 * Math.PI) * Math.SQRT2, D = 1.5 * H, R = G * D / Math.sqrt((D + G) * (D + G) - G * G), b = bille.style;
      b.opacity = Math.max(0, Math.min(1, (4.2 - z) / 1.6)); b.width = b.height = 2 * R + "px"; b.margin = -R + "px";
    }
    // Le lieu de la carte le plus près du doigt (à 40 px au plus), dans les tuiles : sa fiche du mur.
    function sousLeDoigt(pt) {
      if (map.getZoom() < 13.7) return null;
      var m = null, d = 40;
      tousLieux().forEach(function (p) { var q = map.project([p.lon, p.lat]), x = Math.hypot(q.x - pt.x, q.y - pt.y); if (x < d && dedans(p)) { d = x; m = p; } });
      return m;
    }
    window.addEventListener("online", function () { if (reseau || (!map && !secours && !dit.hidden)) refaire(); });
    var api = {
      creer: creer,
      get map() { return map || (secours && secours.map) || null; },
      get secours() { return secours; },
      setFollow: function (v) { if (secours) secours.setFollow(v); },
      set grabbed(v) { if (secours) secours.grabbed = v; },
      gl: function () { return map ? window.mapboxgl : secours && typeof secours.gl === "function" ? secours.gl() : null; },
      camera: function () { return camera; },
      etager: function () { etager(true); },
      bloc: function () { return bloc; },
      images: function () { return images; },
      // Le mur dessine-t-il (ou est-il en train d'ouvrir) une carte ?
      prete: function () { return !!map; },
      vus: function () { return vus; },
      choix: function () { return choix; },
      choisir: function (p) { choix = p || null; if (map) { cleVus = ""; foyers(); } },
      categorie: function (c) { categorie = c; choix = null; cleVus = ""; foyers(); },
      // Les résultats d'une recherche prennent la lumière ; null rend celle de la catégorie.
      eclairer: function (l) { force = l && l.length ? l : null; cleVus = ""; foyers(); },
      ou: function () { return map ? noms.ou(map.getZoom(), centre()) : null; },
      centre: function () { return map ? centre() : null; },
      // Vers un lieu : au milieu du bloc ; à plat, au milieu de la carte que les panneaux laissent visible.
      aller: function (p, zoom, g) {
        if (!map) return;
        camera.libre();
        camera.voler({ center: [p.lon, p.lat], zoom: zoom || Math.max(15.6, map.getZoom()), bearing: camera.deuxD() ? 0 : map.getZoom() < 6.12 ? EXB_CAP : map.getBearing(), duration: 1400, offset: camera.deuxD() && g ? [0, (g.top - g.bottom) / 2] : [0, 0] });
      },
      // Cadrer des points : dans le carré du bloc, ou à plat dans la carte visible. Le bloc ne descend pas sous le pays.
      cadrer: function (points, g) {
        if (!map || !points.length) return;
        var w = points.map(function (q) { return exbMerc(q[0], q[1]); }), X = w.map(function (q) { return q[0]; }), Y = w.map(function (q) { return q[1]; });
        var a = Math.min.apply(null, X), b = Math.max.apply(null, X), c = Math.min.apply(null, Y), d = Math.max.apply(null, Y), plat = camera.deuxD();
        var large = plat ? Math.max(200, 1080 - 2 * 130) : EXB_COTE * 0.8, haut = plat ? Math.max(200, 1290 - g.top - g.bottom) : large;
        var zoom = Math.min(16.2, Math.log2(large / (512 * Math.max(1e-9, b - a))), Math.log2(haut / (512 * Math.max(1e-9, d - c)))), y = (c + d) / 2;
        camera.libre();
        camera.voler({ center: [(a + b) / 2 * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI], zoom: Math.max(plat ? 2 : 6.3, zoom), bearing: plat ? 0 : map.getBearing(), duration: 1600, offset: plat ? [0, (g.top - g.bottom) / 2] : [0, 0] });
      },
      // Un repère posé sur le bloc (la maison, la voiture) ; `p` null : retiré.
      repere: function (cle, p, dessin, nom, toucher, dx) {
        if (!p) { if (reperes[cle]) { reperes[cle].d.remove(); delete reperes[cle]; } return; }
        if (!reperes[cle]) {
          var d = el("button", "rep " + cle, couche); d.type = "button"; dessin(d); d.setAttribute("aria-label", nom);
          d.addEventListener("click", function () { reperes[cle].toucher(); });
          reperes[cle] = { d: d };
        }
        Object.assign(reperes[cle], { p: p, dx: dx || 0, toucher: toucher });
        reperes[cle].d.style.display = "none"; placer();
      },
      fond: function () { return fond; },
      mettreFond: function (f) {
        if (f === fond) return;
        fond = f; lum = ""; exEcrire(EXB_FOND, f);
        if (map) { try { map.setStyle(styleDe(), Object.assign({ diff: false }, f === "maquette" ? {} : { config: { basemap: { lightPreset: exbLumiere(o.hass()) } } })); } catch (e) { refaire(); } }
      },
      lumiere: function () { var l = fond === "maquette" ? "" : exbLumiere(o.hass()); if (map && l && l !== lum) { lum = l; try { map.setConfigProperty("basemap", "lightPreset", l); } catch (e) { lum = ""; } } },
      nord: function () { if (map) map.easeTo({ bearing: 0, duration: 700 }); },
      hass: function (h) {
        if (secours) secours.hass = h;
        var m = o.maison();
        // La maison connue après la carte : la vue y va, si personne n'a encore regardé ailleurs.
        if (map && m && !centree && !vue) { centree = true; map.jumpTo({ center: [m.lon, m.lat], zoom: EXB_VUES[0][0], bearing: EXB_CAP }); }
      },
      refaire: refaire
    };
    // Pour les essais (cards/test/toile-explorer-bloc.mjs) : rien d'autre ne le lit.
    cadre.exb = api;
    return api;
  }
