import QtQuick
import qs
import qs.composants

// Ce qui dépasse défile, avec un fondu du côté où il y a une suite ; autour, la place des ombres.
Flickable {
    id: vue
    property real bord: 18
    property alias espace: colonne.spacing
    default property alias contenu: colonne.data
    contentHeight: colonne.height + 24
    boundsBehavior: Flickable.StopAtBounds
    interactive: contentHeight > height
    Elan { vue: vue }
    Bords { vue: vue }
    Column { id: colonne; x: vue.bord; y: 8; width: vue.width - 2 * vue.bord; spacing: 12 }
}
