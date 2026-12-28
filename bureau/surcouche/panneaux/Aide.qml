import QtQuick
import qs
import qs.composants
import "Raccourcis.js" as Raccourcis

// La page « Raccourcis » : un aide-mémoire, rien de plus.
Panneau {
    id: aide
    bord: 0
    property real hauteurMax: 100000       // donnée par le calque : sur un petit écran, les lignes se resserrent
    readonly property int pas: hauteurMax < 720 ? 37 : 42
    height: colonne.height + (pas < 42 ? 40 : 56)

    component Touches: Row {
        id: touches
        property var mots: []
        spacing: 5
        Repeater {
            model: touches.mots
            Item {
                required property string modelData
                width: Math.max(34, mot.implicitWidth + 20); height: 34
                Matiere { anchors.fill: parent; rayon: 11; petit: true }
                Texte { id: mot; anchors.centerIn: parent; text: parent.modelData; font.pixelSize: 14; font.weight: Font.Medium }
            }
        }
    }

    Column {
        id: colonne
        x: 34; y: aide.pas < 42 ? 20 : 28
        width: parent.width - 68

        Texte { text: "Raccourcis"; font.pixelSize: 25; font.weight: Font.Medium }
        Item { width: 1; height: 10 }
        Row {
            width: parent.width
            spacing: 34
            Repeater {
                model: Raccourcis.colonnes
                Column {
                    id: groupe
                    required property var modelData
                    width: (colonne.width - 68) / 3
                    Item { width: 1; height: 32; Etiquette { y: 8; text: groupe.modelData.titre } }
                    Repeater {
                        model: groupe.modelData.lignes
                        Item {
                            id: ligne
                            required property var modelData
                            width: groupe.width; height: aide.pas
                            Texte { anchors.verticalCenter: parent.verticalCenter; width: parent.width - lesTouches.width - 10; text: ligne.modelData[0]; font.pixelSize: 15 }
                            Touches { id: lesTouches; anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter; mots: ligne.modelData[1] }
                        }
                    }
                }
            }
        }
        Item { width: 1; height: aide.pas < 42 ? 36 : 44; Etiquette { y: aide.pas < 42 ? 12 : 20; text: "Touches de fonction" } }
        Row {
            id: rangee
            width: parent.width
            spacing: 8
            Repeater {
                model: Raccourcis.rangee
                Item {
                    id: touche
                    required property var modelData
                    width: (rangee.width - 8 * (Raccourcis.rangee.length - 1)) / Raccourcis.rangee.length
                    height: 60
                    Matiere { anchors.fill: parent; rayon: 14; petit: true }
                    Column {
                        anchors.centerIn: parent
                        width: parent.width - 4
                        spacing: 2
                        Texte { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: touche.modelData[0]; font.pixelSize: 13; font.weight: Font.Medium }
                        Texte { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: touche.modelData[1]; color: Theme.doux; font.pixelSize: 12; wrapMode: Text.WordWrap; elide: Text.ElideNone; maximumLineCount: 2; lineHeight: 0.95 }
                    }
                }
            }
        }
    }
}
