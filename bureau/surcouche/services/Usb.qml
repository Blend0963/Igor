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
// - Le compte ne peut que lister et écouter. Autoriser passe par polkit : `pkexec usbguard allow-device <numéro>`
//   demande le mot de passe d'administrateur ou le doigt. Aucun programme de la session n'autorise donc en silence.
// - La commande est fixe, le numéro étant celui que le démon a donné, revalidé comme un entier ; et juste avant,
//   on vérifie que ce numéro désigne encore l'appareil annoncé (son empreinte), pas un autre qui l'aurait repris.
//   Le nom de l'appareil, texte hostile, n'est qu'affiché (nettoyé, en texte brut).
// - « Cette fois » : jusqu'au débranchement. « Pour toujours » reste une commande de terminal (voir INSTALLER.md).
//
// Actif seulement si le portable a USBGuard (le lanceur de la surcouche pose IGOR_USBGUARD=1).
Singleton {
    id: usb
    // Le lanceur de la surcouche (module NixOS) pose IGOR_USBGUARD au chemin ABSOLU d'usbguard quand le portable en a un.
    // Vide/absent : pas d'USBGuard. On s'en sert aussi comme chemin de la commande (pkexec a un PATH « sûr » sans le profil Nix).
    readonly property string bin: {
        var p = Quickshell.env("IGOR_USBGUARD");
        return (typeof p === "string" && p.indexOf("/") >= 0) ? p : "usbguard";
    }
    readonly property bool actif: {
        var p = Quickshell.env("IGOR_USBGUARD");
        return !Theme.demo && typeof p === "string" && p !== "";
    }
    property var connus: ({})              // numéro → la notification affichée (ou true une fois refermée)

    // Le guet : `usbguard watch` écrit une ligne à chaque évènement. On n'en lit rien : chaque ligne ne fait que
    // demander, un instant plus tard, la liste des appareils bloqués.
    Process {
        id: guet
        command: [usb.bin, "watch", "--wait"]        // « --wait » : attend le démon, et le retrouve s'il redémarre
        running: usb.actif
        stdout: SplitParser { onRead: ligne => { if (ligne.indexOf("PresenceChanged") >= 0 || ligne.indexOf("PolicyChanged") >= 0) apres.restart(); } }
        // Le démon redémarre (mise à jour) : ses numéros repartent. Les notifications affichées ne valent plus rien :
        // on les retire, on oublie tout, puis on reprend le guet (ce qui est encore bloqué sera annoncé de nouveau).
        onExited: { usb.oublier(); if (usb.actif) relance.restart(); }
    }
    Timer { id: relance; interval: 15000; onTriggered: if (usb.actif) guet.running = true }
    Timer { id: apres; interval: 600; onTriggered: liste.running = true }
    Process {
        id: liste
        command: [usb.bin, "list-devices", "--blocked"]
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
    function oublier() {
        for (var n in connus) if (connus[n] !== true) Notifs.retirer(connus[n]);
        connus = ({});
        _numero = -1; _empreinte = ""; _notif = null;
    }
    function annoncer(appareil) {
        var n = {
            appName: "USB", picto: "cadenas", summary: "Appareil USB bloqué : " + appareil.nom, body: Regles.corps(appareil),
            urgency: 2, expireTimeout: 0, actionOr: false, locale: true, actions: []
        };
        n.dismiss = function () { usb.connus[appareil.numero] = true; };
        n.actions = [
            { text: "Autoriser cette fois", invoke: function () { usb.autoriser(appareil.numero, appareil.empreinte, n); } },
            { text: "Ignorer", invoke: function () { Notifs.fermer(n); } }
        ];
        Notifs.surgir(n);
        return n;
    }

    // L'appui sur « Autoriser cette fois ». D'abord : l'écran est-il verrouillé ? (`pgrep` rend 1 si aucun écran de
    // verrouillage ne tourne ; toute autre réponse, y compris une erreur, vaut refus.)
    property int _numero: -1
    property string _empreinte: ""
    property var _notif: null
    function autoriser(numero, empreinte, notif) {
        if (!actif || verrou.running || revue.running || permis.running || controle.running || preuve.running || Regles.commandeAutoriser(numero, usb.bin) === null) return;
        _numero = numero; _empreinte = typeof empreinte === "string" ? empreinte : ""; _notif = notif;
        verrou.running = true;
    }
    Process {
        id: verrou
        command: ["pgrep", "-x", "\\.?hyprlock(-wrap.*)?"]
        onExited: (code, statut) => {
            if (code !== 1 || Regles.commandeAutoriser(usb._numero, usb.bin) === null) { usb.redire(usb._notif, code === 0 ? "verrou" : "erreur"); usb._numero = -1; usb._empreinte = ""; usb._notif = null; return; }
            revue.running = true;
        }
    }
    // Puis : ce numéro est-il encore l'appareil annoncé ? Sinon rien n'est demandé, et la notification s'en va.
    Process {
        id: revue
        command: [usb.bin, "list-devices", "--blocked"]
        stdout: StdioCollector {
            onStreamFinished: {
                var commande = Regles.commandeAutoriser(usb._numero, usb.bin);
                if (commande === null || !Regles.encoreLeMeme(text, usb._numero, usb._empreinte)) {
                    var notif = usb._notif;
                    usb._numero = -1; usb._empreinte = ""; usb._notif = null;
                    if (notif) Notifs.retirer(notif);
                    apres.restart();
                    return;
                }
                permis.command = commande;      // polkit demande le mot de passe d'administrateur ou le doigt
                permis.running = true;
            }
        }
    }
    Process {
        id: permis
        onExited: (code, statut) => {
            if (code !== 0) { usb.redire(usb._notif, code === 126 ? "refus" : code === 127 ? "demande" : "erreur"); usb._numero = -1; usb._empreinte = ""; usb._notif = null; apres.restart(); return; }
            // Le démon a dit oui : on va voir s'il l'a fait. (Un appareil peut aussi se rebrancher de lui-même : il est
            // alors un autre pour le démon, bloqué de nouveau, et sera annoncé comme tel.)
            controle.restart();
        }
    }
    Timer { id: controle; interval: 800; onTriggered: preuve.running = true }
    Process {
        id: preuve
        command: [usb.bin, "list-devices", "--blocked"]
        stdout: StdioCollector {
            onStreamFinished: {
                if (Regles.encoreLeMeme(text, usb._numero, usb._empreinte)) usb.redire(usb._notif, "sansEffet");
                usb._numero = -1; usb._empreinte = ""; usb._notif = null;
                usb.voir(Regles.bloques(text));
            }
        }
    }
    // L'appui a retiré la notification. Si l'appareil n'est pas autorisé pour autant, elle revient, et dit pourquoi.
    function redire(notif, cause) {
        if (!notif) return;
        notif.body = Regles.echec(cause);
        Notifs.surgir(notif);
    }
    Component.onCompleted: if (actif) apres.start()
}
