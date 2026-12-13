  // ----- l'Explorer du mur : ce qu'il demande à igor-geo (croquis 127) -----
  // Les mêmes adresses que la carte du site (cards/src/map/), par la porte du mur (…/api/geo/, le relais du site,
  // niveau `carte` du rôle) : aucun jeton dans la page. La position de la maison part arrondie au millième
  // (une centaine de mètres) ; jamais celle d'un GPS (le mur n'en a pas).
  //   recherche      POST call/car_search {query, limit, latitude, longitude}   (le moteur de la carte du site)
  //   autour         GET  places/near?p=&r=&n=&s=   ; bibliothèque locale vide : places/box?bbox=s,o,n,e&s=&n=
  //   fiche          GET  places/info?id=   ou places/near à 120 m, même nom   (les horaires d'OpenStreetMap)
  //   passages       GET  transit?lat=&lon=&name=                              (PRIM, SNCF : départs, perturbations)
  //   itinéraire     POST call/route {from, to, mode: "transit", alternatives}  (HERE ; gardé 5 min par lieu)
  var EX_ARRET = /station|halt|subway|tram_stop|bus_stop|bus_station|platform|stop_position|railway|ferry/;
  var ARRETS_MUR = ["station", "halt", "subway_entrance", "tram_stop", "bus_stop", "platform", "ferry_terminal"];
  var EX_PAS_MARCHE = 4.5, EX_PAS_VELO = 15, EX_DETOUR = 1.3; // km/h, et le détour des rues sur la ligne droite
  function exArrondi(x) { return Math.round(x * 1000) / 1000; }
  function exMaison(hass) {
    var z = hass && hass.states && hass.states["zone.home"], a = z && z.attributes;
    return a && typeof a.latitude === "number" && typeof a.longitude === "number" && isFinite(a.latitude) && isFinite(a.longitude)
      ? { lat: exArrondi(a.latitude), lon: exArrondi(a.longitude) } : null;
  }
  function exMetres(m) {
    if (typeof m !== "number" || !isFinite(m)) return "";
    return m < 1000 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(1).replace(".", ",") + " km";
  }
  function exDistance(a, b) {
    var r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
    return Math.round(Math.sqrt(x * x + y * y) * 6371000);
  }
  // À pied et à vélo, sans service payant : la ligne droite, un détour des rues, une allure moyenne (« ≈ »).
  function exMinutes(m, kmh) { return Math.max(1, Math.round((m * EX_DETOUR) / 1000 / kmh * 60)); }
  // La direction de la maison vers un lieu (« nord-ouest »).
  function exCap(a, b) {
    var r = Math.PI / 180, y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r);
    var x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r);
    var c = (Math.atan2(y, x) / r + 360) % 360;
    return ["nord", "nord-est", "est", "sud-est", "sud", "sud-ouest", "ouest", "nord-ouest"][Math.round(c / 45) % 8];
  }
  function exEstArret(p) { return !!p && EX_ARRET.test([p.sub, p.kind, p.cls].filter(Boolean).join(" ").toLowerCase()); }
  // Les stations d'un trajet en transports pour la carte : départ, stations intermédiaires et arrivée de chaque
  // tronçon qui n'est pas une marche, tels que le service les donne (jamais inventées), sans doublon.
  function exStations(route) {
    var out = [], vu = {};
    function ajouter(s, quoi) {
      if (!s || typeof s !== "object" || !isFinite(s.lon) || !isFinite(s.lat) || out.length >= 150) return;
      var nom = typeof s.name === "string" ? s.name.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 60) : "";
      var k = nom + "|" + (+s.lon).toFixed(4) + "|" + (+s.lat).toFixed(4);
      if (vu[k]) return;
      vu[k] = 1;
      out.push({ nom: nom, lon: +s.lon, lat: +s.lat, bout: quoi });
    }
    (route && Array.isArray(route.legs) ? route.legs : []).forEach(function (l) {
      if (!l || l.mode === "pedestrian") return;
      ajouter(l.departure, 1);
      (Array.isArray(l.intermediate) ? l.intermediate : []).slice(0, 80).forEach(function (s) { ajouter(s, 0); });
      ajouter(l.arrival, 1);
    });
    return out;
  }
  function exTexte(x, n) { return typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n) : ""; }
  // Un texte dans la partie ?… d'une adresse : le Nginx du mur n'y laisse passer que [A-Za-z0-9_.~%=&+,:-] ;
  // encodeURIComponent garde ! ' ( ) * tels quels, on les encode aussi.
  function exQuery(x) { return encodeURIComponent(String(x)).replace(/[!'()*]/g, function (c) { return "%" + c.charCodeAt(0).toString(16).toUpperCase(); }); }
  // La boîte « sud,ouest,nord,est » d'un cercle autour d'un point (places/box).
  function exBoite(m, rayon) {
    var dLat = rayon / 111320, dLon = dLat / Math.max(0.1, Math.cos(m.lat * Math.PI / 180));
    return [m.lat - dLat, m.lon - dLon, m.lat + dLat, m.lon + dLon].map(function (x) { return x.toFixed(5); }).join(",");
  }
  function exNom(x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
  function exGeo(toile) {
    var cache = {};
    function base() { return String(window.IGOR_GEO_BASE || toile.api + "/geo/"); }
    function lire(x) { return x && x.ok ? x.json().catch(function () { return null; }) : null; }
    var g = {
      get: function (chemin) { return toile.demander_(base() + chemin).then(lire).catch(function () { return null; }); },
      appeler: function (service, data) { return toile.poster(base() + "call/" + service, data).then(lire).catch(function () { return null; }); },
      // La recherche de la carte du site ; igor-geo muet : les lieux de la bibliothèque autour de la maison, par le nom.
      chercher: function (q, m) {
        return g.appeler("car_search", Object.assign({ query: String(q).slice(0, 200), limit: 8 }, m ? { latitude: m.lat, longitude: m.lon } : {})).then(function (r) {
          var l = r && r.ok && Array.isArray(r.results) ? r.results : null;
          if (l) return l.map(function (p) { return { name: exTexte(p.name || p.brand, 60) || "Lieu", address: exTexte(p.address, 80), lat: Number(p.lat), lon: Number(p.lon), kind: exTexte(p.kind || p.category || p.type, 30), id: exTexte(p.id || p.offId, 24) }; });
          if (!m) return [];
          return g.autour(m, 3000, null, 200).then(function (lieux) { var f = exNom(q); return lieux.filter(function (p) { return exNom(p.name).indexOf(f) >= 0; }); });
        }).then(function (l) {
          return l.filter(function (p) { return isFinite(p.lat) && isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180; }).map(function (p) { if (m) p.d = exDistance(m, p); return p; });
        });
      },
      // Les lieux autour d'un point. La bibliothèque locale d'igor-geo n'est plus fabriquée partout : quand elle
      // se dit vide (`library: "empty"`), une liste vide ne veut pas dire « rien ici » ; on demande alors les
      // mêmes sortes dans la boîte du cercle (places/box, qui exige des sortes), gardées au rayon demandé.
      autour: function (m, rayon, sortes, n) {
        function ranger(j, max) {
          return (j && Array.isArray(j.places) ? j.places : []).filter(function (p) { return p && typeof p.lat === "number" && typeof p.lon === "number" && p.name; })
            .map(function (p) { return { name: exTexte(p.name, 60), lat: p.lat, lon: p.lon, sub: exTexte(p.subclass, 30), cls: exTexte(p.class, 30), id: exTexte(p.id, 24), oh: exTexte(p.opening_hours, 300), d: exDistance(m, p) }; })
            .filter(function (p) { return max == null || p.d <= max; })
            .sort(function (a, b) { return a.d - b.d; });
        }
        var s = sortes && sortes.length ? sortes.map(exQuery).join(",") : "";
        return g.get("places/near?p=" + m.lat + "," + m.lon + "&r=" + rayon + "&n=" + (n || 30) + (s ? "&s=" + s : "")).then(function (j) {
          var l = ranger(j);
          if (l.length || !j || j.library !== "empty" || !s) return l;
          return g.get("places/box?bbox=" + exBoite(m, rayon) + "&s=" + s + "&n=" + (n || 30)).then(function (b) { return ranger(b, rayon).slice(0, n || 30); });
        });
      },
      // Les horaires (et l'adresse, le site) d'OpenStreetMap, comme la fiche du site (placeDetail).
      fiche: function (p) {
        if (p.oh) return Promise.resolve({ oh: p.oh });
        var parId = /^[nwr]\d+$/.test(p.id || "") ? g.get("places/info?id=" + exQuery(p.id)).then(function (r) { return r && r.ok && r.place ? r.place : null; }) : Promise.resolve(null);
        return parId.then(function (t) {
          if (t) return t;
          return g.get("places/near?p=" + p.lat.toFixed(5) + "," + p.lon.toFixed(5) + "&r=120&n=40").then(function (r) {
            var n = exNom(p.name);
            return ((r && r.places) || []).filter(function (q) { var x = exNom(q.name); return x && n && (x === n || x.indexOf(n) >= 0 || n.indexOf(x) >= 0); })[0] || null;
          });
        }).then(function (t) {
          if (!t) return {};
          return { oh: exTexte(t.opening_hours, 300), site: exTexte(t.website || t["contact:website"], 200), wikipedia: exTexte(t.wikipedia, 120), wikidata: /^Q[1-9][0-9]{0,11}$/.test(String(t.wikidata || "")) ? String(t.wikidata) : "", rue: [exTexte(t["addr:housenumber"], 10), exTexte(t["addr:street"], 60)].filter(Boolean).join(" "), sub: exTexte(t.subclass, 30) };
        });
      },
      // L'article de Wikipédia du lieu (igor-geo, place/wiki : l'étiquette d'OSM, Wikidata, puis le nom) ; null : rien.
      wiki: function (p, t) {
        var q = [["wikipedia", t && t.wikipedia], ["wikidata", t && t.wikidata], ["name", p.name]].filter(function (x) { return x[1]; }).map(function (x) { return x[0] + "=" + exQuery(String(x[1]).slice(0, 120)); }).join("&");
        if (!q) return Promise.resolve(null);
        return g.get("place/wiki?" + q).then(function (r) { return r && r.ok === true && typeof r.extract === "string" && /^https:\/\/[a-z-]+\.wikipedia\.org\/wiki\//.test(String(r.url || "")) ? { titre: exTexte(r.title, 120), extrait: r.extract.slice(0, 1200), url: r.url, repli: !!r.repli } : null; }, function () { return null; });
      },
      passages: function (p) {
        return g.get("transit?lat=" + p.lat.toFixed(5) + "&lon=" + p.lon.toFixed(5) + "&name=" + exQuery(String(p.name || "").slice(0, 80)));
      },
      // Les trajets en transports depuis la maison (HERE : une requête, ses options) ; gardés 5 minutes par lieu.
      transports: function (m, p) {
        var k = p.lat.toFixed(4) + "," + p.lon.toFixed(4), c = cache[k];
        if (c && Date.now() - c.a < 300000) return c.p;
        var pr = g.appeler("route", { from: [m.lat, m.lon], to: [p.lat, p.lon], mode: "transit", alternatives: 2 }).then(function (r) {
          if (!r || !r.ok || !Array.isArray(r.routes) || !r.routes.length) { delete cache[k]; return { ok: false, error: exTexte(r && r.error, 120) || "Les transports ne répondent pas." }; }
          return { ok: true, routes: r.routes.slice(0, 5) };
        });
        cache[k] = { a: Date.now(), p: pr };
        return pr;
      }
    };
    return g;
  }
  // Les départs regroupés par ligne et par direction : le prochain et le suivant, en minutes.
  function exGrouper(departs) {
    var groupes = [], parCle = {};
    (Array.isArray(departs) ? departs : []).forEach(function (d) {
      if (!d || typeof d.min !== "number") return;
      var cle = (d.mode || "") + "|" + (d.line || "") + "|" + (d.direction || "");
      var g = parCle[cle];
      if (!g) {
        g = parCle[cle] = { mode: exTexte(d.mode, 20), ligne: exTexte(d.line, 12), direction: exTexte(d.direction, 60), couleur: /^#[0-9a-f]{6}$/i.test(d.color || "") ? d.color : "", texte: /^#[0-9a-f]{6}$/i.test(d.text_color || "") ? d.text_color : "", mins: [], retard: 0, temps_reel: false };
        groupes.push(g);
      }
      if (g.mins.length < 2) g.mins.push(Math.max(0, Math.round(d.min)));
      if (d.delay > 0) g.retard = Math.max(g.retard, d.delay);
      if (d.realtime) g.temps_reel = true;
    });
    // Par mode (métro, RER, tram, bus…), puis par ligne, puis par le prochain départ.
    var ordre = ["Métro", "RER", "Transilien", "Tram", "Bus"];
    function rang(m) { var i = ordre.indexOf(m); return i < 0 ? ordre.length : i; }
    return groupes.sort(function (a, b) { return rang(a.mode) - rang(b.mode) || a.ligne.localeCompare(b.ligne, "fr", { numeric: true }) || a.mins[0] - b.mins[0]; });
  }
  // « M 1 », « RER A », « T3a », « 69 » : le nom court d'une ligne, comme la fiche du site.
  function exPastille(parent, mode, ligne, couleur, texte) {
    var pre = mode === "Métro" ? "M " : mode === "RER" ? "RER " : mode === "Tram" && !/^T/i.test(ligne) ? "T" : "";
    var p = el("i", "pastille", parent, (pre + (ligne || mode || "?")).slice(0, 10));
    // Les couleurs officielles de la ligne, venues du service (PRIM, SNCF…) : seulement un « #rrggbb », comme la frise
    // de l'itinéraire (explorer-fiches.js). Sans couleur (ou le gris par défaut du service), celle du mode. Le texte
    // garde la couleur donnée si elle se lit (contraste ≥ 3, gros caractères gras), sinon blanc ou noir.
    var fond = /^#[0-9a-f]{6}$/i.test(couleur || "") && couleur.toLowerCase() !== "#6e8494" ? couleur : exCouleurMode(mode);
    p.style.background = fond;
    p.style.color = exTexteLisible(fond, texte);
    return p;
  }
  var EX_COULEURS_MODES = [[/metro/, "#3d7cc9"], [/rer/, "#8a5cc2"], [/tram/, "#2e9c7c"], [/bus|car\b|autocar/, "#c8892c"], [/train|ter|transilien|tgv|intercit/, "#8c6a4a"], [/cable|funi|navette|bateau|ferry/, "#4d93a8"]];
  function exCouleurMode(mode) {
    var m = String(mode || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    for (var i = 0; i < EX_COULEURS_MODES.length; i++) if (EX_COULEURS_MODES[i][0].test(m)) return EX_COULEURS_MODES[i][1];
    return "#6e8494";
  }
  function exLuminance(hex) {
    var v = [1, 3, 5].map(function (i) { var c = parseInt(hex.substr(i, 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  }
  function exContraste(a, b) { var x = exLuminance(a), y = exLuminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function exTexteLisible(fond, texte) {
    if (/^#[0-9a-f]{6}$/i.test(texte || "") && exContraste(fond, texte) >= 3) return texte;
    return exContraste(fond, "#ffffff") >= exContraste(fond, "#000000") ? "#ffffff" : "#000000";
  }
  // « En partant maintenant (6 min à pied), vous attrapez le 1 de 14:10 » : le premier départ qu'on peut attraper.
  function exConseil(groupes, marche, maintenant) {
    if (typeof marche !== "number") return "";
    var meilleur = null;
    groupes.forEach(function (g) { g.mins.forEach(function (n) { if (n >= marche && (!meilleur || n < meilleur.n)) meilleur = { n: n, g: g }; }); });
    if (!meilleur) return "";
    var t = new Date((maintenant || Date.now()) + meilleur.n * 60000);
    return "En partant maintenant (" + marche + " min à pied), vous attrapez le " + (meilleur.g.ligne || meilleur.g.mode) + (meilleur.g.direction ? " vers " + meilleur.g.direction : "") + " de " + hhmm(t) + ".";
  }
