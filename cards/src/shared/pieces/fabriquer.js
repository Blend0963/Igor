  // ----- fabriquerPiece : une pièce d'Igor, prête à poser (la toile du mur, un fil du site) -----
  // Contrat v1 (docs/pieces-igor.md) : {id, type, sorte, ref, donnees, boutons} ; l'ancien plan plat de la
  // toile ({type, …champs}) reste lu. Calculatrice, minuteur, tableau et texte sont les pièces natives de
  // la toile (wall/toile/) ; caméra, graphique, home lab et vignette réutilisent les cartes existantes
  // (igor-camera-card, igor-history-card, igor-proxmox-card et igor-docker-card, IgorSite.createCard) ;
  // météo, question, formulaire, graphique-valeurs, appareils et commandes sont dans ce dossier.
  // Un type inconnu : « Cette pièce n'existe pas encore ici » ; rien d'une pièce n'est jamais interprété.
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

  // Les types que cet écran sait dessiner (annoncés par l'en-tête X-Igor-Pieces) et leurs fabriques.
  // Une autre équipe ajoute un type par IgorPieces.enregistrer(type, fabrique), où
  // fabrique(piece, hass, ctx) rend un élément (avec, au mieux, setPiece, resume(), etats(liste), local(cible)).
  var PIECES_FABRIQUES = {};
  function piecesEnregistrer(type, fabrique) {
    if (!/^[a-z][a-z0-9-]{1,30}$/.test(String(type)) || typeof fabrique !== "function") return false;
    PIECES_FABRIQUES[type] = fabrique;
    return true;
  }
  // Une pièce de l'ancien plan plat ({type, expression}, {type: "carte", config}) ou du contrat v1
  // ({id, type, sorte, ref, donnees, boutons}) : ses champs « ref » à plat, pour les pièces natives de la toile.
  function piecesAPlat(piece) {
    var ref = piece.ref && typeof piece.ref === "object" ? piece.ref : piece;
    return Object.assign({}, ref, { type: piece.type, titre: ref.titre || piece.titre });
  }
  function piecesElement(tag, piece, ctx) {
    var node = document.createElement(tag);
    node.setPiece(piece, ctx || {});
    return node;
  }
  // Les fabriques d'Igor (contrat v1, § 4).
  ["calculatrice", "minuteur", "tableau", "texte"].forEach(function (t) {
    piecesEnregistrer(t, function (p) { return piecesElement(TOILE_NATIVES[t], piecesAPlat(p)); });
  });
  ["camera", "graphique", "homelab"].forEach(function (t) {
    piecesEnregistrer(t, function (p, hass) {
      var node = document.createElement("igor-piece-carte");
      node.setAttribute("data-type", t);
      node.setPiece(piecesAPlat(p));
      if (hass) node.hass = hass;
      return node;
    });
  });
  // La vignette : une carte du catalogue du rôle, sa config donnée par le serveur (donnees.config) ;
  // l'ancien format « carte » la portait à plat (config).
  function piecesVignette(p, hass) {
    var cfg = (p.donnees && p.donnees.config) || p.config || (p.ref && p.ref.config);
    var node = document.createElement("igor-piece-carte");
    node.setAttribute("data-type", "carte");
    node.setPiece({ type: "carte", id: (p.ref && p.ref.id) || p.id, config: cfg && typeof cfg === "object" ? cfg : null, titre: p.titre });
    if (hass) node.hass = hass;
    return node;
  }
  piecesEnregistrer("vignette", piecesVignette);
  piecesEnregistrer("carte", piecesVignette);
  // La météo : celle du serveur (contrat v1, donnees) ; l'ancien plan plat ({type: "meteo"}, sans ref)
  // garde la carte météo de la maison.
  piecesEnregistrer("meteo", function (p, hass, ctx) {
    if (!p.ref && !p.donnees) {
      var node = document.createElement("igor-piece-carte");
      node.setAttribute("data-type", "meteo");
      node.setPiece({ type: "meteo" });
      if (hass) node.hass = hass;
      return node;
    }
    return piecesElement("igor-piece-meteo", p, ctx);
  });
  piecesEnregistrer("question", function (p, hass, ctx) { return piecesElement("igor-piece-question", p, ctx); });
  piecesEnregistrer("formulaire", function (p, hass, ctx) { return piecesElement("igor-piece-formulaire", p, ctx); });
  piecesEnregistrer("graphique-valeurs", function (p) { return piecesElement("igor-piece-graphique-valeurs", p); });
  piecesEnregistrer("appareils", function (p, hass, ctx) { return piecesElement("igor-piece-appareils", p, ctx); });
  piecesEnregistrer("commandes", function (p) { return piecesElement("igor-piece-commandes", p); });
  piecesEnregistrer("recette", function (p) { return piecesElement("igor-piece-recette", p); });

  // fabriquerPiece(piece, hass, ctx) : l'élément d'une pièce. ctx (facultatif) : voir pieces-boutons.js,
  // plus meteo(lieu) → l'adresse de la météo d'un lieu. Un type inconnu, ou une fabrique qui échoue :
  // « Cette pièce n'existe pas encore ici ».
  function fabriquerPiece(piece, hass, ctx) {
    piece = piece && typeof piece === "object" ? piece : {};
    var f = Object.prototype.hasOwnProperty.call(PIECES_FABRIQUES, piece.type) ? PIECES_FABRIQUES[piece.type] : null, node = null;
    if (f) { try { node = f(piece, hass, ctx || {}); } catch (e) { igorFault(null, e); node = null; } }
    if (!node || !(node instanceof HTMLElement)) node = piecesElement("igor-piece-absente", piece);
    return node;
  }
  // La sorte d'une pièce (son étiquette) : native (vert), composée (turquoise), question (ambre).
  function piecesSorte(p) {
    if (p && (p.sorte === "native" || p.sorte === "composee" || p.sorte === "question")) return p.sorte;
    var t = p && p.type;
    if (t === "question") return "question";
    return ["texte", "tableau", "graphique-valeurs", "formulaire", "recette", "suivi"].indexOf(t) >= 0 ? "composee" : "native";
  }
  var IgorPieces = {
    enregistrer: piecesEnregistrer,
    fabriquer: fabriquerPiece,
    boutons: piecesDessinerBoutons,
    sorte: piecesSorte,
    // Les types que cet écran dessine, pour l'en-tête X-Igor-Pieces.
    types: function () { return Object.keys(PIECES_FABRIQUES).filter(function (t) { return t !== "carte"; }).sort(); }
  };
  window.IgorPieces = IgorPieces;
  // Le titre d'une pièce, dans sa tête de cadre.
  function toileTitre(piece) {
    var p = piece && piece.ref && typeof piece.ref === "object" ? Object.assign({}, piece.ref, { type: piece.type }) : piece;
    if (piece && piece.titre && piece.ref) return String(piece.titre).slice(0, 60);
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
      case "vignette": return "Carte";
      case "question": return "Question";
      case "formulaire": return String(p.titre || "Formulaire");
      case "graphique-valeurs": return String(p.title || "Graphique");
      case "appareils": return "Appareils";
      case "commandes": return "Commandes";
      case "recette": return String(p.titre || "Recette");
      case "explorer": return "Carte";
      // Le mur autonome : le réseau par VLAN, une tuile par machine, une frise du temps, la fiche d'une tuile.
      case "schema": return "Réseau";
      case "mosaique": return "Home lab";
      case "chronologie": return "Chronologie";
      case "fiche": return String(p.titre || "Fiche");
      // B2 : musique, agenda, listes, page, suivi (pieces-b2.js).
      case "musique": return "Musique";
      case "bibliotheque": return "Bibliothèque";
      case "enceintes": return "Enceintes";
      case "morceau": return String(p.titre || "Morceau");
      case "agenda": return "Agenda";
      case "taches": return "Tâches";
      case "courses": return "Courses";
      case "page": return "Page";
      case "suivi": return String(p.titre || "Suivi");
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
