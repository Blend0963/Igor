import QtQuick
import qs
import qs.composants
import "Raccourcis.js" as Raccourcis

// La page « Touches et raccourcis » : un aide-mémoire, rien de plus.
Panneau {
    id: aide
    rayon: 30
    bord: 0
    height: colonne.height + 52

    Column {
        id: colonne
        x: 30; y: 26
        width: parent.width - 60

        Texte { text: "Touches et raccourcis"; font.pixelSize: 26; font.weight: Font.Light }
        Item { width: 1; height: 2 }
        Texte { text: "Super + ? pour rouvrir cette page"; color: Theme.doux; font.pixelSize: 14 }
        Item { width: 1; height: 14 }

        Row {
            width: parent.width
            spacing: 34
            Repeater {
                model: Raccourcis.colonnes
                Column {
                    id: groupe
                    required property var modelData
                    width: (colonne.width - 68) / 3
                    Item { width: 1; height: 32; Etiquette { y: 12; text: groupe.modelData.titre; font.pixelSize: 11 } }
                    Repeater {
                        model: groupe.modelData.lignes
                        Item {
                            id: ligne
                            required property var modelData
                            width: groupe.width; height: 32
                            Texte { anchors.verticalCenter: parent.verticalCenter; text: ligne.modelData[0]; color: Theme.doux; font.pixelSize: 14 }
                            Row {
                                anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
                                spacing: 4
                                Repeater {
                                    model: ligne.modelData[1]
                                    Item {
                                        required property string modelData
                                        width: mot.implicitWidth + 16; height: 22
                                        Matiere { anchors.fill: parent; genre: "bosse"; rayon: 7 }
                                        Texte { id: mot; anchors.centerIn: parent; text: parent.modelData; font.family: Theme.chiffres; font.pixelSize: 12; font.weight: Font.Medium }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        Item { width: 1; height: 40; Etiquette { y: 22; text: "La rangée du haut du clavier"; font.pixelSize: 11 } }
        Row {
            id: rangee
            width: parent.width
            spacing: 6
            Repeater {
                model: Raccourcis.rangee
                Item {
                    id: touche
                    required property var modelData
                    required property int index
                    width: (rangee.width - 6 * (Raccourcis.rangee.length - 1)) / Raccourcis.rangee.length
                    height: 58
                    Matiere {
                        anchors.fill: parent; genre: "bosse"; rayon: 10
                        contour: touche.modelData[0] === "F12" ? Qt.rgba(229 / 255, 50 / 255, 59 / 255, 0.6) : "transparent"
                    }
                    Column {
                        anchors.centerIn: parent
                        width: parent.width - 4
                        spacing: 3
                        Texte { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: touche.modelData[0]; font.family: Theme.chiffres; font.pixelSize: 11; font.weight: Font.Medium }
                        Texte { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: touche.modelData[1]; color: Theme.doux; font.family: Theme.chiffres; font.pixelSize: 10; font.weight: Font.Medium; wrapMode: Text.WordWrap; elide: Text.ElideNone; maximumLineCount: 2; lineHeight: 0.95 }
                    }
                }
            }
        }
        Item { width: 1; height: 18 }
        Texte {
            width: parent.width
            wrapMode: Text.WordWrap; elide: Text.ElideNone
            color: Theme.doux; font.pixelSize: 13
            text: "Les touches de son pilotent la machine. Verrouiller, c'est l'écran de verrouillage du système ; un mot de passe n'est jamais demandé par Igor, toujours par le système."
        }
    }
}
