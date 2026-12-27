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
    // Le pictogramme suit le volume : barré (coupé), sans arc (zéro), un arc (la moitié ou moins), deux arcs.
    readonly property string icone: muet ? "sonCoupe" : volume < 0.005 ? "son0" : volume <= 0.5 ? "son1" : "son"
    property real demoVolume: Quickshell.env("IGOR_DEMO_SON") === "fort" ? 0.8 : Quickshell.env("IGOR_DEMO_SON") === "zero" ? 0 : 0.4
    property bool demoMuet: false

    function regler(v) { v = Math.max(0, Math.min(1, v)); if (Theme.demo) demoVolume = v; else if (reel.item) reel.item.regler(v); }
    function pas(delta) { regler(volume + delta); }
    function basculerMuet() { if (Theme.demo) demoMuet = !demoMuet; else if (reel.item) reel.item.basculerMuet(); }
    // Ce qu'on peut choisir : { id, nom, courant }.
    readonly property var sorties: Theme.demo ? demoSorties.map(s => ({ id: s.id, nom: s.nom, courant: s.id === demoSortie })) : (reel.item ? reel.item.sorties : [])
    readonly property var entrees: Theme.demo ? demoEntrees.map(s => ({ id: s.id, nom: s.nom, courant: s.id === demoEntree })) : (reel.item ? reel.item.entrees : [])
    function choisirSortie(id) { if (Theme.demo) demoSortie = id; else if (reel.item) reel.item.choisir(id, true); }
    function choisirEntree(id) { if (Theme.demo) demoEntree = id; else if (reel.item) reel.item.choisir(id, false); }
    readonly property var demoSorties: [{ id: 1, nom: "Haut-parleurs du portable" }, { id: 2, nom: "Casque" }, { id: 3, nom: "Écran HDMI" }]
    readonly property var demoEntrees: [{ id: 4, nom: "Micro du portable" }, { id: 5, nom: "Micro du casque" }]
    property int demoSortie: 2
    property int demoEntree: 4

    // L'indicateur apparaît quand le volume change, sauf au lancement.
    property bool _eveille: false
    Timer { interval: 2500; running: true; onTriggered: audio._eveille = true }
    onVolumeChanged: if (_eveille) Bureau.montrer("volume")
    onMuetChanged: if (_eveille) Bureau.montrer("volume")

    Loader { id: reel; active: !Theme.demo; source: "reel/AudioReel.qml" }
}
