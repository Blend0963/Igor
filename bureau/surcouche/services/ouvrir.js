// Ce que le lanceur lance pour ouvrir un fichier trouvé. Fonctions pures (essayées par bureau/tests avec node).
//
// Jamais un lanceur (`.desktop`), un script ni un programme : pour ceux-là, c'est le dossier qui les contient qui
// s'ouvre. Un fichier téléchargé ne doit pas pouvoir se lancer d'un appui sur Entrée dans le lanceur.

// Ce qu'on n'ouvre jamais directement, d'après le nom : lanceurs, scripts, programmes, paquets à installer.
var SUFFIXES_RISQUES = ["desktop", "sh", "bash", "zsh", "fish", "csh", "ksh", "py", "pyw", "pl", "rb", "php", "lua", "js", "mjs", "jar",
    "appimage", "run", "bin", "elf", "exe", "bat", "cmd", "com", "msi", "ps1", "vbs", "scr", "lnk", "command", "deb", "rpm",
    "flatpakref", "flatpak", "snap", "nix", "service", "directory"];

function risque(chemin) {
    var nom = String(chemin).replace(/\/+$/, "");
    nom = nom.slice(nom.lastIndexOf("/") + 1).toLowerCase().replace(/[\s.]+$/, "");
    var point = nom.lastIndexOf(".");
    return point >= 0 && SUFFIXES_RISQUES.indexOf(nom.slice(point + 1)) >= 0;
}

function parent(chemin) {
    var c = String(chemin).replace(/\/+$/, "");
    return c.slice(0, c.lastIndexOf("/")) || "/";
}

// Le texte, constant, passé à `sh -c` : les chemins n'y arrivent que comme « $1 » et « $2 », jamais dans le texte.
// Un fichier ordinaire et non exécutable s'ouvre ; tout le reste (exécutable, tube, lien cassé…) : son dossier.
var SI_ORDINAIRE = 'if [ -f "$1" ] && [ ! -x "$1" ]; then exec xdg-open "$1"; else exec xdg-open "$2"; fi';

// La liste d'arguments à lancer pour un résultat { chemin, estDossier }.
function commande(resultat) {
    var chemin = String(resultat.chemin);
    if (resultat.estDossier === true) return ["xdg-open", chemin];
    var dossier = parent(chemin);
    if (risque(chemin)) return ["xdg-open", dossier];
    return ["sh", "-c", SI_ORDINAIRE, "igor-ouvrir", chemin, dossier];
}
