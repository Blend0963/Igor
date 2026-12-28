import QtQuick
import Quickshell
import Quickshell.Services.Mpris

Item {
    readonly property var lecteurs: Mpris.players.values
    readonly property var lecteur: lecteurs.find(l => l.isPlaying) || (lecteurs.length > 0 ? lecteurs[0] : null)
    readonly property bool present: lecteur !== null
    readonly property string texte: !present ? "" : lecteur.isPlaying ? "En lecture" : "En pause"
    function basculer() { if (lecteur && lecteur.canTogglePlaying) lecteur.togglePlaying(); }
}
