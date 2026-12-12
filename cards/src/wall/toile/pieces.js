  // ----- fabriquerPiece : une pièce du plan d'Igor, prête à poser sur la toile -----
  // Les pièces natives nouvelles (calculatrice, minuteur, tableau, texte) sont celles
  // de ce dossier ; météo, caméra, graphique, home lab et carte réutilisent les cartes
  // existantes (igor-weather-card, igor-camera-card, igor-history-card,
  // igor-proxmox-card et igor-docker-card, IgorSite.createCard), agrandies pour le mur.
  // Un type inconnu devient un texte qui le dit : rien du plan n'est jamais interprété.
  var TOILE_NATIVES = { calculatrice: "igor-piece-calculatrice", minuteur: "igor-piece-minuteur", tableau: "igor-piece-tableau", texte: "igor-piece-texte" };
  function toileCarte(cfg) {
    var node;
    try {
      if (window.IgorSite && window.IgorSite.createCard) node = window.IgorSite.createCard(cfg);
      else {
        var tag = String(cfg.type || "").replace(/^custom:/, "");
        if (!/^igor-[a-z0-9-]+$/.test(tag) || !customElements.get(tag)) return null;
        node = document.createElement(tag);
        node.setConfig(cfg);
      }
    } catch (e) { igorFault(null, e); return null; }
    return node;
  }
  // Une carte existante dans la toile : elle reçoit « hass » et sait se résumer.
  class IgorPieceCarte extends HTMLElement {
    setPiece(p) { this.piece = p || {}; this.essayer(null); }
    // La configuration de la carte ; null tant qu'il manque de quoi la faire (la météo attend les états).
    config(hass) {
      var p = this.piece;
      if (p.type === "meteo") {
        var w = hass && Object.keys(hass.states || {}).filter(function (id) { return id.indexOf("weather.") === 0; }).sort()[0];
        return w ? [{ type: "custom:igor-weather-card", entity: w, hours: 6, days: 4 }] : null;
      }
      if (p.type === "camera") return [{ type: "custom:igor-camera-card", entity: String(p.entite || ""), title: "", interval: 5 }];
      if (p.type === "graphique") return [{ type: "custom:igor-history-card", title: "", hours: Math.max(1, Math.min(8760, Number(p.heures) || 24)), entities: (Array.isArray(p.entites) ? p.entites : []).slice(0, 4).map(function (e) { return { entity: String(e) }; }) }];
      if (p.type === "homelab") return [{ type: "custom:igor-proxmox-card", title: "proxmox" }, { type: "custom:igor-docker-card", title: "docker" }];
      if (p.type === "carte") return p.config && typeof p.config === "object" ? [p.config] : [];
      return [];
    }
    essayer(hass) {
      if (this.fait) return;
      var cfgs = this.config(hass);
      if (!cfgs) return;
      this.fait = true;
      this.cartes = cfgs.map(toileCarte).filter(Boolean);
      if (!this.cartes.length) {
        var t = document.createElement("igor-piece-texte");
        t.setPiece({ corps: "Cette pièce n'a pas pu s'afficher sur le mur." });
        this.appendChild(t);
        return;
      }
      this.cartes.forEach((c) => { c.setAttribute("data-carte", ""); this.appendChild(c); });
    }
    set hass(h) {
      this._hass = h;
      this.essayer(h);
      (this.cartes || []).forEach(function (c) { try { c.hass = h; } catch (e) { igorFault(c, e); } });
    }
    get hass() { return this._hass; }
    resume() {
      var p = this.piece || {};
      if (p.type === "meteo") return "météo";
      if (p.type === "camera") return "caméra";
      if (p.type === "graphique") return "graphique : " + (p.entites || []).slice(0, 4).join(", ") + " sur " + (Number(p.heures) || 24) + " h";
      if (p.type === "homelab") return "home lab (machines et conteneurs)";
      if (p.type === "carte") return "carte « " + String((p.config && p.config.title) || p.id || "") + " »";
      return p.type || "pièce";
    }
  }
  if (!customElements.get("igor-piece-carte")) customElements.define("igor-piece-carte", IgorPieceCarte);

  function fabriquerPiece(piece, hass) {
    piece = piece && typeof piece === "object" ? piece : {};
    var tag = TOILE_NATIVES[piece.type], node;
    if (tag) {
      node = document.createElement(tag);
      node.setPiece(piece);
    } else if (["meteo", "camera", "graphique", "homelab", "carte"].indexOf(piece.type) >= 0) {
      node = document.createElement("igor-piece-carte");
      node.setAttribute("data-type", piece.type);
      node.setPiece(piece);
      if (hass) node.hass = hass;
    } else {
      node = document.createElement("igor-piece-texte");
      node.setPiece({ corps: "Cette pièce n'existe pas encore sur le mur." });
    }
    return node;
  }
  // Le titre d'une pièce, dans sa tête de cadre.
  function toileTitre(p) {
    switch (p && p.type) {
      case "tableau": return String(p.titre || "Tableau");
      case "texte": return String(p.titre || "Igor");
      case "meteo": return "Météo";
      case "calculatrice": return "Calculatrice";
      case "minuteur": return p.nom ? "Minuteur · " + String(p.nom) : "Minuteur";
      case "homelab": return "Home lab";
      case "camera": return "Caméra";
      case "graphique": return "Graphique · " + (Number(p.heures) || 24) + " h";
      case "carte": return String((p.config && p.config.title) || "Carte");
      default: return "Pièce";
    }
  }
  // Le résumé de l'écran donné au modèle avec « Demander à Igor » (croquis 89, planche 9) :
  // au plus 1 200 caractères, seulement ce que la toile montre.
  //   pieces : des pièces du plan ou des éléments posés (qui ont resume())
  //   doigt  : { piece: rang, ligne?: texte, a: date } ou null
  function resumeEcran(pieces, doigt) {
    pieces = (pieces || []).slice(0, 3);
    var ligne = function (x) {
      if (x && typeof x.resume === "function") return x.resume();
      return fabriquerResumeDepuisPlan(x);
    };
    var l = ["écran : " + pieces.length + " pièce" + (pieces.length > 1 ? "s" : "")];
    pieces.forEach(function (p, i) {
      var s = ligne(p);
      if (doigt && doigt.piece === i && doigt.ligne) s += ", ligne touchée : « " + String(doigt.ligne).slice(0, 80) + " »";
      l.push((i + 1) + " · " + String(s).slice(0, 360));
    });
    if (doigt && typeof doigt.piece === "number" && doigt.piece < pieces.length) {
      var s = Math.max(0, Math.round((Date.now() - (doigt.a || Date.now())) / 1000));
      l.push("doigt : sur la pièce " + (doigt.piece + 1) + ", il y a " + s + " s");
    }
    if (pieces.length < 3) l.push("pièce " + (pieces.length + 1) + " libre");
    var out = l.join("\n");
    return out.length > 1200 ? out.slice(0, 1199) + "…" : out;
  }
  // Le résumé d'une pièce du plan, sans la poser (le même texte que ses resume()).
  function fabriquerResumeDepuisPlan(p) {
    var e = fabriquerPiece(p, null);
    return typeof e.resume === "function" ? e.resume() : String((p && p.type) || "pièce");
  }
