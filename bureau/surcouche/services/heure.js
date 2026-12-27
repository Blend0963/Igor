// Les règles du panneau de l'heure (croquis 221) : la grille du mois, les rendez-vous d'un jour, les petits textes.
// Fonctions pures, essayées par bureau/tests/test_journee.py avec node. Un jour est une clé « AAAA-MM-JJ », à l'heure
// de la machine ; jamais « + 24 h » : deux jours par an n'en font pas 24.
var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
var MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
var JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

function deux(n) { return n < 10 ? "0" + n : "" + n; }
function cle(d) { return d.getFullYear() + "-" + deux(d.getMonth() + 1) + "-" + deux(d.getDate()); }
function date(c, plus) { var p = c.split("-"); return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + (plus || 0)); }
function heure(ms) { var d = new Date(ms); return deux(d.getHours()) + ":" + deux(d.getMinutes()); }

// Les semaines entières (lundi à dimanche) qui couvrent le mois (0 à 11).
function grille(annee, mois) {
    var avant = (new Date(annee, mois, 1).getDay() + 6) % 7, jours = new Date(annee, mois + 1, 0).getDate(), cases = [];
    for (var i = 0; i < Math.ceil((avant + jours) / 7) * 7; i++) {
        var d = new Date(annee, mois, 1 - avant + i);
        cases.push({ cle: cle(d), jour: d.getDate(), hors: d.getMonth() !== mois });
    }
    return cases;
}
function moisVoisin(annee, mois, pas) { var d = new Date(annee, mois + pas, 1); return { annee: d.getFullYear(), mois: d.getMonth() }; }
// Le jour choisi quand on arrive sur un mois : aujourd'hui s'il y est, sinon le premier.
function jourDuMois(annee, mois, aujourdhui) { var c = annee + "-" + deux(mois + 1); return aujourdhui.indexOf(c) === 0 ? aujourdhui : c + "-01"; }
function jourVoisin(c, pas) { return cle(date(c, pas)); }

// Les rendez-vous qui touchent ce jour : les journées entières d'abord, puis par heure. Une fin est exclue.
function duJour(occurrences, c) {
    var a = date(c).getTime(), b = date(c, 1).getTime();
    return (occurrences || []).filter(function (o) {
        var fin = o.fin && o.fin > o.debut ? o.fin : o.debut + 1;
        return o.debut < b && fin > a;
    }).sort(function (x, y) { return (y.journee ? 1 : 0) - (x.journee ? 1 : 0) || x.debut - y.debut
            || (x.titre < y.titre ? -1 : x.titre > y.titre ? 1 : 0);      // le tri de Qt n'est pas stable : l'ordre sauterait
    });
}
function horaires(o, c) {
    if (o.journee) return { de: "journée", a: "" };
    var a = date(c).getTime(), b = date(c, 1).getTime();
    return { de: o.debut < a ? "suite" : heure(o.debut), a: o.fin && o.fin > o.debut && o.fin < b ? heure(o.fin) : "" };
}

function titreMois(annee, mois) { return MOIS[mois] + " " + annee; }
function titreJour(c) { var d = date(c); return JOURS[d.getDay()] + " " + (d.getDate() === 1 ? "1er" : d.getDate()) + " " + MOIS[d.getMonth()]; }
function quandRappel(ms, aujourdhui) { var d = new Date(ms); return cle(d) === aujourdhui ? heure(ms) : d.getDate() + " " + MOIS_COURTS[d.getMonth()]; }
function jourMeteo(c, aujourdhui) { return c === aujourdhui ? "auj." : JOURS[date(c).getDay()].slice(0, 3) + "."; }
function degres(v) { return typeof v === "number" ? (Math.round(v) || 0) + "°" : "–"; }

// Le pictogramme d'un code de temps (table WMO, celle d'igor-geo) ; inconnu : le nuage.
function ciel(code) {
    if (typeof code !== "number") return "nuage";
    if (code <= 1) return "soleil";
    if (code === 45 || code === 48) return "brouillard";
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "neige";
    if (code >= 95) return "orage";
    if (code >= 51 && code <= 82) return "pluie";
    return "nuage";
}
var MOTS = { soleil: "du soleil", nuage: "des nuages", pluie: "de la pluie", neige: "de la neige", orage: "de l'orage", brouillard: "du brouillard" };
function mot(code) { return code === 2 ? "des éclaircies" : MOTS[ciel(code)]; }
// Le temps en une ligne : « des nuages, de la pluie demain ». Demain n'est dit que s'il change.
function temps(jours, aujourdhui) {
    var a = null, d = null, demain = jourVoisin(aujourdhui, 1);
    (jours || []).forEach(function (j) { if (j.date === aujourdhui) a = j; else if (j.date === demain) d = j; });
    if (!a) return "";
    return mot(a.code) + (!d ? "" : mot(d.code) === mot(a.code) ? ", demain aussi" : ", " + mot(d.code) + " demain");
}
