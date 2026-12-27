// Ce qu'Igor peut dire de lui-même dans la barre (croquis 224). Fonctions pures, essayées par bureau/tests/test_paroles.py.
// Des phrases toutes faites, remplies avec ce que le bureau sait déjà : jamais un texte composé, jamais une supposition.
// urgence : 0 pour information, 1 à faire bientôt (ambre), 2 danger (rouge : une alarme, un détecteur ; rien d'autre).
// `tenace` : redite toutes les demi-heures, même au calme. `bonne` : une bonne nouvelle (vert).
var MINUTE = 60000, ENTRE_DEUX = 10 * MINUTE, UNE_FOIS = 20 * 3600000, INSISTER = 30 * MINUTE, DANGER = 10 * MINUTE;
var DETECTEURS = { fumee: "Fumée détectée", gaz: "Gaz détecté", monoxyde: "Monoxyde de carbone détecté", eau: "Fuite d'eau détectée" };

function deux(n) { return n < 10 ? "0" + n : "" + n; }

// Le danger, un seul à la fois : le plus grave, et combien d'autres. Sa clé dit tous ceux qui sont là : qu'un second
// s'ajoute, et la phrase se redit aussitôt. s : { alarme, alertes }, ou null (inconnu : rien).
var GRAVITE = ["monoxyde", "fumee", "gaz", "eau"];
function danger(s) {
    if (!s) return null;
    var l = (Array.isArray(s.alertes) ? s.alertes : []).filter(function (a) { return a && GRAVITE.indexOf(a.genre) >= 0; })
        .sort(function (a, b) { return GRAVITE.indexOf(a.genre) - GRAVITE.indexOf(b.genre); })
        .map(function (a) { return { cle: a.genre + " " + (a.nom || ""), court: DETECTEURS[a.genre], texte: DETECTEURS[a.genre] + (a.nom ? " : " + a.nom : "") }; });
    if (s.alarme && s.alarme.etat === "declenchee") l.unshift({ cle: "alarme", court: "L'alarme de la maison sonne", texte: "L'alarme de la maison sonne" });
    if (l.length === 0) return null;
    return { cle: "danger-" + JSON.stringify(l.map(function (x) { return x.cle; }).sort()), urgence: 2, geste: "maison",
             texte: l.length === 1 ? l[0].texte : l[0].court + ", et " + (l.length === 2 ? "une autre alerte" : (l.length - 1) + " autres alertes") };
}

// v : { securite, maintenant, occurrences, lampe, telephone, pile, enCharge, majJours, disque, reponse } ; ce qui manque ne dit rien.
function choses(v) {
    var l = [], d = danger(v.securite);
    if (d) l.push(d);
    if (typeof v.pile === "number" && v.pile >= 0 && !v.enCharge) {
        if (v.pile <= 10) l.push({ cle: "pile-10", urgence: 1, tenace: true, texte: "Plus que " + v.pile + " % : branchez-moi", geste: "rapide" });
        else if (v.pile <= 20) l.push({ cle: "pile-20", urgence: 1, texte: "Batterie à " + v.pile + " %, pensez au chargeur", geste: "rapide" });
    }
    if (v.reponse) l.push({ cle: "reponse-" + v.reponse, urgence: 0, bonne: true, vite: true, texte: "Votre réponse est prête", geste: "volet" });
    (v.occurrences || []).forEach(function (o) {
        var dans = Math.ceil((o.debut - v.maintenant) / MINUTE);
        if (o.journee || !(dans > 0) || dans > 20) return;
        var d = new Date(o.debut);
        if (dans <= 5) l.push({ cle: "rdv-5-" + o.debut, urgence: 1, vite: true, texte: "Rendez-vous dans " + (dans === 1 ? "une minute" : dans + " minutes"), geste: "heure" });
        else l.push({ cle: "rdv-20-" + o.debut, urgence: 0, vite: true, texte: "Rendez-vous à " + deux(d.getHours()) + ":" + deux(d.getMinutes()) + ", dans " + dans + " minutes", geste: "heure" });
    });
    var t = v.telephone;
    if (t && typeof t.batterie === "number" && t.batterie <= 15 && t.enCharge === false)
        l.push({ cle: "telephone", urgence: 1, texte: "Votre téléphone n'a plus que " + Math.round(t.batterie) + " %", geste: "volet" });
    if (typeof v.disque === "number" && v.disque >= 0 && v.disque < 0.05) l.push({ cle: "disque", urgence: 1, texte: "Le disque de ce PC est presque plein", geste: "volet" });
    if (v.lampe) l.push({ cle: "lampe", urgence: 0, texte: v.lampe + " : encore allumé à la maison", geste: "maison" });
    if (typeof v.majJours === "number" && v.majJours >= 1)
        l.push({ cle: "maj", urgence: 0, texte: "Mises à jour en attente depuis " + (v.majJours === 1 ? "un jour" : v.majJours + " jours"), geste: "volet" });
    return l;
}

// Celle à dire maintenant, ou null. dites : { cle: quand } ; dernier : quand il a parlé pour la dernière fois.
// `calme` (la concentration) : seul l'urgent passe.
function choisir(liste, dites, dernier, maintenant, calme) {
    var bonnes = (liste || []).filter(function (c) {
        var deja = dites[c.cle];
        if (deja !== undefined && maintenant - deja < (c.urgence === 2 ? DANGER : c.tenace ? INSISTER : UNE_FOIS)) return false;
        if (c.urgence === 2 || c.tenace) return true;
        return !calme && (c.vite === true || maintenant - dernier >= ENTRE_DEUX);
    });
    var gagne = null;
    bonnes.forEach(function (c) { if (!gagne || c.urgence > gagne.urgence) gagne = c; });
    return gagne;
}
// Une fois dite ; les vieilles s'oublient, et la batterie rebranchée pourra se redire.
function noter(dites, cle, maintenant, enCharge) {
    var n = {};
    for (var c in dites) if (maintenant - dites[c] < UNE_FOIS && !(enCharge && c.indexOf("pile-") === 0)) n[c] = dites[c];
    if (cle) n[cle] = maintenant;
    return n;
}
function ton(c) { return !c ? "" : c.urgence === 2 ? "rouge" : c.urgence === 1 ? "ambre" : c.bonne ? "vert" : ""; }
