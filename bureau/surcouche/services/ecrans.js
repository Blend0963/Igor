// Les écrans : ce que la page « Écrans » montre et demande. Fonctions pures, essayées avec node.
// La commande est une liste fixe ; igor-ecrans refuse tout ce que l'écran n'a pas lui-même proposé.
var NOM = /^[A-Za-z0-9-]{1,40}$/;
var DEMANDE = /^(place=(gauche|droite|dessus|dessous)|recopie=(oui|non)|mode=(auto|[0-9]{3,5}x[0-9]{3,5}@[0-9.]{1,7})|echelle=(auto|[1-3](\.[0-9]{1,6})?))$/;
var PLACES = ["gauche", "droite", "dessus", "dessous"];
function commande(nom, demande) { return typeof nom === "string" && NOM.test(nom) && typeof demande === "string" && DEMANDE.test(demande) ? ["igor-ecrans", "regler", nom, demande] : null; }
// Une résolution ou une échelle peut rendre l'écran noir : on demande si elle convient. Une place, non.
function aConfirmer(demande) { return /^(mode|echelle)=|^recopie=oui$/.test(demande); }

function lire(texte) {
    var l;
    try { l = JSON.parse(texte); } catch (e) { return []; }
    if (!Array.isArray(l)) return [];
    return l.filter(function (e) { return e && typeof e === "object" && typeof e.nom === "string" && NOM.test(e.nom); }).map(function (e) {
        return {
            nom: e.nom, titre: String(e.titre || e.nom).slice(0, 40), interne: e.interne === true, mode: String(e.mode || ""), modeAuto: e.modeAuto === true,
            modes: Array.isArray(e.modes) ? e.modes.filter(function (m) { return commande(e.nom, "mode=" + m) !== null; }) : [],
            echelle: String(e.echelle || "1.00"), echelles: Array.isArray(e.echelles) ? e.echelles.filter(function (s) { return commande(e.nom, "echelle=" + s) !== null; }) : [],
            place: PLACES.indexOf(e.place) >= 0 ? e.place : "droite", recopie: e.recopie === true
        };
    });
}
// « 2560x1440@59.95 » → « 2560 × 1440 » et « 60 Hz ».
function taille(mode) { var m = /^(\d+)x(\d+)@/.exec(mode); return m ? m[1] + " × " + m[2] : mode; }
function hertz(mode) { var m = /@([\d.]+)$/.exec(mode); return m ? Math.round(parseFloat(m[1])) + " Hz" : ""; }
// Deux écritures du même mode (« 60 », « 60.00 »).
function meme(a, b) { return taille(a) === taille(b) && Math.abs(parseFloat(a.split("@")[1]) - parseFloat(b.split("@")[1])) < 0.02; }
function pourcent(e) { return Math.round(parseFloat(e) * 100) + " %"; }
function rangEchelle(echelles, actuelle) { for (var i = 0; i < echelles.length; i++) if (Math.abs(parseFloat(echelles[i]) - parseFloat(actuelle)) < 0.02) return i; return -1; }
