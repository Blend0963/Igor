/*
 * La page « Pont » du site (croquis 131) : ce qui passe entre le mur et l'ordinateur, gardé 24 h (20 éléments).
 * Coller un texte ou un lien, déposer un fichier, capturer l'écran. Ce qui vient du mur porte « Venu du mur ».
 * Routes : /site/api/pont (site/pont.ts). Rien n'est fabriqué en HTML : tout passe par textContent.
 */
(function () {
  "use strict";
  var C = window.Coeur, el = C.el, bouton = C.bouton;
  var c = C.cadre("pont", "Pont", [["pont", "Pont", "/site/pont"], ["notes", "Notes", "/site/notes"], ["fils", "Fils", "/site/fils"]]);
  c.titre.textContent = "Entre le mur et l'ordinateur";

  function deposer(fichier, nom) {
    return fetch("/site/api/pont/fichier?nom=" + encodeURIComponent(nom || fichier.name || "fichier"), {
      method: "PUT", credentials: "same-origin", headers: { "X-Igor-Site": "1", "Content-Type": fichier.type || "application/octet-stream" }, body: fichier,
    }).then(function (r) { if (!r.ok) throw new Error(r.status === 413 ? "Ce fichier dépasse 5 Mo." : "Ce fichier est refusé (images, PDF ou texte, 5 Mo au plus)."); })
      .then(charger, function (e) { C.toast(e.message); });
  }
  function coller(texte) {
    if (!texte || !texte.trim()) return;
    C.api("POST", "/pont", { texte: texte }).then(charger, function (e) { C.toast(e.message); });
  }
  function capturer() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) { C.toast("Ce navigateur ne sait pas capturer l'écran."); return; }
    navigator.mediaDevices.getDisplayMedia({ video: true }).then(function (flux) {
      var v = document.createElement("video");
      v.srcObject = flux; v.muted = true;
      return v.play().then(function () {
        var cv = document.createElement("canvas");
        cv.width = v.videoWidth; cv.height = v.videoHeight;
        cv.getContext("2d").drawImage(v, 0, 0);
        flux.getTracks().forEach(function (t) { t.stop(); });
        cv.toBlob(function (b) { if (b) deposer(b, "capture.png"); }, "image/png");
      });
    }).catch(function () { C.toast("Capture annulée."); });
  }

  var zone = el("div", "pont-zone", c.contenu);
  el("p", "", zone, "Collez ici un texte ou un lien, ou déposez un fichier (image, PDF, texte).");
  var ta = el("textarea", "", zone); ta.setAttribute("aria-label", "Texte à envoyer au mur");
  var gestes = el("div", "pont-gestes", zone);
  bouton("Envoyer au mur", "primaire", gestes, "home-outline", function () { coller(ta.value); ta.value = ""; });
  bouton("Capturer l'écran", "", gestes, "image-outline", capturer);
  var choisir = el("input", "", gestes); choisir.type = "file"; choisir.hidden = true;
  choisir.addEventListener("change", function () { if (choisir.files && choisir.files[0]) deposer(choisir.files[0]); choisir.value = ""; });
  bouton("Déposer un fichier", "", gestes, "download-outline", function () { choisir.click(); });
  zone.addEventListener("dragover", function (e) { e.preventDefault(); zone.classList.add("dessus"); });
  zone.addEventListener("dragleave", function () { zone.classList.remove("dessus"); });
  zone.addEventListener("drop", function (e) {
    e.preventDefault(); zone.classList.remove("dessus");
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) deposer(f); else coller(e.dataTransfer.getData("text/plain"));
  });
  document.addEventListener("paste", function (e) {
    if (e.target === ta) return;
    var it = e.clipboardData && e.clipboardData.items;
    for (var i = 0; it && i < it.length; i++) if (it[i].kind === "file") { deposer(it[i].getAsFile(), "colle.png"); return; }
    coller(e.clipboardData && e.clipboardData.getData("text/plain"));
  });
  var liste = el("ul", "pont-liste", c.contenu);

  function dessiner(elements) {
    C.vider(liste);
    if (!elements.length) { el("li", "", liste, "La boîte est vide. Ce que vous envoyez reste 24 heures."); return; }
    elements.forEach(function (x) {
      var li = el("li", "pont-el", liste);
      var q = el("div", "quoi", li);
      el("span", "de" + (x.de === "mur" ? " mur" : ""), q, (x.de === "mur" ? "Venu du mur · " : "Envoyé d'ici · ") + C.quand(x.a));
      if (x.sorte === "lien") { var a = el("a", "", q, x.texte); a.href = x.texte; a.target = "_blank"; a.rel = "noopener noreferrer"; }
      else if (x.sorte === "texte") el("div", "", q, x.texte);
      else {
        if (/^image\//.test(x.type)) { var img = el("img", "", q); img.alt = x.nom; img.src = "/site/api/pont/" + x.id + "/fichier"; }
        var f = el("a", "", q, x.nom + " (" + Math.ceil(x.taille / 1024) + " Ko)"); f.href = "/site/api/pont/" + x.id + "/fichier"; f.download = x.nom;
      }
      if (x.texte) bouton("", "", li, "check", function () { navigator.clipboard && navigator.clipboard.writeText(x.texte).then(function () { C.toast("Copié."); }); }).setAttribute("aria-label", "Copier");
      bouton("", "", li, "delete-outline", function () { C.api("DELETE", "/pont/" + x.id).then(charger, function (e) { C.toast(e.message); }); }).setAttribute("aria-label", "Retirer");
    });
  }
  function charger() { return C.api("GET", "/pont").then(function (d) { dessiner(d.elements || []); }, function (e) { C.echec(c, e); }); }
  charger();
  setInterval(charger, 15000);
})();
