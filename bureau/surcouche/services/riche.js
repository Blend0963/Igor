// Le texte d'Igor (titres, listes, cases, code, gras, tableaux, graphes, questions) en blocs que le volet dessine
// (composants/Riche.qml). Fonctions pures, essayées par bureau/tests/test_riche_volet.py avec node.
//
// SÉCURITÉ : seul un texte PASSÉ PAR `ligneSure` est affiché avec sa mise en forme (Text.StyledText). Tout « & < > " » y est
// écrit en entité ; les seules balises possibles sont celles posées ici : <b>, <i>, <font color> (une couleur fixe). Donc ni
// lien, ni image, quoi que contienne la réponse. Une adresse s'affiche, elle ne s'ouvre pas.
var CODE = '<font color="#f0bd63">', LIGNES = 2000, BLOCS = 120;

function sur(t) { return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
// Une ligne, lue une fois de gauche à droite : mêmes règles que la fenêtre des conversations (fenetre/page/pages/riche.js).
function ligneSure(texte) {
    var n = texte.length, i = 0, dernier = 0, vus = {}, r = "";
    function prochain(signe, depuis) {
        var v = vus[signe];
        if (v !== undefined && (v === -1 || v >= depuis)) return v;
        return (vus[signe] = texte.indexOf(signe, depuis));
    }
    function poser(fin, balise) { r += sur(texte.slice(dernier, i)) + balise; dernier = i = fin; }
    while (i < n) {
        var c = texte.charAt(i), s = texte.charAt(i + 1), f, k;
        if (c === "`") {
            f = prochain("`", i + 1);
            if (f > i + 1) { poser(f + 1, CODE + sur(texte.slice(i + 1, f)) + "</font>"); continue; }
        } else if (c === "*") {
            if (s === "*") {
                f = prochain("*", i + 2);
                if (f > i + 2 && texte.charAt(f + 1) === "*") { poser(f + 2, "<b>" + sur(texte.slice(i + 2, f)) + "</b>"); continue; }
            }
            if (i + 1 < n && s !== "*" && !/\s/.test(s)) {
                f = prochain("*", i + 1);
                if (f > i) { poser(f + 1, "<i>" + sur(texte.slice(i + 1, f)) + "</i>"); continue; }
            }
        } else if (c === "[" || (c === "!" && s === "[")) {
            var image = c === "!", d = i + (image ? 2 : 1);
            k = prochain("]", d);
            if (k >= d + (image ? 0 : 1) && texte.charAt(k + 1) === "(") {
                f = prochain(")", k + 2);
                if (f >= 0) { poser(f + 1, sur(image ? "[image : " + (texte.slice(d, k) || "sans légende") + "]" : texte.slice(d, k) + " (" + texte.slice(k + 2, f) + ")")); continue; }
            }
        }
        i++;
    }
    return r + sur(texte.slice(dernier));
}

// Les blocs d'un texte. G : graphe.js. enCours : le texte arrive encore (un graphe à moitié écrit se dit « en préparation »).
//   { t: "p"|"titre", html }  { t: "liste", rangs: [{ marque, html, coche: null|bool }] }  { t: "code", corps }
//   { t: "tableau", titre, colonnes: [html], lignes: [[html]], droite: [bool], poids: [n] }  { t: "graphe", … }  { t: "question", … }
function blocs(texte, G, enCours) {
    var lignes = String(texte || "").split("\n").slice(0, LIGNES), r = [], liste = null, para = null, m;
    function fermer() { liste = null; para = null; }
    function ranger(marque, corps, coche) {
        if (!liste) { r.push(liste = { t: "liste", rangs: [] }); para = null; }
        liste.rangs.push({ marque: marque, html: ligneSure(corps), coche: coche });
    }
    for (var i = 0; i < lignes.length && r.length < BLOCS; i++) {
        var l = lignes[i];
        if (/^\s*```/.test(l)) {
            var sorte = l.trim().slice(3).trim().toLowerCase(), code = [], lu = null;
            for (i++; i < lignes.length && !/^\s*```/.test(lignes[i]); i++) code.push(lignes[i]);
            code = code.join("\n");
            if (sorte === "chart" || sorte === "sondage") {
                if (enCours && i >= lignes.length) lu = { t: "p", html: sorte === "chart" ? "<i>Graphe en préparation</i>" : "<i>Question en préparation</i>" };
                else { lu = sorte === "chart" ? G.lireGraphe(code) : G.lireSondage(code); if (lu) lu.t = sorte === "chart" ? "graphe" : "question"; }
            }
            r.push(lu || { t: "code", corps: code });
            fermer();
        } else if (l.indexOf("|") >= 0 && i + 1 < lignes.length && lignes[i + 1].indexOf("-") >= 0 && G.filet(lignes[i + 1]) && G.cellules(l).length === G.cellules(lignes[i + 1]).length) {
            var tete = G.cellules(l), rangs = [];
            for (i += 2; i < lignes.length && lignes[i].indexOf("|") >= 0 && rangs.length < 200; i++) rangs.push(G.cellules(lignes[i]));
            i--;
            r.push(tableau("", tete, rangs, G, ligneSure));
            fermer();
        } else if ((m = /^#{1,4}\s+(.*)$/.exec(l))) { r.push({ t: "titre", html: ligneSure(m[1]) }); fermer(); }
        else if ((m = /^\s*[-*]\s+\[( |x|X)\]\s?(.*)$/.exec(l))) ranger("", m[2], m[1] !== " ");
        else if ((m = /^\s*(?:[-*•]|(\d{1,3})[.)])\s+(.*)$/.exec(l))) ranger(m[1] ? m[1] + "." : "•", m[2], null);
        else if (!l.trim()) fermer();
        else if (para) para.html += "<br>" + ligneSure(l);
        else { r.push(para = { t: "p", html: ligneSure(l) }); liste = null; }
    }
    return r;
}

function tableau(titre, colonnes, lignes, G, poser) {
    var droite = [], poids = [];
    colonnes.forEach(function (c, k) {
        var long = c.length, chiffres = false, tous = true;
        lignes.forEach(function (x) { var v = x[k] || ""; long = Math.max(long, v.length); if (v) { chiffres = true; if (!G.chiffree(v)) tous = false; } });
        droite.push(chiffres && tous); poids.push(Math.max(4, Math.min(26, long)));
    });
    return { t: "tableau", titre: titre, colonnes: colonnes.map(poser), droite: droite, poids: poids,
             lignes: lignes.map(function (x) { return colonnes.map(function (_, k) { return poser(x[k] || ""); }); }) };
}

// Les blocs d'une composition (nettoyée par le service, igor_bureau/blocs.py), dans les mêmes formes. Ses boutons : { t: "suite" }.
function composes(brut, G) {
    var c = null, r = [];
    try { c = JSON.parse(brut); } catch (e) { return r; }
    if (!c || !Array.isArray(c.blocs)) return r;
    c.blocs.forEach(function (b) {
        if (b.t === "tableau") r.push(tableau(b.titre, b.colonnes, b.lignes, G, sur));
        else if (b.t === "texte") { if (b.titre) r.push({ t: "titre", html: sur(b.titre) }); r = r.concat(blocs(b.corps, G, false)); }
        else if (b.t === "etapes") { r.push({ t: "titre", html: sur(b.titre) }); r.push({ t: "liste", rangs: b.etapes.map(function (e, k) { return { marque: (k + 1) + ".", html: sur(e), coche: null }; }) }); }
        else if (b.t === "graphe" || b.t === "question" || b.t === "lignes") r.push(b);
        else return;
        if (b.boutons && b.boutons.length) r.push({ t: "suite", boutons: b.boutons });
    });
    if (c.suite && c.suite.length) r.push({ t: "suite", boutons: c.suite });
    return r;
}
// Pour la liste de la surcouche : chaque bloc est un texte, préfixé de son rang ; seul un bloc qui change est refait.
function ranges(liste) { return liste.map(function (b, i) { return i + "|" + JSON.stringify(b); }); }
function rendre(texte) { return JSON.parse(texte.slice(texte.indexOf("|") + 1)); }
