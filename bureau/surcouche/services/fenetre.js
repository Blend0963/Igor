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
    {"nom": "telephone", "libelle": "Téléphone"},
    {"nom": "musique", "libelle": "Musique"},
    {"nom": "fils", "libelle": "Conversations"},
    {"nom": "memoire", "libelle": "Mémoire"},
    {"nom": "agenda", "libelle": "Agenda"},
    {"nom": "notes", "libelle": "Notes"},
    {"nom": "rappels", "libelle": "Rappels"},
    {"nom": "bourse", "libelle": "Bourse"},
    {"nom": "actualites", "libelle": "Actualités"},
    {"nom": "couts", "libelle": "Coûts"},
    {"nom": "homelab", "libelle": "Homelab"},
    {"nom": "reglages", "libelle": "Réglages d'Igor"},
];
var FIL = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function pages() { return PAGES; }

// « igor-fenetre pages », « … --page NOM » (NOM pris dans la liste ci-dessus), ou « … --fil UUID » (l'identifiant d'un
// fil, de forme stricte ; il ouvre la page des fils). « homelab » : « igor-fenetre homelab », sa propre fenêtre. Tout le reste ouvre simplement la fenêtre, sans argument.
function commandePages(nom, fil) {
    var connue = typeof nom === "string" && PAGES.some(function (p) { return p.nom === nom; });
    if ((nom === null || nom === undefined || nom === "fils") && typeof fil === "string" && FIL.test(fil)) return ["igor-fenetre", "pages", "--fil", fil];
    if (nom === "homelab") return commandeHomelab(false);       // elle a sa fenêtre à elle
    if (connue && (fil === null || fil === undefined || nom !== "fils")) return ["igor-fenetre", "pages", "--page", nom];
    return ["igor-fenetre", "pages"];
}

// ----- la fenêtre « Explorer » (Super + X) : la carte. Une commande fixe, sans argument : aucun lieu n'y passe. -----
function sondeExplorer() { return ["sh", "-c", "command -v igor-explorer >/dev/null 2>&1"]; }      // igor.bureau.explorer.enable
function commandeExplorer() { return ["igor-fenetre", "explorer"]; }
// Le lanceur la propose pour le début de « explorer » ou de « carte » (3 lettres au moins).
function repondExplorer(texte) {
    if (typeof texte !== "string") return false;
    var q = sansAccent(texte.trim());
    return q.length >= 3 && ("explorer".indexOf(q) === 0 || "carte".indexOf(q) === 0);
}

// ----- la fenêtre « Homelab » (Super + Maj + Entrée : sur son terminal). Deux commandes fixes : aucun nom de machine n'y passe. -----
function commandeHomelab(terminal) { return terminal === true ? ["igor-fenetre", "homelab", "--terminal"] : ["igor-fenetre", "homelab"]; }
// Le lanceur propose le terminal pour le début de « terminal », « machines », « ssh » (3 lettres au moins).
function repondTerminal(texte) {
    var q = typeof texte === "string" ? texte.trim().toLowerCase() : "";
    return q.length >= 3 && ["terminal", "machines", "ssh"].some(function (m) { return m.indexOf(q) === 0; });
}

// Une fenêtre d'Igor en demande une autre (sa colonne) : le service l'écrit dans le fichier d'état, {page, a}. Rend la
// commande à lancer, ou null : déjà faite (`derniere`, l'heure de la dernière demande vue), vieille, ou d'un nom inconnu.
function demandee(ouvrir, derniere, maintenant) {
    if (!ouvrir || typeof ouvrir !== "object" || typeof ouvrir.a !== "number" || ouvrir.a === derniere) return null;
    if (!(Math.abs(maintenant - ouvrir.a) <= 15000)) return null;
    if (ouvrir.page === "maison") return commande(0);
    if (ouvrir.page === "explorer") return commandeExplorer();
    return PAGES.some(function (p) { return p.nom === ouvrir.page; }) ? commandePages(ouvrir.page, null) : null;
}

// Un geste demandé par une fenêtre enfermée (gestes.py), {genre, jeton, a}. Rend {genre, jeton}, ou null : déjà fait,
// vieux, d'un genre inconnu ou au jeton mal formé. Rien d'autre n'atteint une ligne de commande.
var GESTES = ["joindre", "dicter", "dicter_fin"];
function geste(g, dernier, maintenant) {
    if (!g || typeof g !== "object" || typeof g.a !== "number" || g.a === dernier || !(Math.abs(maintenant - g.a) <= 15000)) return null;
    if (GESTES.indexOf(g.genre) < 0 || typeof g.jeton !== "string" || !/^[0-9a-f]{32}$/.test(g.jeton)) return null;
    return { genre: g.genre, jeton: g.jeton };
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
