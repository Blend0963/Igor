// Le relevé de Whonix (nixos/igor-whonix-etat.sh), relu strictement : des mots connus et de petits nombres, rien d'autre.

function lire(texte) {
    var lu = { passerelle: "", pont: false, liaisons: 0, postes: 0, age: 9999, veille: "rien", majpasserelle: 0, majposte: 0, posteheure: false };
    var lignes = String(texte).split("\n");
    for (var i = 0; i < lignes.length && i < 13; i++) {
        var m = /^(passerelle|pont|liaisons|postes|age|veille|majpasserelle|majposte|posteheure)=([a-z]{1,12}|[0-9]{1,4})$/.exec(lignes[i]);
        if (!m) continue;
        if (m[1] === "passerelle") { if (["absente", "arret", "demarre", "marche", "fin"].indexOf(m[2]) >= 0) lu.passerelle = m[2]; }
        else if (m[1] === "veille") { if (["rien", "horloge", "reconnexion", "remis", "repos", "abandon"].indexOf(m[2]) >= 0) lu.veille = m[2]; }
        else if (m[1] === "pont" || m[1] === "posteheure") lu[m[1]] = m[2] === "oui";
        else lu[m[1]] = parseInt(m[2]) || 0;
    }
    return lu;
}

// absent (rien à montrer), arret (éteinte), fin (s'éteint), coupee (le tunnel est descendu : rien ne sort, même si le noyau
// garde encore une vieille liaison), reliee, recale (elle vient d'être redémarrée d'elle-même : heure fausse ou Tor muet),
// demarre (allumée depuis peu), repos (Tor a fermé ses
// liaisons faute d'usage, il les rouvre seul), bloquee (Tor ne se relie pas, même redémarrée), attente (tout autre cas ambre).
var PATIENCE = 180;
function etat(lu, tunnelMonte) {
    if (lu.passerelle === "" || lu.passerelle === "absente") return "absent";
    if (lu.passerelle === "arret") return "arret";
    var seule = lu.veille === "horloge" || lu.veille === "reconnexion";
    if (lu.passerelle === "fin") return seule ? "recale" : "fin";
    if (!tunnelMonte) return "coupee";
    // L'heure a décroché mais sa fenêtre est ouverte (on ne coupe pas une mise à jour) : jamais vert tant qu'elle est fausse.
    if (lu.passerelle === "marche" && lu.veille === "remis") return "heure";
    if (lu.passerelle === "marche" && lu.pont && lu.liaisons > 0) return "reliee";
    if (lu.passerelle === "demarre" || lu.age < PATIENCE) return seule ? "recale" : "demarre";
    return lu.veille === "abandon" ? "bloquee" : lu.veille === "repos" ? "repos" : "attente";
}

// Ce que la barre en montre : la couleur, quelques mots s'il se passe quelque chose, et un souffle tant que cela bouge.
var VUES = {
    arret: { ton: "", mot: "", souffle: false }, reliee: { ton: "vert", mot: "", souffle: false },
    repos: { ton: "", mot: "", souffle: false },
    heure: { ton: "ambre", mot: "Heure à recaler", souffle: false },
    coupee: { ton: "ambre", mot: "", souffle: false }, attente: { ton: "ambre", mot: "Tor attend", souffle: false },
    demarre: { ton: "ambre", mot: "Tor démarre…", souffle: true }, recale: { ton: "ambre", mot: "Tor se recale…", souffle: true },
    fin: { ton: "ambre", mot: "Tor s'éteint…", souffle: true }, bloquee: { ton: "rouge", mot: "Tor bloqué", souffle: false }
};
// Les mises à jour : du dehors, personne ne peut les VOIR (la passerelle est close, exprès). On compte donc les jours depuis
// la dernière vérification que vous avez dite faite : il en sort chaque semaine.
var SEMAINE = 7;
function enRetard(lu) {
    if (lu.passerelle === "" || lu.passerelle === "absente") return [];
    return ["passerelle", "poste"].filter(function (q) { return lu["maj" + q] >= SEMAINE; });
}
function depuis(jours) { return jours >= 999 ? "jamais notée" : jours <= 0 ? "aujourd'hui" : jours === 1 ? "hier" : "il y a " + jours + " jours"; }
function rappel(lu) {
    var l = enRetard(lu);
    if (l.length === 0) return "";
    var ou = l.length === 2 ? "dans la passerelle, puis dans le modèle du navigateur Tor" : l[0] === "passerelle" ? "dans la passerelle" : "dans le modèle du navigateur Tor";
    return "Tapez updatecheck " + ou + " : lui seul dit s'il y a des mises à jour. Igor ne fait que vous le rappeler chaque semaine.";
}
function vueMaj(e, lu) {
    var v = vue(e);
    return v.mot === "" && enRetard(lu).length > 0 && ["reliee", "repos", "arret"].indexOf(e) >= 0 ? { ton: "ambre", mot: "Whonix à vérifier", souffle: false } : v;
}
function vue(e) { return Object.prototype.hasOwnProperty.call(VUES, e) ? VUES[e] : { ton: "", mot: "", souffle: false }; }
