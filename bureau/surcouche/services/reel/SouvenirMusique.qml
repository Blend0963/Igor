import QtQuick
import Quickshell.Io

// Le choix « Bureau animé », gardé d'une session à l'autre dans un petit fichier de ce portable.
Item {
    property alias chemin: fichier.path
    signal lu(bool anime)
    function garder(texte) { fichier.setText(texte); }
    FileView {
        id: fichier
        printErrors: false
        atomicWrites: true
        onLoaded: { var v = null; try { v = JSON.parse(text()); } catch (x) { v = null; } parent.lu(v !== null && typeof v === "object" && v.anime === true); }
    }
}
