import QtQuick
import qs

// Un bloc plein et mat, du même gris que le terminal qu'il entoure.
Item {
    default property alias contenu: dedans.data
    Rectangle { anchors.fill: parent; radius: Theme.rayonCarte; color: Theme.fond }
    Item { id: dedans; anchors.fill: parent }
}
