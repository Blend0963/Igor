import QtQuick
import qs

// L'œil d'Igor : un anneau et sa pupille. `pense` l'anime discrètement (réflexion) ; `ecoute` l'ouvre en grand,
// avec un halo qui respire (le micro est ouvert) ; `parle` fait vivre la pupille et part en cercles fins (Igor dit sa réponse).
Item {
    id: oeil
    property real taille: 22
    property color couleur: Theme.rouge
    property bool pense: false
    property bool ecoute: false
    property bool parle: false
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

    // Igor parle : un cercle fin part de l'œil et s'efface, puis un autre, à demi-temps.
    Repeater {
        model: 2
        Rectangle {
            id: cercle
            required property int index
            property real pas: 0
            anchors.centerIn: parent
            anchors.alignWhenCentered: false
            width: oeil.taille * (1 + 0.62 * pas); height: width; radius: width / 2
            color: "transparent"
            border.color: oeil.couleur; border.width: 1.5
            opacity: oeil.voix * (Theme.animations ? 0.55 * (1 - pas) : 0.4 * index)
            visible: opacity > 0.005
            antialiasing: true
            Binding on pas { when: !Theme.animations; value: 0.5 }
            SequentialAnimation {
                running: oeil.voix > 0 && Theme.animations
                PauseAnimation { duration: cercle.index * 800 }
                NumberAnimation { target: cercle; property: "pas"; from: 0; to: 1; duration: 1600; loops: Animation.Infinite; easing.type: Easing.OutSine }
            }
        }
    }
    property real voix: parle && !ecoute ? 1 : 0
    Behavior on voix { NumberAnimation { duration: Theme.lent; easing.type: Easing.InOutSine } }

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
            running: (oeil.pense || oeil.parle) && !oeil.ecoute && Theme.animations
            loops: Animation.Infinite
            alwaysRunToEnd: true
            NumberAnimation { to: oeil.parle ? 0.78 : 0.55; duration: oeil.parle ? 400 : Theme.duree * 3.5; easing.type: Easing.InOutSine }
            NumberAnimation { to: 1; duration: oeil.parle ? 400 : Theme.duree * 3.5; easing.type: Easing.InOutSine }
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
