// Le lanceur par catégories : ses règles (essayées avec node). Rien ici ne lance quoi que ce soit.
var COLONNES = { cartes: 3, grille: 4, liste: 1 };

function net(t) { return String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }

// ----- les plus utilisées : { identifiant de l'application : combien de fois lancée }, gardé sur ce portable seulement -----
var GARDEES = 100, PLAFOND = 50;
function lireUsages(texte) {
    var o = null, r = {}, n = 0;
    try { o = JSON.parse(texte); } catch (x) { o = null; }
    if (!o || typeof o !== "object" || Array.isArray(o)) return r;
    for (var id in o) {
        if (n >= GARDEES) break;
        if (id !== "" && id.length <= 200 && typeof o[id] === "number" && o[id] >= 1 && o[id] <= PLAFOND) { r[id] = Math.floor(o[id]); n++; }
    }
    return r;
}
// Une de plus. Au plafond, tout est divisé par deux : une application qu'on ne lance plus finit par s'effacer.
function compter(usages, id) {
    if (typeof id !== "string" || id === "" || id.length > 200) return usages;
    var r = {}, c;
    for (c in usages) r[c] = usages[c];
    if (!(r[id] >= 1) && Object.keys(r).length >= GARDEES) delete r[Object.keys(r).sort(function (a, b) { return r[a] - r[b]; })[0]];
    r[id] = (r[id] >= 1 ? r[id] : 0) + 1;
    if (r[id] < PLAFOND) return r;
    var moitie = {};
    for (c in r) if (r[c] >= 2) moitie[c] = Math.floor(r[c] / 2);
    return moitie;
}
// Les identifiants à montrer en haut (une rangée au plus), parmi ceux qui existent encore, dans l'ordre reçu à égalité.
function frequents(usages, ids) {
    return ids.filter(function (id) { return usages[id] >= 1; })
        .map(function (id, i) { return { id: id, i: i }; })
        .sort(function (a, b) { return usages[b.id] - usages[a.id] || a.i - b.i; })
        .slice(0, COLONNES.grille).map(function (x) { return x.id; });
}

// ----- les réglages : ceux dont le nom, ou un des mots, a un mot qui commence par ce qui est tapé (2 lettres au moins) -----
function reglages(texte, liste) {
    var q = net(texte), colle = q.replace(/ /g, "");
    if (colle.length < 2) return [];
    function repond(t) { var n = " " + net(t); return n.indexOf(" " + q) >= 0 || n.replace(/ /g, "").indexOf(colle) === 0; }
    return liste.filter(function (r) { return repond(r.nom) || r.mots.some(repond); }).slice(0, 5);
}

// ----- les flèches : sections = [{ genre: "cartes" | "grille" | "liste", lignes: [{ cle }] }] -----
function rangees(sections) {
    var r = [];
    sections.forEach(function (s) {
        var pas = COLONNES[s.genre] || 1;
        for (var i = 0; i < s.lignes.length; i += pas) r.push(s.lignes.slice(i, i + pas).map(function (l) { return l.cle; }));
    });
    return r;
}
// La case voisine ; au bord, on reste où l'on est.
function voisine(sections, cle, dx, dy) {
    var r = rangees(sections), y = -1, x = -1;
    for (var i = 0; i < r.length && y < 0; i++) { x = r[i].indexOf(cle); if (x >= 0) y = i; }
    if (y < 0) return r.length > 0 ? r[0][0] : "";
    if (dy !== 0) { var v = r[y + dy]; return v ? v[Math.min(x, v.length - 1)] : cle; }
    var suite = [].concat.apply([], r), k = suite.indexOf(cle) + dx;
    return suite[Math.max(0, Math.min(suite.length - 1, k))];
}

// ----- la page « Maison » : par pièce, triée par sorte (le rang du segment) et par mot -----
var SORTES = ["Tout", "Lumières", "Volets", "Chauffage", "Prises", "Ambiances"];
var TYPES = [null, "lampe", "volet", "thermo", "prise"];
function maison(pieces, ambiances, filtre, texte) {
    var q = net(texte), g = [];
    function va(nom, piece) { return q === "" || (" " + net(nom)).indexOf(" " + q) >= 0 || (" " + net(piece || "")).indexOf(" " + q) >= 0; }
    if (filtre === 5) {
        var a = ambiances.filter(function (x) { return va(x.nom, x.piece); });
        return a.length > 0 ? [{ titre: "", lignes: a }] : [];
    }
    pieces.forEach(function (p) {
        var l = p.tuiles.filter(function (t) { return (!TYPES[filtre] || t.type === TYPES[filtre]) && va(t.nom, p.nom); });
        if (l.length > 0) g.push({ titre: p.nom, lignes: l });
    });
    return g;
}
