// Ce que la surcouche lance pour ouvrir la fenêtre « Maison ». Fonction pure (essayée par bureau/tests avec node).
//
// La commande est une LISTE FIXE : « igor-fenetre maison », ou « igor-fenetre maison --piece N » avec N un entier de
// 1 à 9 (le rang de la pièce, comme les touches 1 à 9 de la fenêtre). Jamais un texte venu du site, d'une tuile ou
// d'un fil n'y entre : tout ce qui n'est pas un tel entier ouvre simplement la maison entière.
function commande(rang) {
    if (typeof rang === "number" && rang === Math.floor(rang) && rang >= 1 && rang <= 9) return ["igor-fenetre", "maison", "--piece", String(rang)];
    return ["igor-fenetre", "maison"];
}

// Savoir si la fenêtre est installée (igor.bureau.maison.enable) : une commande fixe, elle aussi. Sans elle, le
// lanceur et le volet ne la proposent pas.
function sonde() { return ["sh", "-c", "command -v igor-fenetre >/dev/null 2>&1"]; }

// Le lanceur propose la ligne « Maison » quand ce qui est tapé est le début du mot « maison » (2 lettres au moins).
function repond(texte) {
    if (typeof texte !== "string") return false;
    var q = texte.trim().toLowerCase();
    return q.length >= 2 && "maison".indexOf(q) === 0;
}

// ----- la fenêtre « Igor » (Super + G) : les pages d'Igor -----
// Les pages que la surcouche peut demander : celles de la table de la fenêtre (fenetre/page/pages/pages.json ; un
// essai compare). Une liste écrite ici, pour que rien d'autre qu'un de ces noms n'atteigne la ligne de commande.
var PAGES = [
    {"nom": "telephone", "libelle": "Retrouver mon téléphone"},
    {"nom": "fils", "libelle": "Fils de discussion"},
    {"nom": "memoire", "libelle": "Mémoire"},
    {"nom": "agenda", "libelle": "Agenda"},
    {"nom": "notes", "libelle": "Notes"},
    {"nom": "rappels", "libelle": "Rappels"},
    {"nom": "bourse", "libelle": "Bourse"},
    {"nom": "actualites", "libelle": "Actualités"},
    {"nom": "couts", "libelle": "Coûts"},
    {"nom": "reglages", "libelle": "Réglages d'Igor"},
];
var FIL = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function pages() { return PAGES; }

// « igor-fenetre pages », « … --page NOM » (NOM pris dans la liste ci-dessus), ou « … --fil UUID » (l'identifiant d'un
// fil, de forme stricte ; il ouvre la page des fils). Tout le reste ouvre simplement la fenêtre, sans argument.
function commandePages(nom, fil) {
    var connue = typeof nom === "string" && PAGES.some(function (p) { return p.nom === nom; });
    if ((nom === null || nom === undefined || nom === "fils") && typeof fil === "string" && FIL.test(fil)) return ["igor-fenetre", "pages", "--fil", fil];
    if (connue && (fil === null || fil === undefined || nom !== "fils")) return ["igor-fenetre", "pages", "--page", nom];
    return ["igor-fenetre", "pages"];
}

// Le lanceur propose une page quand ce qui est tapé (3 lettres au moins) est le début d'un mot de son nom, sans
// tenir compte des accents ni des majuscules.
function sansAccent(t) { return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
function pagesPour(texte) {
    if (typeof texte !== "string") return [];
    var q = sansAccent(texte.trim());
    if (q.length < 3) return [];
    return PAGES.filter(function (p) { return sansAccent(p.libelle).split(/[ ']/).some(function (mot) { return mot.indexOf(q) === 0; }); });
}
