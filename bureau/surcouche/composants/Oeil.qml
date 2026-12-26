import QtQuick
import qs

// L'œil d'Igor : un anneau et sa pupille. `pense` l'anime discrètement (écoute, réflexion).
Item {
    id: oeil
    property real taille: 22
    property color couleur: Theme.rouge
    property bool pense: false
    width: taille
    height: taille

    Rectangle {
        anchors.fill: parent
        radius: width / 2
        color: "transparent"
        border.color: oeil.couleur
        border.width: Math.round(oeil.taille * 0.18 * 2) / 2
        antialiasing: true
    }
    Rectangle {
        id: pupille
        anchors.centerIn: parent
        width: oeil.taille - 2 * Math.round(oeil.taille * 0.18 * 2) / 2 - 2 * Math.round(oeil.taille * 0.16)
        height: width
        radius: width / 2
        color: oeil.couleur
        antialiasing: true

        SequentialAnimation on scale {
            running: oeil.pense && Theme.animations
            loops: Animation.Infinite
            alwaysRunToEnd: true
            NumberAnimation { to: 0.55; duration: Theme.duree * 3.5; easing.type: Easing.InOutSine }
            NumberAnimation { to: 1; duration: Theme.duree * 3.5; easing.type: Easing.InOutSine }
        }
    }
    // sans animation, la réflexion se voit quand même : la pupille se resserre
    states: State {
        when: oeil.pense && !Theme.animations
        PropertyChanges { target: pupille; scale: 0.6 }
    }
}
