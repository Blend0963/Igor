import QtQuick
import qs
import qs.verre

// Un panneau de verre. Il s'ouvre par un court glissement avec fondu ; si `depart` donne une forme (la capsule de l'heure),
// c'est elle qui s'étire jusqu'au panneau, comme une goutte.
Item {
    id: panneau
    property bool ouvert: false
    property Item copie: null          // l'image de l'écran que le verre dévie (CopieEcran), donnée par le calque
    property real rayon: Theme.rayonPanneau
    property real bord: 22
    property real glisse: -12          // d'où il vient, en points (négatif : du haut)
    property rect depart: Qt.rect(0, 0, 0, 0)
    readonly property bool etire: depart.width > 0
    default property alias contenu: interieur.data
    readonly property alias interieur: interieur

    property real ouverture: ouvert ? 1 : 0
    Behavior on ouverture { NumberAnimation { duration: panneau.etire ? Math.round(Theme.long_ * 1.3) : Theme.moyen; easing.type: Easing.OutCubic } }
    visible: ouverture > 0.001
    opacity: etire ? Math.min(1, ouverture * 3) : ouverture
    property real decalage: etire ? 0 : (1 - ouverture) * glisse
    transform: Translate { y: panneau.decalage }
    function entre(a, b) { return a + (b - a) * ouverture; }

    Verre {
        x: panneau.etire ? panneau.entre(panneau.depart.x, 0) : 0
        y: panneau.etire ? panneau.entre(panneau.depart.y, 0) : 0
        width: panneau.etire ? panneau.entre(panneau.depart.width, panneau.width) : panneau.width
        height: panneau.etire ? panneau.entre(panneau.depart.height, panneau.height) : panneau.height
        rayon: Math.min(panneau.rayon, height / 2)
        copie: panneau.copie
        origine: Qt.point(panneau.x + x, panneau.y + panneau.decalage + y)
    }
    MouseArea { anchors.fill: parent; acceptedButtons: Qt.AllButtons; onWheel: wheel => wheel.accepted = true }   // un clic dans le panneau ne le ferme pas
    Item {
        id: interieur
        anchors.fill: parent; anchors.margins: panneau.bord
        opacity: panneau.etire ? Math.max(0, (panneau.ouverture - 0.55) / 0.45) : 1
    }
}
