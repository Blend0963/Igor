pragma Singleton
import QtQuick
import Quickshell
import qs

// La luminosité de l'écran et du clavier (brightnessctl), la lumière de nuit (service utilisateur hyprsunset),
// le nombre d'écrans. Une valeur à -1 : la chose n'existe pas ici, sa glissière s'efface.
Singleton {
    id: ecran
    readonly property real luminosite: Theme.demo ? demoLuminosite : (reel.item ? reel.item.luminosite : -1)
    readonly property real clavier: Theme.demo ? demoClavier : (reel.item ? reel.item.clavier : -1)
    // nuit : 1 allumée, 0 éteinte, -1 indisponible
    readonly property int nuit: Theme.demo ? (demoNuit ? 1 : 0) : (reel.item ? reel.item.nuit : -1)
    readonly property int externes: Theme.demo ? 0 : Math.max(0, Quickshell.screens.length - 1)
    property real demoLuminosite: 0.55
    property real demoClavier: 0.3
    property bool demoNuit: false

    function reglerLuminosite(v) { v = Math.max(0.01, Math.min(1, v)); if (Theme.demo) demoLuminosite = v; else if (reel.item) reel.item.reglerLuminosite(v); }
    function pasLuminosite(delta) { if (luminosite >= 0) { reglerLuminosite(luminosite + delta); Bureau.montrer("luminosite"); } }
    function reglerClavier(v) { v = Math.max(0, Math.min(1, v)); if (Theme.demo) demoClavier = v; else if (reel.item) reel.item.reglerClavier(v); }
    function basculerNuit() { if (Theme.demo) demoNuit = !demoNuit; else if (reel.item) reel.item.basculerNuit(); }
    function rafraichir() { if (reel.item) reel.item.rafraichir(); }

    Loader { id: reel; active: !Theme.demo; source: "reel/EcranReel.qml" }
}
