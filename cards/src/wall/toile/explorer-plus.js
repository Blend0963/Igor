  // ----- l'Explorer du mur : le trajet en quatre modes, l'avis d'Igor, les prix des carburants -----
  // Le trajet depuis la maison : UNE demande au site (POST …/toile/trajet {lat, lon, nom}), qui calcule voiture
  // (trafic), transports, à pied et vélo en parallèle et compte une seule demande dans le plafond du jour ; un mode
  // en échec n'est pas rendu. Aucun guidage. L'avis d'Igor sur un lieu : POST …/toile/lieu (les faits du lieu, la
  // phrase rendue telle quelle par textContent, rien s'il n'a rien à dire). Les prix : igor-geo call/car_fuel (le
  // flux du ministère, sans clé), la station la plus proche à 150 m. Les textes d'alerte : entités HTML décodées.
  // Le mur se souvient aussi de la maison (zone.home, au millième) pour l'accueil, et de qui ouvre une fiche
  // d'arrêt demandée depuis l'accueil.
  var EX_MODES = [
    // nom du site, libellé, mode de l'ordre « destination », couleur du tracé
    ["voiture", "Voiture", "car", "#62b6ea"],
    ["transports", "Transports", "transit", "#e2a94a"],
    ["pied", "À pied", "pedestrian", "#ece7de"],
    ["velo", "Vélo", "bicycle", "#7bc47f"]
  ];
  var EX_CARBURANTS = [["gazole", "Gazole"], ["e10", "SP95-E10"], ["sp95", "SP95"], ["sp98", "SP98"], ["e85", "Superéthanol"], ["gplc", "GPLc"]];
  var EXPLORER_PLUS_CSS = [
    ".explorer .modes { display: flex; flex-wrap: wrap; gap: 12px; }",
    ".explorer .modes button { flex: 1 1 200px; min-height: 96px; padding: 10px 18px; border-radius: 22px; background: var(--t-card2); color: var(--t-fg); text-align: left; display: flex; flex-direction: column; justify-content: center; gap: 2px; font-size: 22px; }",
    ".explorer .modes button b { font-family: var(--t-num); font-weight: 500; font-size: 36px; } .explorer .modes button small { color: var(--t-amber); font-size: 19px; }",
    ".explorer .modes button.on { outline: 4px solid var(--t-blue); background: #24313a; }",
    ".explorer .avis { display: flex; gap: 14px; align-items: flex-start; font-size: 25px; line-height: 1.3; background: var(--t-card2); border-radius: 18px; padding: 14px 18px; }",
    ".explorer .prix { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; } .explorer .prix div { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; background: var(--t-card2); border-radius: 14px; padding: 12px 16px; font-size: 22px; color: var(--t-dim); }",
    ".explorer .prix div b { font-family: var(--t-num); font-weight: 500; font-size: 32px; color: var(--t-fg); } .explorer .prix div b small { font-size: 18px; color: var(--t-dim); margin-left: 4px; } .explorer .prix div .rupture { color: var(--t-red); } .explorer .prix .np { color: var(--t-mute); }",
    ".explorer .feuille button.alerte { display: block; width: 100%; text-align: left; min-height: 64px; font: inherit; font-size: 23px; line-height: 1.3; color: var(--t-fg); }",
    ".explorer .feuille button.alerte small { display: block; color: var(--t-amber); font-size: 19px; margin-top: 4px; }",
    ".explorer .departs .d { cursor: pointer; } .explorer .departs .d.on { background: #24313a; outline: 3px solid var(--t-blue); border-radius: 12px; }",
    ".explorer .focus { display: flex; flex-direction: column; gap: 10px; background: var(--t-card2); border-radius: 18px; padding: 14px 18px; }",
    ".explorer .focus .l { display: flex; gap: 14px; align-items: center; font-size: 27px; } .explorer .focus .h { display: flex; flex-wrap: wrap; gap: 10px; }",
    ".explorer .focus .h span { font-family: var(--t-num); font-size: 30px; background: #1b1a18; border-radius: 14px; padding: 6px 14px; } .explorer .focus .h span small { font-size: 18px; color: var(--t-dim); margin-left: 4px; }",
    ".explorer .focus button { align-self: flex-start; height: 72px; padding: 0 24px; border-radius: 36px; background: #1b1a18; color: var(--t-fg); font-size: 23px; }"
  ].join("\n");

  // « 41 min », « 2 h 10 », « 3 h » : une durée en minutes, comme l'application.
  function exDuree(min) {
    min = Math.max(1, Math.round(Number(min) || 0));
    if (min < 60) return min + " min";
    var h = Math.floor(min / 60), m = min % 60;
    return h + " h" + (m ? " " + pad(m) : "");
  }
  // Un texte d'igor-geo ou d'un exploitant (alertes de PRIM) : balises retirées, entités HTML décodées, sans
  // jamais passer par innerHTML (le résultat ne va que dans textContent).
  var EX_ENTITES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", eacute: "é", egrave: "è", ecirc: "ê", agrave: "à", acirc: "â", ccedil: "ç", ocirc: "ô", ucirc: "û", ugrave: "ù", icirc: "î", iuml: "ï", euml: "ë", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", laquo: "«", raquo: "»", hellip: "…", ndash: "–", mdash: "—", deg: "°", euro: "€", Eacute: "É", Egrave: "È", Agrave: "À", Ccedil: "Ç" };
  function exDecoder(t, n) {
    var s = String(t == null ? "" : t).slice(0, 20000).replace(/<[^>]*>/g, " ");
    s = s.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,8});/gi, function (tout, e) {
      if (e.charAt(0) === "#") {
        var c = e.charAt(1).toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return isFinite(c) && c >= 32 && c <= 0x10ffff && !(c >= 0xd800 && c <= 0xdfff) ? String.fromCodePoint(c) : " ";
      }
      return Object.prototype.hasOwnProperty.call(EX_ENTITES, e) ? EX_ENTITES[e] : tout;
    });
    return s.replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, " ").replace(/\s+/g, " ").trim().slice(0, n || 2000);
  }
  // La maison du mur (zone.home, au millième), retenue par l'Explorer à chaque état de la maison : l'accueil s'en
  // sert pour retrouver l'arrêt le plus proche quand le site ne donne pas ses passages.
  var EX_MAISON_MUR = null, EX_ARRET_DEMANDE = null;
  function exRetenirMaison(hass) { var m = exMaison(hass); if (m) EX_MAISON_MUR = m; }
  function exMaisonMur() { return EX_MAISON_MUR; }
  // L'accueil demande la fiche d'un arrêt (une ligne touchée) : l'Explorer l'ouvre dès qu'il est là.
  function exDemanderArret(d) { if (typeof EX_ARRET_DEMANDE === "function") EX_ARRET_DEMANDE(d); }
  // Les passages de l'arrêt le plus proche de la maison, par le chemin de la fiche d'arrêt d'Explorer (la porte
  // d'igor-geo du mur) : le repli de l'accueil quand le site ne les donne pas. → {arret, r} ou null.
  function exPassagesProches(geo, essais) {
    var m = exMaisonMur();
    // L'état de la maison arrive peu après l'ouverture du mur : on l'attend quelques secondes.
    if (!m) return (essais || 0) >= 5 ? Promise.resolve(null) : new Promise(function (ok) { setTimeout(function () { ok(exPassagesProches(geo, (essais || 0) + 1)); }, 1000); });
    return geo.autour(m, 1500, ARRETS_MUR, 12).then(function (l) {
      var a = l[0];
      if (!a) return null;
      return geo.passages(a).then(function (r) { return r && r.ok !== false && r.enabled !== false ? { arret: a, r: r } : null; });
    }).catch(function () { return null; });
  }

  // ---- le trajet en quatre modes (le site, une seule demande) ----
  function exCouleur(c, defaut) { return /^#[0-9a-f]{6}$/i.test(c || "") ? c : defaut; }
  function exPoints(l) { return (Array.isArray(l) ? l : []).filter(function (p) { return Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90; }).slice(0, 4000); }
  // La réponse du site relue mode par mode : un mode inconnu, ou sans durée, n'existe pas.
  function exLireModes(j) {
    if (!j || j.ok !== true || !Array.isArray(j.modes)) return [];
    var noms = EX_MODES.map(function (m) { return m[0]; }), vus = {};
    return j.modes.filter(function (m) {
      if (!m || noms.indexOf(m.mode) < 0 || vus[m.mode] || !(typeof m.minutes === "number" && isFinite(m.minutes) && m.minutes >= 0)) return false;
      if (m.mode === "transports" && !(Array.isArray(m.options) && m.options.length)) return false;
      vus[m.mode] = 1;
      return true;
    }).sort(function (a, b) { return noms.indexOf(a.mode) - noms.indexOf(b.mode); });
  }
  function exTrajets(toile) {
    var cache = {};
    return function (p) {
      var k = p.lat.toFixed(4) + "," + p.lon.toFixed(4), c = cache[k];
      if (c && Date.now() - c.a < 300000) return c.p;
      var pr = toile.poster(toile.api + "/toile/trajet", { lat: p.lat, lon: p.lon, nom: String(p.name || "Lieu").slice(0, 120) })
        .then(function (x) { return x.ok ? x.json().then(function (j) { return { status: 200, modes: exLireModes(j) }; }) : { status: x.status, modes: [] }; })
        .catch(function () { return { status: 0, modes: [] }; })
        .then(function (r) { if (!r.modes.length) delete cache[k]; return r; });
      cache[k] = { a: Date.now(), p: pr };
      return pr;
    };
  }
  // La rangée des modes : un bouton par mode calculé, qui passe à la ligne ; le choisi est marqué.
  function exRangeeModes(parent, modes, choisi, choisir) {
    parent.replaceChildren();
    modes.forEach(function (m) {
      var def = EX_MODES.filter(function (x) { return x[0] === m.mode; })[0];
      var b = el("button", m.mode === choisi ? "on" : "", parent); b.type = "button";
      b.dataset.mode = m.mode;
      el("span", "", b, def[1]);
      el("b", "", b, exDuree(m.minutes));
      if (m.mode === "voiture" && typeof m.retard_min === "number" && m.retard_min > 0) el("small", "", b, "dont " + exDuree(m.retard_min) + " de trafic");
      else if (typeof m.distance_m === "number" && m.distance_m > 0) el("small", "", b, exMetres(m.distance_m));
      b.setAttribute("aria-pressed", m.mode === choisi ? "true" : "false");
      b.setAttribute("aria-label", def[1] + " : " + exDuree(m.minutes));
      b.addEventListener("click", function () { choisir(m.mode); });
    });
  }
  // Le tracé d'un mode pour la carte du mur (explorer-carte.js) : les étapes des transports, sinon une ligne.
  function exTraceMode(m, option) {
    var def = EX_MODES.filter(function (x) { return x[0] === m.mode; })[0];
    if (m.mode === "transports") return option || { legs: [] };
    var co = exPoints(m.tracé);
    return { legs: [{ mode: m.mode === "pied" ? "pedestrian" : m.mode, color: def[3], coords: co }] };
  }
  function exModeDestination(nom) { var d = EX_MODES.filter(function (x) { return x[0] === nom; })[0]; return d ? d[2] : "transit"; }

  // ---- l'avis d'Igor sur un lieu (le site : /toile/lieu, les faits seulement) ----
  function exAvis(toile, p, tags) {
    var id = /^[A-Za-z0-9:_.,-]{1,80}$/.test(String(p.id || "")) ? String(p.id) : p.lat.toFixed(5) + "," + p.lon.toFixed(5);
    var faits = { v: 1, id: id, nom: String(p.name || "Lieu").slice(0, 120), lat: p.lat, lon: p.lon, mode: "pedestrian" };
    var sc = String(p.sub || p.kind || "");
    if (/^[a-z0-9_]{1,40}$/.test(sc)) faits.sous_classe = sc;
    var m = exMaisonMur();
    if (m) faits.distance_m = exDistance(m, p);
    var t = {};
    if (tags && tags.oh) t.opening_hours = String(tags.oh).slice(0, 300);
    if (Object.keys(t).length) faits.tags = t;
    return toile.poster(toile.api + "/toile/lieu", faits)
      .then(function (x) { return x.ok ? x.json() : null; })
      .then(function (j) { return j && j.ok === true && typeof j.text === "string" ? exDecoder(j.text, 600) : ""; })
      .catch(function () { return ""; });
  }

  // ---- les prix des carburants d'une station ----
  function exEstStation(p) { return !!p && (/(^|[^a-z])(fuel|gas_station|gas-station|carburant)/i.test([p.sub, p.kind, p.cls].filter(Boolean).join(" ")) || /station[- ]service/i.test(String(p.libelle || ""))); }
  // Les prix gardés : seulement des nombres plausibles, et les ruptures dites par le flux.
  function exLirePrix(s) {
    var prix = {}, rupture = {};
    EX_CARBURANTS.forEach(function (f) {
      var v = s && s.prices && s.prices[f[0]];
      if (typeof v === "number" && isFinite(v) && v > 0.3 && v < 5) prix[f[0]] = v;
      var r = s && s.rupture && s.rupture[f[0]];
      if (r) rupture[f[0]] = r === "definitive" ? "definitive" : "temporaire";
    });
    return { prix: prix, rupture: rupture };
  }
  function exPrixStation(geo, p) {
    if (p.carburant) return Promise.resolve(exLirePrix({ prices: p.carburant.prices, rupture: p.carburant.rupture }));
    return geo.appeler("car_fuel", { latitude: Number(p.lat.toFixed(5)), longitude: Number(p.lon.toFixed(5)), radius_km: 1 }).then(function (r) {
      if (!r || !r.ok || !Array.isArray(r.stations)) return null;
      var best = null, bd = 150;
      r.stations.forEach(function (s) { if (s && isFinite(s.lat) && isFinite(s.lon)) { var d = exDistance(p, { lat: Number(s.lat), lon: Number(s.lon) }); if (d < bd) { bd = d; best = s; } } });
      return best ? exLirePrix(best) : { prix: {}, rupture: {} };
    });
  }
  function exDessinerPrix(parent, x) {
    parent.replaceChildren();
    var rien = !x || (!Object.keys(x.prix).length && !Object.keys(x.rupture).length);
    if (rien) { el("div", "np", parent, "Prix non communiqués par la station."); return; }
    EX_CARBURANTS.forEach(function (f) {
      var d = el("div", "", parent), pr = x.prix[f[0]], ru = x.rupture[f[0]];
      el("span", "", d, f[1]);
      if (pr != null) { var b = el("b", "", d, pr.toFixed(3).replace(".", ",")); el("small", "", b, "€/L"); }
      else if (ru) el("span", "rupture", d, ru === "definitive" ? "rupture définitive" : "rupture");
      else el("span", "np", d, "Non communiqué");
    });
  }
