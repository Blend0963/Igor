// L'éditeur d'un tableau (croquis 52) : la page montre les vues, les colonnes et les cartes du tableau,
// et envoie au site de petites opérations (site/editor.ts), avec la version vue et l'empreinte de la
// carte visée. Rien n'est écrit ici : le site vérifie, enregistre dans Home Assistant, et la page relit.
// Tout texte venu du tableau ou de Home Assistant passe par textContent.
(function () {
  "use strict";
  var API = "/site/api";
  var params = new URLSearchParams(window.location.search);
  var board = params.get("tableau") || "";
  var viewPath = params.get("vue") || "";
  var config = null, version = "", names = {}, states = [], tray = [];
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, cls, parent, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function button(parent, text, cls, onClick, label) {
    var b = el("button", cls, parent, text);
    b.type = "button";
    if (label) b.setAttribute("aria-label", label);
    b.addEventListener("click", onClick);
    return b;
  }
  function say(text) { $("msg").textContent = text || ""; }

  // ---- l'empreinte d'une carte : SHA-256 de son JSON, 12 premiers caractères (comme le site) ----
  function sha256(text) {
    var bytes = new TextEncoder().encode(text);
    if (window.crypto && crypto.subtle) {
      return crypto.subtle.digest("SHA-256", bytes).then(function (d) { return hex(new Uint8Array(d)); });
    }
    return Promise.resolve(hex(sha256Plain(bytes)));
  }
  function hex(a) { var s = ""; for (var i = 0; i < a.length; i++) s += (a[i] < 16 ? "0" : "") + a[i].toString(16); return s; }
  // Pour une page servie sans https (essais) : le même calcul, en JavaScript.
  function sha256Plain(msg) {
    var K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var l = msg.length, n = ((l + 9 + 63) >> 6) << 6, b = new Uint8Array(n);
    b.set(msg); b[l] = 0x80;
    var dv = new DataView(b.buffer); dv.setUint32(n - 4, l * 8); dv.setUint32(n - 8, Math.floor(l / 0x20000000));
    var w = new Uint32Array(64);
    var r = function (x, s) { return (x >>> s) | (x << (32 - s)); };
    for (var o = 0; o < n; o += 64) {
      for (var t = 0; t < 16; t++) w[t] = dv.getUint32(o + t * 4);
      for (t = 16; t < 64; t++) { var a0 = w[t - 15], a1 = w[t - 2]; w[t] = (w[t - 16] + (r(a0, 7) ^ r(a0, 18) ^ (a0 >>> 3)) + w[t - 7] + (r(a1, 17) ^ r(a1, 19) ^ (a1 >>> 10))) | 0; }
      var A = H[0], B = H[1], C = H[2], D = H[3], E = H[4], F = H[5], G = H[6], Hh = H[7];
      for (t = 0; t < 64; t++) {
        var t1 = (Hh + (r(E, 6) ^ r(E, 11) ^ r(E, 25)) + ((E & F) ^ (~E & G)) + K[t] + w[t]) | 0;
        var t2 = ((r(A, 2) ^ r(A, 13) ^ r(A, 22)) + ((A & B) ^ (A & C) ^ (B & C))) | 0;
        Hh = G; G = F; F = E; E = (D + t1) | 0; D = C; C = B; B = A; A = (t1 + t2) | 0;
      }
      H[0] = (H[0] + A) | 0; H[1] = (H[1] + B) | 0; H[2] = (H[2] + C) | 0; H[3] = (H[3] + D) | 0; H[4] = (H[4] + E) | 0; H[5] = (H[5] + F) | 0; H[6] = (H[6] + G) | 0; H[7] = (H[7] + Hh) | 0;
    }
    var out = new Uint8Array(32), odv = new DataView(out.buffer);
    for (var i = 0; i < 8; i++) odv.setUint32(i * 4, H[i]);
    return out;
  }
  function unwrap(c) { return c && typeof c === "object" && "card" in c && "grow" in c ? c.card : c; }
  function printOf(raw) { return sha256(JSON.stringify(unwrap(raw))).then(function (h) { return h.slice(0, 12); }); }

  // ---- le site ----
  function get(path) {
    return fetch(API + path, { credentials: "same-origin" }).then(function (r) {
      if (!r.ok) { var e = new Error(String(r.status)); e.status = r.status; throw e; }
      return r.json();
    });
  }
  // Network down: status 0, said like any other refusal.
  function post(path, body) {
    return fetch(API + path, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Igor-Site": "1" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; }); })
      .catch(function () { return { status: 0, body: {} }; });
  }
  // One gesture at a time: a second touch while one is on its way is not sent (it would only be told « stale »).
  var busy = false;
  function once(work) {
    if (busy) return Promise.resolve();
    busy = true;
    return Promise.resolve().then(work).then(function () { busy = false; }, function () { busy = false; });
  }
  function load() {
    return Promise.all([
      get("/editeur/" + encodeURIComponent(board)),
      get("/states").catch(function () { return []; }),
      get("/editeur/" + encodeURIComponent(board) + "/a-ranger").catch(function () { return []; }),
    ]).then(function (all) {
      config = all[0].config; version = all[0].version; states = all[1] || []; tray = all[2] || [];
      names = {};
      states.forEach(function (s) { names[s.entity_id] = (s.attributes && typeof s.attributes.friendly_name === "string") ? s.attributes.friendly_name : s.entity_id; });
      draw();
      if (document.getElementById("tray")) openTray();
    }).catch(function (e) {
      config = null;
      $("board").textContent = ""; $("views").textContent = "";
      say(e.status === 503 ? "L'éditeur est éteint : le compte d'écriture de Home Assistant n'est pas réglé sur le site."
        : e.status === 403 ? "Ce compte n'est pas autorisé à modifier ce tableau."
        : "La maison ne répond pas.");
    });
  }
  // Un geste : envoyé avec la version vue ; puis le tableau est relu, quoi qu'il arrive.
  function send(ops) {
    return once(function () { return post("/editeur/" + encodeURIComponent(board), { version: version, ops: ops }).then(function (r) {
      if (r.status === 200) say("");
      else if (r.status === 0) say("La maison ne répond pas : rien n'a changé.");
      else if (r.status === 409) say("Le tableau a changé ailleurs : il est rechargé, refaites le geste si besoin.");
      else if (r.status === 400) say("Ce geste n'est pas possible ici.");
      else if (r.status === 413) say("Le tableau deviendrait trop grand.");
      else say("Home Assistant n'a pas enregistré : rien n'a changé.");
      return load();
    }); });
  }

  // ---- ce qui est montré ----
  var KINDS = {
    "custom:igor-tiles-card": "tuiles", "custom:igor-facts-card": "état", "custom:igor-mini-card": "mini",
    "custom:igor-weather-card": "météo", "custom:igor-news-card": "actualités", "custom:igor-assist-card": "Igor (voix)",
    "custom:igor-alerts-card": "alertes", "custom:igor-history-card": "historique", "custom:igor-energy-card": "énergie",
    "custom:igor-bank-card": "banque", "custom:igor-music-card": "musique", "custom:igor-buttons-card": "boutons",
    "custom:igor-security-card": "sécurité", "custom:igor-camera-card": "caméra", "custom:igor-notifications-card": "notifications",
    "custom:igor-journal-card": "journal", "custom:igor-wifi-card": "wi-fi", "custom:igor-wifi-scan-card": "wi-fi voisins",
    "custom:igor-net-card": "réseau", "custom:igor-netmap-card": "schéma réseau", "custom:igor-dns-card": "DNS",
    "custom:igor-docker-manage-card": "docker", "custom:igor-map-card": "carte", "custom:igor-talkers-card": "qui parle",
  };
  function kind(card) {
    var t = String(card && card.type || "carte");
    return KINDS[t] || t.replace(/^custom:igor-/, "").replace(/-card$/, "");
  }
  function views() { return (config && config.views) || []; }
  function viewOf(path) { return views().filter(function (v) { return v && v.path === path; })[0]; }
  function columnsOf(v) {
    var wall = v && v.cards && v.cards[0];
    return wall && wall.type === "custom:igor-wall" && Array.isArray(wall.columns) ? wall.columns : null;
  }
  function nameOf(id, given) { return given || names[id] || id; }

  function draw() {
    if (!viewOf(viewPath)) viewPath = (views()[0] && views()[0].path) || "";
    $("title").textContent = config.title || board;
    $("done").setAttribute("href", "/" + board + (viewPath ? "/" + viewPath : ""));
    var pill = $("tray-pill");
    pill.hidden = !tray.length;
    pill.textContent = "À ranger · " + tray.length;

    var tabs = $("views");
    tabs.textContent = "";
    views().forEach(function (v) {
      button(tabs, v.title || v.path, "view" + (v.path === viewPath ? " on" : ""), function () { viewPath = v.path; draw(); });
    });
    button(tabs, "＋ vue", "add-view", addView);

    var host = $("board");
    host.textContent = "";
    var cols = columnsOf(viewOf(viewPath));
    if (!cols) { el("p", "note", host, "Cette vue n'est pas faite de colonnes : elle se modifie dans Home Assistant."); return; }
    cols.forEach(function (col, ci) {
      var colEl = el("div", "col", host);
      (col.cards || []).forEach(function (raw, ki) { drawCard(colEl, raw, ci, ki, cols.length, col.cards.length); });
      button(colEl, "＋ Ajouter une carte", "add-card", function () { addCard(ci, (col.cards || []).length); });
    });
  }

  function at(ci, ki) {
    var raw = columnsOf(viewOf(viewPath))[ci].cards[ki];
    return printOf(raw).then(function (p) { return { view: viewPath, column: ci, card: ki, print: p }; });
  }

  function drawCard(colEl, raw, ci, ki, ncols, ncards) {
    var card = unwrap(raw) || {};
    var box = el("div", "card", colEl);
    var head = el("div", "card-head", box);
    el("span", "card-title", head, kind(card));
    var move = function (column, position) { at(ci, ki).then(function (a) { send([{ op: "move-card", at: a, to: { view: viewPath, column: column, position: position } }]); }); };
    button(head, "↑", "", function () { move(ci, ki - 1); }, "Monter").disabled = ki === 0;
    button(head, "↓", "", function () { move(ci, ki + 1); }, "Descendre").disabled = ki >= ncards - 1;
    button(head, "←", "", function () { move(ci - 1, 0); }, "Colonne précédente").disabled = ci === 0;
    button(head, "→", "", function () { move(ci + 1, 0); }, "Colonne suivante").disabled = ci >= ncols - 1;
    button(head, "✕", "rm", function () { at(ci, ki).then(function (a) { send([{ op: "remove-card", at: a }]); }); }, "Retirer la carte");

    if (card.type === "custom:igor-tiles-card" && Array.isArray(card.tiles)) {
      var tiles = el("div", "tiles", box);
      card.tiles.forEach(function (t, ti) {
        var st = states.filter(function (s) { return s.entity_id === t.entity; })[0];
        var chip = el("button", "tile" + (st && st.state === "on" ? " on" : ""), tiles);
        chip.type = "button";
        el("span", "tile-name", chip, nameOf(t.entity, t.name));
        chip.addEventListener("click", function () { tileMenu(ci, ki, ti, t, card.tiles.length); });
      });
      button(tiles, "＋", "add-tile", function () {
        pick("Ajouter une tuile", function (id) { at(ci, ki).then(function (a) { send([{ op: "add-tile", at: a, entity: id }]); }); });
      }, "Ajouter une tuile");
    } else if (card.type === "custom:igor-facts-card" && Array.isArray(card.rows)) {
      var rows = el("div", "rows", box);
      card.rows.forEach(function (r) { var d = el("div", "", rows, nameOf(r.entity, r.name)); if (r.entity) el("small", "", d, " · " + r.entity); });
      button(box, "＋ une ligne", "add-row", function () {
        pick("Ajouter une ligne", function (id) { at(ci, ki).then(function (a) { send([{ op: "add-fact", at: a, entity: id }]); }); });
      });
    } else if (card.type === "custom:igor-mini-card") {
      el("div", "note", box, nameOf(card.entity, card.name));
    } else {
      el("div", "note", box, "Ses réglages se font dans Home Assistant ; ici, on la déplace ou on la retire.");
    }
  }

  // ---- les feuilles : choix d'une entité, menus, saisie ----
  function sheet(id, build) {
    // La feuille garde l'identifiant de ce qu'elle montre (picker, tray…) : on la prend par sa place.
    var s = $("sheet"), panel = s.firstElementChild;
    panel.className = "panel";
    panel.id = id; panel.textContent = "";
    s.hidden = false;
    build(panel);
    return panel;
  }
  function closeSheet() { var s = $("sheet"); s.hidden = true; var p = s.firstElementChild; if (p) p.id = "panel"; }
  $("sheet").addEventListener("click", function (e) { if (e.target === $("sheet")) closeSheet(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });

  var FILTERS = [["Tout", null], ["Lampes", ["light"]], ["Prises", ["switch"]], ["Capteurs", ["sensor", "binary_sensor"]], ["Volets", ["cover"]], ["Musique", ["media_player"]], ["Scènes", ["scene", "script"]]];
  function pick(title, chosen) {
    var filter = null, query = "";
    sheet("picker", function (p) {
      el("h3", "", p, title);
      var input = el("input", "", p);
      input.type = "search"; input.placeholder = "Chercher une entité…";
      var chips = el("div", "chips", p), list = el("div", "", p);
      FILTERS.forEach(function (f) {
        var b = button(chips, f[0], f[1] === filter ? "on" : "", function () { filter = f[1]; [].forEach.call(chips.children, function (c) { c.classList.toggle("on", c === b); }); fill(); });
        if (!f[1]) b.classList.add("on");
      });
      function fill() {
        list.textContent = "";
        var q = query.trim().toLowerCase();
        states.filter(function (s) {
          var d = s.entity_id.split(".")[0];
          if (filter && filter.indexOf(d) < 0) return false;
          return !q || s.entity_id.toLowerCase().indexOf(q) >= 0 || String(names[s.entity_id]).toLowerCase().indexOf(q) >= 0;
        }).slice(0, 80).forEach(function (s) {
          var b = el("button", "ent", list);
          b.type = "button";
          b.dataset.entity = s.entity_id;
          var span = el("span", "", b, names[s.entity_id]);
          el("small", "", span, s.entity_id);
          b.addEventListener("click", function () { closeSheet(); chosen(s.entity_id); });
        });
      }
      input.addEventListener("input", function () { query = input.value; fill(); });
      fill();
      setTimeout(function () { input.focus(); }, 0);
    });
  }
  function ask(title, value, done) {
    sheet("ask", function (p) {
      el("h3", "", p, title);
      var input = el("input", "", p); input.value = value || "";
      var row = el("div", "chips", p);
      button(row, "Valider", "on", function () { var v = input.value.trim(); closeSheet(); if (v) done(v); });
      input.addEventListener("keydown", function (e) { if (e.key === "Enter") { var v = input.value.trim(); closeSheet(); if (v) done(v); } });
      setTimeout(function () { input.focus(); }, 0);
    });
  }
  function tileMenu(ci, ki, ti, tile, count) {
    sheet("menu", function (p) {
      p.classList.add("menu");
      el("h3", "", p, nameOf(tile.entity, tile.name));
      var act = function (op) { closeSheet(); at(ci, ki).then(function (a) { op.at = a; send([op]); }); };
      button(p, "Renommer", "", function () { ask("Nouveau nom", tile.name || names[tile.entity], function (v) { act({ op: "rename-tile", index: ti, name: v }); }); });
      button(p, "Changer l'icône (mdi:…)", "", function () { ask("Icône, par exemple mdi:lamp", tile.icon || "mdi:", function (v) { act({ op: "set-tile-icon", index: ti, icon: v }); }); });
      if (/^media_player\./.test(tile.entity || "")) {
        // The sources this player's tile shows, by the names you give them: « HDMI 1=Shield; HDMI 2=PS5 » (« - » : all again).
        var now = Object.keys(tile.sources || {}).map(function (k) { return k + "=" + tile.sources[k]; }).join("; ");
        button(p, "Sources affichées", "", function () {
          ask("Sources gardées, vrai nom=nom affiché, séparées par « ; » (« - » pour toutes)", now || "HDMI 1=; HDMI 2=", function (v) {
            var sources = {};
            if (v !== "-") v.split(";").forEach(function (part) {
              // A part without « = » keeps its own name: never everything erased by a forgotten « = ».
              var i = part.indexOf("=");
              var k = (i < 0 ? part : part.slice(0, i)).trim(), n = i < 0 ? "" : part.slice(i + 1).trim();
              if (k) sources[k] = n || k;
            });
            act({ op: "set-tile-sources", index: ti, sources: sources });
          });
        });
      }
      button(p, "Avancer", "", function () { act({ op: "move-tile", from: ti, to: ti - 1 }); }).disabled = ti === 0;
      button(p, "Reculer", "", function () { act({ op: "move-tile", from: ti, to: ti + 1 }); }).disabled = ti >= count - 1;
      button(p, "Retirer la tuile", "rm", function () { act({ op: "remove-tile", index: ti }); });
    });
  }
  function addCard(ci, position) {
    sheet("menu", function (p) {
      p.classList.add("menu");
      el("h3", "", p, "Ajouter une carte");
      var add = function (card) { closeSheet(); send([{ op: "add-card", view: viewPath, column: ci, position: position, card: card }]); };
      button(p, "Des tuiles (à toucher)", "", function () { add({ type: "custom:igor-tiles-card", tiles: [] }); });
      button(p, "Un état (des lignes)", "", function () { add({ type: "custom:igor-facts-card", rows: [] }); });
      button(p, "Une petite carte (un capteur)", "", function () { closeSheet(); pick("La petite carte montre…", function (id) { send([{ op: "add-card", view: viewPath, column: ci, position: position, card: { type: "custom:igor-mini-card", entity: id } }]); }); });
    });
  }
  function slug(text) {
    return text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "vue";
  }
  function addView() {
    ask("Nom de la nouvelle vue", "", function (title) {
      var path = slug(title), n = 2;
      while (viewOf(path)) path = slug(title) + "-" + n++;
      viewPath = path;
      send([{ op: "add-view", title: title, path: path }]);
    });
  }

  // ---- le bac « À ranger » ----
  $("tray-pill").addEventListener("click", openTray);
  // Le bac reste ouvert d'un ajout à l'autre : on range plusieurs choses à la suite.
  function openTray() {
    if (!tray.length) { closeSheet(); return; }
    sheet("tray", function (p) {
      el("h3", "", p, "À ranger");
      el("div", "note", p, "Apparu dans Home Assistant et posé sur aucune carte de ce tableau.");
      tray.forEach(function (s) {
        var row = el("div", "sug", p);
        row.dataset.entity = s.entity_id;
        var g = el("div", "grow", row, s.name);
        var v = viewOf(s.view);
        el("small", "", g, s.entity_id + " · " + (v ? v.title || v.path : s.view));
        button(row, "Ajouter", "add", function () { place(s); });
        button(row, "Ignorer", "ignore", function () {
          post("/editeur/" + encodeURIComponent(board) + "/a-ranger/ignorer", { entity_id: s.entity_id }).then(load);
        });
      });
    });
  }
  // Dans la première carte de tuiles de la vue suggérée ; sinon, une petite carte au bout de la première colonne.
  function place(s) {
    var cols = columnsOf(viewOf(s.view));
    if (!cols) { say("La vue suggérée n'est pas faite de colonnes."); return; }
    for (var ci = 0; ci < cols.length; ci++) {
      var cards = cols[ci].cards || [];
      for (var ki = 0; ki < cards.length; ki++) {
        if ((unwrap(cards[ki]) || {}).type === "custom:igor-tiles-card") {
          return printOf(cards[ki]).then(function (p) { send([{ op: "add-tile", at: { view: s.view, column: ci, card: ki, print: p }, entity: s.entity_id }]); });
        }
      }
    }
    send([{ op: "add-card", view: s.view, column: 0, position: (cols[0].cards || []).length, card: { type: "custom:igor-mini-card", entity: s.entity_id } }]);
  }

  $("undo").addEventListener("click", function () {
    once(function () { return post("/editeur/" + encodeURIComponent(board) + "/annuler", { version: version }).then(function (r) {
      say(r.status === 200 ? "Annulé." : r.status === 404 ? "Rien à annuler." : r.status === 409 ? "Le tableau a changé depuis : rien n'a été annulé." : r.status === 0 ? "La maison ne répond pas." : "Home Assistant n'a pas enregistré.");
      return load();
    }); });
  });

  if (!/^igor-[a-z0-9-]+$/.test(board)) { say("Aucun tableau à modifier."); return; }
  say("Chargement…");
  load().then(function () { if (config) say(""); });
})();
