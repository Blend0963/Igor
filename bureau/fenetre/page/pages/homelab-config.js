// Homelab, la page « Configuration » : les machines du terminal. À gauche celles qui sont enregistrées et celles qu'Igor connaît
// sans qu'elles y soient ; à droite le formulaire et l'essai, étape par étape, avec la correction de chaque échec.
// Aucune clé privée ni aucun secret n'est demandé : une clé se choisit par son NOM ; ce que ssh demande se saisit dans le terminal.
// Igor-poste vérifie de nouveau tout ce qui est écrit ici (igor_poste/machines.py).
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, P = H.poste, K = H.pt, T = H.term, el = K.el, b = K.b;
  var C = H.config = {}, essais = {}, cles = null, agent = false, clesLues = false, choix = "", coches = {}, enAjout = {}, V = {}, form = null, tous = false;

  C.cles = function () { if (P.etat && !clesLues) lireCles(); return cles; };
  function lireCles() {
    clesLues = true;
    return P.appel("cles_ici").then(function (r) { cles = r.ok && Array.isArray(r.cles) ? r.cles : null; agent = r.agent === true; if (!r.ok) setTimeout(function () { clesLues = false; }, 5000); redessiner(); return r; });
  }
  // Un essai ne vaut que pour ce qui a été essayé : une machine modifiée depuis est à essayer de nouveau.
  function essaye(m) { return JSON.stringify([m.adresse, m.utilisateur, +m.port || 22, m.genre || "linux", m.cle || ""]); }
  C.essaiDe = function (nom) { var x = essais[nom], m = x && P.machine(nom); return m && x.pour === essaye(m) ? x : null; };
  // Le formulaire se quitte : l'essai qu'il a lancé s'arrête avec lui.
  function lacher() { var f = form; form = null; if (f) f.abandonner(true); }
  function redessiner() { if (V.gauche) dessiner(); if (T.enVue()) T.dessiner(); if (form) form.redire(); }

  // ----- l'essai d'une connexion, étape par étape -----
  var ETAPES = [["adresse", "Adresse"], ["port", "Port SSH"], ["empreinte", "Empreinte"], ["cle", "Clé"], ["suivi", "Suivi du dossier"]];
  // `vise` : { nom } pour une machine enregistrée, { machine } avant d'enregistrer.
  function essayer(vise, surLigne) {
    var x = { encours: true, etapes: {}, code: "", reussi: false, pour: essaye(vise.machine || P.machine(vise.nom) || {}) };
    if (vise.nom) essais[vise.nom] = x;
    var p = P.appel("essayer", vise, function (l) {
      if (typeof l.etape !== "string") return;
      x.etapes[l.etape] = l; if (l.etat === "echec" && !x.code) x.code = l.code || "erreur";
      if (surLigne) surLigne(x);
    });
    x.annuler = p.annuler;
    x.fini = p.then(function (r) {
      x.encours = false; x.reussi = r.ok === true && r.reussi === true; x.faute = r.ok ? "" : P.phrase(r.erreur); x.quand = Date.now();
      if (surLigne) surLigne(x);
    });
    return x;
  }
  // Trois à la fois : la liste entière est vérifiée sans occuper toutes les machines d'un coup.
  function toutEssayer(noms) {
    var l = noms.slice(); tous = true; redessiner();
    function suite() { var n = l.shift(); return n ? essayer({ nom: n }, redessiner).fini.then(suite) : Promise.resolve(); }
    return Promise.all([suite(), suite(), suite()]).then(function () { tous = false; redessiner(); });
  }
  var MARCHE = {
    proxmox: ["Proxmox", "SSH y est actif d'office. Sinon, dans la console du nœud :", "systemctl enable --now ssh"],
    debian: ["Debian", "Dans la console de la machine, avec le compte root :", "apt install openssh-server && systemctl enable --now ssh"],
    opnsense: ["OPNsense", "Système, Paramètres, Administration, « Secure Shell » : activer le serveur et la connexion de root.", "Interface d'écoute : le réseau d'administration."],
  };
  function dire(x) {      // l'état d'une machine, en un mot, dans la liste
    if (!x) return ["", ""];
    if (x.encours) return ["Essai en cours", "dx"];
    if (x.reussi) return ["Prête", "vert"];
    return [{ adresse_inconnue: "Adresse inconnue", port_ferme: "SSH désactivé", port_muet: "Aucune réponse", pas_ssh: "Autre service sur ce port", empreinte_inconnue: "Empreinte à accepter", empreinte_changee: "Empreinte modifiée", cle_refusee: "Clé à installer", cle_protegee: "Clé protégée", cle_absente: "Clé absente" }[x.code] || x.faute || "Échec", /^(empreinte_inconnue|cle_refusee|cle_protegee|cle_absente)$/.test(x.code) ? "amb" : "rge"];
  }

  // ----- le formulaire, le même dans la page et dans un dialogue -----
  function proxmox(e) { return "hote" === e.type; }
  function opnsense(e) { return "routeur" === e.type || /opnsense|pfsense/i.test((e.nom || "") + (e.systeme || "")); }
  function prerempli(e) {
    var free = opnsense(e) || /freebsd/i.test(e.systeme || "");
    return { titre: (e.nom || "").slice(0, 40), adresse: e.adresse || "", utilisateur: proxmox(e) || opnsense(e) ? "root" : "", port: 22, genre: free ? "freebsd" : "linux", igor: e.id || undefined, web: proxmox(e) ? { port: 8006, https: true } : opnsense(e) ? { port: 443, https: true } : null, sorte: opnsense(e) ? "opnsense" : proxmox(e) ? "proxmox" : "debian" };
  }
  function lire(f, ancien) {
    var titre = f.titre.trim(), nom = P.nomDe(titre), adresse = f.adresse.trim(), compte = f.utilisateur.trim(), port = f.port.trim() || "22", web = f.web.trim();
    if (!nom || nom === "local" || titre.length > 40) return { champ: "titre", faute: "Nom à corriger : des lettres et des chiffres, 40 au plus" };
    if (!/^([A-Za-z0-9]([A-Za-z0-9.-]{0,252}[A-Za-z0-9])?|[0-9A-Fa-f:]{2,45})$/.test(adresse)) return { champ: "adresse", faute: adresse ? "Adresse non valide" : "Adresse à indiquer" };
    if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,31}$/.test(compte)) return { champ: "utilisateur", faute: compte ? "Compte non valide" : "Compte à indiquer" };
    if (!/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535) return { champ: "port", faute: "Port non valide" };
    if (web && (!/^\d{1,5}$/.test(web) || +web < 1 || +web > 65535)) return { champ: "web", faute: "Port de la page web non valide" };
    var m = { titre: titre, adresse: adresse, utilisateur: compte, port: +port, genre: f.genre };
    if (ancien) m.nom = ancien;
    if (f.cle) m.cle = f.cle;
    if (web) m.web = { port: +web, https: f.https };
    if (f.igor) m.igor = f.igor;
    return { machine: m };
  }
  // o : { depart, ancien?, fixe?, enregistree(nom), fermer? }
  function formulaire(o) {
    var d = o.depart, F = { ancien: o.ancien || "", essai: o.ancien ? C.essaiDe(o.ancien) : null, lance: null, quitte: false, marche: d.sorte || (d.genre === "freebsd" ? "opnsense" : "debian") }, champs = {}, noeud = el("div", "formu"), faute = el("p", "rge"), etapes = el("div", "essai"), pied = el("div", "gst");
    faute.setAttribute("role", "alert");
    function champ(cle, nom, valeur, exemple, classe) {
      var c = champs[cle] = el("input"); c.value = valeur === undefined || valeur === null ? "" : String(valeur); c.placeholder = exemple || ""; c.spellcheck = false; c.autocomplete = "off"; c.disabled = !!o.fixe; K.cle(c, "champ:" + cle);
      c.addEventListener("input", function () { c.classList.remove("faux"); faute.textContent = ""; perime(); });
      c.addEventListener("keydown", function (ev) { if (ev.key === "Enter") lancer(); });
      return el("label", classe || "", null, [el("span", null, nom), c]);
    }
    function bascule(nom, l, valeur, action) {
      var s = el("div", "seg"); s.setAttribute("role", "group"); s.setAttribute("aria-label", nom);
      l.forEach(function (x) { var u = K.clic(el("button", x[0] === valeur ? "on" : "", x[1]), function () { Array.prototype.forEach.call(s.children, function (y) { y.classList.toggle("on", y === u); y.setAttribute("aria-pressed", y === u ? "true" : "false"); }); action(x[0]); }); u.setAttribute("aria-pressed", x[0] === valeur ? "true" : "false"); u.disabled = !!o.fixe; s.appendChild(u); });
      return el("div", "groupe-f", null, [el("span", null, nom), s]);
    }
    F.genre = d.genre === "freebsd" ? "freebsd" : "linux"; F.https = d.web ? d.web.https !== false : true;
    var cle = champs.cle = el("select"), ligneCle = el("label", null, null, [el("span", null, "Clé"), el("span", "choix", null, [cle, I.ic("droite")])]);
    cle.disabled = !!o.fixe; K.cle(cle, "champ:cle");
    function clesDites() {
      var l = cles || [], v = cle.value || d.cle || ""; K.vider(cle);
      function option(valeur, texte) { var x = el("option", null, texte); x.value = valeur; cle.appendChild(x); }
      option("", agent ? "Choix automatique, agent compris" : "Choix automatique");
      l.forEach(function (x) { option(x.chemin, x.nom + (x.genre ? ", " + x.genre : "") + (x.agent ? ", dans l'agent" : "")); });
      if (v && !l.some(function (x) { return x.chemin === v; })) option(v, v);
      cle.value = v;
    }
    cle.addEventListener("change", function () { d.cle = cle.value; perime(); suite(); });
    var web = champ("web", "Page web, port", d.web ? d.web.port : "", "Aucune");
    [champ("titre", "Nom affiché", d.titre || d.nom, "serveur-1"), champ("adresse", "Adresse", d.adresse, "192.0.2.10"),
      el("div", "paire", null, [champ("utilisateur", "Compte", d.utilisateur, "admin"), champ("port", "Port SSH", d.port || 22, "22")]),
      bascule("Système", [["linux", "Linux"], ["freebsd", "FreeBSD"]], F.genre, function (v) { F.genre = v; perime(); suite(); }), ligneCle,
      el("div", "paire", null, [web, bascule("Adresse web", [[true, "https"], [false, "http"]], F.https, function (v) { F.https = v; })])].forEach(function (x) { noeud.appendChild(x); });
    noeud.insertBefore(faute, noeud.firstChild); noeud.insertBefore(etapes, noeud.firstChild);      // l'essai en tête : il se lit sans défiler
    clesDites();

    function valeurs() {
      var r = lire({ titre: champs.titre.value, adresse: champs.adresse.value, utilisateur: champs.utilisateur.value, port: champs.port.value, web: champs.web.value, https: F.https, genre: F.genre, cle: cle.value, igor: d.igor }, F.ancien);
      Object.keys(champs).forEach(function (k) { champs[k].classList.toggle("faux", r.champ === k); });
      faute.textContent = r.faute || ""; if (r.champ) champs[r.champ].focus();
      return r.machine || null;
    }
    function change() { var m = P.machine(F.ancien); return !m || champs.titre.value.trim() !== (m.titre || m.nom) || champs.adresse.value.trim() !== m.adresse || champs.utilisateur.value.trim() !== m.utilisateur || +champs.port.value !== m.port || F.genre !== m.genre || (cle.value || "") !== (m.cle || "") || champs.web.value.trim() !== (m.web ? String(m.web.port) : "") || (m.web && F.https !== (m.web.https !== false)); }
    function vise() { if (F.ancien && !change()) return { nom: F.ancien }; var m = valeurs(); return m && { machine: m }; }
    // Une valeur essayée a changé : l'essai en cours s'arrête, un résultat s'efface, et ce qui arrive encore de lui est ignoré.
    function perime() {
      if (F.essai && F.essai.pour !== essaye({ adresse: champs.adresse.value.trim(), utilisateur: champs.utilisateur.value.trim(), port: champs.port.value.trim(), genre: F.genre, cle: cle.value })) F.abandonner(false);
    }
    F.abandonner = function (quitte) {
      var x = F.lance; F.lance = F.essai = null; F.quitte = F.quitte || quitte;
      if (!x || !x.encours) return;
      Object.keys(essais).forEach(function (k) { if (essais[k] === x) delete essais[k]; });
      x.annuler();
    };
    function lancer() {
      if (F.quitte || (F.essai && F.essai.encours)) return;
      var v = vise(); if (!v) return;
      F.essai = F.lance = essayer(v, function (x) { if (F.essai === x) suite(); if (V.gauche) dessiner(); });
      suite(); if (V.gauche) dessiner();
    }
    F.lancer = lancer;
    var enregistrer = I.unique(function (ensuite) {
      if (F.ancien && !change()) return ensuite(F.ancien);
      var m = valeurs(); if (!m) return;
      return P.appel("machine_ecrire", F.ancien ? { machine: m, ancien: F.ancien } : { machine: m }).then(function (r) {
        if (!r.ok) { faute.textContent = P.phrase(r.erreur); if (r.erreur === "nom_pris") { champs.titre.classList.add("faux"); champs.titre.focus(); } return; }
        if (F.essai && !F.essai.encours) essais[r.nom] = F.essai;
        ensuite(r.nom);
      });
    });
    function accepter(x) {
      var v = vise(); if (!v) return;
      P.appel("cle_accepter", Object.assign({}, v, { empreinte: x.empreinte })).then(function (r) { if (r.ok) lancer(); else { faute.textContent = P.phrase(r.erreur); } });
    }
    function installer() { enregistrer(function (nom) { if (o.fermer) o.fermer(); T.installer(nom).then(function (r) { if (r.ok && H.etat.onglet === "config") { H.ouvrir("terminal"); T.dire("Commande écrite dans Local, à valider avec la touche Entrée"); } }); }); }
    function local(commande) { return function () { if (o.fermer) o.fermer(); if (H.etat.onglet === "config") H.ouvrir("terminal"); T.dansLocal(commande); }; }
    function corriger(k) { return function () { champs[k].focus(); champs[k].select(); }; }
    function marche() {
      var n = el("div", "marche"), s = el("div", "seg petit-seg"), t = el("div");
      function poser() { var m = MARCHE[F.marche]; K.vider(t); t.appendChild(el("p", null, m[1])); t.appendChild(el(F.marche === "opnsense" ? "p" : "code", "lisible", m[2])); Array.prototype.forEach.call(s.children, function (u) { u.classList.toggle("on", u.dataset.m === F.marche); }); }
      Object.keys(MARCHE).forEach(function (k) { var u = K.clic(el("button", "", MARCHE[k][0]), function () { F.marche = k; poser(); }); u.dataset.m = k; s.appendChild(u); });
      n.appendChild(el("b", null, "Activer SSH")); n.appendChild(s); n.appendChild(t); poser();
      return n;
    }
    // Pour chaque échec : ce que c'est, et le bouton qui corrige.
    function remede(x) {
      var c = x.code, k = (cle.value || (cles && cles[0] && cles[0].chemin) || "~/.ssh/id_ed25519"), refaire = b("Essayer de nouveau", lancer, "pt");
      if (c === "adresse_inconnue") return ["Ce nom ne mène à aucune adresse. Une adresse en chiffres convient aussi.", [b("Corriger l'adresse", corriger("adresse"), "pt cl2")]];
      if (c === "port_ferme") return ["La machine est là, mais refuse ce port : SSH est désactivé, ou écoute sur un autre port.", [refaire, b("Corriger le port", corriger("port"), "pt")], marche()];
      if (c === "port_muet") return ["Aucune réponse : machine arrêtée, adresse fausse, ou pare-feu entre les deux réseaux.", [refaire, b("Corriger l'adresse", corriger("adresse"), "pt")], marche()];
      if (c === "pas_ssh") return ["Un autre service répond sur ce port.", [b("Corriger le port", corriger("port"), "pt cl2")]];
      if (c === "empreinte_inconnue") return ["À comparer avec l'empreinte affichée sur la machine elle-même.", [x.empreinte ? b("Accepter l'empreinte", function () { accepter(x); }, "pt cl2") : refaire], x.empreinte ? el("code", "lisible", x.empreinte) : null];
      if (c === "empreinte_changee") return ["Danger : la machine a été réinstallée, ou la connexion est interceptée. Une empreinte modifiée ne s'accepte pas ici. Après vérification sur la machine, son ancienne empreinte se retire de ~/.ssh/known_hosts.", [refaire], x.empreinte ? el("code", "lisible", x.empreinte) : null];
      if (c === "cle_refusee") return ["La machine ne connaît pas encore cette clé. L'installation demande une seule fois le mot de passe du compte, dans le terminal.", [b(F.ancien && !change() ? "Installer la clé" : "Enregistrer et installer la clé", installer, "pt cl2")]];
      if (c === "cle_protegee") return ["Cette clé a une phrase secrète. Ajoutée à l'agent, elle n'est demandée qu'une fois par session.", [b("Écrire la commande dans Local", local("ssh-add " + k), "pt cl2"), refaire], el("code", "lisible", "ssh-add " + k)];
      if (c === "cle_absente") return ["Aucune clé SSH sur l'ordinateur, ou celle choisie n'existe plus.", [b("Créer une clé SSH dans Local", local("ssh-keygen -t ed25519"), "pt cl2"), refaire], el("code", "lisible", "ssh-keygen -t ed25519")];
      return [P.phrase(c), [refaire]];
    }
    function suite() {
      var x = F.essai, neuve = !F.ancien;
      K.poser(etapes, x ? [x.encours, x.etapes, x.reussi, x.faute, F.marche && 0] : null, function () {
        if (!x) return;
        etapes.appendChild(K.st("Essai de connexion"));
        var arret = false;
        ETAPES.forEach(function (e) {
          var l = x.etapes[e[0]], etat = l ? l.etat : x.encours && !arret ? "attend" : "passee", rate = etat === "echec" && e[0] !== "suivi";
          if (rate) arret = true;
          var mot = { ok: "Correct", encours: "En cours", echec: e[0] === "suivi" ? "Non suivi" : "À corriger", passee: l && l.code === "suivi_absent" ? "Non suivi" : "Passée", attend: "" }[etat] || "", droite = el("span", "v" + (etat === "ok" ? " vert" : etat === "echec" ? (e[0] === "suivi" || /inconnue$|refusee|protegee|absente/.test(l.code || "") && e[0] !== "adresse" ? " amb" : " rge") : ""), mot);
          etapes.appendChild(el("div", "l etp " + etat, null, [el("i"), el("div", null, null, [el("b", null, e[1]), l && l.detail && !rate && typeof l.detail === "string" ? el("small", null, l.detail) : null]), droite]));
          if (rate) { var r = remede(l); etapes.appendChild(el("div", "remede", null, [el("p", null, r[0]), r[2] || null, K.gst(r[1])])); }
        });
        if (x.faute) etapes.appendChild(el("div", "remede", null, [el("p", null, x.faute), K.gst([b("Essayer de nouveau", lancer, "pt")])]));
        else if (x.reussi) etapes.appendChild(el("p", "vert fin-e", "Connexion possible"));
      });
      var zone = noeud.parentElement;
      if (x && zone && zone.classList.contains("def")) zone.scrollTop = 0;
      var modifiee = neuve || change();
      K.poser(pied, [!!(x && x.encours), !!(x && x.reussi), neuve, modifiee, o.fixe], function () {
        var e = x && x.encours ? b("Arrêter l'essai", function () { if (x.annuler) x.annuler(); }) : b("Essayer", lancer, neuve && !(x && x.reussi) ? "cl2" : "");
        if (o.fermer) pied.appendChild(b("Annuler", o.fermer));
        if (!neuve && !modifiee) pied.appendChild(b("Terminal", function () { ouvrirTerminal(F.ancien); }, "cl2"));
        pied.appendChild(e);
        if (!o.fixe && modifiee) pied.appendChild(b("Enregistrer", function () { enregistrer(o.enregistree); }, (x && x.reussi) || !neuve ? "cl2" : ""));
        if (!o.fixe && !neuve) pied.appendChild(b("Retirer", function () { retirer(F.ancien); }));
      });
    }
    noeud.addEventListener("input", suite);
    F.noeud = noeud; F.pied = pied; F.champs = champs;
    F.redire = function () { if (cles && cle.options.length - 1 < cles.length) clesDites(); if (F.ancien && !(F.lance && F.lance.encours) && !change()) F.essai = C.essaiDe(F.ancien); suite(); };
    F.premier = function () { var k = ["titre", "adresse", "utilisateur"].filter(function (x) { return !champs[x].value; })[0]; if (k && !o.fixe) champs[k].focus(); };
    if (!clesLues && P.etat) lireCles();
    suite();
    return F;
  }
  function ouvrirTerminal(n) { H.ouvrir("terminal"); T.ouvrir(n); }
  function retirer(n) {
    var m = P.machine(n);
    K.dialogue("Retirer " + (m ? m.titre || m.nom : n) + " ?", [el("p", null, "Son onglet se ferme. Aucun changement sur la machine elle-même.")], [b("Annuler", H.fermerDialogue), b("Retirer", function () {
      H.fermerDialogue(); P.appel("machine_retirer", { nom: n }).then(function (r) { if (r.ok) { delete essais[n]; choisir(""); } else I.dire(P.phrase(r.erreur), "ko"); });
    }, "danger")]);
  }

  // Une machine pas encore connue du terminal : le formulaire, prérempli, par-dessus la page ; enregistré, son terminal s'ouvre.
  C.ajouter = function (e, commande) {
    if (!P.etat) return T.montrer();
    if (H.etat.onglet === "config") return choisir(e.id ? "a:" + e.id : "neuf");
    var f = formulaire({ depart: prerempli(e), fermer: H.fermerDialogue, enregistree: function (nom) { H.fermerDialogue(); T.ouvrir(nom, commande); } });
    lacher(); f.pied.classList.add("pied-d");
    var boite = K.dialogue(e.nom ? "Ajouter " + e.nom : "Ajouter une machine", [el("p", null, "Le terminal s'ouvre une fois la machine enregistrée."), K.defile("form", [f.noeud]), f.pied], null, true);
    form = f; if (boite.parentElement && boite.parentElement.options) boite.parentElement.options.ferme = lacher;      // Échap ou un clic à côté ferment aussi
    f.premier();
  };
  C.montrer = function (nom, essai) { choix = "n:" + nom; lacher(); V.vuD = ""; if (H.etat.onglet !== "config") H.ouvrir("config"); else dessiner(); if (essai && form) form.lancer(); };

  // ----- la page : à gauche, les listes -----
  function choisir(c) { if (c && c === choix && form) return form.premier(); choix = c; lacher(); V.vuD = ""; dessiner(); if (form) form.premier(); }
  function enregistrees(h) {
    var l = P.etat.machines;
    K.poser(h, [l, choix, tous, l.map(function (m) { var x = C.essaiDe(m.nom), o = P.onglet(m.nom); return [x && dire(x), x && x.encours, o && o.lien]; }), P.etat.erreurs], function () {
      h.appendChild(el("div", "tt", null, [el("h3", null, "Machines enregistrées"), el("div", "ra", null, [l.length ? Object.assign(b(tous ? "Essai en cours" : "Tout essayer", function () { toutEssayer(l.map(function (m) { return m.nom; })); }, "pt"), { disabled: tous }) : null, b("Ajouter une machine", function () { choisir("neuf"); }, "pt cl2")])]));
      if ((P.etat.erreurs || []).length) h.appendChild(el("p", "rge", "Liste des machines illisible : " + P.etat.erreurs.map(function (x) { return x === "nixos" ? "configuration NixOS" : "fichier de l'ordinateur"; }).join(", ")));
      if (!l.length) return void h.appendChild(el("div", "seul", null, [el("b", null, "Aucune machine enregistrée"), el("p", null, P.aAjouter().length ? "Celles qu'Igor connaît sont dessous, prêtes à ajouter." : "Une adresse et un compte suffisent."), b("Ajouter une machine", function () { choisir("neuf"); }, "cl2")]));
      h.appendChild(el("div", "tr en", null, ["Machine", "Adresse", "Clé", "État"].map(function (t) { return el("span", null, t); })));
      h.appendChild(listeDe("machines", l.map(function (m) {
        var o = P.onglet(m.nom), x = C.essaiDe(m.nom), d = o && o.lien === "ouverte" ? ["Connectée", "vert"] : x ? dire(x) : o && /^(perdue|refusee|cle_changee)$/.test(o.lien) ? [{ perdue: "Connexion perdue", refusee: "Connexion impossible", cle_changee: "Empreinte modifiée" }[o.lien], "rge"] : ["À essayer", ""];
        var nomCle = m.cle ? m.cle.split("/").pop() : "Automatique";
        return K.cle(K.clic(el("button", "tr li2" + (choix === "n:" + m.nom ? " on" : ""), null, [
          el("span", "nm", null, [el("i", d[1] === "dx" ? "amb" : d[1]), el("span", null, null, [el("b", null, m.titre || m.nom), el("small", null, m.fixe ? "Configuration NixOS" : m.genre === "freebsd" ? "FreeBSD" : "Linux")])]),
          el("span", "ad", null, [el("b", null, m.adresse + (m.port !== 22 ? ":" + m.port : "")), el("small", null, m.utilisateur)]), el("span", "ke", nomCle), el("span", "v " + d[1], d[0])]), function () { choisir("n:" + m.nom); }), "n:" + m.nom);
      })));
    });
  }
  function listeDe(cle, l) { var d = K.bords(el("div", "lst", null, l)); d.dataset.defile = cle; return d; }
  function aAjouter(h) {
    var l = P.aAjouter(), n = l.filter(function (e) { return coches[e.id]; });
    h.hidden = !l.length;
    K.poser(h, [l.map(function (e) { return [e.id, e.nom, e.adresse, e.systeme, e.etat, !!coches[e.id]]; }), choix], function () {
      if (!l.length) return;
      h.appendChild(el("div", "tt", null, [el("h3", null, "À ajouter"), el("div", "ra", null, [b(n.length === l.length ? "Tout désélectionner" : "Tout sélectionner", function () { l.forEach(function (e) { coches[e.id] = n.length !== l.length; }); if (n.length === l.length) choisir(""); else choisir("plusieurs"); }, "pt"), n.length > 1 ? b("Ajouter " + n.length + " machines", function () { choisir("plusieurs"); }, "pt cl2") : null])]));
      h.appendChild(listeDe("ajouts", l.map(function (e) {
        var c = K.clic(el("button", "case" + (coches[e.id] ? " on" : "")), function () { coches[e.id] = !coches[e.id]; if (l.filter(function (x) { return coches[x.id]; }).length > 1) choisir("plusieurs"); else dessiner(); }); c.setAttribute("role", "checkbox"); c.setAttribute("aria-checked", coches[e.id] ? "true" : "false"); c.setAttribute("aria-label", "Sélectionner " + e.nom); K.cle(c, "case:" + e.id);
        var vers = K.cle(K.clic(el("button", "vers", null, [el("b", null, e.nom), el("small", null, [e.adresse || "Adresse à indiquer", e.systeme || { hote: "Serveur", vm: "Machine virtuelle", ct: "Conteneur LXC", reseau: "Équipement réseau" }[e.type] || "", e.etat === "off" ? "arrêtée" : ""].filter(Boolean).join(", "))]), function () { choisir("a:" + e.id); }), "vers:" + e.id);
        return el("div", "l aj" + (choix === "a:" + e.id ? " on" : ""), null, [c, vers, K.cle(b("Ajouter", function () { ajouterVite(e); }, "pt"), "aj:" + e.id)]);
      })));
    });
  }
  // En un clic quand rien ne manque ; sinon le formulaire s'ouvre sur ce qui manque.
  function ajouterVite(e) {
    var d = prerempli(e);
    if (enAjout[e.id]) return;
    if (!d.adresse || !d.utilisateur) return choisir("a:" + e.id);
    enAjout[e.id] = true;
    ecrire(d).then(function (r) { delete enAjout[e.id]; if (!r.ok) { choisir("a:" + e.id); I.dire(P.phrase(r.erreur), "ko"); return; } delete coches[e.id]; C.montrer(r.nom, true); });
  }
  function ecrire(d) { var m = { titre: d.titre, adresse: d.adresse, utilisateur: d.utilisateur, port: d.port, genre: d.genre }; if (d.cle) m.cle = d.cle; if (d.web) m.web = d.web; if (d.igor) m.igor = d.igor; return P.appel("machine_ecrire", { machine: m }); }

  // ----- à droite -----
  function plusieurs(h) {
    var l = P.aAjouter().filter(function (e) { return coches[e.id]; }), compte = el("input"), adresses = {}, faute = el("p", "rge");
    compte.placeholder = "admin"; compte.spellcheck = false; compte.setAttribute("aria-label", "Compte commun"); K.cle(compte, "commun");
    h.appendChild(el("div", "tt", null, [el("h3", null, K.pluriel(l.length, "machine") + " à ajouter")])); h.appendChild(el("p", "sous", "Port 22, clé choisie d'elle-même"));
    var corps = [el("label", "", null, [el("span", null, "Compte des machines Linux"), compte]), el("p", "note", "Proxmox et OPNsense s'ouvrent avec le compte root.")].concat(l.map(function (e) {
      var d = prerempli(e), c = null; if (!d.adresse) { c = adresses[e.id] = el("input"); c.placeholder = "Adresse"; c.setAttribute("aria-label", "Adresse de " + e.nom); }
      return el("div", "l", null, [el("div", null, null, [el("b", null, e.nom), c || el("small", null, d.adresse)]), el("span", "v", d.utilisateur || "")]);
    }), [faute]);
    h.appendChild(K.defile("plusieurs", [el("div", "formu", null, corps)]));
    var partir = b("Ajouter et essayer", function () {
      var f = l.map(function (e) { var d = prerempli(e); d.adresse = d.adresse || adresses[e.id].value.trim(); d.utilisateur = d.utilisateur || compte.value.trim(); d.id = e.id; return d; });
      if (f.some(function (d) { return !d.utilisateur; })) { faute.textContent = "Compte à indiquer"; compte.classList.add("faux"); compte.focus(); return; }
      var vide = f.filter(function (d) { return !d.adresse; })[0]; if (vide) { faute.textContent = "Adresse à indiquer : " + vide.titre; adresses[vide.id].focus(); return; }
      partir.disabled = true; var faits = [], rates = [];
      f.reduce(function (p, d) { return p.then(function () { return ecrire(d).then(function (r) { if (r.ok) { faits.push(r.nom); delete coches[d.id]; } else rates.push(d.titre + " (" + P.phrase(r.erreur).toLowerCase() + ")"); }); }); }, Promise.resolve()).then(function () {
        choix = ""; V.vuD = ""; if (rates.length) I.dire("Ajout impossible : " + rates.join(", "), "ko"); toutEssayer(faits);
      });
    }, "cl2");
    h.appendChild(K.gst([partir, b("Annuler", function () { coches = {}; choisir(""); })]));
    compte.focus();
  }
  function accueil(h) {
    h.appendChild(el("div", "tt", null, [el("h3", null, "Clés SSH")])); h.appendChild(el("p", "sous", "Conservées sur l'ordinateur, jamais lues par Igor"));
    var l = cles || [], corps = l.map(function (x) { return K.l(x.nom, x.genre || "", x.agent ? "Dans l'agent" : "", "vert"); });
    if (cles && !l.length) corps = [el("div", "remede", null, [el("p", null, "Aucune clé sur l'ordinateur. Une clé remplace les mots de passe : une seule suffit pour toutes les machines."), el("code", "lisible", "ssh-keygen -t ed25519"), K.gst([b("Créer une clé SSH dans Local", function () { H.ouvrir("terminal"); T.dansLocal("ssh-keygen -t ed25519"); }, "pt cl2"), b("Vérifier de nouveau", lireCles, "pt")])])];
    else if (!cles) corps = [el("p", "dx", clesLues ? "Lecture des clés" : "Clés non lues"), clesLues ? null : b("Réessayer", lireCles, "pt")];
    else corps.push(K.st("Agent de clés"), K.l(agent ? "Actif" : "Arrêté", agent ? "Une phrase secrète n'est demandée qu'une fois" : "Chaque clé protégée demande sa phrase secrète"));
    var o = P.etat.machines, n = o.filter(function (m) { var x = C.essaiDe(m.nom), u = P.onglet(m.nom); return (x && x.reussi) || (u && u.lien === "ouverte"); }).length;
    if (o.length) corps.push(K.st("Machines"), K.l("Prêtes", "connectées, ou essai réussi", n + " sur " + o.length));
    h.appendChild(K.defile("accueil", corps));
  }
  function droite(d) {
    V.droite = d;
    if (!P.etat) { V.vuD = ""; lacher(); K.vider(d); var z = K.feuille(d, "absent"); z.appendChild(el("div", "tt", null, [el("h3", null, "Configuration")])); z.appendChild(el("p", "sous", "Service du terminal nécessaire")); return; }
    var m = choix.slice(0, 2) === "n:" ? P.machine(choix.slice(2)) : null, a = choix.slice(0, 2) === "a:" ? P.aAjouter().filter(function (e) { return e.id === choix.slice(2); })[0] : null;
    if ((choix.slice(0, 2) === "n:" && !m) || (choix.slice(0, 2) === "a:" && !a)) { choix = ""; lacher(); }
    if (choix === "plusieurs" && P.aAjouter().filter(function (e) { return coches[e.id]; }).length < 2) choix = "";
    // Une saisie en cours n'est jamais effacée par un nouvel état.
    var cle = choix || JSON.stringify([cles, agent, clesLues, P.etat.machines.map(function (m) { return (C.essaiDe(m.nom) || {}).reussi; }), P.etat.machines.length, P.etat.onglets.map(function (o) { return o.lien; })]);
    if (choix === "plusieurs") cle += JSON.stringify(coches);
    if (V.vuD === cle && d.firstChild && d.firstChild.dite === "config") return;
    V.vuD = cle; K.vider(d); var c = K.feuille(d, "config");
    if (choix === "plusieurs") return plusieurs(c);
    if (!choix) return accueil(c);
    form = m ? formulaire({ depart: Object.assign({}, m, { titre: m.titre || m.nom, sorte: m.genre === "freebsd" ? "opnsense" : "hote" === (P.elementDe(m) || {}).type ? "proxmox" : "debian" }), ancien: m.nom, fixe: m.fixe, enregistree: function (nom) { I.dire("Machine enregistrée", "bon"); C.montrer(nom); } })
      : formulaire({ depart: a ? prerempli(a) : prerempli({}), enregistree: function (nom) { if (a) delete coches[a.id]; ouvrirTerminal(nom); } });
    var x = K.rd("croix", "Fermer", function () { choisir(""); }); x.className = "x";
    c.appendChild(el("div", "tt", null, [el("h3", null, m ? m.titre || m.nom : a ? "Ajouter " + a.nom : "Ajouter une machine"), x]));
    c.appendChild(el("p", "sous", m ? (m.fixe ? "Posée par la configuration NixOS, à modifier là-bas" : "Enregistrée sur l'ordinateur") : "Essayer, puis enregistrer"));
    c.appendChild(K.defile("form", [form.noeud])); c.appendChild(form.pied);
  }
  function dessiner() {
    if (!V.gauche || !document.contains(V.gauche)) return;
    var la = !!P.etat;
    V.absence.hidden = la; V.liste.hidden = V.ajouts.hidden = !la;
    if (!la) K.poser(V.absence, [P.absent], function (h) { h.appendChild(T.absence()); });
    else { if (!clesLues) lireCles(); enregistrees(V.liste); aAjouter(V.ajouts); }
    if (V.droite || H.dom.droite) droite(H.dom.droite || V.droite);
  }
  H.vues.config = {
    construire: function (g) { lacher(); V = { gauche: g, vuD: "" }; g.appendChild(V.absence = el("section", "carte plein-c hT")); g.appendChild(V.liste = el("section", "carte tab conf hT")); g.appendChild(V.ajouts = el("section", "carte ajouts hT")); dessiner(); },
    dessiner: dessiner, quitter: function () { V = {}; lacher(); }, fiche: droite,
  };
})();
