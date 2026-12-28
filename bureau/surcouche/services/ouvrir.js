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

// Les fichiers ouverts récemment, lus dans la liste que tiennent les applications du bureau (recently-used.xbel) : des
// chemins du dossier personnel seulement, sans dossier caché, du plus récent au plus ancien.
function recents(xml, maison, combien) {
    if (typeof xml !== "string" || xml.length > 4000000 || typeof maison !== "string" || maison === "") return [];
    var l = [], vus = {}, re = /<bookmark\s[^<>]{0,8000}>/g, m;
    while ((m = re.exec(xml)) !== null && l.length < 2000) {
        var h = /\shref="file:\/\/(\/[^"]*)"/.exec(m[0]), q = /\smodified="([^"]{1,40})"/.exec(m[0]), c;
        if (!h) continue;
        try { c = decodeURIComponent(h[1].replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")); } catch (e) { continue; }
        if (c.indexOf(maison + "/") !== 0 || c.length > 4000 || /[\u0000-\u001f\u007f]/.test(c) || /\/(\.|$)/.test(c.slice(maison.length)) || vus[c] === true) continue;
        vus[c] = true;
        l.push({ c: c, q: q ? Date.parse(q[1].replace(/(\.\d{3})\d+/, "$1")) || 0 : 0 });
    }
    return l.sort(function (a, b) { return b.q - a.q; }).slice(0, combien).map(function (x) { return x.c; });
}
