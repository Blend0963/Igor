import QtQuick
import qs
import "Icones.js" as Icones

// Un pictogramme au trait, à la couleur demandée. Le dessin vient du jeu constant d'Icones.js.
// Quand il change (autre dessin ou autre couleur), l'ancien s'efface sous le nouveau : deux images se relaient.
Item {
    id: icone
    property string nom: ""
    property color couleur: "#a29c92"
    property real taille: 20
    property real trait: 1.6
    width: taille
    height: taille
    visible: nom !== ""

    readonly property string dessin: nom === "" ? "" : Icones.svg(nom, Math.round(couleur.r * 255), Math.round(couleur.g * 255), Math.round(couleur.b * 255), couleur.a.toFixed(2), trait)
    property bool _pret: false          // le premier dessin se pose sans fondu
    property bool _seconde: false
    property string _a: ""
    property string _b: ""
    onDessinChanged: {
        if (!_pret) return;
        if (_seconde) _a = dessin; else _b = dessin;
        _seconde = !_seconde;
    }
    Component.onCompleted: { _a = dessin; _pret = true; }

    component Couche: Image {
        property bool montree: false
        width: icone.taille; height: icone.taille
        sourceSize: Qt.size(Math.ceil(icone.taille * 2), Math.ceil(icone.taille * 2))
        smooth: true
        opacity: montree ? 1 : 0
        // Celle qui arrive va vite, celle qui part traîne : le trait ne pâlit pas à mi-chemin quand seule la couleur change.
        Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Easing.OutCubic } }
    }
    Couche { source: icone._a; montree: !icone._seconde }
    Couche { source: icone._b; montree: icone._seconde }
}
