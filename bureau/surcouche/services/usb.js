// USBGuard vu par la surcouche. Fonctions pures (essayées par bureau/tests avec node).
//
// Tout ce qu'un appareil USB dit de lui-même (son nom surtout) est un texte hostile : il est nettoyé, borné, et
// n'est jamais qu'affiché en texte brut. La seule chose qui retourne vers `usbguard` est le NUMÉRO que le démon a
// lui-même donné à l'appareil : un entier, revalidé ici.

var NOM_MAX = 48;
var APPAREILS_MAX = 8;

// Ce que l'appareil prétend être, d'après ses interfaces (classe USB, deux chiffres hexadécimaux).
var GENRES = { "01": "son", "02": "réseau ou modem", "03": "clavier ou souris", "06": "appareil photo", "07": "imprimante",
    "08": "stockage", "09": "concentrateur", "0a": "réseau ou modem", "0b": "lecteur de carte à puce", "0e": "caméra",
    "e0": "sans fil", "ff": "interface propre au fabricant" };

// Un numéro d'appareil donné par le démon : 1 à 6 chiffres, rien d'autre. Rend le nombre, ou -1.
function numero(v) {
    var s = typeof v === "number" ? String(v) : v;
    if (typeof s !== "string" || !/^[0-9]{1,6}$/.test(s)) return -1;
    var n = parseInt(s, 10);
    return n >= 1 ? n : -1;
}

// Un nom lisible : ni caractère de commande, ni caractère invisible ou qui retourne le sens d'écriture, ni balise,
// ni saut de ligne ; espaces réduits ; borné. Vide : « appareil sans nom ».
function nom(brut) {
    var s = typeof brut === "string" ? brut : "";
    s = s.normalize("NFC")
        .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
        .replace(/[\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202f\u2060-\u206f\ufeff\ufff9-\ufffb]/g, "")
        .replace(/[<>&]/g, " ")
        .replace(/\s+/g, " ").trim();
    if (s.length > NOM_MAX) s = s.slice(0, NOM_MAX - 1).trim() + "…";
    return s === "" ? "appareil sans nom" : s;
}

// La valeur d'un attribut entre guillemets d'une règle USBGuard (`name "…"`), échappements défaits.
function attribut(ligne, cle) {
    var m = new RegExp('(?:^|\\s)' + cle + ' "((?:[^"\\\\]|\\\\.)*)"').exec(ligne);
    return m ? m[1].replace(/\\(.)/g, "$1") : "";
}

// Ce qui doit alerter, dit en premier : un clavier tape à votre place, une carte réseau détourne le trafic, un
// stockage apporte des fichiers.
var D_ABORD = ["clavier ou souris", "réseau ou modem", "stockage"];

// Ce que l'appareil prétend être, en clair (« clavier ou souris, stockage »), ou "". TOUT est dit, jamais coupé :
// les genres qui alertent d'abord, les autres ensuite, et une classe inconnue sous son numéro.
function genres(ligne) {
    // Le nom et le numéro de série sont des textes libres : on les retire avant de chercher les interfaces.
    var sans = ligne.replace(/"(?:[^"\\]|\\.)*"/g, '""');
    var m = /\swith-interface\s+(\{[^}]*\}|[0-9a-fA-F:*]+)/.exec(sans);
    if (!m) return "";
    var trouves = [], re = /([0-9a-fA-F]{2}):[0-9a-fA-F*]{1,2}:[0-9a-fA-F*]{1,2}/g, c;
    while ((c = re.exec(m[1])) !== null) {
        var classe = c[1].toLowerCase();
        if (classe === "00") continue;          // « voir les interfaces » : ne dit rien
        var g = GENRES[classe] || "genre inconnu (classe " + classe + ")";
        if (trouves.indexOf(g) < 0 && trouves.length < 24) trouves.push(g);
    }
    var ordre = [];
    for (var i = 0; i < D_ABORD.length; i++) if (trouves.indexOf(D_ABORD[i]) >= 0) ordre.push(D_ABORD[i]);
    for (var j = 0; j < trouves.length; j++) if (ordre.indexOf(trouves[j]) < 0) ordre.push(trouves[j]);
    return ordre.join(", ");
}

