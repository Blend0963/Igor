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
