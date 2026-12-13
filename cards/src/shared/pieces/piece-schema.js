  // ----- la pièce « schéma » (native) -----
  // donnees = {groupes: [{id, nom}], boites: [{id, nom, groupe, etat}], liens: [[id, id]]} (écrites par le serveur,
  // pieces/resolveurs-formes.ts) : une colonne par groupe (VLAN), une boîte par machine, un trait par lien.
  // Boîtes et liens sont du SVG fait ici, sans bibliothèque de graphes. La colonne « Non classé » n'existe que si
  // elle a des boîtes. Un pincement à deux doigts zoome dans la pièce, de 1 à 3 fois.
  var SCHEMA_COL = 220, SCHEMA_ECART = 34, SCHEMA_TETE = 56, SCHEMA_H = 64, SCHEMA_PAS = 80, SCHEMA_NC = "__nc";
  var SCHEMA_CSS = [
    ":host { display: block; }",
    ".racine { height: var(--schema-h, auto); }",
    ".zone { overflow: auto; touch-action: pan-x pan-y; -webkit-overflow-scrolling: touch; max-height: var(--schema-hmax, calc(560px * var(--p-z))); height: var(--schema-h, auto); border-radius: calc(10px * var(--p-z)); }",
    "svg { display: block; font-family: var(--p-font); }",
    ".colonne text.nom { fill: var(--p-dim); font-size: 22px; font-weight: 600; letter-spacing: 0.02em; }",
    ".colonne line.filet { stroke: var(--p-line); stroke-width: 2; }",
    "rect.boite { fill: var(--p-bg2); stroke: var(--p-line); stroke-width: 3; }",
    "g.b text { fill: var(--p-fg); font-size: 21px; }",
    "g.b[data-etat=allume] rect.boite { stroke: var(--p-red); } g.b[data-etat=allume] circle { fill: var(--p-red); }",
    "g.b[data-etat=eteint] rect.boite { stroke: var(--p-mute); } g.b[data-etat=eteint] circle { fill: var(--p-mute); } g.b[data-etat=eteint] text { fill: var(--p-dim); }",
    "g.b[data-etat=muet] rect.boite { stroke: var(--p-amber); } g.b[data-etat=muet] circle { fill: var(--p-amber); }",
    "g.b[data-etat=inconnu] circle { fill: var(--p-line); }",
    "path.lien { fill: none; stroke: var(--p-dim); stroke-width: 2.5; opacity: 0.55; }",
    ".vide { color: var(--p-dim); }"
  ].join("\n");
  function schemaSvg(tag, attrs, parent, texte) {
    var n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, String(attrs[k])); });
    if (texte != null) n.textContent = texte;
    if (parent) parent.appendChild(n);
    return n;
  }
  class IgorPieceSchema extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.donnees = {}; this.zoom = 1; this.doigts = {}; }
    setPiece(p) {
      this.donnees = p && p.donnees && typeof p.donnees === "object" ? p.donnees : {};
      if (this.c) this.dessiner();
    }
    connectedCallback() {
      if (this.c) return;
      el("style", "", this.shadowRoot, PIECES_VARS + "\n" + SCHEMA_CSS);
      this.c = el("div", "racine", this.shadowRoot);
      this.dessiner();
    }
    // Les colonnes à dessiner : les groupes qui ont des boîtes, plus « Non classé » pour les boîtes sans groupe connu.
    colonnes() {
      var d = this.donnees, groupes = (Array.isArray(d.groupes) ? d.groupes : []).slice(0, 20).filter(function (g) { return g && typeof g === "object" && g.id != null; });
      var boites = (Array.isArray(d.boites) ? d.boites : []).slice(0, 60).filter(function (b) { return b && typeof b === "object" && b.id != null; });
      var connus = {};
      var cols = groupes.map(function (g) { connus[g.id] = true; return { id: String(g.id), nom: piecesTexte(g.nom, 60), boites: [] }; });
      var libre = { id: SCHEMA_NC, nom: "Non classé", boites: [] };
      boites.forEach(function (b) {
        var c = cols.filter(function (x) { return x.id === String(b.groupe); })[0];
        (c || libre).boites.push(b);
      });
      cols = cols.filter(function (c) { return c.boites.length; });
      if (libre.boites.length) {
        // Un groupe « Non classé » du serveur reçoit aussi les boîtes sans groupe connu : une seule colonne.
        var deja = cols.filter(function (c) { return c.nom === "Non classé"; })[0];
        if (deja) deja.boites = deja.boites.concat(libre.boites); else cols.push(libre);
      }
      return { cols: cols, boites: boites };
    }
    dessiner() {
      var c = this.c, v = this.colonnes();
      c.replaceChildren();
      if (!v.boites.length) { el("div", "vide", c, "Rien à montrer pour le moment."); return; }
      var cols = v.cols, haut = 0;
      cols.forEach(function (k) { haut = Math.max(haut, k.boites.length); });
      var largeur = cols.length * (SCHEMA_COL + SCHEMA_ECART) - SCHEMA_ECART, hauteur = SCHEMA_TETE + haut * SCHEMA_PAS;
      var zone = el("div", "zone", c);
      this.zone = zone;
      var svg = schemaSvg("svg", { viewBox: "0 0 " + largeur + " " + hauteur, role: "img", "aria-label": "Schéma du réseau : " + v.boites.length + " machines" }, zone);
      this.svg = svg;
      var place = {};
      cols.forEach(function (k, i) {
        var x = i * (SCHEMA_COL + SCHEMA_ECART);
        var g = schemaSvg("g", { "class": "colonne", "data-groupe": k.id }, svg);
        schemaSvg("text", { "class": "nom", x: x + 4, y: 30 }, g, piecesTexte(k.nom, 24));
        schemaSvg("line", { "class": "filet", x1: x, x2: x + SCHEMA_COL, y1: 42, y2: 42 }, g);
        k.boites.forEach(function (b, j) {
          var y = SCHEMA_TETE + j * SCHEMA_PAS, etat = ["allume", "eteint", "muet"].indexOf(b.etat) >= 0 ? b.etat : "inconnu";
          var bg = schemaSvg("g", { "class": "b", "data-etat": etat, "data-boite": String(b.id) }, g);
          schemaSvg("rect", { "class": "boite", x: x, y: y, width: SCHEMA_COL, height: SCHEMA_H, rx: 14 }, bg);
          schemaSvg("circle", { cx: x + 24, cy: y + SCHEMA_H / 2, r: 8 }, bg);
          var nom = piecesTexte(b.nom, 60);
          schemaSvg("text", { x: x + 44, y: y + SCHEMA_H / 2 + 7 }, bg, nom.length > 15 ? nom.slice(0, 14) + "…" : nom);
          schemaSvg("title", {}, bg, nom);
          place[String(b.id)] = { x: x, y: y + SCHEMA_H / 2, col: i };
        });
      });
      // Les liens (sous les boîtes) ; un lien vers une machine inconnue est ignoré.
      var liens = schemaSvg("g", { "class": "liens" }, null);
      (Array.isArray(this.donnees.liens) ? this.donnees.liens : []).slice(0, 120).forEach(function (l) {
        var a = Array.isArray(l) && place[String(l[0])], b = Array.isArray(l) && place[String(l[1])], d;
        if (!a || !b) return;
        if (a.col === b.col) { var xr = a.x + SCHEMA_COL, dx = SCHEMA_ECART * 0.8; d = "M" + xr + " " + a.y + " C" + (xr + dx) + " " + a.y + " " + (xr + dx) + " " + b.y + " " + xr + " " + b.y; }
        else {
          if (a.col > b.col) { var t = a; a = b; b = t; }
          var x1 = a.x + SCHEMA_COL, x2 = b.x, m = (x1 + x2) / 2;
          d = "M" + x1 + " " + a.y + " C" + m + " " + a.y + " " + m + " " + b.y + " " + x2 + " " + b.y;
        }
        schemaSvg("path", { "class": "lien", d: d }, liens);
      });
      svg.insertBefore(liens, svg.firstChild);
      this.calibrer(cols.length);
      this.pincer(zone);
    }
    // Largeur du dessin : celle de la pièce, au moins 130 px par colonne, fois le zoom.
    calibrer(n) {
      this.n = n || this.n;
      if (this.svg) this.svg.style.width = "calc(max(100%, " + (this.n * 130) + "px * var(--p-z)) * " + this.zoom + ")";
    }
    // Deux doigts : le zoom suit l'écart, de 1 à 3 fois ; un seul doigt fait défiler (navigateur).
    pincer(zone) {
      var doigts = this.doigts = {}, depart = null, self = this;
      function ecart() { var k = Object.keys(doigts); if (k.length < 2) return 0; var a = doigts[k[0]], b = doigts[k[1]]; return Math.hypot(a.x - b.x, a.y - b.y); }
      zone.addEventListener("pointerdown", function (e) {
        doigts[e.pointerId] = { x: e.clientX, y: e.clientY };
        if (Object.keys(doigts).length === 2) depart = { ecart: ecart() || 1, zoom: self.zoom };
      });
      zone.addEventListener("pointermove", function (e) {
        if (!doigts[e.pointerId]) return;
        doigts[e.pointerId] = { x: e.clientX, y: e.clientY };
        if (depart && Object.keys(doigts).length >= 2) {
          var avant = self.zoom, z = Math.max(1, Math.min(3, depart.zoom * ecart() / depart.ecart));
          if (z === avant) return;
          // Le point milieu des doigts reste sous les doigts.
          var r = zone.getBoundingClientRect(), k = Object.keys(doigts), mx = (doigts[k[0]].x + doigts[k[1]].x) / 2 - r.left, my = (doigts[k[0]].y + doigts[k[1]].y) / 2 - r.top;
          var px = (zone.scrollLeft + mx) / avant, py = (zone.scrollTop + my) / avant;
          self.zoom = z; self.calibrer();
          zone.scrollLeft = px * z - mx; zone.scrollTop = py * z - my;
          if (e.cancelable) e.preventDefault();
        }
      });
      var fin = function (e) { delete doigts[e.pointerId]; if (Object.keys(doigts).length < 2) depart = null; };
      zone.addEventListener("pointerup", fin);
      zone.addEventListener("pointercancel", fin);
    }
    resume() {
      var v = this.colonnes();
      return "schéma du réseau : " + v.boites.length + " machine" + (v.boites.length > 1 ? "s" : "") + " en " + v.cols.length + " groupe" + (v.cols.length > 1 ? "s" : "");
    }
  }
  if (!customElements.get("igor-piece-schema")) customElements.define("igor-piece-schema", IgorPieceSchema);
  piecesEnregistrer("schema", function (p) { return piecesElement("igor-piece-schema", p); });
