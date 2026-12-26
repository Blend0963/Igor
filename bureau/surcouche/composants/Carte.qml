import QtQuick
import qs

// Une carte en relief qui range son contenu en colonne.
Item {
    id: carte
    property real bordH: 16
    property real bordV: 14
    property real ecart: 0
    default property alias contenu: colonne.data
    implicitHeight: colonne.height + 2 * bordV
    height: implicitHeight
    Matiere { anchors.fill: parent; genre: "bosse"; relief: "fort"; rayon: Theme.rayonCarte }
    Column {
        id: colonne
        x: carte.bordH
        y: carte.bordV
        width: carte.width - 2 * carte.bordH
        spacing: carte.ecart
    }
}
