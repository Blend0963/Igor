import QtQuick
import "Icones.js" as Icones

// Un pictogramme au trait, à la couleur demandée. Le dessin vient du jeu constant d'Icones.js.
Image {
    id: icone
    property string nom: ""
    property color couleur: "#a29c92"
    property real taille: 20
    property real trait: 1.6
    width: taille
    height: taille
    sourceSize: Qt.size(Math.ceil(taille * 2), Math.ceil(taille * 2))
    smooth: true
    visible: nom !== ""
    source: nom === "" ? "" : Icones.svg(nom, Math.round(couleur.r * 255), Math.round(couleur.g * 255), Math.round(couleur.b * 255), couleur.a.toFixed(2), trait)
}
