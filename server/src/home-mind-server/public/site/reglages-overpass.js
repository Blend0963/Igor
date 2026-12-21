/* « Overpass de la maison » (croquis 157, planche C) : une carte d'état en lecture seule dans
 * « Réglages d'Igor ». La mise en mots est pure (window.OverpassEtat.lignes, essayée par
 * src/site/reglages-overpass.test.ts) ; le dessin ne se fait que dans la page. */
(function () {
  "use strict";
  var MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  var PAYS = { france: "France", belgium: "Belgique", switzerland: "Suisse", germany: "Allemagne", spain: "Espagne",
    italy: "Italie", luxembourg: "Luxembourg", monaco: "Monaco", andorra: "Andorre", netherlands: "Pays-Bas",
    portugal: "Portugal", "united-kingdom": "Royaume-Uni", austria: "Autriche" };

  function nomPays(p) {
    if (PAYS[p]) return PAYS[p];
    var t = String(p).replace(/-/g, " ");
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function go(n) {
    var r = Math.round(n);
    return r + " Go";
  }
  function dateCourte(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    if (!m) return null;
    var mois = MOIS[Number(m[2]) - 1];
    return mois ? Number(m[3]) + " " + mois + " " + m[1] : null;
  }

  /** e : la réponse de GET …/reglages/overpass ; aujourdhui : "AAAA-MM-JJ" (le jour de la page). */
  function lignes(e, aujourdhui) {
    var out = { lignes: [], disque: null, note: null };
    if (e.repond === null || e.repond === undefined) {
      out.lignes.push({ libelle: "État", valeur: "Pas réglé", ton: "dim" });
      out.note = "Les recherches passent par les serveurs publics.";
    } else if (e.repond) {
      var s = typeof e.ms === "number" ? " · " + (e.ms / 1000).toFixed(1).replace(".", ",") + " s" : "";
      out.lignes.push({ libelle: "État", valeur: "Répond" + s, ton: "ok" });
    } else {
      out.lignes.push({ libelle: "État", valeur: "Ne répond pas", ton: "ko" });
      out.note = "Les recherches passent par les serveurs publics en attendant.";
    }
    var d = dateCourte(e.donnees_du);
    if (d && e.repond) out.lignes.push({ libelle: "Données d'OpenStreetMap", valeur: "du " + d, ton: "" });
    if (Array.isArray(e.pays) && e.pays.length) out.lignes.push({ libelle: "Pays", valeur: e.pays.map(nomPays).join(", "), ton: "" });
    var k = e.disque;
    if (k && typeof k.utilise_go === "number" && typeof k.total_go === "number" && k.total_go > 0) {
      var pct = Math.min(100, Math.max(0, (k.utilise_go / k.total_go) * 100));
      // La place à garder : une base de plus pendant une reconstruction (l'ancienne répond pendant ce temps).
      var reserve = Math.min(100 - pct, pct);
      out.disque = { texte: go(k.utilise_go) + " sur " + go(k.total_go), pct: Math.round(pct), reservePct: Math.round(reserve),
        manque: k.utilise_go * 2 > k.total_go };
    }
    var c = e.construction && /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(e.construction.depuis || "");
    if (c) {
      var quand = c[1] === aujourdhui ? "commencée à " + c[2] : "commencée le " + dateCourte(c[1]) + " à " + c[2];
      out.lignes.push({ libelle: "Construction en cours", valeur: quand, ton: "attente" });
    }
    var p = e.part_maison;
    if (p && e.repond !== null && e.repond !== undefined) {
      var total = p.maison + p.miroir + p.tomtom;
      out.lignes.push({ libelle: "Recherches servies par la maison",
        valeur: total ? Math.round((p.maison / total) * 100) + " % (7 jours)" : "aucune recherche ces 7 jours", ton: "" });
    }
    return out;
  }

  window.OverpassEtat = { lignes: lignes, nomPays: nomPays };

  if (typeof document === "undefined" || !document.getElementById || !document.getElementById("overpass")) return;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, parent, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function jour() { var t = new Date(); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0"); }
  function dessiner(e) {
    var box = $("overpass-etat"); box.textContent = "";
    var l = lignes(e, jour());
    var c = el("div", "c", box);
    l.lignes.forEach(function (x, i) {
      var r = el("div", "ov-l", c);
      el("span", "", r, x.libelle);
      el("span", "ov-v" + (x.ton ? " " + x.ton : ""), r, x.valeur);
      if (i === 0 && l.note) el("div", "m ov-note", c, l.note);
    });
    if (l.disque) {
      var r2 = el("div", "ov-l", c);
      el("span", "", r2, "Disque");
      el("span", "ov-v dim", r2, l.disque.texte);
      var barre = el("div", "ov-barre", c);
      var u = el("i", "", barre); u.style.width = l.disque.pct + "%";
      var res = el("i", "res", barre); res.style.width = l.disque.reservePct + "%";
      el("div", "m", c, l.disque.manque ? "La place manque pour reconstruire : il faut une base de plus pendant la construction."
        : "en clair : la place à garder pour reconstruire (une base de plus pendant la construction)");
    }
    $("overpass").hidden = false;
  }
  fetch("/site/api/reglages/overpass", { credentials: "same-origin" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (e) { if (e && e.ok) dessiner(e); })
    .catch(function () { /* section cachée : la carte n'est pas là */ });
})();
