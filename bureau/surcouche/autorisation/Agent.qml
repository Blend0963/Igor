import QtQuick
import Quickshell
import Quickshell.Services.Polkit
import "../services/autorisation.js" as Regles

// Le lien avec polkit, par le module de Quickshell : il reçoit la demande, et c'est le système (PAM) qui vérifie.
Item {
    id: agent
    readonly property var flux: polkit.flow
    readonly property bool actif: polkit.isActive
    readonly property string moi: Quickshell.env("USER") || ""
    PolkitAgent {
        id: polkit
        onAuthenticationRequestStarted: {
            var f = polkit.flow, noms = [];
            for (var i = 0; i < f.identities.length; i++) noms.push(f.identities[i].string);
            var c = Regles.compte(noms, agent.moi);
            if (c > 0) f.selectedIdentity = f.identities[c];
        }
    }
    // Polkit n'a pas voulu de cet agent : on s'arrête en échec, et systemd démarre l'agent de secours.
    Timer { running: !polkit.isRegistered; interval: 10000; onTriggered: Qt.exit(1) }
}
