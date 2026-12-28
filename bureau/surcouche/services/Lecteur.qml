pragma Singleton
import QtQuick
import Quickshell
import qs

// Ce qui joue sur la machine (MPRIS). Absent : la pastille s'efface.
Singleton {
    readonly property bool present: Theme.demo || (reel.item !== null && reel.item.present)
    readonly property bool joue: !Theme.demo && reel.item !== null && reel.item.present && reel.item.lecteur.isPlaying
    readonly property string texte: Theme.demo ? "En pause" : (reel.item ? reel.item.texte : "")
    function basculer() { if (reel.item) reel.item.basculer(); }
    Loader { id: reel; active: !Theme.demo; source: "reel/LecteurReel.qml" }
}
