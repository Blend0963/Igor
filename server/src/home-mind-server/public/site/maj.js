/* La page « Mises à jour » de l'administration (croquis 249) : Igor et Home Assistant. Routes : site/app-maj.ts, sous /site/api/maj. */
(function () {
  "use strict";
  var A = window.Admin, el = A.el, corps = document.getElementById("corps"), sous = document.getElementById("sous");
  var EN_COURS = { demandee: "demande envoyée", telechargement: "téléchargement", redemarrage: "redémarrage", verification: "vérification", retour: "retour à la version précédente" };
  var suivi = null;
  function dire(t, ko) { sous.textContent = t || ""; sous.className = "adm-sous" + (ko ? " adm-msg ko" : ""); }
  function echec(e) { dire(e.message, true); charger(true); }

  function installerIgor(b, vers) {
    if (!window.confirm("Installer Igor " + vers + " ? Igor redémarre, quelques minutes sans réponse.")) return;
    b.disabled = true;
    A.api("POST", "/maj/igor/preparer", {}).then(function (p) { return A.api("POST", "/maj/igor/lancer", { jeton: p.jeton }); })
      .then(function () { dire("Mise à jour d'Igor lancée"); suivre(); }, echec);
  }
  function installerMaison(b, ids, sauvegarde) {
    if (!ids.length) { dire("Aucune mise à jour choisie", true); return; }
    b.disabled = true;
    A.api("POST", "/maj/maison/preparer", { ids: ids }).then(function (p) {
      var redemarre = p.lignes.some(function (l) { return l.redemarre; });
      if (!p.lignes.length || !window.confirm("Installer " + p.lignes.map(function (l) { return l.nom; }).join(", ") + " ?" + (redemarre ? " Home Assistant redémarre ensuite." : ""))) { b.disabled = false; return undefined; }
      return A.api("POST", "/maj/maison/installer", { jeton: p.jeton, sauvegarde: sauvegarde }).then(function (r) { dire(r.lancees.length + (r.lancees.length > 1 ? " mises à jour lancées" : " mise à jour lancée")); setTimeout(function () { charger(true); }, 4000); });
    }).catch(echec);
  }

  function blocIgor(v) {
    var c = A.carte(corps, "Igor"), e = v.etat, encours = e && EN_COURS[e.phase];
    var detail = encours ? e.de + " → " + e.vers + " · " + encours : v.a_jour ? "à jour" : v.disponible && v.installee ? v.disponible + " disponible" : "état inconnu";
    var possible = !encours && !v.a_jour && v.disponible && v.installee && v.service === "pret";
    A.ligne(c, "maj", v.installee ? "Igor " + v.installee : "Igor", detail, encours ? "" : possible ? "Installer" : "Vérifier", function (b) { if (possible) installerIgor(b, v.disponible); else charger(); });
    if (v.service !== "pret") el("div", "adm-vide", c, v.service === "ancien" ? "Service de mise à jour à remplacer sur la machine" : "Installation depuis la machine seulement");
    if (e && (e.phase === "echec" || e.phase === "panne")) el("div", "adm-vide", c, "Dernière mise à jour (" + e.vers + ") : échec");
    if (encours) suivre();
  }
  function blocMaison(r) {
    var l = r.mises_a_jour.filter(function (x) { return !x.ignoree; }), c = A.carte(corps, "Home Assistant", l.length);
    if (!l.length) { el("div", "adm-vide", c, "À jour · " + r.a_jour + " éléments vérifiés"); return; }
    var choix = [];
    l.forEach(function (x) {
      var n = A.ligne(c, "maison", x.nom, (x.installee || "?") + " → " + (x.nouvelle || "?") + (x.en_cours ? " · en cours" : x.redemarre ? " · redémarrage" : ""));
      if (x.en_cours) { var b = el("div", "adm-barre", n.children[1]); el("i", "", b).style.width = (x.progression || 5) + "%"; return; }
      if (!x.installable) { el("small", "", n, "à installer dans Home Assistant"); return; }
      var k = el("input", "adm-case", n); k.type = "checkbox"; k.checked = true; k.setAttribute("aria-label", "Installer " + x.nom);
      choix.push([k, x.id]);
    });
    if (!choix.length) return;
    var s = A.ligne(c, "journaux", "Sauvegarde avant l'installation", ""), sv = el("input", "adm-case", s); sv.type = "checkbox"; sv.checked = true; sv.setAttribute("aria-label", "Sauvegarde avant l'installation");
    var go = el("button", "adm-b fort adm-pleine", c, "Installer"); go.type = "button";
    go.addEventListener("click", function () { installerMaison(go, choix.filter(function (k) { return k[0].checked; }).map(function (k) { return k[1]; }), sv.checked); });
  }
  function charger(garder) {
    return Promise.all([A.api("GET", "/maj"), A.api("GET", "/maj/maison").catch(function () { return null; })]).then(function (r) {
      corps.textContent = ""; if (!garder) dire("");
      blocIgor(r[0].igor);
      if (r[1]) blocMaison(r[1]); else el("div", "adm-vide", A.carte(corps, "Home Assistant"), "Home Assistant hors ligne");
    }, function (e) { dire(e.message, true); });
  }
  /** Pendant la mise à jour d'Igor, le site lui-même s'arrête : les lectures manquées ne comptent pas. */
  function suivre() {
    if (suivi) return;
    suivi = setInterval(function () {
      A.api("GET", "/maj/igor/etat").then(function (r) {
        var e = r.igor.etat;
        if (e && EN_COURS[e.phase]) { dire("Igor " + e.vers + " · " + EN_COURS[e.phase]); return; }
        clearInterval(suivi); suivi = null;
        dire(e && e.phase === "fait" ? "Igor " + e.vers + " installé" : "Mise à jour terminée"); charger(true);
      }, function () { dire("Igor redémarre"); });
    }, 4000);
  }
  charger();
})();
