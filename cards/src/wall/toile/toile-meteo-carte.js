  // ----- la carte météo du mur (croquis 175, mur A) -----
  // La même pour l'accueil et le mur invité : grande température, condition et vent, le ciel au trait à droite, un filet,
  // six heures (`nombre`, quatre sur le mur invité, 0 : aucune, l'onglet Météo a les siennes) avec leur barre de probabilité de pluie, et la teinte du ciel en haut de la carte.
  // Une donnée absente (vent, probabilité) n'est pas montrée. `mt` : le contrat météo d'Igor (GET /toile/meteo).
  var TOILE_METEO_CARTE_CSS = [
    ".meteo-c { position: relative; overflow: hidden; }",
    ".meteo-c .teinte { position: absolute; inset: 0; border-radius: inherit; pointer-events: none; background: radial-gradient(120% 90% at 100% 0%, rgba(var(--ciel, var(--t-c-bleu)), .20), transparent 60%); }",
    ".meteo-c .m-haut { display: flex; align-items: flex-end; gap: 26px; position: relative; margin-top: 14px; }",
    ".meteo-c .m-t { font: 300 132px/0.86 var(--t-num); letter-spacing: -.04em; } .meteo-c .m-t sup { font-size: .42em; vertical-align: top; position: relative; top: .12em; color: var(--t-dim); }",
    ".meteo-c .m-c { line-height: 29px; } .meteo-c .m-c b { display: block; font: 500 32px/38px var(--t-font); } .meteo-c .m-c span { font-size: 24px; color: var(--t-dim); }",
    ".meteo-c .m-haut > svg.i-t { margin-left: auto; font-size: 104px; color: rgb(var(--ciel, var(--t-c-bleu))); stroke-width: 1.3; }",
    ".meteo-c .m-hs { display: grid; grid-template-columns: repeat(6, 1fr); margin-top: 26px; padding-top: 23px; position: relative; " + MATIERE.filet + " }",
    ".meteo-c .m-hs > div { display: flex; flex-direction: column; align-items: center; gap: 9px; font-size: 21px; line-height: 26px; color: var(--t-dim); }",
    ".meteo-c .m-hs svg.i-t { font-size: 34px; color: var(--t-fg); } .meteo-c .m-hs svg.i-t.eau { color: var(--t-blue); } .meteo-c .m-hs b { font: 400 27px var(--t-num); color: var(--t-fg); }",
    ".meteo-c .m-hs i { display: block; width: 44px; height: 5px; border-radius: 3px; overflow: hidden; position: relative; " + MATIERE.creuxFin + " } .meteo-c .m-hs i::after { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: var(--p, 0%); background: var(--t-blue); border-radius: 3px; }"
  ].join("\n");
  // Le pictogramme au trait d'un ciel (les ciels de meteo-doux.js), et sa teinte : ambre au soleil, bleu sinon.
  var METEO_TRAITS = { soleil: "soleil", lune: "lune", peu: "peu", "peu-nuit": "peunuit", nuage: "nuage", brouillard: "brouillard", bruine: "pluie", pluie: "pluie", forte: "pluie",
    neige: "neige", "pluie-neige": "neige", orage: "orage", grele: "grele" };
  function toileMeteoCiel(x) { return meteoDouxCiel(x.code != null ? x.code : x.condition, x.jour); }
  function toileMeteoCarte(carte, zone, mt, nombre) {
    var m = mt.maintenant, ciel = toileMeteoCiel(m), t = Date.now();
    carte.style.setProperty("--ciel", ciel === "soleil" || ciel === "peu" ? "var(--t-c-ambre)" : "var(--t-c-bleu)");
    zone.replaceChildren();
    var haut = el("div", "m-haut", zone);
    var temp = el("div", "m-t", haut, typeof m.temp === "number" && isFinite(m.temp) ? String(Math.round(m.temp)).replace("-", "−") : "–");
    el("sup", "", temp, "°");
    var c = el("div", "m-c", haut);
    el("b", "", c, meteoMurCiel(m.code, m.jour));
    if (typeof m.ventKmh === "number" && isFinite(m.ventKmh)) el("span", "", c, "vent " + Math.round(m.ventKmh) + " km/h");
    toileTrait(METEO_TRAITS[ciel] || "nuage", haut);
    if (nombre === 0) return;
    var heures = (Array.isArray(mt.heures) ? mt.heures : []).filter(function (h) { var d = new Date(h.t).getTime(); return isFinite(d) && d > t - 1800000; }).slice(0, nombre || 6);
    if (!heures.length) return;
    var hs = el("div", "m-hs", zone);
    if (nombre) hs.style.gridTemplateColumns = "repeat(" + nombre + ", 1fr)";
    heures.forEach(function (h) {
      var d = el("div", "", hs, new Date(h.t).getHours() + " h"), k = METEO_TRAITS[toileMeteoCiel(h)] || "nuage";
      var s = toileTrait(k, d);
      if (k === "pluie" || k === "neige" || k === "orage" || k === "grele") s.classList.add("eau");
      el("b", "", d, piecesDeg(h.temp).replace("-", "−"));
      if (typeof h.pluieProba !== "number" || !isFinite(h.pluieProba)) return;
      var p = Math.max(0, Math.min(100, Math.round(h.pluieProba)));
      var i = el("i", "", d); i.style.setProperty("--p", p + "%"); i.setAttribute("role", "img"); i.setAttribute("aria-label", "pluie " + p + " %");
    });
  }
  // La météo en deux mots (croquis 193, en haut de l'accueil) : le ciel, la température, et la pluie annoncée dans les douze
  // heures (la première heure à 50 % ou plus ; s'il pleut déjà, celle où elle s'arrête). Rien d'annoncé : rien de plus.
  function toileMeteoMots(zone, mt) {
    var m = mt.maintenant, ciel = toileMeteoCiel(m), trait = METEO_TRAITS[ciel] || "nuage", t = Date.now(), mots = String(meteoMurCiel(m.code, m.jour) || "").toLowerCase();
    var eau = /^(pluie|neige|orage|grele)$/.test(trait);
    var h = (Array.isArray(mt.heures) ? mt.heures : []).filter(function (x) { var d = new Date(x.t).getTime(); return d > t && d < t + 43200000 && typeof x.pluieProba === "number" && (eau ? x.pluieProba < 30 : x.pluieProba >= 50); })[0];
    if (h) mots += (mots ? ", " : "") + (eau ? "fin vers " : "pluie vers ") + new Date(h.t).getHours() + " h";
    zone.hidden = false; zone.replaceChildren();
    zone.style.setProperty("--ciel", ciel === "soleil" || ciel === "peu" ? "var(--t-c-ambre)" : "var(--t-c-bleu)");
    var r = el("div", "r", zone); toileTrait(trait, r);
    el("span", "t0", r, typeof m.temp === "number" && isFinite(m.temp) ? String(Math.round(m.temp)).replace("-", "−") + "°" : "–");
    el("div", "c", zone, mots);
  }
