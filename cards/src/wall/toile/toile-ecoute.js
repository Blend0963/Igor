  // ===== la zone d'écoute A2 : la pilule « Demander à Igor » s'étire (croquis 168, style S1 « Liquide ») =====
  // Remplace le voile plein écran de toile-voix.js (croquis 165 : il mangeait tous les touchers et ne s'arrêtait pas).
  // « Igor » entendu : la barre du bas se dissout (260 ms : flou 8 px, fondu, −24 px), le mur passe derrière la vitre
  // (toile-vitre.js, 16 px, voile 40 %, 0,98, 420 ms) et la pilule s'étire en zone d'écoute sur un ressort (480 ms,
  // ζ 0,72, ω 16, ≈ 4 % de dépassement). La zone est rouge : l'œil, « IGOR ÉCOUTE », l'étiquette de la voix (B2,
  // croquis 169) quand le site la donne, l'onde, les mots ; × annule. Puis « IGOR RÉFLÉCHIT » (ambre, trois points).
  // Quand Igor répond, la vitre se lève (la réponse se lit sur la page) et la zone devient « IGOR RÉPOND » avec un grand
  // ■ Stop. SEULE la zone arrête Igor (un toucher dessus, sur × ou sur Stop : POST /toile/arreter) ; un toucher ailleurs
  // fait ce qu'il fait d'habitude. Après Stop, la réponse s'en va avec la zone (« Arrêté » reste 1,5 s dans la pilule).
  // En discussion (croquis 160), la zone reste ouverte, verte, sur une vitre plus légère (8 px, 22 %), avec « Finir ».
  // On ne fait bouger que transform, opacity et clip-path ; l'onde est UN canevas. Mouvement réduit : fondus de 150 ms.
  // Le mur ne reçoit ni la voix ni la fin de la lecture : l'onde ne se dessine que si le site donne `niveau_micro`
  // (jamais imitée : règle du 21 déc. 2026) et la durée de la réponse est estimée d'après sa longueur.
  var ECOUTE_MORPH_MS = 480, ECOUTE_RETOUR_MS = 500, ECOUTE_LIBELLE_MS = 1500, ECOUTE_MAX_MS = 20000, ECOUTE_FAIT_MS = 1600, ECOUTE_PLAFOND_MS = 25000;
  var ECOUTE_HAUTEURS = { ecoute: 316, reflechit: 316, parle: 250, discussion: 296 }, ECOUTE_SOBRE_H = { ecoute: 128, discussion: 164 };
  // L'étiquette B2 : un insigne rond (l'initiale) et le prénom seul ; `locuteur` vient de /toile/etat (null : rien).
  function ecouteEtiquette(locuteur) {
    if (!locuteur || typeof locuteur !== "object") return null;
    var e = locuteur.etat;
    if (e !== "reconnu" && e !== "incertain" && e !== "inconnu") return null;
    var nom = typeof locuteur.nom === "string" ? locuteur.nom.trim().slice(0, 22) : "";
    if (e === "inconnu") return { initiale: "?", texte: "VOIX INCONNUE", classe: "inconnu" };
    var haut = nom.toLocaleUpperCase("fr-FR");
    if (e === "reconnu") return { initiale: haut ? haut.charAt(0) : "?", texte: haut || "VOIX RECONNUE", classe: "reconnu" };
    return { initiale: haut ? haut.charAt(0) : "?", texte: haut ? haut + " ?" : "VOIX INCERTAINE", classe: "incertain" };
  }
  // Ce que la zone montre, selon la phase du tour vocal (toile-vocal.js) et la discussion.
  function ecouteEtat(phase, discussion) {
    if (phase === "ecoute") return "ecoute";
    if (phase === "demande") return "reflechit";
    if (phase === "fin") return "parle";
    return discussion ? "discussion" : "repos";
  }
  // La durée imitée de la voix d'Igor : 60 ms par lettre, entre 2 et 20 s.
  function ecouteParleMs(phrase) {
    var n = typeof phrase === "string" ? phrase.length : 0;
    return Math.max(2000, Math.min(20000, n * 60));
  }
  var TOILE_ECOUTE_CSS = [
    ".ecoute { position: absolute; left: 24px; right: 24px; bottom: 24px; z-index: 160; color: var(--t-fg); touch-action: manipulation; }",
    ".ecoute .fond { position: absolute; inset: 0; border-radius: 56px; --c: var(--t-c-rouge); " + MATIERE.flottantCouleur + " will-change: clip-path;",
    "  transition: clip-path " + ECOUTE_MORPH_MS + "ms " + (typeof vitreRessort === "function" ? vitreRessort(ECOUTE_MORPH_MS, 0.72, 16) : "ease-out") + ", background-color 300ms ease, box-shadow 300ms ease; }",
    ".ecoute.rentre .fond { transition: clip-path " + ECOUTE_RETOUR_MS + "ms " + (typeof vitreRessort === "function" ? vitreRessort(ECOUTE_RETOUR_MS, 0.72, 16) : "ease-out") + ", background-color 150ms ease, box-shadow 150ms ease; }",
    // La matière (croquis 175, planche D) : la zone est un verre flottant, opaque, teinté par son état (pièce commune
    // `flottantCouleur`) : rouge quand Igor écoute, ambre quand il réfléchit, vert en discussion ; neutre (`flottantDense`)
    // quand il répond ou s'arrête, où seuls l'œil et « Stop » sont rouges. Mouvements et dispositions inchangés.
    ".ecoute[data-etat=reflechit] .fond { --c: var(--t-c-ambre); }",
    ".ecoute[data-etat=parle] .fond, .ecoute[data-etat=arrete] .fond { " + MATIERE.flottantDense + " }",
    ".ecoute[data-etat=discussion] .fond { --c: var(--t-c-vert); }",
    ".ecoute .contenu { position: absolute; inset: 0; opacity: 0; transition: opacity 220ms ease 260ms; }",
    ".ecoute.ouverte .contenu { opacity: 1; } .ecoute.rentre .contenu { opacity: 0; transition: opacity 150ms ease; }",
    ".ecoute .oz { position: absolute; left: 34px; top: 28px; width: 60px; height: 60px; border-radius: 50%; color: var(--t-red); border: 6px solid currentColor; display: grid; place-items: center; transition: transform " + ECOUTE_MORPH_MS + "ms cubic-bezier(.2,.8,.2,1), border-color 300ms; transform-origin: 0 0; }",
    ".ecoute .oz i { width: 20px; height: 20px; border-radius: 50%; background: currentColor; transition: background 300ms; }",
    // 0.103.0 : une voix est entendue par l'oreille (`voix.entend`) : la pupille s'ouvre. Un fait, pas une onde.
    ".ecoute .oz i { will-change: transform; } .ecoute.entend .oz i { transform: scale(1.6); transition: transform 160ms cubic-bezier(.2,.8,.2,1), background 300ms; }",
    ".ecoute .oz i { transition: transform 420ms cubic-bezier(.2,.8,.2,1), background 300ms; }",
    ".ecoute[data-etat=reflechit] .oz { color: var(--t-amber); } .ecoute[data-etat=arrete] .oz { color: var(--t-dim); }",
    ".ecoute[data-etat=discussion] .oz { color: var(--t-green); }",
    ".ecoute .oz::after { content: ''; position: absolute; inset: -6px; border-radius: 50%; border: 3px solid currentColor; opacity: 0; animation: ecoute-anneau 1.2s ease-out infinite; }",
    // Croquis 176 : l'œil respire tant qu'Igor écoute et que personne ne parle (l'état vient de l'oreille), une fois la zone étirée. Autour de lui,
    // l'anneau et la pupille qui suit la voix restent comme avant.
    ".ecoute.ouverte[data-etat=ecoute]:not(.entend) .oz { animation: m-respire 3.6s ease-in-out " + ECOUTE_MORPH_MS + "ms infinite; }",
    ".ecoute[data-etat=reflechit] .oz::after, .ecoute[data-etat=arrete] .oz::after { animation: none; }",
    "@keyframes ecoute-anneau { from { opacity: 0.6; transform: scale(1); } to { opacity: 0; transform: scale(1.9); } }",
    ".ecoute .tete { position: absolute; left: 112px; right: 130px; top: 24px; height: 80px; display: flex; align-items: center; gap: 18px; }",
    ".ecoute .lab { font: 500 26px var(--t-num); letter-spacing: 7px; text-transform: uppercase; white-space: nowrap; }",
    ".ecoute[data-etat=parle] .lab { color: var(--t-red); } .ecoute[data-etat=discussion] .lab { color: var(--t-green); } .ecoute[data-etat=reflechit] .lab { color: var(--t-amber); }",
    // L'étiquette B2 : l'insigne (turquoise reconnu, pointillé ambre incertain, gris « ? » inconnu) et le prénom.
    ".ecoute .qui { display: flex; align-items: center; gap: 12px; animation: fondu 0.3s both; } .ecoute .qui[hidden] { display: none; }",
    ".ecoute .insigne { width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; font: 600 28px var(--t-num); background: var(--t-teal); color: var(--t-choisi-fg); flex: none; }",
    ".ecoute .qui.incertain .insigne { background: transparent; color: var(--t-amber); border: 3px dashed var(--t-amber); }",
    ".ecoute .qui.inconnu .insigne { " + MATIERE.creux + " color: var(--t-fg); }",
    ".ecoute .qui span { font: 500 22px var(--t-num); letter-spacing: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 300px; }",
    ".ecoute .croix { position: absolute; right: 22px; top: 20px; width: 88px; height: 88px; border-radius: 50%; " + MATIERE.segmentChoisi + " font: 300 52px var(--t-font); line-height: 1; padding: 0; }",
    ".ecoute .onde { position: absolute; left: 40px; top: 118px; width: calc(100% - 80px); height: 90px; transition: opacity 120ms; }",
    ".ecoute .mots { position: absolute; left: 40px; right: 40px; top: 224px; font: 300 46px var(--t-font); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".ecoute .mots.vide { color: var(--t-dim); } .ecoute .mots .curs { display: inline-block; width: 4px; height: 46px; background: currentColor; vertical-align: -7px; margin-left: 6px; animation: pouls 1s steps(1) infinite; }",
    ".ecoute .points { position: absolute; left: 50%; top: 152px; transform: translateX(-50%); display: none; gap: 22px; }",
    ".ecoute .points i { width: 22px; height: 22px; border-radius: 50%; background: var(--t-amber); animation: ecoute-saute 0.9s ease-in-out infinite; } .ecoute .points i:nth-child(2) { animation-delay: .15s; } .ecoute .points i:nth-child(3) { animation-delay: .3s; }",
    "@keyframes ecoute-saute { 50% { transform: translateY(-8px); } }",
    // Retours du 21 déc. : le mur n'entend pas la voix ; sans niveau du micro, ni onde imitée ni « … » : la zone reste basse.
    ".ecoute.sobre .onde, .ecoute.sobre .mots { display: none; }",
    ".ecoute[data-etat=reflechit] .points { display: flex; } .ecoute[data-etat=reflechit] .onde { opacity: 0; } .ecoute[data-etat=reflechit] .mots .curs { display: none; }",
    ".ecoute .stop { position: absolute; left: 30px; right: 30px; bottom: 30px; height: 120px; border-radius: 60px; " + MATIERE.danger + " display: none; align-items: center; justify-content: center; gap: 22px; font: 600 44px var(--t-font); }",
    ".ecoute .stop i, .ecoute .finir i, .ecoute .arret i { display: inline-block; width: 34px; height: 34px; border-radius: 7px; background: currentColor; }",
    ".ecoute[data-etat=parle] .stop { display: flex; } .ecoute[data-etat=parle] .onde, .ecoute[data-etat=parle] .mots, .ecoute[data-etat=parle] .croix { display: none; }",
    ".ecoute .finir { position: absolute; right: 22px; top: 20px; height: 88px; padding: 0 34px; border-radius: 44px; --c: var(--t-c-vert); " + MATIERE.actif + " display: none; align-items: center; gap: 14px; font: 600 32px var(--t-font); }",
    ".ecoute .finir i { width: 24px; height: 24px; border-radius: 5px; }",
    ".ecoute .trainee { position: absolute; left: 40px; right: 40px; bottom: 26px; height: 8px; border-radius: 4px; " + MATIERE.creuxFin + " overflow: hidden; display: none; } .ecoute .trainee i { display: block; height: 100%; background: var(--t-green); }",
    ".ecoute[data-etat=discussion] .finir { display: flex; } .ecoute[data-etat=discussion] .trainee { display: block; } .ecoute[data-etat=discussion] .croix { display: none; }",
    ".ecoute[data-etat=discussion] .onde { top: 108px; } .ecoute[data-etat=discussion] .mots { top: 186px; }",
    // « Arrêté » ou « Annulé », dans la pilule, pendant 1,5 s.
    ".ecoute .arret { position: absolute; display: none; align-items: center; justify-content: center; gap: 16px; font: 500 30px var(--t-font); color: var(--t-fg); }",
    ".ecoute .arret i { width: 26px; height: 26px; border-radius: 6px; }",
    ".ecoute[data-etat=arrete] .arret { display: flex; } .ecoute[data-etat=arrete] .contenu { opacity: 0; }",
    // La barre se dissout pendant que la zone est là.
    ".barre { transition: opacity 260ms cubic-bezier(.2,.8,.2,1), transform 260ms cubic-bezier(.2,.8,.2,1), filter 260ms; }",
    ".barre.ecoute-partie { opacity: 0; transform: translateY(24px); filter: blur(8px); pointer-events: none; }",
    ".barre.ecoute-revient { transition-duration: 350ms; transition-delay: 200ms; }",
    "@media (prefers-reduced-motion: reduce) { .ecoute .fond, .ecoute.rentre .fond { transition: opacity 150ms, background-color 150ms; } .ecoute .oz, .ecoute .oz i, .ecoute.entend .oz i { transition: none; } .ecoute .oz::after, .ecoute .points i, .ecoute .mots .curs { animation: none; }",
    "  .ecoute .contenu { transition: opacity 150ms; } .barre { transition: opacity 150ms; } .barre.ecoute-partie { transform: none; filter: none; } }"
  ].join("\n");
  // `t` : la toile (r, barre, vitre, poster, api, accueil, discussion…).
  function toileZoneEcoute(t) {
    var zone = null, etat = "repos", minuteurs = [], dessin = null, pilule = null, niveau = null, locuteur = null;
    var discussion = { actif: false, jusqua: undefined }, parleFini = null;
    // Les deux signaux de l'oreille (`voix` dans /toile/etat, null d'une oreille d'avant) : `entend` ouvre la pupille,
    // `dit` tient « Igor répond » tant que sa voix sort. `ditVu` : sa voix a été entendue pendant ce tour.
    // `voixVue` : cette oreille a déjà parlé au mur (la relecture rapide part alors dès l'ouverture de la zone).
    var voix = null, ditVu = false, relecture = null, voixVue = false;
    // Pendant que la zone est ouverte, le mur relit l'état deux fois par seconde (la pupille doit suivre la voix).
    function relire(oui) {
      if (oui && (voix || voixVue) && !relecture && typeof t.sonder === "function") relecture = setInterval(function () { t.sonder(); }, 500);
      else if (!oui && relecture) { clearInterval(relecture); relecture = null; }
    }
    function suivreVoix() {
      if (!zone) return;
      zone.classList.toggle("entend", !!(voix && voix.entend) && (etat === "ecoute" || etat === "discussion"));
      if (voix) voixVue = true;
      relire(etat !== "repos" && etat !== "arrete");
      // L'oreille ne dit plus rien (le cœur a redémarré, elle s'est tue) alors que sa voix sortait : comme une fin.
      if (!voix) { if (ditVu && etat === "parle" && !zone.dataset.finit) { zone.dataset.finit = "1"; sansMinuteurs(); minuteur(ECOUTE_FAIT_MS, function () { rentrer(null); }); } return; }
      if (voix.dit && (etat === "reflechit" || etat === "parle")) ditVu = true;
      // Sa voix commence avant la fin du tour (la réponse est dite au fil de l'écriture) : « Igor répond » dès maintenant.
      if (voix.dit && etat === "reflechit") montrer("parle");
      // Sa voix a fini : la zone se ferme juste après, quelle que soit la durée estimée.
      else if (!voix.dit && ditVu && etat === "parle" && !zone.dataset.finit) { zone.dataset.finit = "1"; sansMinuteurs(); minuteur(ECOUTE_FAIT_MS, function () { rentrer(null); }); }
    }
    function reduit() { try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }
    function minuteur(ms, f) { minuteurs.push(setTimeout(f, ms)); }
    function sansMinuteurs() { minuteurs.forEach(clearTimeout); minuteurs = []; }
    // La pilule de la barre, en coordonnées du mur (lue avant que la barre ne parte).
    function lirePilule() {
      var b = t.barre && t.barre.demande, h = t.getBoundingClientRect ? t.getBoundingClientRect() : { left: 0, top: 0 };
      if (!b || t.barre.el.classList.contains("ecoute-partie") || t.barre.el.hidden) return pilule;
      var rb = b.getBoundingClientRect();
      if (!rb.width) return pilule;
      pilule = { x: rb.left - h.left, y: rb.top - h.top, w: rb.width, h: rb.height };
      return pilule;
    }
    // La découpe qui ramène la zone à la pilule (inset … round R).
    function decoupePilule() {
      var p = pilule, z = zone && zone.getBoundingClientRect(), h = t.getBoundingClientRect ? t.getBoundingClientRect() : { left: 0, top: 0 };
      if (!p || !z || !z.width) return "inset(calc(100% - 96px) 0 0 calc(100% - 300px) round 48px)";
      var zx = z.left - h.left, zy = z.top - h.top;
      var haut = Math.max(0, p.y - zy), gauche = Math.max(0, p.x - zx), droite = Math.max(0, zx + z.width - (p.x + p.w)), bas = Math.max(0, zy + z.height - (p.y + p.h));
      return "inset(" + Math.round(haut) + "px " + Math.round(droite) + "px " + Math.round(bas) + "px " + Math.round(gauche) + "px round " + Math.round(p.h / 2) + "px)";
    }
    function construire() {
      zone = el("div", "ecoute", t.r);
      zone.setAttribute("role", "status");
      zone.fond = el("div", "fond", zone);
      var c = el("div", "contenu", zone);
      zone.oz = el("span", "oz", c); el("i", "", zone.oz);
      var tete = el("div", "tete", c);
      zone.lab = el("span", "lab", tete);
      zone.qui = el("span", "qui", tete); zone.qui.hidden = true;
      zone.insigne = el("b", "insigne", zone.qui); zone.quiT = el("span", "", zone.qui);
      zone.croix = el("button", "croix", c, "×"); zone.croix.type = "button"; zone.croix.setAttribute("aria-label", "Annuler");
      zone.onde = el("canvas", "onde", c);
      zone.points = el("div", "points", c); el("i", "", zone.points); el("i", "", zone.points); el("i", "", zone.points);
      zone.mots = el("div", "mots vide", c);
      zone.stop = el("button", "stop", c); zone.stop.type = "button"; el("i", "", zone.stop); zone.stop.appendChild(document.createTextNode("Stop"));
      zone.finir = el("button", "finir", c); zone.finir.type = "button"; el("i", "", zone.finir); zone.finir.appendChild(document.createTextNode("Finir"));
      zone.trainee = el("div", "trainee", c); zone.traineeI = el("i", "", zone.trainee);
      zone.arret = el("div", "arret", zone); el("i", "", zone.arret); zone.arretT = el("span", "", zone.arret);
      // Seule la zone arrête Igor : un toucher n'importe où sur elle (ou ×, ou Stop) ; en discussion, seul « Finir ».
      zone.addEventListener("click", function (e) {
        e.stopPropagation();
        if (etat === "discussion") { if (e.target.closest && e.target.closest(".finir") && t.discussion && t.discussion.finir) t.discussion.finir(); return; }
        if (etat === "ecoute" || etat === "reflechit") arreter("Annulé");
        else if (etat === "parle") arreter("Arrêté");
      });
      return zone;
    }
    // L'onde : 44 barres sur un canevas, imitées (ou au niveau du micro s'il est donné) ; une barre fixe en mouvement réduit.
    function onde() {
      var cv = zone && zone.onde;
      if (!cv || !cv.getContext) return;
      var g = cv.getContext("2d"), w = cv.clientWidth || 952, h = 90;
      if (cv.width !== w) { cv.width = w; cv.height = h; }
      g.clearRect(0, 0, w, h);
      var s = Date.now(), coul = etat === "discussion" ? "#7fc79a" : "#fff", fixe = reduit();
      // Jamais imitée (règle du 21 déc. 2026) : sans niveau du micro venu du site, rien n'est dessiné.
      if (!(typeof niveau === "number" && isFinite(niveau))) { dessin = null; return; }
      var amp = 0.2 + 0.8 * Math.max(0, Math.min(1, niveau));
      g.fillStyle = coul;
      for (var i = 0; i < 44; i++) {
        var n = 0.5 + 0.3 * Math.sin(i * 0.9 + s / 170) + 0.2 * Math.sin(i * 2.3 - s / 110) + 0.12 * Math.sin(i * 5.1 + s / 60);
        n = Math.max(0.1, Math.min(1, n)) * (0.5 + 0.5 * Math.abs(Math.sin(i * 0.33 + s / 400)));
        var bh = fixe ? 10 : Math.max(8, 86 * n * amp), x = 2 + i * (w - 14) / 43;
        g.beginPath();
        if (g.roundRect) g.roundRect(x, (h - bh) / 2, 10, bh, 5); else g.rect(x, (h - bh) / 2, 10, bh);
        g.fill();
      }
      if (fixe) return;
      dessin = requestAnimationFrame(onde);
    }
    function ondeArret() { if (dessin) cancelAnimationFrame(dessin); dessin = null; }
    // Sans niveau du micro, l'écoute n'a ni onde ni mots à montrer : la zone garde l'œil, le libellé et ×.
    function sobriete() {
      if (!zone) return;
      var sobre = (etat === "ecoute" || etat === "discussion") && !(typeof niveau === "number" && isFinite(niveau));
      zone.classList.toggle("sobre", sobre);
      zone.style.height = (sobre ? ECOUTE_SOBRE_H[etat] : ECOUTE_HAUTEURS[etat] || ECOUTE_HAUTEURS.ecoute) + "px";
      if (sobre) ondeArret(); else if ((etat === "ecoute" || etat === "discussion") && !dessin) onde();
    }
    function etiquette() {
      if (!zone) return;
      var e = (etat === "ecoute" || etat === "reflechit") ? ecouteEtiquette(locuteur) : null;
      zone.qui.hidden = !e;
      if (!e) return;
      zone.qui.className = "qui " + e.classe;
      zone.insigne.textContent = e.initiale; zone.quiT.textContent = e.texte;
    }
    function traineeDessiner() {
      if (!zone || etat !== "discussion") return;
      var r = typeof discussion.jusqua === "number" ? Math.max(0, Math.min(1, (discussion.jusqua - Date.now()) / 120000)) : 1;
      zone.traineeI.style.width = Math.round(r * 1000) / 10 + "%";
    }
    // La vitre derrière la zone : forte à l'écoute, légère en discussion (sauf sur une réponse à lire), aucune pendant la réponse.
    function vitre() {
      if (!t.vitre) return;
      if (etat === "ecoute" || etat === "reflechit") t.vitre.ouvrir("ecoute", { niveau: "igor", nets: [zone], barre: "cache", passe: true });
      else if (etat === "discussion" && t.mode !== "toile") t.vitre.ouvrir("ecoute", { niveau: "discussion", nets: [zone], barre: "cache", passe: true });
      else t.vitre.fermer("ecoute");
    }
    // Ouvre (ou change) la zone vers `nouvel` état.
    function montrer(nouvel) {
      sansMinuteurs();
      var neuve = !zone || !zone.isConnected || zone.classList.contains("rentre") || etat === "repos" || etat === "arrete";
      if (neuve) {
        lirePilule();
        if (zone && zone.isConnected) zone.remove();
        construire();
      }
      etat = nouvel;
      zone.dataset.etat = nouvel;
      sobriete();
      zone.lab.textContent = { ecoute: "Igor écoute", reflechit: "Igor réfléchit", parle: "Igor répond", discussion: "On discute" }[nouvel] || "";
      etiquette();
      t.barre.el.classList.remove("ecoute-revient");
      t.barre.el.classList.add("ecoute-partie");
      if (t.dataset) t.dataset.ecoute = nouvel;
      if (neuve) {
        // FLIP : la zone est posée à sa taille finale, découpée à la taille de la pilule, puis la découpe s'ouvre en ressort.
        var p = pilule, z = zone.getBoundingClientRect(), h = t.getBoundingClientRect ? t.getBoundingClientRect() : { left: 0, top: 0 };
        zone.fond.style.transition = "none";
        zone.fond.style.clipPath = decoupePilule();
        if (p && z.width) zone.oz.style.transform = "translate(" + Math.round(p.x - (z.left - h.left) + 18 - 34) + "px," + Math.round(p.y - (z.top - h.top) + p.h / 2 - 16 - 28) + "px) scale(0.55)";
        void zone.offsetWidth;
        zone.fond.style.transition = "";
        zone.fond.style.clipPath = reduit() ? "inset(0 round 56px)" : "inset(0 0 0 0 round 56px)";
        zone.oz.style.transform = "";
        zone.classList.add("ouverte");
      }
      vitre();
      if (nouvel === "parle" || nouvel === "reflechit") ondeArret();
      else if (!dessin && !zone.classList.contains("sobre")) onde();
      traineeDessiner();
    }
    // La zone rentre dans la pilule ; `libelle` (« Arrêté », « Annulé ») y reste 1,5 s ; sans libellé, elle s'efface.
    function rentrer(libelle) {
      sansMinuteurs(); ondeArret(); relire(false);
      if (!zone || !zone.isConnected || etat === "repos") { etat = "repos"; return; }
      var z = zone;
      if (t.vitre) t.vitre.fermer("ecoute");
      z.classList.add("rentre"); z.classList.remove("ouverte");
      z.arretT.textContent = libelle || "";
      if (libelle) { etat = "arrete"; z.dataset.etat = "arrete"; } else etat = "repos";
      z.fond.style.clipPath = decoupePilule();
      var p = pilule, h = t.getBoundingClientRect ? t.getBoundingClientRect() : { left: 0, top: 0 }, zr = z.getBoundingClientRect();
      if (p && zr.width) { z.arret.style.left = (p.x - (zr.left - h.left)) + "px"; z.arret.style.top = (p.y - (zr.top - h.top)) + "px"; z.arret.style.width = p.w + "px"; z.arret.style.height = p.h + "px"; }
      t.barre.el.classList.add("ecoute-revient");
      t.barre.el.classList.remove("ecoute-partie");
      if (t.dataset) delete t.dataset.ecoute;
      minuteur(libelle ? ECOUTE_RETOUR_MS + ECOUTE_LIBELLE_MS : ECOUTE_RETOUR_MS, function () {
        if (zone === z) { z.remove(); zone = null; if (etat === "arrete") etat = "repos"; }
        // Une discussion encore ouverte : la zone verte revient.
        if (discussion.actif && !zone) montrer("discussion");
      });
    }
    // Arrêter Igor depuis la zone : l'écoute, la réflexion ou la voix. Le cœur annule le tour et dit à l'oreille de se taire.
    function arreter(libelle) {
      t.poster(t.api + "/toile/arreter", {}).catch(function () {});
      if (typeof toileVocalAbandon === "function") toileVocalAbandon(t);
      discussion.actif = false;
      rentrer(libelle);
    }
    return {
      ecouter: function () { if (t.sourdine && t.sourdine.active()) return; montrer("ecoute"); zone.mots.textContent = ""; zone.mots.className = "mots vide"; el("span", "curs", zone.mots); minuteur(ECOUTE_MAX_MS, function () { rentrer(null); }); },
      reflechir: function (q) {
        ditVu = false;
        montrer("reflechit");
        zone.mots.textContent = q || "…"; zone.mots.className = "mots" + (q ? "" : " vide");
      },
      parler: function (phrase) {
        montrer("parle");
        var d = ecouteParleMs(phrase);
        delete zone.dataset.finit;
        // L'oreille dit quand la voix d'Igor sort : déjà finie, la zone se ferme ; en cours à la durée estimée, on attend
        // sa vraie fin (`suivreVoix`). Sans ce signal (une oreille d'avant), la durée estimée, comme avant.
        parleFini = function () { if (voix && voix.dit) return; rentrer(null); };
        minuteur(voix && ditVu && !voix.dit ? ECOUTE_FAIT_MS : d + ECOUTE_FAIT_MS, function () { parleFini(); });
        // Le plafond : un signal de fin perdu ne laisse jamais « Igor répond » ouvert (durée estimée + 25 s).
        minuteur(d + ECOUTE_FAIT_MS + ECOUTE_PLAFOND_MS, function () { rentrer(null); });
      },
      // « Tais-toi », un échec, le verrou : la zone rentre aussitôt, sans libellé.
      fermer: function () { if (etat !== "repos" && etat !== "arrete") rentrer(null); },
      // L'état du site : le locuteur (B2), le niveau du micro, la discussion.
      appliquer: function (e) {
        locuteur = e && e.locuteur && typeof e.locuteur === "object" ? e.locuteur : null;
        niveau = e && typeof e.niveau_micro === "number" ? e.niveau_micro : null;
        var v = e && e.voix && typeof e.voix === "object" ? e.voix : null;
        voix = v ? { entend: v.entend === true, dit: v.dit === true } : null;
        suivreVoix();
        etiquette();
        if (etat === "ecoute" || etat === "discussion") sobriete();
        var d = e && e.discussion && typeof e.discussion === "object" ? e.discussion : null;
        var avant = discussion.actif;
        discussion = { actif: !!(d && d.actif === true), jusqua: d && typeof d.jusqua === "number" ? d.jusqua : undefined };
        if (discussion.actif && (etat === "repos")) montrer("discussion");
        else if (!discussion.actif && avant && etat === "discussion") rentrer(null);
        else if (etat === "discussion") { traineeDessiner(); vitre(); }
      },
      etat: function () { return etat; },
      zone: function () { return zone; },
      oublier: function () { sansMinuteurs(); ondeArret(); relire(false); if (zone) zone.remove(); zone = null; etat = "repos"; if (t.vitre) t.vitre.fermer("ecoute"); t.barre.el.classList.remove("ecoute-partie", "ecoute-revient"); if (t.dataset) delete t.dataset.ecoute; }
    };
  }
