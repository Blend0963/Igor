pragma Singleton
import QtQuick
import Quickshell
import qs

// Le son de la machine (PipeWire). `pret` faux : pas de sortie, la glissière s'efface.
Singleton {
    id: audio
    readonly property bool pret: Theme.demo || (reel.item !== null && reel.item.pret)
    readonly property real volume: Theme.demo ? demoVolume : (reel.item ? reel.item.volume : 0)
    readonly property bool muet: Theme.demo ? demoMuet : (reel.item ? reel.item.muet : false)
    readonly property string sortie: Theme.demo ? "casque" : (reel.item ? reel.item.sortie : "")
    readonly property string micro: Theme.demo ? "celui du portable" : (reel.item ? reel.item.micro : "")
    property real demoVolume: 0.4
    property bool demoMuet: false

    function regler(v) { v = Math.max(0, Math.min(1, v)); if (Theme.demo) demoVolume = v; else if (reel.item) reel.item.regler(v); }
    function pas(delta) { regler(volume + delta); }
    function basculerMuet() { if (Theme.demo) demoMuet = !demoMuet; else if (reel.item) reel.item.basculerMuet(); }
    function sortieSuivante() { if (reel.item) reel.item.sortieSuivante(); }

    // L'indicateur apparaît quand le volume change, sauf au lancement.
    property bool _eveille: false
    Timer { interval: 2500; running: true; onTriggered: audio._eveille = true }
    onVolumeChanged: if (_eveille) Bureau.montrer("volume")
    onMuetChanged: if (_eveille) Bureau.montrer("volume")

    Loader { id: reel; active: !Theme.demo; source: "reel/AudioReel.qml" }
}
