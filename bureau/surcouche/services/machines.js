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

// La page « Machines » : par groupe. Les gestes de la passerelle et les mises à jour de Whonix sont sur sa page : ils n'y
// font qu'une ligne chacun, quand la surcouche connaît l'état de Whonix (`passerelle`, un mot).
function groupes(liste, passerelle) {
    var g = [];
    ["Whonix", "Jetables", "Permanentes"].forEach(function (titre) {
        var l = (liste || []).filter(function (m) { return m.groupe === titre && !(passerelle && m.id.indexOf("tor-") === 0); });
        if (titre === "Whonix" && passerelle) l = l.concat([{ id: "page-whonix", nom: "Passerelle", detail: passerelle, picto: "passerelle", marche: false, groupe: titre }]);
        if (l.length > 0) g.push({ titre: titre, lignes: l });
    });
    return g;
}
