// Les règles pures de la musique dans la barre et sa surface (croquis 239), essayées avec node (tests/test_surcouche_musique.py).

var ICONES = { telephone: "mobile", voiture: "voiture", pc: "pc", maison: "enceinte" };

// Ce que rend le service, réduit à ce que la barre montre ; null si rien n'est lisible.
function lire(r) {
    var m = r && r.musique;
    if (!m || !Array.isArray(m.enceintes)) return null;
    var joue = typeof m.joue === "number" && m.enceintes[m.joue] ? m.joue : -1;
    return { enceintes: m.enceintes, joue: joue, ancien: m.ancien === true, sonIci: r.son_ici === true };
}
function cle(e) { return e ? e.lecteur || e.genre : ""; }
// Les quatre enceintes de la surface, à leur place : le téléphone, l'autoradio, le PC, puis celles de la maison ; celle qui joue en est toujours.
function quatre(enceintes, joue, n) {
    var rangs = enceintes.map(function (e, i) { return i; });
    var poids = function (i) { var e = enceintes[i]; return i === joue ? 0 : e.genre !== "maison" ? 1 : e.present && e.etat !== "indisponible" ? 2 : 3; };
    return rangs.sort(function (a, b) { return poids(a) - poids(b) || a - b; }).slice(0, n || 4).sort(function (a, b) { return a - b; });
}
// Combien de temps attendre avant de redemander (ms) : jamais sous trois secondes ; 0, ne pas demander.
function pas(etat) {
    if (etat.verrouille || !etat.relie) return 0;
    if (etat.ouverte) return 3000;
    return etat.joue ? 6000 : etat.present ? 15000 : 30000;
}
// Le lien avec la maison est perdu : au bout de combien de temps ne plus rien montrer (ms) ; 0, tant qu'il est là. Le son qui sort
// d'ici continue, lui, sur la réserve de mpv : dix minutes au plus.
function oubli(etat) { return etat.relie ? 0 : etat.la && etat.sonIci ? 600000 : 45000; }
function temps(s) {
    s = Math.max(0, Math.floor(s || 0));
    var m = Math.floor(s / 60), h = Math.floor(m / 60), d = function (n) { return (n < 10 ? "0" : "") + n; };
    return (h ? h + ":" + d(m % 60) : m) + ":" + d(s % 60);
}
// Le spectre dessiné (le son sort d'ailleurs, rien n'est mesuré) : la hauteur de la barre i, de 0 à 1, au temps t.
function dessinee(i, t) {
    var b = 0.5 + 0.5 * Math.sin(t * 5.2 + i * 1.7) * Math.cos(t * 2.1 + i * 0.63);
    return Math.max(0.05, 0.24 + 0.74 * b * (0.6 + 0.4 * Math.sin(t * 7 + i)));
}
// Une ligne de cava (« 12;40;…; », de 0 à 100) : des nombres de 0 à 1, ou null.
function mesures(ligne) {
    if (!/^(\d{1,4};){4,128}$/.test(ligne)) return null;
    return ligne.slice(0, -1).split(";").map(function (x) { return Math.min(1, Number(x) / 100); });
}
// La barre i sur n, prise dans les mesures (les graves à gauche).
function mesuree(m, i, n) {
    var x = i / Math.max(1, n - 1) * (m.length - 1), a = Math.floor(x), b = Math.min(m.length - 1, a + 1);
    return Math.max(0.05, m[a] + (m[b] - m[a]) * (x - a));
}

// Ce que Hyprland avait avant le bureau animé, gardé par lui dans sa configuration : remis s'il y est encore, rien sinon.
var RENDRE_BORDURE = 'if igor_bordure then local o = igor_bordure; igor_bordure = nil; hl.config({ general = { border_size = o[1], col = { active_border = o[2], inactive_border = o[3] } }, decoration = { shadow = { color = o[4] } } }) end';
