  // ===== les lueurs du fond du mur (croquis 177) : « pas d'information, pas de lueur » =====
  // Le fond du mur est la matière unie. Deux lueurs le teintent, seulement quand elles disent quelque chose :
  //   en haut, les lampes allumées : ambre, en trois paliers (1 lampe, 2 à 4, 5 et plus) ;
  //   en bas, ce qui tourne : violet si un média est en lecture, sinon sarcelle si un ventilateur tourne ;
  //   rouge en haut et en bas tant qu'une alerte dure (alarme déclenchée, fumée, fuite d'eau) : elle passe devant tout.
  // Rien d'autre : ni l'activité d'Igor, ni un décor. Tout éteint, hors connexion, état inconnu, verrou : le fond est nu.
  // La source : les états que la toile reçoit déjà pour ses tuiles (GET /states, toutes les 5 s, bornés par le serveur
  // à ce que le mur a le droit de lire). Rien n'est demandé en plus à la maison.
  //
  // PERFORMANCE (l'ordinateur du mur) : cinq calques fixes, derrière tout le contenu, un par lueur et par couleur ;
  // leur dégradé ne change jamais, seule leur opacité change, par une transition CSS (2 s ; 0,6 s pour l'arrivée
  // d'une alerte). Aucune transition sur un fond, aucune repeinte par image, aucun flou, aucune animation permanente.
  // Un changement qui arrive pendant un fondu repart de la valeur en cours : jamais de saut.
  //
  // Au-delà de ce délai sans lecture réussie des états, on ne sait plus : les lueurs s'éteignent (en fondu).
  var TOILE_LUEURS_PERIME_MS = 20000;
  // La règle, pure : ce qu'on sait de la maison → les deux lueurs.
  //   e.etats : la liste des états reçus (ou rien) ; e.age : le temps écoulé depuis leur lecture, en ms ;
  //   e.mode : le mode de la toile (« veille » : l'accueil et ses écrans ; « toile » : une réponse ; le verrou et
  //   l'écran d'alarme n'ont pas de lueur) ; e.reco : la session est perdue (« Reconnexion… »).
  // Rend { haut: "" | "ambre" | "rouge", force: 0 à 3 (les paliers de l'ambre), bas: "" | "violet" | "sarcelle" | "rouge" }.
  function toileLueurs(e) {
    var rien = { haut: "", force: 0, bas: "" };
    if (!e || e.reco || (e.mode !== "veille" && e.mode !== "toile")) return rien;
    if (!Array.isArray(e.etats) || !(e.age <= TOILE_LUEURS_PERIME_MS)) return rien;
    var lampes = 0, media = false, ventilateur = false, alerte = false;
    e.etats.forEach(function (s) {
      if (!s || typeof s.entity_id !== "string") return;
      var domaine = s.entity_id.split(".")[0], etat = s.state;
      if (domaine === "light" && etat === "on") lampes++;
      else if (domaine === "media_player" && etat === "playing") media = true;
      else if (domaine === "fan" && etat === "on") ventilateur = true;
      else if (domaine === "alarm_control_panel" && etat === "triggered") alerte = true;
      else if (domaine === "binary_sensor" && etat === "on") {
        var sorte = s.attributes && s.attributes.device_class;
        if (sorte === "smoke" || sorte === "moisture") alerte = true;
      }
    });
    if (alerte) return { haut: "rouge", force: 0, bas: "rouge" };
    return {
      haut: lampes ? "ambre" : "", force: lampes >= 5 ? 3 : lampes >= 2 ? 2 : lampes ? 1 : 0,
      bas: media ? "violet" : ventilateur ? "sarcelle" : ""
    };
  }
  // Les calques. Chacun ne couvre que la bande où sa lueur se voit (le haut ou le bas de l'écran) ; les couleurs et
  // les forces sont celles de la planche E du croquis 177 (ambre .22 / .38 / .55 selon le palier, par l'opacité).
  var TOILE_LUEURS_CSS = [
    ".lueurs { position: absolute; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }",
    ".lueurs i { position: absolute; left: 0; right: 0; opacity: 0; transition: opacity 2s ease-in-out; }",
    ".lueurs .haut { top: 0; height: 30%; } .lueurs .bas { bottom: 0; height: 27%; }",
    ".lueurs .haut.ambre { background: radial-gradient(120% 133.4% at 50% 0%, rgba(185,118,42,.55), transparent 72%); }",
    ".lueurs .haut.rouge { background: radial-gradient(120% 133.4% at 50% 0%, rgba(229,50,59,.40), transparent 72%); }",
    ".lueurs .bas.violet { background: radial-gradient(120% 133.4% at 50% 100%, rgba(107,75,184,.50), transparent 72%); }",
    ".lueurs .bas.sarcelle { background: radial-gradient(120% 133.4% at 50% 100%, rgba(29,127,143,.50), transparent 72%); }",
    ".lueurs .bas.rouge { background: radial-gradient(120% 133.4% at 50% 100%, rgba(229,50,59,.34), transparent 72%); }",
    ":host([data-lueur-haut=ambre][data-lueur-force='1']) .lueurs .haut.ambre { opacity: .4; }",
    ":host([data-lueur-haut=ambre][data-lueur-force='2']) .lueurs .haut.ambre { opacity: .69; }",
    ":host([data-lueur-haut=ambre][data-lueur-force='3']) .lueurs .haut.ambre { opacity: 1; }",
    ":host([data-lueur-bas=violet]) .lueurs .bas.violet, :host([data-lueur-bas=sarcelle]) .lueurs .bas.sarcelle { opacity: 1; }",
    // L'alerte arrive vite (0,6 s) et repart comme le reste (2 s, la règle du dessus).
    ":host([data-lueur-haut=rouge]) .lueurs .haut.rouge, :host([data-lueur-bas=rouge]) .lueurs .bas.rouge { opacity: 1; transition: opacity .6s ease-out; }",
    "@media (prefers-reduced-motion: reduce) { .lueurs i, :host([data-lueur-haut=rouge]) .lueurs .haut.rouge, :host([data-lueur-bas=rouge]) .lueurs .bas.rouge { transition: none; } }"
  ].join("\n");
  // Pose les calques dans la racine de la toile (derrière tout : z-index négatif) et rend de quoi les tenir à jour.
  // Les calques naissent à zéro : la première lueur monte en fondu, même au chargement de la page.
  function toileLueursPoser(racine, hote) {
    var boite = el("div", "lueurs", racine);
    boite.setAttribute("aria-hidden", "true");
    ["haut ambre", "haut rouge", "bas violet", "bas sarcelle", "bas rouge"].forEach(function (c) { el("i", c, boite); });
    var etats = null, lusA = 0;
    function revoir() {
      var l = toileLueurs({ etats: etats, age: lusA ? Date.now() - lusA : Infinity, mode: hote.mode, reco: !!hote.reco });
      var d = hote.dataset;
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
