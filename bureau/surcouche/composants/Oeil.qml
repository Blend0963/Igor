import QtQuick
import qs

// L'œil d'Igor : un anneau et sa pupille. `pense` l'anime discrètement (réflexion) ; `ecoute` l'ouvre en grand,
// avec un halo qui respire (le micro est ouvert).
Item {
    id: oeil
    property real taille: 22
    property color couleur: Theme.rouge
    property bool pense: false
    property bool ecoute: false
    width: taille
    height: taille

    Rectangle {
        id: halo
        anchors.centerIn: parent
        anchors.alignWhenCentered: false
        width: oeil.taille + 10; height: width; radius: width / 2
        color: oeil.couleur
        visible: oeil.ecoute
        opacity: 0.28
        antialiasing: true
        SequentialAnimation on opacity {
            running: oeil.ecoute && Theme.animations
            loops: Animation.Infinite
            NumberAnimation { to: 0.1; duration: Theme.duree * 3; easing.type: Easing.InOutSine }
            NumberAnimation { to: 0.32; duration: Theme.duree * 3; easing.type: Easing.InOutSine }
        }
    }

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
        // sans cela, Qt cale la pupille sur un pixel entier : elle part d'un demi-pixel de côté dans l'anneau
        anchors.alignWhenCentered: false
        width: oeil.taille - 2 * Math.round(oeil.taille * 0.18 * 2) / 2 - 2 * Math.round(oeil.taille * 0.16)
        height: width
        radius: width / 2
        color: oeil.couleur
        antialiasing: true

        SequentialAnimation on scale {
            running: oeil.pense && !oeil.ecoute && Theme.animations
            loops: Animation.Infinite
            alwaysRunToEnd: true
            NumberAnimation { to: 0.55; duration: Theme.duree * 3.5; easing.type: Easing.InOutSine }
            NumberAnimation { to: 1; duration: Theme.duree * 3.5; easing.type: Easing.InOutSine }
        }
    }
    // sans animation, la réflexion se voit quand même : la pupille se resserre
    states: [
        State {
            when: oeil.ecoute
            PropertyChanges { target: pupille; scale: 1.12 }
        },
        State {
            when: oeil.pense && !Theme.animations
            PropertyChanges { target: pupille; scale: 0.6 }
        }
    ]
}
