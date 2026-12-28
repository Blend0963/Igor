// Les règles du panneau de l'heure (croquis 227) : la grille du mois, les rendez-vous d'un jour, les petits textes.
// Fonctions pures, essayées par bureau/tests/test_journee.py avec node. Un jour est une clé « AAAA-MM-JJ », à l'heure
// de la machine ; jamais « + 24 h » : deux jours par an n'en font pas 24.
var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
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
    if (o.journee) return { de: "Journée", a: "entière" };
    var a = date(c).getTime(), b = date(c, 1).getTime();
    return { de: o.debut < a ? "En cours" : heure(o.debut), a: o.fin && o.fin > o.debut && o.fin < b ? heure(o.fin) : "" };
}

function majuscule(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
function titreMois(annee, mois) { return majuscule(MOIS[mois]) + " " + annee; }
function titreJour(c) { var d = date(c); return majuscule(JOURS[d.getDay()]) + " " + (d.getDate() === 1 ? "1er" : d.getDate()) + " " + MOIS[d.getMonth()]; }
function jourRappel(ms, aujourdhui) { var c = cle(new Date(ms)); return c === aujourdhui ? "Aujourd'hui" : c === jourVoisin(aujourdhui, 1) ? "Demain" : titreJour(c); }
function jourMeteo(c, aujourdhui) { return c === aujourdhui ? "Aujourd'hui" : majuscule(JOURS[date(c).getDay()]); }
function aVenir(jours, aujourdhui) { return (jours || []).filter(function (j) { return j.date >= aujourdhui; }).slice(0, 4); }
function degres(v) { if (typeof v !== "number") return "–"; var n = Math.round(v) || 0; return (n < 0 ? "\u2212" : "") + Math.abs(n) + "°"; }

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
var MOTS = { soleil: "Ensoleillé", nuage: "Nuageux", pluie: "Pluie", neige: "Neige", orage: "Orage", brouillard: "Brouillard" };
function mot(code) { return typeof code !== "number" ? "" : code === 2 ? "Éclaircies" : MOTS[ciel(code)]; }
