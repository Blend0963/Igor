// Ce que dit l'encart d'autorisation (autorisation/Encart.qml). Des règles pures, essayées par tests/test_autorisation.py.
// Le titre vient de l'action, que polkit donne lui-même. Le message du système est toujours montré dessous, tel quel
// (nettoyé, borné ; pkexec abrège lui-même une commande de plus de 80 caractères, on le dit ; les phrases anglaises connues sont raccourcies en français, le service ou la commande restent
// entiers) : c'est lui qui fait foi, un titre ne fait que l'expliquer.

var LONGUEUR = 400;

// Une ligne de texte brut : ni retour à la ligne, ni caractère invisible ou qui renverse le sens de lecture.
function propre(texte) {
    var t = String(texte === undefined || texte === null ? "" : texte)
        .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ")
        .replace(/[\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, "").replace(/ {2,}/g, " ").trim();
    // Trop long : le début et la fin, jamais une fin cachée sans le dire.
    return t.length > LONGUEUR ? t.slice(0, LONGUEUR / 2) + " […] " + t.slice(-LONGUEUR / 2) : t;
}

var UNITES = {
    "igor-tunnel-pause.service": {
        start: ["Couper le tunnel", "Internet ne passera plus par la maison.", "cadenasOuvert"],
        stop: ["Rétablir le tunnel", "Internet repassera par la maison.", "cadenas"]
    },
    "igor-tunnel-relance.service": { start: ["Relancer le tunnel", "Internet reste coupé jusqu'à la connexion.", "cadenas"] },
    "igor-portail.service": {
        start: ["Ouvrir la page d'accueil du Wi-Fi", "Le tunnel est coupé pendant 2 minutes.", "wifi"],
        stop: ["Rétablir le tunnel", "Internet repassera par la maison.", "cadenas"]
    }
};
// Les phrases de systemd, en anglais et en français : la phrase ENTIÈRE, sinon on ne la reconnaît pas.
var VERBES = [
    ["start", /^Authentication is required to start '([^']+)'\.?$/], ["stop", /^Authentication is required to stop '([^']+)'\.?$/],
    ["start", /^(?:Une authentification|Authentification) est requise pour démarrer « ?([^»]+?) ?» ?\.?$/],
    ["stop", /^(?:Une authentification|Authentification) est requise pour (?:arrêter|stopper) « ?([^»]+?) ?» ?\.?$/]
];
// Le début de l'action → son titre, du plus précis au plus général.
var ACTIONS = [
    ["org.freedesktop.systemd1.manage-units", "Modifier un service du système", "reglages"],
    ["org.freedesktop.systemd1.", "Modifier le système", "reglages"],
    ["org.freedesktop.policykit.exec", "Exécuter une commande d'administrateur", "terminal"],
    ["org.freedesktop.login1.power-off", "Éteindre l'ordinateur", "marche"],
    ["org.freedesktop.login1.reboot", "Redémarrer l'ordinateur", "marche"],
    ["org.freedesktop.udisks2.", "Accéder à un disque", "cadenas"],
    ["org.freedesktop.NetworkManager.", "Modifier le réseau", "wifi"],
    ["org.freedesktop.fwupd.", "Mettre à jour le micrologiciel", "relancer"],
    ["org.libvirt.", "Gérer les machines virtuelles", "machine"],
    ["net.reactivated.fprint.", "Modifier les empreintes", "empreinte"]
];

// `connus` : { tunnel: vrai si le tunnel d'Igor est installé, usbguard: le chemin exact du programme ou "" }, donnés par
// l'unité, jamais par la demande.
function sujet(action, message, connus) {
    var m = propre(message), i, brut = /^Authentication is needed to run [`']([^]+)' as the super user\.?$/.exec(m);
    if (action === "org.freedesktop.policykit.exec" && brut) m = (brut[1].indexOf(" ... ") >= 0 ? "Commande abrégée par le système : " : "Commande : ") + brut[1];
    if (action === "org.freedesktop.systemd1.manage-units")
        for (i = 0; i < VERBES.length; i++) {
            var r = VERBES[i][1].exec(m);
            if (!r) continue;
            m = (VERBES[i][0] === "start" ? "Démarrer " : "Arrêter ") + r[1];
            var u = connus.tunnel && Object.prototype.hasOwnProperty.call(UNITES, r[1]) ? UNITES[r[1]][VERBES[i][0]] : null;
            if (u) return { titre: u[0], detail: u[1], picto: u[2], message: m };
            break;
        }
    if (action === "org.freedesktop.policykit.exec" && connus.usbguard) {
        var c = brut ? brut[1] : "";
        if (c === connus.usbguard || (c.indexOf(connus.usbguard + " allow-device ") === 0 && /^\d+$/.test(c.slice(connus.usbguard.length + 14))))
            return { titre: "Autoriser l'appareil USB", detail: "Il restera autorisé jusqu'à ce qu'il soit débranché.", picto: "cadenasOuvert", message: m };
    }
    for (i = 0; i < ACTIONS.length; i++)
        if (String(action).indexOf(ACTIONS[i][0]) === 0) return { titre: ACTIONS[i][1], detail: "", picto: ACTIONS[i][2], message: m };
    return { titre: "Autorisation requise", detail: "", picto: "cadenas", message: m };
}

// Les phrases du lecteur d'empreintes (pam_fprintd, en anglais selon la langue du système), dites simplement.
//   doigt : le lecteur attend un doigt ; erreur : à montrer en rouge ; texte : ce que l'on affiche.
function lecteur(message, erreur) {
    var m = propre(message);
    if (m === "") return { doigt: false, erreur: false, texte: "" };
    if (/^(Failed to match fingerprint|Échec de correspondance de l.empreinte)/i.test(m)) return { doigt: true, erreur: true, texte: "Empreinte non reconnue" };
    if (/^Verification timed out|délai/i.test(m)) return { doigt: false, erreur: false, texte: "" };
    if (/(too (short|fast)|not centered|try (again|swiping|touching)|on the reader again|swipe your finger again|remove your finger)/i.test(m)) return { doigt: true, erreur: true, texte: "Reposez votre doigt" };
    if (/^(Place|Swipe) your .*(finger|thumb)|doigt|empreinte/i.test(m)) return { doigt: true, erreur: false, texte: "Posez votre doigt sur le lecteur" };
    return { doigt: false, erreur: !!erreur, texte: m };
}

// La question du champ : « Password: » et ses traductions deviennent « Mot de passe » ; toute autre est montrée telle quelle.
function invite(question) {
    var q = propre(question).replace(/ ?: ?$/, "");
    return q === "" || /^(password|mot de passe)( (for|de|pour) \S+)?$/i.test(q) ? "Mot de passe" : q.slice(0, 60);
}

// Le compte dont le mot de passe est demandé : le vôtre s'il en a le droit, sinon le premier proposé.
function compte(noms, moi) { var i = noms.indexOf(moi); return i >= 0 ? i : 0; }
