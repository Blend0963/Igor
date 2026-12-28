import QtQuick
import Quickshell
import qs
import qs.autorisation

// L'agent d'autorisation du bureau (l'encart « empreinte ou mot de passe »). Un programme À PART de la surcouche : il n'a
// ni prise, ni geste, ni réseau, et ne lit rien d'Igor. S'il tombe, l'agent de Hyprland le remplace (nixos/bureau.nix).
ShellRoot {
    Loader {
        id: source
        source: Theme.demo ? "autorisation/Fausse.qml" : "autorisation/Agent.qml"
        onStatusChanged: if (status === Loader.Error) Qt.exit(1)
    }
    Encart {
        id: encart
        flux: source.item ? source.item.flux : null
        ouvert: source.item !== null && source.item.actif && flux !== null
        moi: source.item ? source.item.moi : ""
        connus: ({ tunnel: Theme.demo || Quickshell.env("IGOR_TUNNEL") === "1", usbguard: Theme.demo ? "/exemple/usbguard" : Quickshell.env("IGOR_USBGUARD") || "" })
    }
    Timer { running: Theme.demo && Quickshell.env("IGOR_AUTORISATION") === "passe-rate"; interval: 2500; onTriggered: encart.envoyer("essai") }
}
