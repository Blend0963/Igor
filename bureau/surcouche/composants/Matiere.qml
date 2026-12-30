import QtQuick
import qs
import qs.relief

// La matière commune de tout ce qui se touche : du relief doux posé sur le verre (croquis 227). Ce qui se presse est en
// bosse et s'enfonce sous le doigt ; ce qui se remplit, ou ce qui est choisi dans une liste, est en creux.
//   genre : "" (bouton, tuile), "creux" (champ, glissière, ligne choisie), "zone" (un bloc, à plat), "plein" (allumé),
//   "ambre" (la maison, l'action proposée), "ambreDoux" (une tuile allumée), "danger" (confirmer), "violet" (la musique), "rien"
Item {
    id: matiere
    property string genre: ""
    property real rayon: 18
    property bool petit: false         // une petite pièce : des ombres plus courtes
    property bool survol: false
    property bool presse: false
    readonly property bool enBosse: genre !== "creux" && genre !== "zone" && genre !== "rien"
    readonly property var _tons: ({ "": Theme.bosse, creux: Theme.gorge, zone: Theme.zone, plein: Theme.pleinRelief, ambre: Theme.ambreRelief,
        ambreDoux: Theme.ambreDoux, danger: Theme.danger, violet: Theme.violetRelief, rien: Theme.rien })
    readonly property var tons: _tons[genre] || Theme.bosse

    Relief {
        anchors.fill: parent
        rayon: matiere.rayon
        grain: matiere.petit ? 0.6 : 1
        haute: matiere.tons[0]; basse: matiere.tons[1]
        bosse: matiere.enBosse && !matiere.presse ? 1 : 0
        gorge: matiere.genre === "creux" ? 1 : matiere.enBosse && matiere.presse ? 0.6 : 0
        Behavior on haute { ColorAnimation { duration: Theme.moyen } }
        Behavior on basse { ColorAnimation { duration: Theme.moyen } }
        Behavior on bosse { NumberAnimation { duration: Theme.court } }
        Behavior on gorge { NumberAnimation { duration: Theme.court } }
    }
    Rectangle {
        anchors.fill: parent
        radius: matiere.rayon
        antialiasing: true
        color: "white"
        opacity: matiere.survol && !matiere.presse ? 0.06 : 0
        Behavior on opacity { NumberAnimation { duration: Theme.court } }
    }
}
