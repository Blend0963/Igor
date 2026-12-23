  // ----- l'écran verrouillé et l'écran d'alarme de la toile -----
  // Verrouillé (clé absente, ou plus de nouvelles du site depuis 30 s) : l'heure, la
  // date, l'œil fermé, « Verrouillé ». Rien d'autre, aucun bouton (conception §4).
  // Noir après 60 s sans toucher ; un toucher fait revenir l'heure pour 60 s.
  // Alarme : « ALARME » en plein écran, rouge d'Igor, sans détail.
  var TOILE_VERROU_CSS = [
    ".verrou, .alarme { position: absolute; inset: 0; z-index: 200; }",
    ".verrou { background: #000; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 28px; }",
    ".verrou .h { font-family: var(--t-num); font-weight: 300; font-size: 240px; line-height: 1; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }",
    ".verrou .d { color: var(--t-dim); font-size: 44px; font-weight: 300; }",
    ".verrou .v { display: flex; align-items: center; gap: 20px; margin-top: 80px; color: var(--t-dim); font-size: 40px; font-weight: 300; }",
    ".verrou .oeil { width: 56px; height: 56px; border-width: 5px; opacity: 0.8; }",
    ".verrou .tout { display: contents; }",
    ".verrou .tout > * { transition: opacity 1.5s ease; }",
    ".verrou.noir .tout > * { opacity: 0; }",
    ".alarme { background: linear-gradient(rgba(var(--t-c-rouge), .09), rgba(var(--t-c-rouge), .09)), #000; display: grid; place-items: center; }",
    ".alarme span { color: var(--t-red); font-family: var(--t-font); font-weight: 500; font-size: 220px; letter-spacing: 0.04em; animation: alarme 1.6s ease-in-out infinite; }",
    "@keyframes alarme { 50% { opacity: 0.45; } }",
    "@media (prefers-reduced-motion: reduce) { .alarme span { animation: none; } .verrou .tout > * { transition: none; } }"
  ].join("\n");
  function toileVerrou(parent) {
    var v = el("div", "verrou", parent), tout = el("div", "tout", v);
    var h = el("div", "h", tout), d = el("div", "d", tout), ligne = el("div", "v", tout);
    toileOeil(ligne, true);
    el("span", "", ligne, "Verrouillé");
    v.hidden = true;
    var a = el("div", "alarme", parent);
    el("span", "", a, "ALARME");
    a.hidden = true;
    var tic = null, sommeil = null;
    function heure() {
      var n = new Date();
      h.textContent = hhmm(n);
      d.textContent = n.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
    }
    function reveil() {
      v.classList.remove("noir");
      clearTimeout(sommeil);
      sommeil = setTimeout(function () { v.classList.add("noir"); }, 60000);
    }
    v.addEventListener("pointerdown", reveil);
    return {
      // mode : "verrou", "alarme", ou autre chose (rien des deux).
      montrer: function (mode) {
        var etait = !v.hidden;
        v.hidden = mode !== "verrou";
        a.hidden = mode !== "alarme";
        if (mode === "verrou") {
          heure();
          if (!tic) tic = setInterval(heure, 1000);
          if (!etait) reveil();
        } else {
          clearInterval(tic); tic = null; clearTimeout(sommeil); sommeil = null;
          v.classList.remove("noir");
        }
      }
    };
  }
