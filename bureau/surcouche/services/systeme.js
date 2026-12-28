// Ce que le système dit de lui-même, réduit à des mots simples. Fonctions pures, essayées par bureau/tests/test_systeme.py avec node.

// La version de NixOS, lue dans /etc/os-release ("" : un autre système, ou un fichier inattendu).
function nixos(texte) {
    var champs = {};
    String(texte || "").slice(0, 8192).split("\n").forEach(function (l) {
        var m = /^([A-Z_]+)=(?:"([^"]*)"|'([^']*)'|(\S*))\s*$/.exec(l);
        if (m) champs[m[1]] = m[2] || m[3] || m[4] || "";
    });
    return champs.ID === "nixos" && /^[0-9][0-9A-Za-z.]{0,15}$/.test(champs.VERSION_ID || "") ? champs.VERSION_ID : "";
}
// La version du noyau en marche, lue dans /proc/sys/kernel/osrelease.
function noyau(texte) {
    var t = String(texte || "").trim();
    return /^[0-9][0-9A-Za-z._+-]{0,39}$/.test(t) ? t : "";
}
// Ce qui a du nouveau : « NixOS et Igor » (les noms des entrées de flake.nix ; "" : rien à nommer).
var NOMS = { nixpkgs: "NixOS", igor: "Igor" };
function entrees(liste) {
    var noms = (Array.isArray(liste) ? liste : []).filter(function (n) { return typeof n === "string" && n !== ""; })
        .map(function (n) { return Object.prototype.hasOwnProperty.call(NOMS, n) ? NOMS[n] : n; });
    noms.sort(function (a, b) { return (b === "NixOS") - (a === "NixOS"); });      // NixOS d'abord
    if (noms.length > 2) return noms[0] + " et " + (noms.length - 1) + " autres";
    return noms.join(" et ");
}
