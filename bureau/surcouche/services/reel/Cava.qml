import QtQuick
import Quickshell.Io
import "../musique.js" as Regles

// cava, lancé seulement tant qu'un spectre se voit et que le son sort du PC. S'il manque ou s'arrête, l'animation sans mesure reprend.
Item {
    id: cava
    property bool voulu: false
    signal lu(var mesures)
    onVouluChanged: { reprise.stop(); marche.running = voulu; if (!voulu) lu(null); }
    Process {
        id: marche
        command: ["cava", "-p", Qt.resolvedUrl("../cava.conf").toString().replace("file://", "")]
        stdout: SplitParser { onRead: ligne => { var m = Regles.mesures(ligne); if (m) cava.lu(m); } }
        onExited: { cava.lu(null); if (cava.voulu) reprise.restart(); }
    }
    Timer { id: reprise; interval: 30000; onTriggered: if (cava.voulu) marche.running = true }
}
