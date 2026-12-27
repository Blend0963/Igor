// Le relevé de Whonix (nixos/igor-whonix-etat.sh), relu strictement : des mots connus et de petits nombres, rien d'autre.

function lire(texte) {
    var lu = { passerelle: "", pont: false, liaisons: 0, postes: 0 };
    var lignes = String(texte).split("\n");
    for (var i = 0; i < lignes.length && i < 8; i++) {
        var m = /^(passerelle|pont|liaisons|postes)=([a-z]{1,8}|[0-9]{1,4})$/.exec(lignes[i]);
        if (!m) continue;
        if (m[1] === "passerelle") { if (["absente", "arret", "demarre", "marche", "fin"].indexOf(m[2]) >= 0) lu.passerelle = m[2]; }
        else if (m[1] === "pont") lu.pont = m[2] === "oui";
        else lu[m[1]] = parseInt(m[2]) || 0;
    }
    return lu;
}

// absent (rien à montrer), arret, attente (démarre, s'éteint, pas encore reliée, ou débranchée du pont), coupee (le tunnel est
// descendu : rien ne sort, même si le noyau garde encore une vieille liaison), reliee.
function etat(lu, tunnelMonte) {
    if (lu.passerelle === "" || lu.passerelle === "absente") return "absent";
    if (lu.passerelle === "arret") return "arret";
    if (!tunnelMonte) return "coupee";
    return lu.passerelle === "marche" && lu.pont && lu.liaisons > 0 ? "reliee" : "attente";
}
