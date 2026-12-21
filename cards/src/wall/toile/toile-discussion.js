  // ===== le mode discussion, depuis le mur (croquis 160, version 2) =====
  // `/toile/etat` rend `discussion: {presente, actif, jusqua?, fin?: {raison, a}}` (site/mur/discussion.ts) : l'état que
  // l'oreille rapporte. Le bouton suit cet état réel, jamais une supposition.
  // - Rester appuyé 0,6 s sur « Demander à Igor » (un anneau blanc se remplit) ouvre la discussion, seulement quand
  //   l'oreille est là ; sans elle, l'appui long fait comme un toucher (le champ et le clavier).
  // - Pendant la discussion, le bouton devient « On discute · Finir la discussion » (vert sombre, carré d'arrêt, l'œil
  //   reste rouge) avec une fine traînée qui se vide sur les 2 minutes de silence ; un toucher la ferme (Igor dit « Très bien »).
  // - À la fin, un message de 4 s : « Discussion terminée » (et « · 2 minutes sans vous entendre » après le silence).
  var DISCUSSION_APPUI_MS = 600;
  var DISCUSSION_SILENCE_MS = 120000;
  var DISCUSSION_TOAST_MS = 4000;
  var TOILE_DISCUSSION_CSS = [
    "@property --disc-p { syntax: '<percentage>'; inherits: false; initial-value: 0%; }",
    ".barre > .demande { position: relative; }",
    ".barre > .demande .anneau { position: absolute; inset: -8px; border-radius: 56px; border: 4px solid transparent; pointer-events: none;",
    "  background: conic-gradient(#fff 0 var(--disc-p), rgba(255,255,255,0.18) var(--disc-p) 100%) border-box;",
    "  -webkit-mask: linear-gradient(#000 0 0) padding-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask-composite: exclude; }",
    ".barre > .demande .anneau.charge { animation: disc-charge " + DISCUSSION_APPUI_MS + "ms linear forwards; }",
    ".barre > .demande .anneau.plein { --disc-p: 100%; }",
    "@keyframes disc-charge { from { --disc-p: 0%; } to { --disc-p: 100%; } }",
    ".barre > .demande .disc-t, .barre > .demande .stop, .barre > .demande .reste { display: none; }",
    ".barre > .demande.disc { background: rgba(127, 199, 154, 0.16); border: 3px solid var(--t-green); color: var(--t-fg); padding: 0 26px 0 18px; box-sizing: border-box; }",
    ".barre > .demande.disc > .lib { display: none; }",
    ".barre > .demande.disc .oeil { border-color: var(--t-red); } .barre > .demande.disc .oeil i { background: var(--t-red); }",
    ".barre > .demande.disc .disc-t { display: flex; flex-direction: column; line-height: 1.1; }",
    ".barre > .demande.disc .disc-t small { font-size: 16px; color: var(--t-green); margin-bottom: 3px; letter-spacing: 0.3px; }",
    ".barre > .demande.disc .stop { display: block; width: 22px; height: 22px; border-radius: 5px; background: var(--t-fg); margin-left: 6px; flex: none; }",
    ".barre > .demande.disc .reste { display: block; position: absolute; left: 28px; right: 28px; bottom: 8px; height: 3px; border-radius: 2px; background: rgba(127, 199, 154, 0.25); overflow: hidden; }",
    ".barre > .demande.disc .reste i { display: block; height: 100%; width: 100%; background: var(--t-green); }",
    ".toast-disc { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(var(--barre-h) + 2px); z-index: 160; background: var(--t-card); border: 1px solid var(--t-line);",
    "  border-radius: 30px; padding: 12px 24px; font-size: 22px; color: var(--t-dim); display: flex; align-items: center; gap: 10px; white-space: nowrap; pointer-events: none; }",
    ".toast-disc[hidden] { display: none; }",
    ".toast-disc i { width: 12px; height: 12px; border-radius: 50%; background: var(--t-mute); flex: none; }"
  ].join("\n");
  // `t` : la toile (pour `api`, `poster`, `r`) ; `dem` : le bouton « Demander à Igor » de la barre ; `barre` : son élément.
  function toileDiscussion(t, dem, barre) {
    var anneau = el("span", "anneau", dem); anneau.hidden = true;
    var texte = el("span", "disc-t", dem);
    el("small", "", texte, "ON DISCUTE");
    texte.appendChild(document.createTextNode("Finir la discussion"));
    el("span", "stop", dem);
    var reste = el("span", "reste", dem);
    var trainee = el("i", "", reste);
    var toast = el("div", "toast-disc", t.r); toast.hidden = true;
    el("i", "", toast);
    var toastT = el("span", "", toast);
    var etat = { presente: false, actif: false };
    var finVue = null, premiere = true;
    var minuteur = null, appuiLong = false, envoi = false, tToast = null, tTrainee = null;
    function libelle() { dem.setAttribute("aria-label", etat.actif ? "Finir la discussion" : "Demander à Igor (rester appuyé : discuter)"); }
    function dessinerTrainee() {
      if (!etat.actif) return;
      var r = typeof etat.jusqua === "number" ? Math.max(0, Math.min(1, (etat.jusqua - Date.now()) / DISCUSSION_SILENCE_MS)) : 1;
      trainee.style.width = Math.round(r * 1000) / 10 + "%";
    }
    function montrerToast(raison) {
      toastT.textContent = raison === "silence" ? "Discussion terminée · 2 minutes sans vous entendre" : "Discussion terminée";
      toast.hidden = false;
      clearTimeout(tToast);
      tToast = setTimeout(function () { toast.hidden = true; }, DISCUSSION_TOAST_MS);
    }
    function lacher() {
      if (minuteur) { clearTimeout(minuteur); minuteur = null; }
      if (!envoi) { anneau.hidden = true; anneau.className = "anneau"; }
    }
    function envoyer(actif) {
      envoi = true;
      function vider() { envoi = false; anneau.hidden = true; anneau.className = "anneau"; }
      return t.poster(t.api + "/toile/discussion", { actif: actif }).then(function (x) { return !!(x && x.ok); }, function () { return false; }).then(function (ok) {
        // Refusé (pas d'oreille, clé retirée, trop d'ordres) : l'anneau se vide tout de suite. Accepté : l'état réel
        // arrive par `/toile/etat` (toutes les 2 s, l'oreille relève l'ordre en 2 s) ; l'anneau plein attend 6 s au plus.
        if (!ok) { vider(); return; }
        setTimeout(vider, 6000);
      });
    }
    dem.addEventListener("pointerdown", function () {
      appuiLong = false;
      if (etat.actif || !etat.presente || envoi) return;
      anneau.className = "anneau"; anneau.hidden = false;
      void anneau.offsetWidth;
      anneau.className = "anneau charge";
      minuteur = setTimeout(function () {
        minuteur = null;
        appuiLong = true;
        anneau.className = "anneau plein";
        envoyer(true);
      }, DISCUSSION_APPUI_MS);
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) { dem.addEventListener(n, lacher); });
    dem.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    // Capturé sur la barre, donc avant l'action « demander » posée sur le bouton : l'appui long et « Finir » ne
    // l'ouvrent jamais.
    barre.addEventListener("click", function (e) {
      if (!e.target || !e.target.closest || e.target.closest(".demande") !== dem) return;
      if (appuiLong) { appuiLong = false; e.stopImmediatePropagation(); return; }
      if (etat.actif) { e.stopImmediatePropagation(); if (!envoi) envoyer(false); }
    }, true);
    libelle();
    return {
      appliquer: function (e) {
        var d = e && e.discussion && typeof e.discussion === "object" ? e.discussion : null;
        var avant = etat.actif;
        etat = {
          presente: !!(d && d.presente === true),
          actif: !!(d && d.actif === true),
          jusqua: d && typeof d.jusqua === "number" ? d.jusqua : undefined,
        };
        var fin = d && d.fin && typeof d.fin === "object" && typeof d.fin.a === "number" ? d.fin : null;
        if (fin && finVue !== fin.a) {
          if (!premiere) montrerToast(fin.raison);
          finVue = fin.a;
        }
        premiere = false;
        if (avant !== etat.actif) { envoi = false; anneau.hidden = true; anneau.className = "anneau"; }
        dem.classList.toggle("disc", etat.actif);
        libelle();
        dessinerTrainee();
        if (etat.actif && !tTrainee) tTrainee = setInterval(dessinerTrainee, 1000);
        if (!etat.actif && tTrainee) { clearInterval(tTrainee); tTrainee = null; }
      },
      etat: function () { return etat; },
      // « Finir » de la zone d'écoute (toile-ecoute.js) : comme un toucher sur le bouton vert.
      finir: function () { if (etat.actif && !envoi) envoyer(false); },
    };
  }
