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

// La ligne du serveur d'Igor (le service répond « etat » : igor_bureau/coeur_maj.py). `suivi` : la mise à jour demandée d'ici
// ({ id, vers }), ou null. `fini` : « ok » ou « echec » quand elle vient de se terminer. null : rien à montrer.
var PHASES = { demandee: "Mise à jour demandée", telechargement: "Téléchargement en cours", redemarrage: "Redémarrage en cours", verification: "Vérification en cours",
    retour: "Retour à la version précédente" };
var ECHECS = { "trop-tot": "Mise à jour trop récente, à refaire dans 10 min", "disque": "Espace disque insuffisant sur le serveur", "intervention": "Mise à jour à faire sur le serveur",
    "sante": "Échec, version précédente rétablie", "retour-fait": "Échec, version précédente rétablie", "retour-echoue": "Échec, intervention nécessaire sur le serveur",
    "interrompue": "Mise à jour interrompue", "version-changee": "Nouvelle version publiée entre-temps", "version-illisible": "Dernière version non vérifiée" };
function serveurIgor(o, suivi) {
    if (!o || typeof o.installee !== "string") return null;
    var ligne = { nom: "Serveur d'Igor " + o.installee, detail: "", bouton: false, fini: "" };
    if (o.enCours) { ligne.detail = PHASES[o.phase] || "Mise à jour en cours"; return ligne; }
    if (suivi && o.id !== suivi.id) { ligne.detail = PHASES.demandee; return ligne; }
    var rate = o.phase === "echec" || o.phase === "panne";
    if (suivi) ligne.fini = rate ? "echec" : "ok";
    if (o.aJour) { ligne.detail = "À jour"; return ligne; }
    if (typeof o.disponible !== "string") { ligne.detail = "Dernière version non vérifiée"; return ligne; }
    if (o.service !== "pret") { ligne.detail = "Version " + o.disponible + " à installer sur le serveur"; return ligne; }
    ligne.bouton = true;
    ligne.detail = !rate || o.vers !== o.disponible ? "Version " + o.disponible + " disponible"
        : o.code === "image-absente" ? "Version " + o.disponible + " pas encore publiée" : ECHECS[o.code] || "Échec de la mise à jour";
    return ligne;
}
