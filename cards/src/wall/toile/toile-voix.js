  // ===== la voix en grand (0.97.1, croquis 143 « Regard ») =====
  // Pendant un tour dit à l'oreille, c'est l'œil du haut à gauche (celui d'IGOR) qui bouge : il quitte sa place et grandit au
  // milieu de l'écran, « Igor écoute » (il vous regarde et cligne), puis « Igor réfléchit » (ambre, il lève les yeux) avec la
  // phrase entendue ; le voile s'en va, l'œil se pose au-dessus de la phrase d'Igor et parle (la pupille bat) le temps estimé
  // de la dire, passe au vert (« c'est fait »), puis revient à sa place en haut à gauche. Le mur ne reçoit ni le niveau de la
  // voix ni la fin de la lecture : la voix est imitée et la durée estimée d'après la longueur de la phrase.
  // Un seul œil volant (canevas) : sa position est recalculée à chaque image (la page peut défiler sous lui).
  var VOIX_REFLECHIT_MS = 1400; // le temps minimal de « Igor réfléchit » avant de montrer la page
  var VOIX_ECOUTE_MS = 20000;   // une écoute sans suite : l'œil rentre seul
  var VOIX_FAIT_MS = 1600;
  var VOIX_PAR_LETTRE_MS = 60;
  var VOIX_VOL_MS = 650;
  var VOIX_GRAND = 600;         // taille du canevas au milieu (l'œil y fait le quart : 150 px de rayon)
  var VOIX_COULEURS = { ecoute: "#e5323b", reflechit: "#e2a94a", parle: "#e5323b", fait: "#7fc79a", repos: "#e5323b" };
  var TOILE_VOIX_CSS = [
    ".voix-grand { position: fixed; inset: 0; z-index: 850; display: flex; flex-direction: column; align-items: center; padding-top: 300px; background: rgba(12,13,15,0.84); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); animation: fondu 0.35s both; transition: opacity 0.5s; }",
    ".voix-grand .etiquette { font-family: Rubik, Barlow, sans-serif; font-weight: 500; font-size: 30px; letter-spacing: 10px; text-transform: uppercase; color: var(--t-red); }",
    ".voix-grand[data-phase=reflechit] .etiquette { color: var(--t-amber); }",
    ".voix-grand .trou { width: 600px; height: 600px; margin: 20px 0; }",
    ".voix-grand .vous { color: var(--t-dim); font-size: 28px; letter-spacing: 4px; }",
    ".voix-grand .entendu { max-width: 900px; margin-top: 16px; text-align: center; font-size: 58px; font-weight: 300; line-height: 1.25; color: var(--t-fg); }",
    ".voix-grand .entendu.vide { color: var(--t-mute); }",
    ".voix-grand.part { opacity: 0; }",
    ".voix-oeil { position: fixed; z-index: 851; pointer-events: none; left: 0; top: 0; }",
    ".voix-place { flex: none; align-self: center; width: 200px; height: 200px; }",
    ".haut .oeil.voix-parti { visibility: hidden; }"
  ].join("\n");
  // Une « voix » imitée, régulière : de quoi faire battre la pupille.
  function voixNiveau(s, i) {
    var w = function (k) { return Math.PI * 2 * k / 4; };
    var v = 0.5 + 0.25 * Math.sin(w(3) * s + i * 0.7) + 0.2 * Math.sin(w(7) * s + i * 1.9) + 0.15 * Math.sin(w(11) * s + i * 0.3);
    return Math.max(0, Math.min(1, v)) * (0.6 + 0.4 * Math.abs(Math.sin(w(2) * s)));
  }
  // L'œil « Regard » au centre (x, y), de rayon r, à l'instant s (secondes). `lueur` (0 à 1) : la force du halo.
  function voixRegard(g, phase, s, x, y, r, lueur) {
    var coul = VOIX_COULEURS[phase] || VOIX_COULEURS.ecoute, TAU = Math.PI * 2;
    var force = (phase === "parle" ? 0.15 + 0.3 * voixNiveau(s, 2) : phase === "fait" ? 0.3 : phase === "repos" ? 0 : 0.2) * lueur;
    if (force > 0.01) {
      var halo = g.createRadialGradient(x, y, r * 0.5, x, y, r * 2);
      halo.addColorStop(0, coul + Math.round(force * 255).toString(16).padStart(2, "0")); halo.addColorStop(1, coul + "00");
      g.fillStyle = halo; g.beginPath(); g.arc(x, y, r * 2, 0, TAU); g.fill(); // r * 2 : tient dans le canevas
    }
    var px = 0, py = 0, pr = 1 / 3, haut = 1, rr = r;
    if (phase === "ecoute") {
      // Il vous regarde, la pupille glisse un peu, et il cligne toutes les 2,8 s.
      px = r * 0.12 * Math.sin(TAU * s / 8); pr = 0.5 + 0.05 * Math.sin(TAU * s / 2);
      haut = 1 - 0.92 * Math.exp(-Math.pow(((s % 2.8) - 1.9) / 0.07, 2));
    } else if (phase === "reflechit") {
      var a = -Math.PI / 2 + 0.9 * Math.sin(TAU * s / 4);
      px = Math.cos(a) * r * 0.22; py = Math.sin(a) * r * 0.22; pr = 0.38;
    } else if (phase === "parle") {
      var v = voixNiveau(s, 2); rr = r * (1 + 0.05 * v); pr = 0.38 + 0.25 * v;
    } else if (phase === "fait") pr = 0.35;
    g.save(); g.translate(x, y); g.scale(1, haut);
    // Au repos, les proportions de l'œil du haut (36 px, bord 4, pupille 12) : il rentre à sa place sans changer de forme.
    var bord = phase === "repos" ? rr * 2 / 9 : rr * 0.3;
    g.lineWidth = bord; g.strokeStyle = coul; g.beginPath(); g.arc(0, 0, rr - bord / 2, 0, TAU); g.stroke();
    g.fillStyle = coul; g.beginPath(); g.arc(px, py, rr * pr, 0, TAU); g.fill();
    if (phase === "fait") {
      g.strokeStyle = "#16181b"; g.lineWidth = r * 0.1; g.lineCap = "round"; g.lineJoin = "round";
      g.beginPath(); g.moveTo(-r * 0.18, 0); g.lineTo(-r * 0.05, r * 0.13); g.lineTo(r * 0.2, -r * 0.15); g.stroke();
    }
    g.restore();
  }
  // ----- les places de l'œil : {x, y, s} = centre et taille du canevas (l'œil y a un rayon de s / 4) -----
  function voixLogo(t) { return t.haut && t.haut.querySelector(".oeil"); }
  function voixAuLogo(t) {
    var o = voixLogo(t), b = o && o.getBoundingClientRect();
    if (!b || !b.width) return { x: 40, y: 40, s: 72 };
    return { x: b.left + b.width / 2, y: b.top + b.height / 2, s: b.width * 2 };
  }
  function voixAuMilieu(t) {
    var trou = t.voix && t.voix.voile && t.voix.voile.querySelector(".trou"), b = trou && trou.getBoundingClientRect();
    if (!b || !b.width) return { x: innerWidth / 2, y: innerHeight * 0.4, s: VOIX_GRAND };
    return { x: b.left + b.width / 2, y: b.top + b.height / 2, s: b.width };
  }
  function voixSurLaPage(t) {
    var p = t.voix && t.voix.place, b = p && p.isConnected && p.getBoundingClientRect();
    if (!b || !b.width) return voixAuLogo(t);
    return { x: b.left + b.width / 2, y: b.top + b.height / 2, s: b.width };
  }
  function voixPlace(t) {
    var v = t.voix;
    if (v.place && v.place.isConnected) return;
    if (!t.phrase || !t.phrase.parentNode) return;
    v.place = el("div", "voix-place", null);
    t.phrase.parentNode.insertBefore(v.place, t.phrase);
  }
  // ----- l'œil volant -----
  function voixDemarrer(t) {
    if (t.voix) return t.voix;
    var parent = t.fenetres && t.fenetres.racine && t.fenetres.racine.parentNode;
    if (!parent) return null;
    var c = el("canvas", "voix-oeil", parent);
    var v = { canevas: c, g: c.getContext && c.getContext("2d"), phase: "repos", t0: Date.now(), minuteurs: [] };
    t.voix = v;
    v.ici = voixAuLogo(t); v.de = v.ici; v.vers = function () { return voixAuLogo(t); }; v.debut = Date.now(); v.duree = 1;
    var logo = voixLogo(t); if (logo) logo.classList.add("voix-parti");
    var image = function () {
      if (t.voix !== v) return;
      var p = Math.min(1, (Date.now() - v.debut) / v.duree), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      var b = v.vers();
      v.ici = { x: v.de.x + (b.x - v.de.x) * e, y: v.de.y + (b.y - v.de.y) * e, s: v.de.s + (b.s - v.de.s) * e };
      var s = Math.max(8, Math.round(v.ici.s));
      if (c.width !== s * 2) { c.width = s * 2; c.height = s * 2; c.style.width = s + "px"; c.style.height = s + "px"; }
      c.style.transform = "translate(" + Math.round(v.ici.x - s / 2) + "px," + Math.round(v.ici.y - s / 2) + "px)";
      if (v.g) {
        v.g.setTransform(2, 0, 0, 2, 0, 0); v.g.clearRect(0, 0, s, s);
        // Près du logo (petit), l'œil perd son halo.
        voixRegard(v.g, v.phase, (Date.now() - v.t0) / 1000, s / 2, s / 2, s / 4, Math.max(0, Math.min(1, (s - 90) / 200)));
      }
      if (v.fini && p >= 1) { voixFinir(t, v); return; }
      requestAnimationFrame(image);
    };
    requestAnimationFrame(image);
    return v;
  }
  function voixAller(v, vers, duree) { v.de = v.ici; v.vers = vers; v.debut = Date.now(); v.duree = duree || VOIX_VOL_MS; }
  function voixPhase(t, phase) {
    var v = t.voix; if (!v) return;
    v.phase = phase; v.canevas.dataset.etat = phase;
    if (v.voile) { v.voile.dataset.phase = phase; v.etiquette.textContent = phase === "reflechit" ? "Igor réfléchit" : "Igor écoute"; }
  }
  function voixMinuteur(t, ms, f) { var v = t.voix; if (v) v.minuteurs.push(setTimeout(function () { if (t.voix === v) f(v); }, ms)); }
  function voixSansMinuteurs(v) { v.minuteurs.forEach(clearTimeout); v.minuteurs = []; }
  // Le voile du milieu (étiquette, trou pour l'œil, phrase entendue), sous l'œil.
  function voixVoile(t) {
    var v = t.voix;
    if (v.voile && v.voile.isConnected) return v.voile;
    var voile = el("div", "voix-grand", null);
    v.canevas.parentNode.insertBefore(voile, v.canevas);
    voile.setAttribute("role", "status");
    v.etiquette = el("div", "etiquette", voile);
    el("div", "trou", voile);
    el("div", "vous", voile, "VOUS");
    v.entendu = el("div", "entendu vide", voile, "…");
    v.voile = voile;
    return voile;
  }
  function voixSansVoile(v) {
    var voile = v.voile; v.voile = null;
    if (!voile) return;
    voile.classList.add("part");
    setTimeout(function () { voile.remove(); }, 520);
  }
  // L'œil rentre à sa place, puis le logo reprend la main.
  function voixRentrer(t, duree) {
    var v = t.voix; if (!v) return;
    voixSansMinuteurs(v); voixSansVoile(v);
    if (v.place) { v.place.remove(); v.place = null; }
    v.phase = "repos"; v.canevas.dataset.etat = "repos";
    voixAller(v, function () { return voixAuLogo(t); }, duree);
    v.fini = true;
  }
  function voixFinir(t, v) {
    if (t.voix === v) t.voix = null;
    v.canevas.remove();
    if (v.voile) v.voile.remove();
    var logo = voixLogo(t); if (logo && !t.voix) logo.classList.remove("voix-parti");
  }
  // ----- ce que dit le tour vocal (toile-vocal.js) -----
  // « Igor » entendu.
  function toileVoixEcoute(t) {
    var v = voixDemarrer(t); if (!v) return;
    v.fini = false; voixSansMinuteurs(v);
    voixVoile(t);
    v.entendu.textContent = "…"; v.entendu.className = "entendu vide";
    voixPhase(t, "ecoute");
    voixAller(v, function () { return voixAuMilieu(t); });
    voixMinuteur(t, VOIX_ECOUTE_MS, function () { voixRentrer(t); });
  }
  // La phrase entendue : Igor réfléchit, puis le voile s'en va et l'œil se pose au-dessus de la phrase d'Igor.
  function toileVoixReflechit(t, q) {
    var v = voixDemarrer(t); if (!v) return;
    v.fini = false; voixSansMinuteurs(v);
    voixVoile(t);
    v.entendu.textContent = q; v.entendu.className = "entendu";
    voixPhase(t, "reflechit");
    voixAller(v, function () { return voixAuMilieu(t); });
    voixMinuteur(t, VOIX_REFLECHIT_MS, function (v) {
      voixSansVoile(v);
      voixPlace(t);
      voixAller(v, function () { return voixSurLaPage(t); });
    });
  }
  // La réponse publiée : l'œil parle au-dessus de la phrase d'Igor, le temps estimé de la dire, « c'est fait », puis il rentre.
  function toileVoixParle(t, phrase) {
    var v = voixDemarrer(t); if (!v) return;
    v.fini = false; voixSansMinuteurs(v); voixSansVoile(v);
    voixPlace(t);
    voixPhase(t, "parle");
    voixAller(v, function () { return voixSurLaPage(t); });
    var n = typeof phrase === "string" ? phrase.length : 0;
    var duree = Math.max(2000, Math.min(20000, n * VOIX_PAR_LETTRE_MS));
    voixMinuteur(t, duree, function () { voixPhase(t, "fait"); });
    voixMinuteur(t, duree + VOIX_FAIT_MS, function () { voixRentrer(t); });
  }
  // « Tais-toi », un échec : l'œil rentre aussitôt.
  function toileVoixArret(t) {
    voixRentrer(t, 350);
  }
