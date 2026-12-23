  // ===== la zone d'écoute A2 : la pilule « Demander à Igor » s'étire (croquis 168, style S1 « Liquide ») =====
  // Remplace le voile plein écran de toile-voix.js (croquis 165 : il mangeait tous les touchers et ne s'arrêtait pas).
  // « Igor » entendu : la barre du bas se dissout (260 ms : flou 8 px, fondu, −24 px), le mur passe derrière la vitre
  // (toile-vitre.js, 16 px, voile 40 %, 0,98, 420 ms) et la pilule s'étire en zone d'écoute sur un ressort (480 ms,
  // ζ 0,72, ω 16, ≈ 4 % de dépassement). La zone est celle du croquis 175 (planche D) : l'œil, ce que fait Igor en clair,
  // une ligne dessous (qui parle, la demande, comment continuer) et UN geste à droite. Une couleur par état : rouge quand
  // il écoute, neutre quand il réfléchit ou répond, vert en discussion. L'œil porte tout : il respire à l'écoute, tourne
  // quand Igor réfléchit, sa pupille bat quand il répond. Aucune onde, aucun point : le mur n'a pas de micro.
  // Quand Igor répond, la vitre se lève (la réponse se lit sur la page) et la zone porte un grand ■ Stop. SEULE la zone
  // arrête Igor (un toucher dessus, sur × ou sur Stop : POST /toile/arreter) ; un toucher ailleurs fait ce qu'il fait
  // d'habitude. Après Stop, la réponse s'en va avec la zone (« Arrêté » reste 1,5 s dans la pilule).
  // En discussion (croquis 160), la zone reste ouverte, verte, sur une vitre plus légère (8 px, 22 %), avec « Finir ».
  // Au doigt (23 déc. 2026) : toucher « Demander à Igor » étire la même pilule en champ de saisie (`ecrit` ; le champ est
  // `.demander`, posé dessus par igor-toile.js). La demande envoyée d'ici reste dans la zone : « Igor réfléchit », puis
  // « Igor répond » quand une pièce arrive avant la fin, et la zone rentre avec la réponse. Jamais « Igor écoute » (pas de
  // micro), pas de vitre (les pièces se lisent pendant qu'elles arrivent), et la réponse écrite n'est pas une voix : aucune
  // durée estimée.
  // On ne fait bouger que transform, opacity et clip-path. Mouvement réduit : fondus de 150 ms.
  // Le mur ne reçoit pas la fin de la lecture : la durée de la réponse est estimée d'après sa longueur.
  var ECOUTE_MORPH_MS = 480, ECOUTE_RETOUR_MS = 500, ECOUTE_LIBELLE_MS = 1500, ECOUTE_MAX_MS = 20000, ECOUTE_FAIT_MS = 1600, ECOUTE_PLAFOND_MS = 25000;
  var ECOUTE_APPEL_MS = 6000; // l'oreille répond d'ordinaire en moins d'une seconde
  var ECOUTE_HAUTEURS = { ecrit: 132, appel: 128, ecoute: 128, reflechit: 128, parle: 260, discussion: 164 };
  // L'étiquette B2, en clair : le prénom et ce que vaut la reconnaissance ; `locuteur` vient de /toile/etat (null : rien).
  function ecouteEtiquette(locuteur) {
    if (!locuteur || typeof locuteur !== "object") return null;
    var e = locuteur.etat;
    if (e !== "reconnu" && e !== "incertain" && e !== "inconnu") return null;
    var nom = typeof locuteur.nom === "string" ? locuteur.nom.trim().slice(0, 22) : "";
    if (e === "inconnu") return { texte: "voix inconnue", classe: "inconnu" };
    if (e === "reconnu") return { texte: (nom ? nom + " · " : "") + "voix reconnue", classe: "reconnu" };
    return { texte: nom ? nom + " ? · voix incertaine" : "voix incertaine", classe: "incertain" };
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
    ".ecoute .fond { position: absolute; inset: 0; border-radius: var(--t-r-feuille); border: 1px solid rgba(var(--t-c-rouge), .55); background: linear-gradient(180deg, #3a1418, #24090c); box-shadow: 0 30px 60px -20px #000; will-change: clip-path;",
    "  transition: clip-path " + ECOUTE_MORPH_MS + "ms " + (typeof vitreRessort === "function" ? vitreRessort(ECOUTE_MORPH_MS, 0.72, 16) : "ease-out") + "; }",
    ".ecoute.rentre .fond { transition: clip-path " + ECOUTE_RETOUR_MS + "ms " + (typeof vitreRessort === "function" ? vitreRessort(ECOUTE_RETOUR_MS, 0.72, 16) : "ease-out") + "; }",
    // Une couleur par état (croquis 175, planche D) : rouge il écoute, neutre il réfléchit ou répond, vert la discussion.
    ".ecoute[data-etat=ecrit] .fond, .ecoute[data-etat=reflechit] .fond, .ecoute[data-etat=parle] .fond, .ecoute[data-etat=arrete] .fond { background: var(--t-feuille); border-color: var(--t-line); }",
    ".ecoute[data-etat=discussion] .fond { background: linear-gradient(180deg, #14301f, #0b1c12); border-color: rgba(var(--t-c-vert), .5); }",
    // En verre, comme la barre qu'elle remplace : la même teinte par état, translucide, et le flou derrière. Le flou suit
    // la découpe (clip-path) pendant que la pilule s'étire. Mur trop lent : les fonds pleins ci-dessus.
    "@supports (backdrop-filter: blur(1px)) {",
    "  :host(:not([data-verre=plein])) .ecoute .fond { background: var(--t-verre), linear-gradient(180deg, rgba(120,30,38,.5), rgba(58,14,19,.6)); " + MATIERE.flou + " }",
    "  :host(:not([data-verre=plein])) .ecoute:is([data-etat=ecrit], [data-etat=reflechit], [data-etat=parle], [data-etat=arrete]) .fond { background: var(--t-verre), rgba(32,32,32,.55); }",
    "  :host(:not([data-verre=plein])) .ecoute[data-etat=discussion] .fond { background: var(--t-verre), linear-gradient(180deg, rgba(34,92,58,.5), rgba(14,46,28,.6)); } }",
    ".ecoute .contenu { position: absolute; inset: 0; opacity: 0; transition: opacity 220ms ease 260ms; }",
    ".ecoute.ouverte .contenu { opacity: 1; } .ecoute.rentre .contenu { opacity: 0; transition: opacity 150ms ease; }",
    // L'œil : 72 px. Il respire à l'écoute (croquis 176), tourne en pointillé à la réflexion, sa pupille bat à la réponse.
    ".ecoute .oz { position: absolute; left: 31px; top: 28px; width: 72px; height: 72px; border-radius: 50%; color: #ff5a63; border: 4px solid currentColor; display: grid; place-items: center; transition: transform " + ECOUTE_MORPH_MS + "ms cubic-bezier(.2,.8,.2,1), border-color 300ms; transform-origin: 0 0; }",
    ".ecoute .oz i { width: 24px; height: 24px; border-radius: 50%; background: currentColor; will-change: transform; transition: transform 420ms cubic-bezier(.2,.8,.2,1), background 300ms; }",
    // 0.103.0 : une voix est entendue par l'oreille (`voix.entend`) : la pupille s'ouvre. Un fait, pas une onde.
    ".ecoute.entend .oz i { transform: scale(1.6); transition: transform 160ms cubic-bezier(.2,.8,.2,1), background 300ms; }",
    ".ecoute[data-etat=reflechit] .oz { color: var(--t-fg); border-style: dashed; } .ecoute[data-etat=arrete] .oz { color: var(--t-dim); } .ecoute[data-etat=discussion] .oz { color: var(--t-green); }",
    ".ecoute[data-etat=parle] .oz { left: 27px; top: 27px; } .ecoute[data-etat=discussion] .oz, .ecoute[data-etat=discussion] .contenu .tete { top: 35px; }",
    ".ecoute.ouverte[data-etat=ecoute]:not(.entend) .oz { animation: m-respire 3.6s ease-in-out " + ECOUTE_MORPH_MS + "ms infinite; }",
    ".ecoute.ouverte[data-etat=reflechit] .oz { transform-origin: 50% 50%; animation: ecoute-tourne 6s linear " + ECOUTE_MORPH_MS + "ms infinite; }",
    ".ecoute.ouverte[data-etat=parle] .oz i { animation: ecoute-pupille 1.6s ease-in-out infinite; }",
    "@keyframes ecoute-tourne { to { transform: rotate(360deg); } } @keyframes ecoute-pupille { 50% { transform: scale(.72); } }",
    ".ecoute .tete { position: absolute; left: 125px; right: 126px; top: 28px; height: 72px; display: flex; flex-direction: column; justify-content: center; }",
    ".ecoute[data-etat=parle] .tete { left: 121px; right: 27px; top: 27px; } .ecoute[data-etat=discussion] .tete { right: 180px; }",
    ".ecoute .lab { font: 500 30px/36px var(--t-font); white-space: nowrap; }",
    ".ecoute .qui { font-size: 23px; line-height: 28px; opacity: .75; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .ecoute .qui[hidden] { display: none; }",
    ".ecoute .croix { position: absolute; right: 21px; top: 22px; width: 84px; height: 84px; border-radius: 50%; background: rgba(255,255,255,.1); display: grid; place-items: center; font-size: 34px; padding: 0; }",
    ".ecoute[data-etat=ecrit] .tete, .ecoute[data-etat=ecrit] .croix { display: none; }",
    // Le clavier : à côté de la croix, tant qu'Igor écoute. L'œil est pâle tant que l'oreille n'a pas répondu.
    ".ecoute .clav { position: absolute; right: 119px; top: 22px; width: 84px; height: 84px; border-radius: 50%; background: rgba(255,255,255,.1); display: none; place-items: center; font-size: 38px; padding: 0; }",
    ".ecoute[data-etat=ecoute] .clav, .ecoute[data-etat=appel] .clav { display: grid; } .ecoute[data-etat=ecoute] .tete, .ecoute[data-etat=appel] .tete { right: 222px; }",
    ".ecoute[data-etat=appel] .oz { opacity: .5; }",
    // Elle rentre : la barre, dessous, répond déjà au doigt.
    ".ecoute.rentre { pointer-events: none; }",
    ".ecoute .stop { position: absolute; left: 27px; right: 27px; bottom: 27px; height: 112px; border-radius: 56px; " + MATIERE.danger + " display: none; align-items: center; justify-content: center; gap: 18px; font: 500 36px var(--t-font); }",
    ".ecoute .stop i, .ecoute .arret i { display: inline-block; width: 30px; height: 30px; border-radius: 8px; background: currentColor; }",
    ".ecoute[data-etat=parle] .stop { display: flex; } .ecoute[data-etat=parle] .croix { display: none; }",
    ".ecoute .finir { position: absolute; right: 21px; top: 34px; height: 72px; padding: 0 31px; border-radius: 36px; --c: var(--t-c-vert); " + MATIERE.pilule + " background: rgba(var(--t-c-vert), .18); border: 1px solid rgba(var(--t-c-vert), .5); display: none; align-items: center; font: 500 25px var(--t-font); }",
    ".ecoute .trainee { position: absolute; left: 31px; right: 31px; bottom: 17px; height: 6px; border-radius: 3px; background: rgba(var(--t-c-vert), .2); overflow: hidden; display: none; } .ecoute .trainee i { display: block; width: 100%; height: 100%; border-radius: 3px; background: var(--t-green); transform-origin: 0 50%; transition: transform 500ms linear; }",
    ".ecoute[data-etat=discussion] .finir { display: flex; } .ecoute[data-etat=discussion] .trainee { display: block; } .ecoute[data-etat=discussion] .croix { display: none; }",
    // « Arrêté » ou « Annulé », dans la pilule, pendant 1,5 s.
    ".ecoute .arret { position: absolute; display: none; align-items: center; justify-content: center; gap: 16px; font: 500 30px var(--t-font); color: var(--t-fg); }",
    ".ecoute .arret i { width: 26px; height: 26px; border-radius: 6px; }",
    ".ecoute[data-etat=arrete] .arret { display: flex; } .ecoute[data-etat=arrete] .contenu { opacity: 0; }",
    // La barre se dissout pendant que la zone est là.
    ".barre { transition: opacity 260ms cubic-bezier(.2,.8,.2,1), transform 260ms cubic-bezier(.2,.8,.2,1), filter 260ms; }",
    ".barre.ecoute-partie { opacity: 0; transform: translateY(24px); filter: blur(8px); pointer-events: none; }",
    ".barre.ecoute-revient { transition-duration: 350ms; transition-delay: 200ms; }",
    "@media (prefers-reduced-motion: reduce) { .ecoute .fond, .ecoute.rentre .fond { transition: opacity 150ms; } .ecoute .oz, .ecoute .oz i, .ecoute.entend .oz i { transition: none; } .ecoute .oz, .ecoute .oz i, .ecoute.ouverte[data-etat] .oz, .ecoute.ouverte[data-etat] .oz i { animation: none; }",
    "  .ecoute .contenu { transition: opacity 150ms; } .barre { transition: opacity 150ms; } .barre.ecoute-partie { transform: none; filter: none; } }"
  ].join("\n");
  // `t` : la toile (r, barre, vitre, poster, api, accueil, discussion…).
  function toileZoneEcoute(t) {
    var zone = null, etat = "repos", minuteurs = [], pilule = null, locuteur = null, demande = "";
    var discussion = { actif: false, jusqua: undefined }, parleFini = null, ecrite = false, sondage = null;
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
      if (!voix) { if (!ecrite && ditVu && etat === "parle" && !zone.dataset.finit) { zone.dataset.finit = "1"; sansMinuteurs(); minuteur(ECOUTE_FAIT_MS, function () { rentrer(null); }); } return; }
      if (ecrite) return;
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
      // La barre est encore en train de revenir : la place du bouton est celle d'avant.
      if (pilule && zone && zone.isConnected) return pilule;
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
      zone.croix = el("button", "croix", c); zone.croix.type = "button"; toileTrait("croix", zone.croix); zone.croix.setAttribute("aria-label", "Annuler");
      zone.clav = el("button", "clav", c); zone.clav.type = "button"; toileTrait("clavier", zone.clav); zone.clav.setAttribute("aria-label", "Écrire au clavier");
      zone.clav.addEventListener("click", function (e) { e.stopPropagation(); if (etat === "ecoute" || etat === "appel") t.ecrireAuClavier(); });
      zone.stop = el("button", "stop", c); zone.stop.type = "button"; el("i", "", zone.stop); zone.stop.appendChild(document.createTextNode("Stop"));
      zone.finir = el("button", "finir", c); zone.finir.type = "button"; zone.finir.appendChild(document.createTextNode("Finir"));
      zone.trainee = el("div", "trainee", c); zone.traineeI = el("i", "", zone.trainee);
      zone.arret = el("div", "arret", zone); el("i", "", zone.arret); zone.arretT = el("span", "", zone.arret);
      // Seule la zone arrête Igor : un toucher n'importe où sur elle (ou ×, ou Stop) ; en discussion, seul « Finir ».
      zone.addEventListener("click", function (e) {
        e.stopPropagation();
        if (etat === "discussion") { if (e.target.closest && e.target.closest(".finir") && t.discussion && t.discussion.finir) t.discussion.finir(); return; }
        if (etat === "appel" || etat === "ecoute" || etat === "reflechit") arreter("Annulé");
        else if (etat === "parle") arreter("Arrêté");
      });
      return zone;
    }
    // La ligne sous l'état : qui parle, la demande entendue, ou comment continuer. Rien à dire : pas de ligne.
    function etiquette() {
      if (!zone) return;
      var e = ecouteEtiquette(locuteur), t2 = "";
      if (etat === "ecoute") t2 = e ? e.texte : "";
      else if (etat === "reflechit") t2 = [e && !demande ? e.texte : e ? e.texte.split(" · ")[0].replace(/^voix .*$/, "") : "", demande ? "« " + demande + " »" : ""].filter(Boolean).join(" · ");
      else if (etat === "discussion") t2 = "parlez sans dire « Igor »";
      zone.qui.hidden = !t2;
      zone.qui.className = "qui" + (e && etat !== "discussion" ? " " + e.classe : "");
      zone.qui.textContent = t2;
    }
    function traineeDessiner() {
      if (!zone || etat !== "discussion") return;
      var r = typeof discussion.jusqua === "number" ? Math.max(0, Math.min(1, (discussion.jusqua - Date.now()) / 120000)) : 1;
      zone.traineeI.style.transform = "scaleX(" + r.toFixed(3) + ")";
    }
    // La vitre derrière la zone : forte à l'écoute, légère en discussion (sauf sur une réponse à lire), aucune pendant la réponse.
    function vitre() {
      if (!t.vitre) return;
      if (ecrite) { t.vitre.fermer("ecoute"); return; }
      if (etat === "appel" || etat === "ecoute" || etat === "reflechit") t.vitre.ouvrir("ecoute", { niveau: "igor", nets: [zone], barre: "cache", passe: true });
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
      if (nouvel !== "ecrit" && t.cacherDemande) t.cacherDemande();
      zone.dataset.etat = nouvel;
      zone.style.height = (ECOUTE_HAUTEURS[nouvel] || ECOUTE_HAUTEURS.ecoute) + "px";
      zone.lab.textContent = { appel: "Un instant…", ecoute: "Igor écoute", reflechit: "Igor réfléchit", parle: "Igor répond", discussion: "On discute" }[nouvel] || "";
      etiquette();
      t.barre.el.classList.remove("ecoute-revient");
      t.barre.el.classList.add("ecoute-partie");
      if (t.dataset) t.dataset.ecoute = nouvel;
      if (neuve) {
        // FLIP : la zone est posée à sa taille finale, découpée à la taille de la pilule, puis la découpe s'ouvre en ressort.
        var p = pilule, z = zone.getBoundingClientRect(), h = t.getBoundingClientRect ? t.getBoundingClientRect() : { left: 0, top: 0 };
        zone.fond.style.transition = "none";
        zone.fond.style.clipPath = decoupePilule();
        if (p && z.width) zone.oz.style.transform = "translate(" + Math.round(p.x - (z.left - h.left) + 18 - 31) + "px," + Math.round(p.y - (z.top - h.top) + p.h / 2 - 16 - 28) + "px) scale(0.55)";
        void zone.offsetWidth;
        zone.fond.style.transition = "";
        zone.fond.style.clipPath = reduit() ? "inset(0 round 44px)" : "inset(0 0 0 0 round 44px)";
        zone.oz.style.transform = "";
        zone.classList.add("ouverte");
      }
      vitre();
      traineeDessiner();
    }
    // La zone rentre dans la pilule ; `libelle` (« Arrêté », « Annulé ») y reste 1,5 s ; sans libellé, elle s'efface.
    function rentrer(libelle) {
      sansMinuteurs(); relire(false); ecrite = false;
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
    function finirAppel() { if (sondage) { clearInterval(sondage); sondage = null; } }
    return {
      // « Demander à Igor » touché : la barre s'étire tout de suite, l'oreille est prévenue ; « Igor écoute » seulement
      // quand elle le dit (`ecouter`, par /toile/etat). Sans réponse d'elle, la zone rentre en le disant.
      appeler: function () {
        ecrite = false; demande = "";
        montrer("appel");
        finirAppel();
        sondage = setInterval(function () { if (etat !== "appel") finirAppel(); else t.sonder(); }, 400);
        minuteur(ECOUTE_APPEL_MS, function () { finirAppel(); rentrer("Pas de réponse"); });
      },
      // Le champ de « Demander à Igor », dans la barre.
      ecrire: function () { ecrite = true; montrer("ecrit"); },
      // La hauteur suit le texte (une à trois lignes).
      hauteurEcrit: function (h) { if (zone && etat === "ecrit") zone.style.height = h + "px"; },
      // Le champ fermé sans rien envoyer.
      fermerEcrit: function () { if (etat === "ecrit") rentrer(null); },
      // Le tour d'une demande écrite dans la zone : parti, une première pièce arrivée, fini (réponse, erreur, abandon).
      ecritPart: function (q) { ecrite = true; demande = String(q || ""); montrer("reflechit"); },
      ecritArrive: function () { if (ecrite && etat === "reflechit") montrer("parle"); },
      ecritFini: function () { if (ecrite && etat !== "ecrit") rentrer(null); },
      // Pendant qu'on écrit, un « Igor » entendu (ou cru entendu) n'efface pas le texte ; un champ vide et sans clavier laisse sa place.
      ecouter: function () { if ((etat === "ecrit" && t.ecritEnCours()) || (t.sourdine && t.sourdine.active())) return; ecrite = false; demande = ""; montrer("ecoute"); minuteur(ECOUTE_MAX_MS, function () { rentrer(null); }); },
      reflechir: function (q) {
        ditVu = false; ecrite = false; demande = String(q || "");
        montrer("reflechit");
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
      // L'état du site : le locuteur (B2), les signaux de l'oreille, la discussion.
      appliquer: function (e) {
        locuteur = e && e.locuteur && typeof e.locuteur === "object" ? e.locuteur : null;
        var v = e && e.voix && typeof e.voix === "object" ? e.voix : null;
        voix = v ? { entend: v.entend === true, dit: v.dit === true } : null;
        suivreVoix();
        etiquette();
        var d = e && e.discussion && typeof e.discussion === "object" ? e.discussion : null;
        var avant = discussion.actif;
        discussion = { actif: !!(d && d.actif === true), jusqua: d && typeof d.jusqua === "number" ? d.jusqua : undefined };
        if (discussion.actif && (etat === "repos")) montrer("discussion");
        else if (!discussion.actif && avant && etat === "discussion") rentrer(null);
        else if (etat === "discussion") { traineeDessiner(); vitre(); }
      },
      etat: function () { return etat; },
      zone: function () { return zone; },
      oublier: function () { sansMinuteurs(); relire(false); ecrite = false; if (zone) zone.remove(); zone = null; etat = "repos"; if (t.vitre) t.vitre.fermer("ecoute"); t.barre.el.classList.remove("ecoute-partie", "ecoute-revient"); if (t.dataset) delete t.dataset.ecoute; }
    };
  }
