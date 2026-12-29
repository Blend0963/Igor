/*
 * « Interphone » dans « Réglages d'Igor » (public/site/reglages.html ; routes : interphone/routes.ts). Le fichier de
 * l'appairage contient une clé privée : il est lu ici le temps de partir au serveur, jamais gardé, jamais affiché ; le
 * serveur ne le rend jamais. La mise en mots est pure (window.InterphoneMots, essayée par
 * src/site/reglages-interphone.test.ts) ; la section reste cachée à qui n'est pas le propriétaire d'Igor.
 */
(function () {
  "use strict";
  var MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  var JOUR = 86400000, FICHIER_MAX = 32 * 1024;
  var MOTS = {
    demande: "La demande n'a pas été comprise par l'interphone.",
    identite: "Le fichier d'appairage est illisible.",
    expiree: "Le certificat a expiré : appairage à refaire sur place.",
    refusee: "Le service ne reconnaît plus ce fichier : appairage à refaire sur place.",
    injoignable: "Le service de l'interphone est hors ligne.",
    occupee: "La platine est déjà en communication.",
    rejetee: "L'interphone a refusé la commande.",
    delai: "Pas de réponse à temps : vérifier le portail avant de recommencer.",
    interne: "Erreur du programme de l'interphone.",
    absent: "Le programme de l'interphone manque sur cette machine."
  };

  function date(ms) { var d = new Date(ms); return d.getDate() + " " + MOIS[d.getMonth()] + " " + d.getFullYear(); }
  /** e : la réponse de GET …/interphone/reglage. */
  function certificat(e, maintenant) {
    if (e.identite !== "reglee") return { valeur: "Aucun fichier", ton: "dim", note: null };
    var fin = e.expire ? Date.parse(e.expire) : NaN;
    if (isNaN(fin)) return { valeur: "Déposé", ton: "ok", note: null };
    if (fin <= maintenant) return { valeur: "Expiré le " + date(fin), ton: "ko", note: "Appairage à refaire sur place." };
    var bientot = fin - maintenant < 30 * JOUR;
    return { valeur: "Jusqu'au " + date(fin), ton: bientot ? "attente" : "ok", note: bientot ? "Appairage à refaire sur place avant cette date." : null };
  }
  function pret(e) { return e.identite === "reglee" && typeof e.platine === "number"; }
  /** Une phrase pour ce refus ; un mot inconnu n'est jamais recopié à l'écran. */
  function echec(statut, mot) {
    if (statut === 403) return "Réservé au propriétaire d'Igor.";
    if (statut === 409) return "Une commande est déjà en cours.";
    if (statut === 429) return "Trop rapproché : attendre quelques secondes.";
    if (statut === 503) return "L'interphone n'est pas réglé.";
    if (statut === 400 || statut === 413) return "Ce n'est pas le fichier de l'appairage (credentials.json).";
    return Object.prototype.hasOwnProperty.call(MOTS, mot) ? MOTS[mot] : "La commande a échoué.";
  }
  window.InterphoneMots = { certificat: certificat, pret: pret, echec: echec };

  if (typeof document === "undefined" || !document.getElementById || !document.getElementById("interphone")) return;
  var $ = function (id) { return document.getElementById(id); };
  var etat = null, platines = null, nom = null, occupe = false;
  function el(tag, cls, parent, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function bouton(parent, cls, texte, geste) { var b = el("button", cls, parent, texte); b.type = "button"; b.disabled = occupe; b.addEventListener("click", geste); return b; }
  function dire(texte, ok) { var m = $("interphone-msg"); m.className = ok ? "m" : "err"; m.textContent = texte || ""; }
  function demander(methode, chemin, corps) {
    var o = { method: methode, credentials: "same-origin", headers: {} };
    if (methode !== "GET") o.headers["X-Igor-Site"] = "1";
    if (corps !== undefined) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(corps); }
    return fetch("/site/api/interphone" + chemin, o).catch(function () { throw new Error("Igor ne répond pas."); }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) {
        if (!r.ok) throw new Error(echec(r.status, b && b.error));
        return b;
      });
    });
  }
  /** Une demande à la fois : les boutons attendent la réponse (une ouverture peut prendre plusieurs secondes). */
  function faire(attente, promesse, apres) {
    if (occupe) return;
    occupe = true; dire(attente, true); dessiner();
    promesse().then(function (r) { occupe = false; dire("", true); apres(r); }, function (e) { occupe = false; dire(e.message); })
      .then(dessiner);
  }
  function deposer(fichier) {
    if (!fichier) return;
    if (fichier.size > FICHIER_MAX) { dire(echec(400)); return; }
    faire("Envoi du fichier…", function () {
      return fichier.text().then(function (texte) {
        var lu;
        try { lu = JSON.parse(texte); } catch (e) { throw new Error(echec(400)); }
        if (!lu || typeof lu !== "object" || Array.isArray(lu)) throw new Error(echec(400));
        return demander("PUT", "/reglage", { identite: lu });
      });
    }, function (r) { etat = r; platines = null; });
  }
  function regler(corps) { faire("Enregistrement…", function () { return demander("PUT", "/reglage", corps); }, function (r) { etat = r; if (corps.nom !== undefined) nom = null; }); }

  function dessiner() {
    var box = $("interphone-form"); box.textContent = "";
    var c = el("div", "c", box), cert = certificat(etat, Date.now()), la = etat.identite === "reglee";

    // Le fichier de l'appairage.
    var f = el("div", "f", c), haut = el("div", "row", f), g = el("div", "grow", haut);
    el("div", "n", g, "Certificat");
    el("div", "ov-v " + cert.ton, g, cert.valeur).style.textAlign = "left";
    if (cert.note) el("div", "m", g, cert.note);
    var choix = el("input", "", f); choix.type = "file"; choix.accept = ".json,application/json"; choix.hidden = true;
    choix.setAttribute("aria-label", "Fichier de l'appairage");
    choix.addEventListener("change", function () { var x = choix.files && choix.files[0]; choix.value = ""; deposer(x); });
    bouton(haut, la ? "" : "go", la ? "Remplacer le fichier" : "Déposer le fichier", function () { choix.click(); });
    if (la) bouton(haut, "no", "Effacer", function () {
      if (!window.confirm("Effacer le fichier de l'appairage ? Igor n'ouvrira plus ce portail.")) return;
      faire("Effacement…", function () { return demander("DELETE", "/identite"); }, function (r) { etat = r; platines = null; });
    });
    if (!la) return;

    // La platine de rue.
    f = el("div", "f", c); haut = el("div", "row", f); g = el("div", "grow", haut);
    var l = el("label", "", g, "Platine"); l.htmlFor = "interphone-platine";
    if (platines && platines.length) {
      var s = el("select", "", g); s.id = "interphone-platine"; s.disabled = occupe;
      var connue = platines.some(function (p) { return p.id === etat.platine; });
      if (!connue) { var o0 = el("option", "", s, etat.platine ? "Platine " + etat.platine : "Choisir une platine"); o0.value = ""; o0.selected = true; }
      platines.forEach(function (p) { var o = el("option", "", s, p.nom || "Platine " + p.id); o.value = String(p.id); o.selected = p.id === etat.platine; });
      s.addEventListener("change", function () { if (s.value) regler({ platine: Number(s.value) }); });
    } else el("div", "m", g, platines ? "Aucune platine trouvée." : etat.platine ? "Platine " + etat.platine : "Aucune platine choisie");
    bouton(haut, etat.platine ? "" : "go", "Chercher les platines", function () {
      faire("Recherche des platines…", function () { return demander("POST", "/platines"); }, function (r) { platines = Array.isArray(r.platines) ? r.platines : []; });
    });

    // La sortie : le contact qui commande la gâche.
    f = el("div", "f row", c); g = el("div", "grow", f);
    el("div", "n", g, "Sortie"); el("div", "m", g, "Le contact qui commande la gâche");
    var seg = el("div", "seg", f); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Sortie");
    [1, 2].forEach(function (n) {
      var b = bouton(seg, "", "Sortie " + n, function () { if (etat.sortie !== n) regler({ sortie: n }); });
      b.setAttribute("aria-pressed", String(etat.sortie === n));
    });

    // Le nom du bouton de l'autoradio.
    f = el("div", "f", c); l = el("label", "", f, "Nom du bouton"); l.htmlFor = "interphone-nom";
    haut = el("div", "row", f);
    var n = el("input", "", haut); n.id = "interphone-nom"; n.maxLength = 20; n.autocomplete = "off"; n.value = nom === null ? etat.nom || "" : nom; n.placeholder = "Portail"; n.disabled = occupe;
    n.style.width = "auto";
    var garder = bouton(haut, "", "Enregistrer", function () { regler({ nom: n.value }); });
    function change() { nom = n.value; garder.disabled = occupe || n.value.trim() === (etat.nom || ""); }
    n.addEventListener("input", change); change();
    n.addEventListener("keydown", function (e) { if (e.key === "Enter" && !garder.disabled) garder.click(); });

    var bas = el("div", "foot", c);
    var essai = bouton(bas, "go", "Essayer", function () {
      if (!window.confirm("Ouvrir le portail maintenant ?")) return;
      faire("Ouverture…", function () { return demander("POST", "/ouvrir"); }, function () { dire("Commande acceptée par l'interphone. L'état du portail n'est pas connu d'Igor.", true); });
    });
    essai.disabled = occupe || !pret(etat);
  }
  demander("GET", "/reglage")
    .then(function (e) { if (!e || e.ok !== true) return; etat = e; dessiner(); $("interphone").hidden = false; })
    .catch(function () { /* section cachée : pas le propriétaire d'Igor, ou cœur sans interphone */ });
})();
