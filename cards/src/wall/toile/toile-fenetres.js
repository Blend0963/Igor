  // ===== les fenêtres du mur (tâche 11) =====
  // Une pièce hors conversation s'ouvre en fenêtre : on la glisse par sa barre, on la rapetisse ou l'agrandit
  // par son coin (ou en pinçant), on la range en la relâchant à moins de 80 px d'un bord (moitié ou quart), on la
  // jette en la relâchant sur la corbeille (qui ne paraît que pendant qu'on tient une fenêtre). Deux touchers sur
  // la barre : plein écran, puis retour. Une fenêtre par pièce, 3 au plus (la 4e fait partir la plus ancienne aux
  // Récents), 360 × 240 au minimum, toujours dans l'écran et jamais sur la barre du bas. Les places sont gardées par
  // type de pièce dans localStorage["igor-mur-fenetres"] = {type: {x, y, l, h, rangee?}}, rien d'autre.
  var TOILE_FENETRES_CLE = "igor-mur-fenetres";
  var TOILE_FENETRES_MIN_L = 360, TOILE_FENETRES_MIN_H = 240, TOILE_FENETRES_MAX = 3, TOILE_FENETRES_AIMANT = 80;
  var TOILE_FENETRES_RANGS = ["gauche", "droite", "haut", "bas", "hg", "hd", "bg", "bd", "plein"];
  var TOILE_FENETRES_CSS = [
    ".fenetres { position: absolute; left: 0; right: 0; top: 0; bottom: var(--barre-h); z-index: 75; pointer-events: none; overflow: hidden; }",
    ".fenetre { position: absolute; pointer-events: auto; display: flex; flex-direction: column; background: var(--t-card); border: 1px solid var(--t-line); border-radius: 24px; overflow: hidden; box-shadow: 0 12px 40px rgba(0,0,0,0.5); }",
    ".fenetre.tire { box-shadow: 0 20px 60px rgba(0,0,0,0.65); }",
    ".fenetre .barre-f { flex: none; display: flex; align-items: center; gap: 12px; min-height: 72px; padding: 0 8px 0 24px; touch-action: none; cursor: grab; background: var(--t-card2); }",
    ".fenetre .titre-f { flex: 1; min-width: 0; font-size: 26px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".fenetre .fermer-f { flex: none; width: 64px; height: 64px; border-radius: 50%; background: transparent; color: var(--t-dim); font-size: 40px; line-height: 1; }",
    ".fenetre .corps { flex: 1; min-height: 0; padding: 12px 24px 20px; display: flex; flex-direction: column; overflow: auto; --igor-zoom: 2; --schema-hmax: none; --schema-h: 100%; }",
    ".fenetre .corps > * { flex: 1; min-height: 0; }",
    ".fenetre .p-boutons { flex: none; padding: 0 24px 20px; --igor-zoom: 2; }",
    ".fenetre .coin-f { position: absolute; right: 0; bottom: 0; width: 60px; height: 60px; min-height: 0; min-width: 0; border-radius: 0; background: transparent; touch-action: none; cursor: nwse-resize; }",
    ".fenetre .coin-f::after { content: ''; position: absolute; right: 12px; bottom: 12px; width: 22px; height: 22px; border-right: 4px solid var(--t-mute); border-bottom: 4px solid var(--t-mute); border-radius: 0 0 8px 0; }",
    ".zone-f { position: absolute; z-index: 2; pointer-events: none; border: 3px dashed var(--t-blue); background: rgba(98,182,234,0.12); border-radius: 24px; }",
    ".corbeille { position: absolute; z-index: 3; right: 40px; bottom: 40px; width: 150px; height: 150px; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; background: var(--t-card2); border: 2px solid var(--t-line); color: var(--t-dim); font-size: 22px; pointer-events: none; }",
    ".corbeille svg { width: 54px; height: 54px; fill: currentColor; }",
    ".corbeille.sur { background: var(--t-red); border-color: var(--t-red); color: #fff; }"
  ].join("\n");
  var TOILE_FENETRES_POUBELLE = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8H6zM19 4h-3.5l-1-1h-5l-1 1H5v2h14z'/></svg>";

  function toileFenetreNombre(v, defaut) { return typeof v === "number" && isFinite(v) ? v : defaut; }

  class FenetresMur {
    constructor(parent, opts) {
      this.o = opts || {};
      this.racine = el("div", "fenetres", parent);
      this.liste = [];
      this.compte = 0;
      this.z = 1;
    }
    get nombre() { return this.liste.length; }
    hautBarre() { var h = typeof this.o.hautBarre === "function" ? Number(this.o.hautBarre()) : 0; return isFinite(h) && h > 0 ? h : 0; }
    // L'écran utilisable : tout sauf la barre du bas.
    zone() {
      this.racine.style.bottom = this.hautBarre() + "px";
      var b = this.racine.getBoundingClientRect();
      return { l: Math.max(1, Math.round(b.width)), h: Math.max(1, Math.round(b.height)), x0: b.left, y0: b.top };
    }
    // Ramène une place dans l'écran : taille entre le minimum et l'écran, position dedans.
    cadrer(r, Z) {
      var l = Math.round(Math.min(Math.max(toileFenetreNombre(r.l, 700), TOILE_FENETRES_MIN_L), Math.max(TOILE_FENETRES_MIN_L, Z.l)));
      var h = Math.round(Math.min(Math.max(toileFenetreNombre(r.h, 600), TOILE_FENETRES_MIN_H), Math.max(TOILE_FENETRES_MIN_H, Z.h)));
      var x = Math.round(Math.min(Math.max(toileFenetreNombre(r.x, 0), 0), Math.max(0, Z.l - l)));
      var y = Math.round(Math.min(Math.max(toileFenetreNombre(r.y, 0), 0), Math.max(0, Z.h - h)));
      return { x: x, y: y, l: l, h: h };
    }
    // Le rang visé par un doigt relâché : près d'un bord (moitié), de deux (quart).
    rang(px, py, Z) {
      var g = px < TOILE_FENETRES_AIMANT, d = px > Z.l - TOILE_FENETRES_AIMANT, hh = py < TOILE_FENETRES_AIMANT, b = py > Z.h - TOILE_FENETRES_AIMANT;
      if (g && hh) return "hg"; if (d && hh) return "hd"; if (g && b) return "bg"; if (d && b) return "bd";
      if (g) return "gauche"; if (d) return "droite"; if (hh) return "haut"; if (b) return "bas";
      return null;
    }
    placeDuRang(rang, Z) {
      var mx = Math.round(Z.l / 2), my = Math.round(Z.h / 2);
      switch (rang) {
        case "gauche": return { x: 0, y: 0, l: mx, h: Z.h };
        case "droite": return { x: mx, y: 0, l: Z.l - mx, h: Z.h };
        case "haut": return { x: 0, y: 0, l: Z.l, h: my };
        case "bas": return { x: 0, y: my, l: Z.l, h: Z.h - my };
        case "hg": return { x: 0, y: 0, l: mx, h: my };
        case "hd": return { x: mx, y: 0, l: Z.l - mx, h: my };
        case "bg": return { x: 0, y: my, l: mx, h: Z.h - my };
        case "bd": return { x: mx, y: my, l: Z.l - mx, h: Z.h - my };
        case "plein": return { x: 0, y: 0, l: Z.l, h: Z.h };
      }
      return null;
    }
    // ----- les places gardées -----
    lireGardees() {
      var o = {};
      try {
        var j = JSON.parse(window.localStorage.getItem(TOILE_FENETRES_CLE) || "null");
        if (j && typeof j === "object" && !Array.isArray(j)) {
          Object.keys(j).slice(0, 60).forEach(function (k) {
            var p = j[k];
            if (k.length > 40 || !p || typeof p !== "object" || !["x", "y", "l", "h"].every(function (c) { return typeof p[c] === "number" && isFinite(p[c]); })) return;
            o[k] = { x: p.x, y: p.y, l: p.l, h: p.h };
            if (typeof p.rangee === "string" && TOILE_FENETRES_RANGS.indexOf(p.rangee) >= 0) o[k].rangee = p.rangee;
          });
        }
      } catch (e) { /* illisible : ignoré */ }
      return o;
    }
    garder(f) {
      var type = String(f.piece && f.piece.type || "").slice(0, 40);
      if (!type) return;
      var o = this.lireGardees();
      o[type] = { x: f.r.x, y: f.r.y, l: f.r.l, h: f.r.h };
      if (f.rangee) o[type].rangee = f.rangee;
      try { window.localStorage.setItem(TOILE_FENETRES_CLE, JSON.stringify(o)); } catch (e) { /* plein ou interdit : tant pis */ }
    }
    // ----- ouvrir, fermer -----
    // meta : {recent_id, rang} pour la corbeille ; fabriquer(piece, corps) remplit le corps et rend le nœud de la pièce.
    ouvrir(piece, titre, meta) {
      piece = piece && typeof piece === "object" ? piece : {};
      var id = piece.id ? String(piece.id) : "f" + (++this.compte);
      var ex = this.liste.filter(function (f) { return f.id === id; })[0];
      if (ex) { this.devant(ex); return ex; }
      while (this.liste.length >= TOILE_FENETRES_MAX) this.fermer(this.liste[0].id, false);
      var Z = this.zone();
      var cadre = el("section", "fenetre", this.racine);
      cadre.dataset.type = String(piece.type || "");
      var barre = el("div", "barre-f", cadre);
      el("span", "titre-f", barre, String(titre || piece.titre || piece.type || "").slice(0, 60));
      var croix = el("button", "fermer-f", barre, "×"); croix.type = "button";
      croix.setAttribute("aria-label", "Fermer la fenêtre");
      var corps = el("div", "corps", cadre);
      var noeud = null;
      if (typeof this.o.fabriquer === "function") noeud = this.o.fabriquer(piece, corps, cadre) || null;
      var coin = el("button", "coin-f", cadre); coin.type = "button";
      coin.setAttribute("aria-label", "Redimensionner la fenêtre");
      var f = { id: id, piece: piece, meta: meta || null, cadre: cadre, barre: barre, noeud: noeud, r: null, rangee: null, avantPlein: null, pts: new Map(), geste: null, dernierToucher: 0 };
      // La place : celle gardée pour ce type, ramenée dans l'écran ; sinon au milieu, décalée de la précédente.
      var g = this.lireGardees()[String(piece.type || "")];
      var r = null;
      if (g && g.rangee) { r = this.placeDuRang(g.rangee, Z); f.rangee = g.rangee; }
      if (!r && g) r = g;
      if (!r) {
        var l = Math.min(760, Z.l - 120), h = Math.min(840, Math.round(Z.h * 0.55)), n = this.liste.length;
        r = { x: Math.round((Z.l - l) / 2) + n * 48 - 48, y: Math.round((Z.h - h) / 2) + n * 56 - 56, l: l, h: h };
      }
      f.r = this.cadrer(r, Z);
      this.liste.push(f);
      this.placer(f);
      this.devant(f);
      croix.addEventListener("click", () => this.fermer(f.id, false));
      this.brancher(f);
      return f;
    }
    // jete : la corbeille (versRecents(piece, true)) ; sinon la fenêtre part aux Récents.
    fermer(id, jete) {
      var i = this.liste.findIndex(function (f) { return f.id === id; });
      if (i < 0) return;
      var f = this.liste[i];
      this.liste.splice(i, 1);
      this.finirGeste(f);
      if (f.noeud && typeof f.noeud.fermer === "function") { try { f.noeud.fermer(); } catch (e) { /* rien */ } }
      f.cadre.remove();
      if (typeof this.o.versRecents === "function") { try { this.o.versRecents(f.piece, !!jete, f.meta); } catch (e) { /* rien */ } }
    }
    // Accueil : toutes les fenêtres vont aux Récents.
    toutRanger() { this.liste.slice().forEach((f) => this.fermer(f.id, false)); }
    // Le verrou et l'alarme : rien de la maison ne reste à l'écran, sans toucher aux Récents.
    oublier() {
      this.liste.slice().forEach((f) => { this.finirGeste(f); if (f.noeud && typeof f.noeud.fermer === "function") { try { f.noeud.fermer("accueil"); } catch (e) { /* rien */ } } f.cadre.remove(); });
      this.liste = [];
    }
    chaque(fn) { this.liste.forEach(function (f) { if (f.noeud) fn(f.noeud, f); }); }
    devant(f) { f.cadre.style.zIndex = String(++this.z); }
    placer(f) {
      var s = f.cadre.style;
      s.left = f.r.x + "px"; s.top = f.r.y + "px"; s.width = f.r.l + "px"; s.height = f.r.h + "px";
    }
    // ----- les gestes -----
    brancher(f) {
      var c = f.cadre;
      c.addEventListener("pointerdown", (e) => {
        this.devant(f);
        f.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (f.pts.size === 2) { this.pincer(f); return; }
        if (f.pts.size > 2 || f.geste) return;
        var t = e.target, chemin = e.composedPath ? e.composedPath() : [];
        var dans = function (cls) { return chemin.some(function (n) { return n && n.classList && n.classList.contains(cls); }) || (t.classList && t.classList.contains(cls)); };
        if (dans("fermer-f")) return;
        var Z = this.zone();
        if (dans("coin-f")) f.geste = { sorte: "coin", id: e.pointerId, x0: e.clientX, y0: e.clientY, r0: Object.assign({}, f.r), Z: Z };
        else if (dans("barre-f")) f.geste = { sorte: "glisse", id: e.pointerId, x0: e.clientX, y0: e.clientY, r0: Object.assign({}, f.r), Z: Z, bouge: false, rang: null, sur: false };
        // Le doigt est suivi même hors de la fenêtre (un geste vif la dépasse avant le premier mouvement lu).
        if (f.geste) { try { c.setPointerCapture(e.pointerId); } catch (x) { /* pointeur simulé */ } }
      });
      c.addEventListener("pointermove", (e) => {
        if (!f.pts.has(e.pointerId)) return;
        f.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (f.pincement) { this.pincerBouge(f); return; }
        var g = f.geste;
        if (!g || g.id !== e.pointerId) return;
        var dx = e.clientX - g.x0, dy = e.clientY - g.y0;
        if (!g.bouge && Math.abs(dx) + Math.abs(dy) < 8) return;
        if (!g.bouge) {
          g.bouge = true;
          if (g.sorte === "glisse") this.montrerCorbeille(f);
        }
        if (g.sorte === "coin") {
          var l = Math.min(Math.max(g.r0.l + dx, TOILE_FENETRES_MIN_L), Math.max(TOILE_FENETRES_MIN_L, g.Z.l - g.r0.x));
          var h = Math.min(Math.max(g.r0.h + dy, TOILE_FENETRES_MIN_H), Math.max(TOILE_FENETRES_MIN_H, g.Z.h - g.r0.y));
          f.r = { x: g.r0.x, y: g.r0.y, l: Math.round(l), h: Math.round(h) };
          this.placer(f);
          return;
        }
        // Glisser : la fenêtre suit le doigt, reste dans l'écran.
        f.cadre.classList.add("tire");
        f.r = this.cadrer({ x: g.r0.x + dx, y: g.r0.y + dy, l: g.r0.l, h: g.r0.h }, g.Z);
        this.placer(f);
        var px = e.clientX - g.Z.x0, py = e.clientY - g.Z.y0;
        g.sur = this.surCorbeille(e.clientX, e.clientY);
        if (this.corbeille) this.corbeille.classList.toggle("sur", g.sur);
        g.rang = g.sur ? null : this.rang(px, py, g.Z);
        this.eclairer(g.rang ? this.placeDuRang(g.rang, g.Z) : null);
      });
      var fin = (e) => {
        if (!f.pts.has(e.pointerId)) return;
        f.pts.delete(e.pointerId);
        if (f.pincement) { if (f.pts.size < 2) { f.pincement = null; this.rangee(f, null); this.garder(f); } return; }
        var g = f.geste;
        if (!g || g.id !== e.pointerId) return;
        f.geste = null;
        this.eclairer(null);
        this.ranger_corbeille();
        f.cadre.classList.remove("tire");
        if (e.type === "pointercancel") { f.r = g.r0; this.placer(f); return; }
        if (g.sorte === "coin") { if (g.bouge) { f.rangee = null; this.garder(f); } return; }
        if (!g.bouge) {
          // Un toucher sur la barre : le second, dans les 450 ms, bascule le plein écran.
          var t = Date.now();
          if (t - f.dernierToucher < 450) { f.dernierToucher = 0; this.basculerPlein(f); } else f.dernierToucher = t;
          return;
        }
        if (g.sur) { this.fermer(f.id, true); return; }
        if (g.rang) { f.r = this.placeDuRang(g.rang, g.Z); f.rangee = g.rang; this.placer(f); }
        else f.rangee = null;
        this.garder(f);
      };
      c.addEventListener("pointerup", fin);
      c.addEventListener("pointercancel", fin);
    }
    rangee(f, v) { f.rangee = v; }
    finirGeste(f) { f.geste = null; f.pincement = null; f.pts.clear(); this.eclairer(null); this.ranger_corbeille(); }
    basculerPlein(f) {
      var Z = this.zone();
      if (f.rangee === "plein") {
        f.r = this.cadrer(f.avantPlein || { x: 0, y: 0, l: 700, h: 600 }, Z);
        f.rangee = null; f.avantPlein = null;
      } else {
        f.avantPlein = Object.assign({}, f.r);
        f.r = this.placeDuRang("plein", Z); f.rangee = "plein";
      }
      this.placer(f);
      this.garder(f);
    }
    // Le pincement : deux doigts sur la fenêtre, la taille suit leur écart (autour du centre).
    pincer(f) {
      var p = Array.from(f.pts.values());
      f.geste = null; this.eclairer(null); this.ranger_corbeille(); f.cadre.classList.remove("tire");
      f.pincement = { d0: Math.max(1, Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)), r0: Object.assign({}, f.r), Z: this.zone() };
    }
    pincerBouge(f) {
      var p = Array.from(f.pts.values()), pi = f.pincement;
      if (p.length < 2 || !pi) return;
      var k = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) / pi.d0;
      var l = pi.r0.l * k, h = pi.r0.h * k, cx = pi.r0.x + pi.r0.l / 2, cy = pi.r0.y + pi.r0.h / 2;
      f.r = this.cadrer({ x: cx - l / 2, y: cy - h / 2, l: l, h: h }, pi.Z);
      f.rangee = null;
      this.placer(f);
    }
    // La zone visée, éclairée pendant le geste.
    eclairer(r) {
      if (!r) { if (this.zoneEl) { this.zoneEl.remove(); this.zoneEl = null; } return; }
      if (!this.zoneEl) this.zoneEl = el("div", "zone-f", this.racine);
      var s = this.zoneEl.style;
      s.left = r.x + "px"; s.top = r.y + "px"; s.width = r.l + "px"; s.height = r.h + "px";
    }
    montrerCorbeille() {
      if (this.corbeille) return;
      this.corbeille = el("div", "corbeille", this.racine);
      this.corbeille.innerHTML = TOILE_FENETRES_POUBELLE;
      el("span", "", this.corbeille, "Corbeille");
    }
    ranger_corbeille() { if (this.corbeille) { this.corbeille.remove(); this.corbeille = null; } }
    surCorbeille(x, y) {
      if (!this.corbeille) return false;
      var b = this.corbeille.getBoundingClientRect();
      return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
    }
  }