// Les appareils bloqués, d'après la sortie de `usbguard list-devices --blocked` :
//   « 12: block id 1234:5678 serial "…" name "…" hash "…" parent-hash "…" via-port "1-2" with-interface 08:06:50 … »
// Rend au plus 8 appareils { numero, nom, genres, empreinte } (l'empreinte est celle que le démon calcule : elle sert
// à reconnaître l'appareil au moment de l'appui, jamais à l'affichage) ; toute ligne qui n'a pas exactement cette forme est ignorée.
function bloques(sortie) {
    var liste = [];
    if (typeof sortie !== "string") return liste;
    var lignes = sortie.slice(0, 65536).split("\n");
    for (var i = 0; i < lignes.length && liste.length < APPAREILS_MAX; i++) {
        var l = lignes[i];
        if (l.length > 4096) continue;
        var m = /^([0-9]{1,6}): block\s/.exec(l);
        if (!m) continue;
        var n = numero(m[1]);
        if (n < 0) continue;
        liste.push({ numero: n, nom: nom(attribut(l, "name")), genres: genres(l), empreinte: attribut(l, "hash").slice(0, 128) });
    }
    return liste;
}

// Au moment de l'appui : ce numéro désigne-t-il encore, parmi les appareils bloqués, l'appareil annoncé ? (Le démon
// qui redémarre redonne les numéros : celui d'une vieille notification peut être devenu un autre appareil.)
function encoreLeMeme(sortie, v, empreinte) {
    var n = numero(v);
    if (n < 0 || typeof empreinte !== "string" || empreinte === "") return false;
    var liste = bloques(sortie);
    for (var i = 0; i < liste.length; i++) if (liste[i].numero === n) return liste[i].empreinte === empreinte;
    return false;
}

// La commande, fixe, qui autorise un appareil pour cette fois : null si le numéro n'en est pas un.
// Le compte n'a PAS le droit d'autoriser un appareil : la commande passe par polkit (pkexec), qui demande le mot de
// passe d'administrateur ou le doigt. Aucun programme de la session ne peut donc autoriser un appareil en silence.
// (Sans « -p » : rien n'est écrit dans les règles ; « pour toujours » reste un geste de terminal, documenté.)
// `bin` est le chemin ABSOLU d'usbguard (donné par le module NixOS) : pkexec remet un PATH « sûr » qui ne contient
// pas le profil Nix, donc un simple « usbguard » y serait introuvable et l'autorisation échouerait en silence.
function commandeAutoriser(v, bin) {
    var n = numero(v);
    var exe = typeof bin === "string" && bin !== "" ? bin : "usbguard";
    return n < 0 ? null : ["pkexec", exe, "allow-device", String(n)];
}

// Le texte de la notification.
function corps(appareil) {
    var g = typeof appareil.genres === "string" ? appareil.genres : "";
    if (g === "") return "Il ne dit pas ce qu'il est. Il reste bloqué tant que vous ne l'autorisez pas.";
    return "Il se présente comme : " + g + "." + (g.indexOf("clavier ou souris") >= 0 ? " Un clavier peut taper à votre place." : "")
        + " Il reste bloqué tant que vous ne l'autorisez pas.";
}

// Pourquoi il est encore bloqué, après un appui sur « Autoriser cette fois ».
var ECHECS = {
    verrou: "L'écran était verrouillé : rien n'a été autorisé. Réessayez.",
    refus: "Toujours bloqué : la demande de mot de passe a été fermée ou refusée. Réessayez.",
    demande: "Toujours bloqué : la demande de mot de passe n'a pas abouti. Réessayez, ou dans un terminal : sudo usbguard allow-device, puis son numéro.",
    sansEffet: "Toujours bloqué : USBGuard a accepté la demande, mais l'appareil n'a pas suivi. Débranchez-le, rebranchez-le, puis réessayez.",
    erreur: "Toujours bloqué : USBGuard n'a pas répondu comme prévu. Réessayez, ou dans un terminal : sudo usbguard allow-device, puis son numéro."
};
function echec(cause) { return Object.prototype.hasOwnProperty.call(ECHECS, cause) ? ECHECS[cause] : ECHECS.erreur; }
