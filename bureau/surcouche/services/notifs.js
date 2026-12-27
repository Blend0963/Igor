// Les actions d'une notification (norme freedesktop). « default » est ce que fait un clic sur la notification elle-même :
// jamais un bouton. Une action sans mots n'en fait pas un non plus.
function boutons(actions) {
    var l = [];
    for (var i = 0; i < (actions ? actions.length : 0); i++) {
        var mots = String(actions[i].text || "").trim();
        if (actions[i].identifier !== "default" && mots !== "") l.push({ texte: mots, rang: i });
    }
    return l;
}
function auClic(actions) {
    for (var i = 0; i < (actions ? actions.length : 0); i++) if (actions[i].identifier === "default") return i;
    return -1;
}
