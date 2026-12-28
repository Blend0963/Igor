// La conversation générale relue d'Igor : ce qui s'ajoute à l'écran, et les repères de temps et de lieu. Fonctions pures,
// essayées par bureau/tests/test_echanges.py avec node.
var MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
var LIEUX = { mur: "Mur", maison: "Maison" };
var PAUSE = 30 * 60000;                    // au-delà, un nouveau repère

// Le volet revient seul à son accueil : au bout de combien de temps sans un geste (ms ; 0 : il reste où il est).
// Ouvert : 2 minutes, jamais avec un message commencé. Refermé : 1 minute. Jamais pendant qu'Igor répond, écoute ou parle.
function retour(vue, ouvert, travail, brouillon) {
    if (vue === "" || travail) return 0;
    return ouvert ? (brouillon ? 0 : 2 * 60000) : 60000;
}

function deux(n) { return n < 10 ? "0" + n : "" + n; }
function quand(a, maintenant) {
    if (typeof a !== "number" || !(a > 0)) return "";
    var d = new Date(a), m = new Date(maintenant), h = deux(d.getHours()) + ":" + deux(d.getMinutes());
    if (d.toDateString() === m.toDateString()) return h;
    if (d.toDateString() === new Date(m.getFullYear(), m.getMonth(), m.getDate() - 1).toDateString()) return "Hier " + h;
    return d.getDate() + " " + MOIS[d.getMonth()] + (d.getFullYear() === m.getFullYear() ? "" : " " + d.getFullYear()) + " " + h;
}
// Un repère au premier message, après une pause, et quand le lieu change : « Hier 21:14 · Mur ».
function lignes(messages, maintenant) {
    var avant = null;
    return (Array.isArray(messages) ? messages : []).filter(function (m) { return m && typeof m === "object" && typeof m.texte === "string"; }).map(function (m) {
        var ou = LIEUX[m.ou] || "", neuf = avant === null || avant.ou !== ou || (m.a || 0) - (avant.a || 0) > PAUSE;
        avant = { ou: ou, a: m.a };
        return { moi: m.moi === true, a: typeof m.a === "number" ? m.a : 0, texte: m.texte, erreur: false, etapes: m.coupe === true ? "Réponse arrêtée" : "", compo: "",
                 repere: neuf ? [quand(m.a, maintenant), ou].filter(function (x) { return x !== ""; }).join(" · ") : "" };
    });
}
// Le même message, à l'écran (x) et relu (y). Écrit ici, il n'a pas encore l'heure d'Igor (a : 0) ; très long, il est relu coupé.
function pareil(x, y) {
    if (x.moi !== y.moi || (x.a > 0 && y.a > 0 && x.a !== y.a)) return false;
    var ici = x.texte.trim(), lu = y.texte.trim();
    return ici === lu || (lu.length >= 7900 && ici.indexOf(lu) === 0);
}
// Ce qu'il faut ajouter sous ce qui est à l'écran pour arriver à `lus` ; null : l'écran est à refaire en entier.
// L'écran bouge ainsi le moins possible, et rien n'est relu quand rien n'a changé.
function suite(ecran, lus) {
    for (var n = Math.min(ecran.length, lus.length); n > 0; n--) {
        for (var i = 0; i < n && pareil(ecran[ecran.length - n + i], lus[i]); i++) {}
        if (i === n) {
            // Ce qui s'ajoute dessous ne peut pas être plus ancien que ce qui est au-dessus (un ordre se répète mot pour mot).
            var suivant = n < lus.length ? lus[n].a : 0;
            if (suivant > 0 && ecran.some(function (x) { return x.a > suivant; })) return null;
            return n === lus.length || ecran.length === n || n >= 2 ? lus.slice(n) : null;
        }
    }
    return null;
}
