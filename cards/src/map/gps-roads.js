  // ----- the roads and their limits: OpenStreetMap's ways, square by square -----
  // Two grids: the big roads (motorways, trunks, primaries) in squares of
  // about 7 km, read far ahead; every road in squares of about 800 m, read
  // around the car and ahead of it. Each square is read once, kept for the
  // drive and stored on the screen for 30 days: a usual trip needs no network.
  var GPS_WAYS_MAJOR = "^(motorway|trunk|primary)(_link)?$";
  var GPS_WAYS_ALL = "^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road)(_link)?$";
  var GPS_WAY_Z = { major: 12, minor: 15 }, GPS_WAY_TAGS = ["highway", "maxspeed", "maxspeed:forward", "maxspeed:backward", "zone:maxspeed", "maxspeed:type", "source:maxspeed", "name", "ref", "motorroad"];
  function gpsWayQuery(b, major) {
    return "[out:json][timeout:25][bbox:" + [b.s, b.w, b.n, b.e].map(function (v) { return v.toFixed(5); }).join(",") + '];way[highway~"' + (major ? GPS_WAYS_MAJOR : GPS_WAYS_ALL) + '"];out tags geom;';
  }
  // A way with the box around it (30 m of margin), for a quick « not this one ».
  function gpsWayBox(w) {
    var x0 = 180, y0 = 90, x1 = -180, y1 = -90;
    w.geom.forEach(function (q) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; });
    w.box = [x0 - 0.0005, y0 - 0.00035, x1 + 0.0005, y1 + 0.00035];
    return w;
  }
  function gpsWays(elements) {
    var out = [];
    (elements || []).forEach(function (e) {
      if (e.type !== "way" || !Array.isArray(e.geometry)) return;
      var t = e.tags || {}, tags = {}, piece = [];
      GPS_WAY_TAGS.forEach(function (k) { if (t[k] != null) tags[k] = t[k]; });
      var flush = function () { if (piece.length > 1) out.push(gpsWayBox({ id: e.id, tags: tags, geom: piece })); piece = []; };
      e.geometry.forEach(function (q) { if (!q || typeof q.lat !== "number") { flush(); return; } piece.push([Math.round(q.lon * 1e6) / 1e6, Math.round(q.lat * 1e6) / 1e6]); });
      flush();
    });
    return out;
  }
  // The screen's own store (IndexedDB): the squares read, for 30 days.
  var gpsDb = null, GPS_KEEP_MS = 30 * 86400000;
  // An empty square is believed six hours only: a network's silent moment
  // must not starve a square of its places for a month.
  var GPS_EMPTY_KEEP = 6 * 3600000;
  function gpsStore() {
    if (gpsDb) return gpsDb;
    gpsDb = new Promise(function (resolve) {
      try {
        var rq = window.indexedDB.open("igor-gps", 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore("ways"); };
        rq.onsuccess = function () {
          var db = rq.result;
          // Old squares go, once per page.
          try {
            var cur = db.transaction("ways", "readwrite").objectStore("ways").openCursor();
            cur.onsuccess = function () { var c = cur.result; if (!c) return; if (!c.value || Date.now() - c.value.at > GPS_KEEP_MS) c.delete(); c.continue(); };
          } catch (e) { /* kept */ }
          resolve(db);
        };
        rq.onerror = rq.onblocked = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
    return gpsDb;
  }
  function gpsStoreGet(key) {
    return gpsStore().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try { var rq = db.transaction("ways").objectStore("ways").get(key); rq.onsuccess = function () { resolve(rq.result || null); }; rq.onerror = function () { resolve(null); }; }
        catch (e) { resolve(null); }
      });
    });
  }
  function gpsStorePut(key, value) {
    gpsStore().then(function (db) { try { if (db) db.transaction("ways", "readwrite").objectStore("ways").put(value, key); } catch (e) { /* full, private mode */ } });
  }
  window.__igorGpsWays = { parse: gpsWays, query: gpsWayQuery, get: gpsStoreGet };
  // Where a point lies from the car: metres ahead (negative: behind) and
  // metres to the side of the car's way.
  function gpsRelative(from, to, heading) {
    var d = gpsDist(from, to), ahead = gpsAhead(from, to, heading);
    return { d: d, ahead: ahead, side: Math.sqrt(Math.max(0, d * d - ahead * ahead)) };
  }
  window.__igorGpsPoi = { tileOf: gpsTileOf, tileBox: gpsTileBox, tileQuery: gpsPoiTileQuery, parse: gpsPois, query: gpsPoiQuery, watches: gpsCameraWatches, direction: gpsTagDirection, shield: gpsShield, relative: gpsRelative };
  // The points' icons, drawn once (no image to load, nothing to host).
  function gpsPoiIcons() {
    // Drawn at twice their size (sharp when shown large on the map).
    var S = 96, out = {};
    var draw = function (name, fn) {
      var c = document.createElement("canvas"); c.width = S; c.height = S;
      var g = c.getContext("2d");
      g.scale(2, 2);
      g.lineJoin = "round"; g.lineCap = "round";
      fn(g);
      out[name] = g.getImageData(0, 0, S, S);
    };
    var disc = function (g, fill, ring) { g.beginPath(); g.arc(24, 24, 20, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); g.lineWidth = 4; g.strokeStyle = ring || "#07080a"; g.stroke(); };
    var letter = function (g, txt, color, size) { g.fillStyle = color; g.font = "700 " + (size || 24) + "px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(txt, 24, 25); };
    // The radar as the house draws it: a dark tile, the camera in a thin
    // off-white line, one red spark — the red stays the alert's alone.
    draw("camera", function (g) {
      g.fillStyle = "#14161a"; g.strokeStyle = "#2a2d33"; g.lineWidth = 1.5;
      g.beginPath(); g.roundRect ? g.roundRect(5, 5, 38, 38, 9) : g.rect(5, 5, 38, 38); g.fill(); g.stroke();
      g.strokeStyle = "#e9e4da"; g.lineWidth = 2;
      g.beginPath(); g.roundRect ? g.roundRect(15.5, 19, 13, 9, 2) : g.rect(15.5, 19, 13, 9); g.stroke();
      g.beginPath(); g.moveTo(28.5, 21.5); g.lineTo(33, 19.5); g.lineTo(33, 27.5); g.lineTo(28.5, 25.5); g.closePath(); g.stroke();
      g.beginPath(); g.arc(20, 23.5, 2.2, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(22, 28); g.lineTo(22, 36); g.moveTo(17.5, 36); g.lineTo(26.5, 36); g.stroke();
      g.fillStyle = "#e5323b";
      g.beginPath(); g.moveTo(24, 11); g.lineTo(27, 11); g.lineTo(25, 14.5); g.lineTo(27.5, 14.5); g.lineTo(22.5, 20); g.lineTo(24.2, 16); g.lineTo(21.8, 16); g.closePath(); g.fill();
    });
    draw("fuel", function (g) {
      disc(g, "#d9a441");
      g.fillStyle = "#07080a"; g.fillRect(14, 13, 13, 22); g.fillStyle = "#d9a441"; g.fillRect(17, 16, 7, 6);
      g.strokeStyle = "#07080a"; g.lineWidth = 3; g.beginPath(); g.moveTo(27, 18); g.lineTo(33, 22); g.lineTo(33, 31); g.stroke();
    });
    draw("charging", function (g) {
      disc(g, "#5cc28f");
      g.fillStyle = "#07080a"; g.beginPath(); g.moveTo(27, 9); g.lineTo(15, 27); g.lineTo(23, 27); g.lineTo(20, 39); g.lineTo(33, 20); g.lineTo(25, 20); g.closePath(); g.fill();
    });
    draw("parking", function (g) {
      g.fillStyle = "#2f6fd6"; g.strokeStyle = "#07080a"; g.lineWidth = 4;
      g.beginPath(); g.roundRect ? g.roundRect(5, 5, 38, 38, 7) : g.rect(5, 5, 38, 38); g.fill(); g.stroke();
      letter(g, "P", "#fff", 28);
    });
    draw("rest", function (g) {
      disc(g, "#2f8a3e");
      g.fillStyle = "#fff"; g.beginPath(); g.moveTo(24, 10); g.lineTo(34, 26); g.lineTo(14, 26); g.closePath(); g.fill(); g.fillRect(22, 26, 4, 10);
    });
    draw("toilets", function (g) { disc(g, "#5a5f66"); letter(g, "WC", "#fff", 17); });
    draw("hospital", function (g) {
      g.fillStyle = "#2f6fd6"; g.strokeStyle = "#07080a"; g.lineWidth = 4;
      g.beginPath(); g.roundRect ? g.roundRect(5, 5, 38, 38, 7) : g.rect(5, 5, 38, 38); g.fill(); g.stroke();
      letter(g, "H", "#fff", 28);
    });
    draw("pharmacy", function (g) {
      disc(g, "#2fbf71");
      g.fillStyle = "#fff"; g.fillRect(20, 12, 8, 24); g.fillRect(12, 20, 24, 8);
    });
    draw("atm", function (g) { disc(g, "#8d7bf0"); letter(g, "\u20ac", "#fff", 26); });
    draw("restaurant", function (g) {
      disc(g, "#e0784a");
      g.strokeStyle = "#fff"; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(17, 11); g.lineTo(17, 17); g.moveTo(21, 11); g.lineTo(21, 17); g.moveTo(25, 11); g.lineTo(25, 17); g.moveTo(21, 17); g.lineTo(21, 36); g.stroke();
      g.beginPath(); g.moveTo(31, 36); g.lineTo(31, 11); g.quadraticCurveTo(36, 17, 31, 22); g.stroke();
    });
    draw("cafe", function (g) {
      disc(g, "#a9714b");
      g.fillStyle = "#fff"; g.beginPath(); g.roundRect ? g.roundRect(13, 17, 15, 12, 2) : g.rect(13, 17, 15, 12); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.beginPath(); g.arc(30, 22, 4, -Math.PI / 2, Math.PI / 2); g.stroke();
      g.beginPath(); g.moveTo(11, 34); g.lineTo(34, 34); g.stroke();
    });
    draw("supermarket", function (g) {
      disc(g, "#39b8c4");
      g.strokeStyle = "#fff"; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(9, 12); g.lineTo(14, 12); g.lineTo(18, 28); g.lineTo(33, 28); g.lineTo(36, 17); g.lineTo(16, 17); g.stroke();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(20, 34, 2.5, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(31, 34, 2.5, 0, Math.PI * 2); g.fill();
    });
    draw("car_wash", function (g) {
      disc(g, "#5aa9e6");
      g.fillStyle = "#fff"; g.beginPath(); g.moveTo(24, 10); g.bezierCurveTo(29, 18, 32, 23, 32, 27); g.arc(24, 27, 8, 0, Math.PI); g.bezierCurveTo(16, 23, 19, 18, 24, 10); g.closePath(); g.fill();
    });
    draw("car_repair", function (g) {
      disc(g, "#a8434a");
      g.strokeStyle = "#fff"; g.lineWidth = 5;
      g.beginPath(); g.arc(16, 16, 6, Math.PI * 0.25, Math.PI * 1.75); g.stroke();
      g.beginPath(); g.moveTo(20, 20); g.lineTo(33, 33); g.stroke();
    });
    draw("hotel", function (g) {
      disc(g, "#7e57c2");
      g.fillStyle = "#fff";
      g.beginPath(); g.arc(15, 20, 3.5, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.roundRect ? g.roundRect(11, 24, 26, 7, 2) : g.rect(11, 24, 26, 7); g.fill();
      g.fillRect(11, 31, 3, 6); g.fillRect(34, 31, 3, 6);
    });
    draw("camping", function (g) {
      disc(g, "#7cb342");
      g.fillStyle = "#fff";
      g.beginPath(); g.moveTo(24, 11); g.lineTo(38, 35); g.lineTo(10, 35); g.closePath(); g.fill();
      g.fillStyle = "#7cb342";
      g.beginPath(); g.moveTo(24, 20); g.lineTo(30, 35); g.lineTo(18, 35); g.closePath(); g.fill();
    });
    draw("bakery", function (g) {
      disc(g, "#f2c14e");
      g.fillStyle = "#fff";
      g.beginPath(); g.ellipse ? g.ellipse(24, 25, 13, 8, 0, 0, Math.PI * 2) : g.arc(24, 25, 10, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#f2c14e"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(17, 20); g.lineTo(20, 30); g.moveTo(24, 18); g.lineTo(24, 32); g.moveTo(31, 20); g.lineTo(28, 30); g.stroke();
    });
    draw("bank", function (g) {
      disc(g, "#5c6bc0");
      g.fillStyle = "#fff";
      g.beginPath(); g.moveTo(24, 9); g.lineTo(37, 17); g.lineTo(11, 17); g.closePath(); g.fill();
      g.fillRect(13, 19, 4, 13); g.fillRect(22, 19, 4, 13); g.fillRect(31, 19, 4, 13);
      g.fillRect(11, 33, 26, 3);
    });
    draw("post", function (g) {
      disc(g, "#f4d35e");
      g.fillStyle = "#fff"; g.fillRect(11, 15, 26, 18);
      g.strokeStyle = "#07080a"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(12, 16); g.lineTo(24, 26); g.lineTo(36, 16); g.stroke();
    });
    draw("police", function (g) {
      disc(g, "#2646a8");
      g.fillStyle = "#fff";
      g.beginPath();
      g.moveTo(24, 10); g.lineTo(35, 14); g.lineTo(35, 24);
      g.quadraticCurveTo(35, 32, 24, 38);
      g.quadraticCurveTo(13, 32, 13, 24);
      g.lineTo(13, 14); g.closePath(); g.fill();
    });
    draw("attraction", function (g) {
      disc(g, "#d81b60");
      g.fillStyle = "#fff"; g.beginPath();
      for (var si = 0; si < 10; si++) {
        var sr = si % 2 ? 5.5 : 13, sa = -Math.PI / 2 + si * Math.PI / 5;
        var sx = 24 + sr * Math.cos(sa), sy = 25 + sr * Math.sin(sa);
        si ? g.lineTo(sx, sy) : g.moveTo(sx, sy);
      }
      g.closePath(); g.fill();
    });
    draw("museum", function (g) { disc(g, "#8d6e63"); letter(g, "M", "#fff", 26); });
    draw("cinema", function (g) {
      disc(g, "#5e35b1");
      g.fillStyle = "#fff";
      g.fillRect(11, 22, 26, 13);
      g.beginPath(); g.moveTo(11, 21); g.lineTo(35, 14); g.lineTo(37, 20); g.lineTo(13, 27); g.closePath(); g.fill();
      g.strokeStyle = "#5e35b1"; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(17, 19); g.lineTo(19, 25); g.moveTo(25, 17); g.lineTo(27, 23); g.moveTo(33, 15); g.lineTo(35, 21); g.stroke();
    });
    draw("theme_park", function (g) {
      disc(g, "#f4511e");
      g.strokeStyle = "#fff"; g.lineWidth = 2.5;
      g.beginPath(); g.arc(24, 21, 11, 0, Math.PI * 2); g.stroke();
      for (var wi = 0; wi < 6; wi++) {
        var wa = wi * Math.PI / 3;
        g.beginPath(); g.moveTo(24, 21); g.lineTo(24 + 11 * Math.cos(wa), 21 + 11 * Math.sin(wa)); g.stroke();
      }
      g.beginPath(); g.moveTo(24, 32); g.lineTo(19, 38); g.moveTo(24, 32); g.lineTo(29, 38); g.moveTo(24, 32); g.lineTo(24, 21); g.stroke();
    });
    draw("zoo", function (g) {
      disc(g, "#9ccc65");
      g.fillStyle = "#fff";
      g.beginPath(); g.ellipse ? g.ellipse(24, 29, 7, 5.5, 0, 0, Math.PI * 2) : g.arc(24, 29, 6, 0, Math.PI * 2); g.fill();
      [[15, 20, 3], [21, 15, 3], [27, 15, 3], [33, 20, 3]].forEach(function (t) { g.beginPath(); g.arc(t[0], t[1], t[2], 0, Math.PI * 2); g.fill(); });
    });
    draw("beach", function (g) {
      disc(g, "#00acc1");
      g.fillStyle = "#fff";
      g.beginPath(); g.arc(24, 21, 12, Math.PI, 0); g.closePath(); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(24, 21); g.lineTo(24, 38); g.stroke();
    });
    draw("station", function (g) {
      disc(g, "#78909c");
      g.fillStyle = "#fff";
      g.beginPath(); g.roundRect ? g.roundRect(15, 9, 18, 23, 5) : g.rect(15, 9, 18, 23); g.fill();
      g.fillStyle = "#78909c";
      g.fillRect(18, 13, 12, 6); g.fillRect(18, 22, 12, 5);
      g.fillStyle = "#fff";
      g.beginPath(); g.arc(19, 36, 2, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(29, 36, 2, 0, Math.PI * 2); g.fill();
    });
    draw("airport", function (g) {
      disc(g, "#607d8b");
      g.fillStyle = "#fff";
      g.beginPath();
      g.moveTo(24, 8); g.lineTo(27, 20); g.lineTo(38, 28); g.lineTo(38, 31); g.lineTo(27, 28); g.lineTo(26, 34); g.lineTo(30, 37); g.lineTo(30, 39); g.lineTo(24, 37); g.lineTo(18, 39); g.lineTo(18, 37); g.lineTo(22, 34); g.lineTo(21, 28); g.lineTo(10, 31); g.lineTo(10, 28); g.lineTo(21, 20); g.closePath(); g.fill();
    });
    draw("car_rental", function (g) {
      disc(g, "#a1887f");
      g.fillStyle = "#fff";
      g.beginPath();
      g.moveTo(10, 29); g.lineTo(12, 23); g.lineTo(18, 23); g.lineTo(22, 16); g.lineTo(31, 16); g.lineTo(35, 23); g.lineTo(38, 23); g.lineTo(38, 29); g.closePath(); g.fill();
      g.fillStyle = "#a1887f";
      g.beginPath(); g.arc(16, 29, 3, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(31, 29, 3, 0, Math.PI * 2); g.fill();
    });
    return out;
  }
  // The traffic's kinds: their colour and icon in the alert.
  var GPS_INCIDENT = {
    closed: { color: "#e5323b", icon: "mdi:road-variant" }, accident: { color: "#e5323b", icon: "mdi:car-emergency" },
    danger: { color: "#d9a441", icon: "mdi:alert" }, lane: { color: "#d9a441", icon: "mdi:arrow-collapse-horizontal" },
    works: { color: "#d9a441", icon: "mdi:account-hard-hat" }, jam: { color: "#e5823b", icon: "mdi:car-multiple" },
    weather: { color: "#59d0e0", icon: "mdi:weather-pouring" }, breakdown: { color: "#d9a441", icon: "mdi:car-wrench" },
    other: { color: "#d9a441", icon: "mdi:alert-circle-outline" }
  };

