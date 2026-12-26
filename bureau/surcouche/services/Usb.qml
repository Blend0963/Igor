pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "usb.js" as Regles

// USBGuard : quand un appareil USB vient d'être bloqué, une notification locale le dit, avec « Autoriser cette
// fois » et « Ignorer ».
//
// - Tout se passe SUR CETTE MACHINE : rien n'en est dit au service d'Igor ni au site, et aucun ordre venu d'eux
//   ne peut autoriser un appareil. Seul un appui sur le bouton, à l'écran, le fait.
// - Écran verrouillé : rien n'est autorisé (on le vérifie au moment de l'appui ; et sous l'écran de verrouillage,
//   le bureau ne reçoit de toute façon ni clic ni touche).
// - La commande est fixe : `usbguard allow-device <numéro>`, le numéro étant celui que le démon a donné, revalidé
//   comme un entier. Le nom de l'appareil, texte hostile, n'est qu'affiché (nettoyé, en texte brut).
// - « Cette fois » : jusqu'au débranchement. « Pour toujours » reste une commande de terminal (voir INSTALLER.md).
//
// Actif seulement si le portable a USBGuard (le lanceur de la surcouche pose IGOR_USBGUARD=1).
Singleton {
    id: usb
    readonly property bool actif: !Theme.demo && Quickshell.env("IGOR_USBGUARD") === "1"
    property var connus: ({})              // numéro → la notification affichée (ou true une fois refermée)

    // Le guet : `usbguard watch` écrit une ligne à chaque évènement. On n'en lit rien : chaque ligne ne fait que
    // demander, un instant plus tard, la liste des appareils bloqués.
    Process {
        id: guet
        command: ["usbguard", "watch", "--wait"]        // « --wait » : attend le démon, et le retrouve s'il redémarre
        running: usb.actif
        stdout: SplitParser { onRead: ligne => { if (ligne.indexOf("PresenceChanged") >= 0 || ligne.indexOf("PolicyChanged") >= 0) apres.restart(); } }
        onExited: if (usb.actif) relance.restart()          // le démon redémarre (mise à jour) : on reprend le guet
    }
    Timer { id: relance; interval: 15000; onTriggered: if (usb.actif) guet.running = true }
    Timer { id: apres; interval: 600; onTriggered: liste.running = true }
    Process {
        id: liste
        command: ["usbguard", "list-devices", "--blocked"]
        stdout: StdioCollector { onStreamFinished: usb.voir(Regles.bloques(text)) }
    }

    function voir(bloques) {
        var encore = {};
        for (var i = 0; i < bloques.length; i++) {
            var a = bloques[i];
            encore[a.numero] = true;
            if (connus[a.numero] === undefined) { connus[a.numero] = annoncer(a); }
        }
        // Débranché, ou autorisé autrement : sa notification s'en va.
        for (var n in connus) if (!encore[n]) { if (connus[n] !== true) Notifs.retirer(connus[n]); delete connus[n]; }
    }
    function annoncer(appareil) {
        var n = {
            appName: "USB", picto: "cadenas", summary: "Appareil USB bloqué : " + appareil.nom, body: Regles.corps(appareil),
            urgency: 2, expireTimeout: 0, actionOr: false, locale: true, actions: []
        };
        n.dismiss = function () { usb.connus[appareil.numero] = true; };
        n.actions = [
            { text: "Autoriser cette fois", invoke: function () { usb.autoriser(appareil.numero, n); } },
            { text: "Ignorer", invoke: function () { Notifs.fermer(n); } }
        ];
        Notifs.surgir(n);
        return n;
    }

    // L'appui sur « Autoriser cette fois ». D'abord : l'écran est-il verrouillé ? (`pgrep` rend 1 si aucun écran de
    // verrouillage ne tourne ; toute autre réponse, y compris une erreur, vaut refus.)
    property int _numero: -1
    property var _notif: null
    function autoriser(numero, notif) {
        if (!actif || verrou.running || permis.running || Regles.commandeAutoriser(numero) === null) return;
        _numero = numero; _notif = notif;
        verrou.running = true;
    }
    Process {
        id: verrou
        command: ["pgrep", "-x", "\\.?hyprlock(-wrap.*)?"]
        onExited: (code, statut) => {
            var commande = Regles.commandeAutoriser(usb._numero);
            if (code !== 1 || commande === null) { usb._numero = -1; usb._notif = null; return; }
            permis.command = commande;
            permis.running = true;
        }
    }
    Process {
        id: permis
        onExited: (code, statut) => {
            var notif = usb._notif;
            usb._numero = -1; usb._notif = null;
            if (notif) Notifs.retirer(notif);
            apres.restart();          // s'il est encore bloqué (refus du démon), il le restera à l'écran d'après
        }
    }
    Component.onCompleted: if (actif) apres.start()
}
