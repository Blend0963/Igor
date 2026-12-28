// Les machines (jetables, Tor, navigateur isolé, persistantes) dans le lanceur. Fonctions pures, essayées avec node.
// La commande est une liste fixe ; seul un identifiant de forme stricte y entre, et igor-machines le vérifie encore.
var ID = /^([a-z]{1,12}(-[a-z]{1,12}){0,2}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
var GENRES = { jetable: "machine", lien: "web", tor: "passerelle", banque: "cadenas", gardee: "ecran", creer: "plus" };
// Ce qu'Entrée peut choisir d'elle-même : jamais éteindre ni redémarrer la passerelle (cela ferme le navigateur Tor).
function parDefaut(liste) { return (liste || []).find(function (m) { return m.id !== "tor-arreter" && m.id !== "tor-redemarrer"; }) || null; }

function commande(id) { return typeof id === "string" && ID.test(id) ? ["igor-machines", "ouvrir", id] : null; }

// Ce que rend « igor-machines liste » ; tout ce qui n'a pas la bonne forme est laissé de côté.
function lire(texte) {
    var l;
    try { l = JSON.parse(texte); } catch (e) { return []; }
    if (!Array.isArray(l)) return [];
    return l.filter(function (m) { return m && typeof m === "object" && commande(m.id) !== null && typeof m.nom === "string" && m.nom !== ""; }).slice(0, 40).map(function (m) {
        return { id: m.id, nom: m.nom.slice(0, 80), detail: typeof m.detail === "string" ? m.detail.slice(0, 80) : "", picto: Object.prototype.hasOwnProperty.call(GENRES, m.genre) ? GENRES[m.genre] : "machine", marche: m.marche === true,
            groupe: m.genre === "tor" ? "Whonix" : m.genre === "gardee" || m.genre === "creer" ? "Permanentes" : "Jetables" };
    });
}

function sansAccent(t) { return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
// « vm », ou le début de « machine » ou « virtuelle » (3 lettres au moins) : toutes les machines.
function toutes(texte) {
    if (typeof texte !== "string") return false;
    var q = sansAccent(texte.trim());
    if (q === "vm" || q === "vms") return true;
    return q.length >= 3 && ["machines", "virtuelles"].some(function (mot) { return mot.indexOf(q) === 0; });
}
// Sinon, celles dont un mot du nom ou du détail commence par ce qui est tapé.
function pour(texte, liste) {
    if (typeof texte !== "string" || !Array.isArray(liste)) return [];
    if (toutes(texte)) return liste;
    var q = sansAccent(texte.trim());
    if (q.length < 3) return [];
    return liste.filter(function (m) {
        var t = sansAccent(m.nom + " " + m.detail);
        return t.split(/[^a-z0-9]+/).some(function (mot) { return mot.indexOf(q) === 0; }) || sansAccent(m.nom).indexOf(q) === 0;
    }).slice(0, 4);
}

// Le panneau « Machines virtuelles » (croquis 228) : une carte par machine installée, et ce qu'elle atteint.
//   { id, titre, sous, picto, ton, acces: [{ picto, mot, oui }], garde (rien n'est effacé), etat, bouton: { texte, id } }
// `tor` : l'état de la passerelle (whonix.js) et le nombre de navigateurs Tor ouverts.
var TOR = { arret: "Passerelle éteinte", demarre: "Démarrage", recale: "Démarrage", fin: "Arrêt en cours", heure: "Heure incorrecte", coupee: "Tunnel coupé", attente: "Tor en attente", bloquee: "Tor bloqué" };
var CARTES = [
    { id: "jetable-fichier", titre: "Machine jetable", sous: "Fichiers à risque", picto: "cube", ton: "rouge", acces: ["", "", "Copie du fichier"], bouton: { texte: "Choisir un fichier", id: "jetable-fichier" } },
    { id: "jetable-reseau", titre: "Navigateur jetable", sous: "Mullvad Browser", picto: "web", ton: "rouge", acces: ["Internet", "", ""], bouton: { texte: "Ouvrir le lien copié", id: "lien" } },
    { id: "tor", titre: "Navigateur Tor", sous: "Whonix", picto: "passerelle", ton: "ambre", acces: ["Tor", "", ""], bouton: { texte: "Ouvrir", id: "tor" } },
    { id: "banque", titre: "Navigateur isolé", sous: "Banque, impôts", picto: "cadenas", ton: "vert", acces: ["Internet", "Maison", ""], garde: true, bouton: { texte: "Ouvrir", id: "banque" } }
];
function acces(a) {
    return [{ picto: "web", mot: a[0] || "Internet", oui: a[0] !== "" }, { picto: "maison", mot: "Maison", oui: a[1] !== "" }, { picto: "fichier", mot: a[2] || "Fichiers", oui: a[2] !== "" }];
}
function cartes(liste, tor) {
    var l = liste || [], sortie = [];
    CARTES.forEach(function (c) {
        var m = l.find(function (x) { return x.id === c.id; });
        if (!m) return;
        var t = c.id === "tor" && tor ? tor : { etat: "", postes: 0 }, ouvert = m.marche || t.postes > 0;
        var panne = !ouvert && ["coupee", "attente", "bloquee"].indexOf(t.etat) >= 0;        // l'ouvrir ne chargerait rien
        sortie.push({ id: c.id, titre: c.titre, sous: c.id === "tor" && /^Images/.test(m.detail) ? m.detail : c.sous, picto: c.picto, ton: c.ton, acces: acces(c.acces), garde: c.garde === true,
            etat: ouvert ? "Ouvert" : TOR[t.etat] || "", bouton: panne ? { texte: "Passerelle", id: "page-whonix" } : c.bouton });
    });
    l.filter(function (m) { return m.groupe === "Permanentes" && m.id.indexOf("creer") !== 0; }).forEach(function (m) {
        sortie.push({ id: m.id, titre: m.nom, sous: "Boxes", picto: "ecran", ton: "", acces: acces(["Internet", "Maison", "Partage"]), garde: true, etat: m.marche ? "Allumée" : "", bouton: { texte: "Ouvrir", id: m.id } });
    });
    return sortie;
}

// La mise à jour automatique des cloisons, en quelques mots (`maintenant` en secondes). Une semaine de retard : ambre, avec la cause.
var CAUSES = { place: " : disque plein", construction: " : échec de préparation", recul: " : version refusée", reseau: " : hors ligne" };
function majMot(maj, maintenant) {
    if (!maj || typeof maj !== "object") return { mot: "", ton: "" };
    var depuis = maj.verifie > 0 ? maj.verifie : maj.installe, jours = Math.floor((maintenant - depuis) / 86400);
    if (!(jours >= 0)) return { mot: "Mise à jour en attente", ton: "" };
    if (jours >= 7) return { mot: "Mise à jour en retard de " + jours + " jours" + (CAUSES[maj.cause] || ""), ton: "ambre" };
    if (maj.attente === true || !(maj.verifie > 0)) return { mot: "Mise à jour en attente", ton: "" };
    return jours === 0 ? { mot: "À jour", ton: "vert" } : { mot: "Vérifié il y a " + jours + (jours === 1 ? " jour" : " jours"), ton: "" };
}
