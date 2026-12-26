pragma Singleton
import QtQuick
import Quickshell
import qs

// Ce que le système dit de lui-même, en lecture seule : les versions du système (générations de NixOS) et la
// limite de charge de la batterie. Ailleurs que sous NixOS, la liste est vide et la carte s'efface.
Singleton {
    // [{ numero, quand }], la plus récente d'abord ; `courante` est celle qui est en service.
    readonly property var versions: Theme.demo ? Demo.versions : (reel.item ? reel.item.versions : [])
    readonly property int courante: Theme.demo ? 43 : (reel.item ? reel.item.courante : -1)
    // 0 : inconnue ou sans limite
    readonly property int limiteCharge: Theme.demo ? 80 : (reel.item ? reel.item.limiteCharge : 0)
    function rafraichir() { if (reel.item) reel.item.rafraichir(); }
    Loader { id: reel; active: !Theme.demo; source: "reel/SystemeReel.qml" }
}
