  // ===== les lueurs du fond du mur (croquis 177) : « pas d'information, pas de lueur » =====
  // Le fond du mur est la matière unie. Deux lueurs le teintent, seulement quand elles disent quelque chose :
  //   en haut, les lampes allumées : leur couleur RÉELLE (une seule, ou un mélange de deux ou trois ; l'ambre pour une
  //   lampe qui ne dit pas la sienne), à la force du croquis 193 (1 lampe, 2, 3 et plus) ; la réponse d'Igor y met son
  //   rouge, la page Réveil son ambre, l'Explorer son bleu (`page`) ;
  //   en bas, ce qui tourne : violet si un média est en lecture, sinon sarcelle si un ventilateur tourne ;
  //   rouge en haut et en bas tant qu'une alerte dure (alarme déclenchée, fumée, fuite d'eau) : elle passe devant tout.
  // Rien d'autre : ni l'activité d'Igor, ni un décor. Tout éteint, hors connexion, état inconnu, verrou : le fond est nu.
  // La source : les états que la toile reçoit déjà pour ses tuiles (GET /states, toutes les 5 s, bornés par le serveur
  // à ce que le mur a le droit de lire). Rien n'est demandé en plus à la maison.
  //
  // PERFORMANCE (l'ordinateur du mur) : neuf calques fixes, derrière tout le contenu ; le haut des lampes en a deux, pour
  // passer d'une couleur à l'autre en fondu : on ne repeint que celui qui est éteint. Seule l'opacité change, par une transition CSS (1,6 s ; 0,6 s pour l'arrivée
  // d'une alerte). Aucune transition sur un fond, aucune repeinte par image, aucun flou, aucune animation permanente.
  // Un changement qui arrive pendant un fondu repart de la valeur en cours : jamais de saut.
  //
  // Au-delà de ce délai sans lecture réussie des états, on ne sait plus : les lueurs s'éteignent (en fondu).
  var TOILE_LUEURS_PERIME_MS = 20000;
  var TOILE_LUEURS_AMBRE = [185, 118, 42];
  // La couleur d'une lampe allumée, [r, v, b] : la sienne, sinon la teinte de son blanc, sinon rien (l'ambre).
  function toileLueursLampe(s) {
    var a = s.attributes || {}, n = function (v) { return typeof v === "number" && isFinite(v); };
    if (Array.isArray(a.rgb_color) && a.rgb_color.length === 3 && a.rgb_color.every(n)) return a.rgb_color.map(function (v) { return Math.max(0, Math.min(255, v)); });
    if (Array.isArray(a.hs_color) && a.hs_color.length === 2 && a.hs_color.every(n)) {
      var h = ((a.hs_color[0] % 360) + 360) % 360 / 60, c = Math.max(0, Math.min(1, a.hs_color[1] / 100));
      return [5, 3, 1].map(function (d) { var k = (d + h) % 6; return 255 * (1 - c * Math.max(0, Math.min(k, 4 - k, 1))); });
    }
    var kelvin = n(a.color_temp_kelvin) ? a.color_temp_kelvin : n(a.color_temp) && a.color_temp > 0 ? 1e6 / a.color_temp : 0;
    if (!kelvin) return null;
    var t = Math.max(1000, Math.min(40000, kelvin)) / 100;
    return [t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592),
      t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492),
      t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307].map(function (v) { return Math.max(0, Math.min(255, v)); });
  }
  // Le mélange (la même règle que le téléphone, LueursFond.melange) : chaque couleur ramenée à l'éclat d'une lueur, les
  // voisines fondues en une, les trois plus portées gardées, rangées par teinte. Rend des « r,v,b ».
  function toileLueursMelange(lampes) {
    var teinte = function (c) {
      var max = Math.max(c[0], c[1], c[2]), e = max - Math.min(c[0], c[1], c[2]);
      return e === 0 ? 0 : ((max === c[0] ? (c[1] - c[2]) / e : max === c[1] ? 2 + (c[2] - c[0]) / e : 4 + (c[0] - c[1]) / e) + 6) % 6;
    };
    var ordre = function (a, b) { return teinte(a) - teinte(b) || a[2] - b[2]; };
    var tas = [];
    lampes.map(function (c) {
      var max = c ? Math.max(c[0], c[1], c[2]) : 0;
      return max ? c.map(function (v) { return v * 185 / max; }) : TOILE_LUEURS_AMBRE;
    }).sort(ordre).forEach(function (c) {
      var t = tas.filter(function (x) { return Math.hypot(x.c[0] - c[0], x.c[1] - c[1], x.c[2] - c[2]) < 70; })[0];
      if (!t) tas.push({ c: c.slice(), n: 1 });
      else { t.c = t.c.map(function (v, i) { return (v * t.n + c[i]) / (t.n + 1); }); t.n++; }
    });
    return tas.sort(function (a, b) { return b.n - a.n; }).slice(0, 3).map(function (t) { return t.c; }).sort(ordre)
      .map(function (c) { return c.map(Math.round).join(","); });
  }
  // La règle, pure : ce qu'on sait de la maison → les deux lueurs.
  //   e.etats : la liste des états reçus (ou rien) ; e.age : le temps écoulé depuis leur lecture, en ms ;
  //   e.mode : le mode de la toile (« veille » : l'accueil et ses écrans ; « toile » : une réponse ; le verrou et
  //   l'écran d'alarme n'ont pas de lueur) ; e.reco : la session est perdue (« Reconnexion… »).
  //   e.ecran : l'écran de l'accueil où l'on est.
  // Rend { page: "" | "reponse" | "reveil" | "explorer" (la couleur de la page, devant celle des lampes), haut: "" | "ambre" (les lampes) | "rouge", force: 0 à 3 (les paliers des lampes), bas: "" | "violet" |
  // "sarcelle" | "rouge", couleurs: celles des lampes, de gauche à droite }.
  function toileLueurs(e) {
    var rien = { page: "", haut: "", force: 0, bas: "", couleurs: [] };
    if (!e || e.reco || (e.mode !== "veille" && e.mode !== "toile")) return rien;
    var page = e.mode === "toile" ? "reponse" : e.ecran === "reveil" || e.ecran === "explorer" ? e.ecran : "";
    rien.page = page;
    if (!Array.isArray(e.etats) || !(e.age <= TOILE_LUEURS_PERIME_MS)) return rien;
    var lampes = [], media = false, ventilateur = false, alerte = false;
    e.etats.forEach(function (s) {
      if (!s || typeof s.entity_id !== "string") return;
      var domaine = s.entity_id.split(".")[0], etat = s.state;
      if (domaine === "light" && etat === "on") lampes.push(toileLueursLampe(s));
      else if (domaine === "media_player" && etat === "playing") media = true;
      else if (domaine === "fan" && etat === "on") ventilateur = true;
      else if (domaine === "alarm_control_panel" && etat === "triggered") alerte = true;
      else if (domaine === "binary_sensor" && etat === "on") {
        var sorte = s.attributes && s.attributes.device_class;
        if (sorte === "smoke" || sorte === "moisture") alerte = true;
      }
    });
    if (alerte) return { page: "", haut: "rouge", force: 0, bas: "rouge", couleurs: [] };
    return {
      page: page,
      haut: lampes.length ? "ambre" : "", force: Math.min(3, lampes.length),
      bas: media ? "violet" : ventilateur ? "sarcelle" : "",
      couleurs: toileLueursMelange(lampes)
    };
  }
  // Le fond d'un calque des lampes : l'ellipse du croquis 193 au milieu ; deux couleurs se partagent les côtés, trois la largeur.
  function toileLueursFond(couleurs) {
    var c = couleurs.length ? couleurs : [TOILE_LUEURS_AMBRE.join(",")];
    var places = c.length === 1 ? [50] : c.length === 2 ? [22, 78] : [10, 50, 90];
    return c.map(function (rvb, i) {
      return "radial-gradient(" + ["90%", "70%", "52%"][c.length - 1] + " 100% at " + places[i] + "% 0%, rgba(" + rvb + ",.42), transparent 72%)";
    }).join(", ");
  }
  // Les calques. Chacun ne couvre que la bande où sa lueur se voit (le haut ou le bas de l'écran) ; le haut a
  // la force du croquis 193 (.35 + .3 par lampe allumée, .75 pour une page), le bas celle du croquis 177.
  var TOILE_LUEURS_CSS = [
    ".lueurs { position: absolute; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }",
    ".lueurs i { position: absolute; left: 0; right: 0; opacity: 0; transition: opacity 1.6s ease; }",
    ".lueurs .haut { top: 0; height: 640px; } .lueurs .bas { bottom: 0; height: 27%; }",
    ".lueurs .haut.rouge { background: radial-gradient(120% 133.4% at 50% 0%, rgba(229,50,59,.40), transparent 72%); }",
    ".lueurs .bas.violet { background: radial-gradient(120% 133.4% at 50% 100%, rgba(107,75,184,.50), transparent 72%); }",
    ".lueurs .bas.sarcelle { background: radial-gradient(120% 133.4% at 50% 100%, rgba(29,127,143,.50), transparent 72%); }",
    ".lueurs .bas.rouge { background: radial-gradient(120% 133.4% at 50% 100%, rgba(229,50,59,.34), transparent 72%); }",
    ":host([data-lueur-haut=ambre][data-lueur-force='1']) .lueurs .haut.ambre.montre { opacity: .65; }",
    ":host([data-lueur-haut=ambre][data-lueur-force='2']) .lueurs .haut.ambre.montre { opacity: .95; }",
    ":host([data-lueur-haut=ambre][data-lueur-force='3']) .lueurs .haut.ambre.montre { opacity: 1; }",
    ":host([data-lueur-bas=violet]) .lueurs .bas.violet, :host([data-lueur-bas=sarcelle]) .lueurs .bas.sarcelle { opacity: 1; }",
    // La couleur de la page passe devant celle des lampes (la même ellipse) ; l'alerte passe devant tout.
    ".lueurs .haut.reponse { background: " + toileLueursFond(["150,40,46"]) + "; } .lueurs .haut.reveil { background: " + toileLueursFond(["185,110,60"]) + "; } .lueurs .haut.explorer { background: " + toileLueursFond(["60,84,120"]) + "; }",
    ":host([data-lueur-page][data-lueur-page]) .lueurs .haut.ambre.montre { opacity: 0; } :host([data-lueur-page=reponse]) .lueurs .haut.reponse, :host([data-lueur-page=reveil]) .lueurs .haut.reveil, :host([data-lueur-page=explorer]) .lueurs .haut.explorer { opacity: .75; }",
    // L'alerte arrive vite (0,6 s) et repart comme le reste (1,6 s, la règle du dessus).
    ":host([data-lueur-haut=rouge]) .lueurs .haut.rouge, :host([data-lueur-bas=rouge]) .lueurs .bas.rouge { opacity: 1; transition: opacity .6s ease-out; }",
    "@media (prefers-reduced-motion: reduce) { .lueurs i, :host([data-lueur-haut=rouge]) .lueurs .haut.rouge, :host([data-lueur-bas=rouge]) .lueurs .bas.rouge { transition: none; } }"
  ].join("\n");
  // Pose les calques dans la racine de la toile (derrière tout : z-index négatif) et rend de quoi les tenir à jour.
  // Les calques naissent à zéro : la première lueur monte en fondu, même au chargement de la page.
  function toileLueursPoser(racine, hote) {
    var boite = el("div", "lueurs", racine);
    boite.setAttribute("aria-hidden", "true");
    ["haut ambre", "haut ambre", "haut reponse", "haut reveil", "haut explorer", "haut rouge", "bas violet", "bas sarcelle", "bas rouge"].forEach(function (c) { el("i", c, boite); });
    var etats = null, lusA = 0, lampes = boite.querySelectorAll(".ambre"), montre = 0, peintes = "", libreA = 0, attente = 0;
    lampes[0].style.background = toileLueursFond([]); lampes[0].classList.add("montre");
    // Une autre couleur : elle est peinte sur le calque éteint, puis les deux se croisent. Un changement pendant ce
    // croisement attend sa fin (le calque à repeindre se voit encore) ; seule la dernière couleur voulue compte.
    function peindre(couleurs) {
      var cle = couleurs.join(";");
      clearTimeout(attente);
      if (cle === peintes) return;
      var reste = libreA - Date.now();
      if (reste > 0) { attente = setTimeout(function () { peindre(couleurs); }, reste); return; }
      peintes = cle;
      // Rien n'est visible en haut : le calque montré peut être repeint tout de suite.
      if (+getComputedStyle(lampes[montre]).opacity < .01) { lampes[montre].style.background = toileLueursFond(couleurs); return; }
      montre = 1 - montre; libreA = Date.now() + 1700;
      lampes[montre].style.background = toileLueursFond(couleurs);
      lampes[montre].classList.add("montre"); lampes[1 - montre].classList.remove("montre");
    }
    function revoir() {
      var l = toileLueurs({ etats: etats, age: lusA ? Date.now() - lusA : Infinity, mode: hote.mode, reco: !!hote.reco, ecran: hote.dataset.ecran });
      if (l.couleurs.length) peindre(l.couleurs);
      // Pour les écrans qui couvrent le fond (« Tout », les pages) : la même lueur, à la même force.
      if (l.haut) hote.style.setProperty("--lueur-lampes", l.haut === "rouge" ? toileLueursFond(["229,50,59"]) : toileLueursFond(l.couleurs));
      hote.style.setProperty("--lueur-lampes-o", l.haut === "rouge" ? "1" : l.haut ? ["0", ".65", ".95", "1"][l.force] : "0");
      var d = hote.dataset;
      if (l.page) d.lueurPage = l.page; else delete d.lueurPage;
      if (l.haut) d.lueurHaut = l.haut; else delete d.lueurHaut;
      if (l.force) d.lueurForce = String(l.force); else delete d.lueurForce;
      if (l.bas) d.lueurBas = l.bas; else delete d.lueurBas;
    }
    return {
      // Les états viennent d'être lus.
      donner: function (liste) { etats = liste; lusA = Date.now(); revoir(); },
      // Le temps a passé, le mode a changé, la session est perdue : la règle est relue.
      revoir: revoir,
      // Verrou, alarme : rien de la maison ne reste en mémoire.
      oublier: function () { etats = null; lusA = 0; revoir(); }
    };
  }
