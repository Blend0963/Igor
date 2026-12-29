import QtQuick
import Quickshell
import qs
import qs.composants
import qs.services
import "../services/menu.js" as Regles

// Ce que le lanceur montre sous son champ (croquis 226, planche 5) : des sections de cartes, d'icônes ou de lignes.
Item {
    id: categorie
    property var sections: []              // { titre, genre: "cartes" | "grille" | "liste", lignes: [{ cle, genre, objet, nom, etat, picto, image, inter, chevron }] }
    property string choisie: ""
    property bool auClavier: false         // le choix vient des flèches : on fait défiler jusqu'à lui
    property real hauteurMax: 700
    signal survol(string cle)
    signal active(string cle)
    function remonter() { defile.contentY = 0; }
    height: Math.min(pile.height, hauteurMax)

    Flickable {
        id: defile
        Elan { vue: defile }
        Bords { vue: defile }
        anchors.fill: parent; anchors.leftMargin: -12; anchors.rightMargin: -12        // la place des ombres
        contentHeight: pile.height
        boundsBehavior: Flickable.StopAtBounds
        function montrer(item) {
            var y = item.mapToItem(pile, 0, 0).y;
            if (y < contentY + 30) contentY = Math.max(0, y - 30);              // (le titre de la section avec)
            else if (y + item.height > contentY + height) contentY = y + item.height - height;
        }
        Column {
            id: pile
            x: 12
            width: defile.width - 24
            Repeater {
                model: categorie.sections
                Column {
                    id: section
                    required property var modelData
                    readonly property string genre: modelData.genre
                    width: pile.width
                    Item {
                        visible: section.modelData.titre !== ""
                        width: parent.width; height: 36
                        Etiquette { x: 14; anchors.bottom: parent.bottom; anchors.bottomMargin: 6; text: section.modelData.titre }
                    }
                    Flow {
                        width: parent.width + (section.genre === "cartes" ? 10 : 0)
                        spacing: 0
                        Repeater {
                            model: section.modelData.lignes
                            Loader {
                                id: place
                                required property var modelData
                                readonly property var m: modelData
                                readonly property bool choisi: categorie.choisie === modelData.cle
                                width: section.genre === "cartes" ? (pile.width + 10) / Regles.COLONNES.cartes : section.genre === "grille" ? Math.floor(pile.width / Regles.COLONNES.grille) : pile.width
                                height: section.genre === "cartes" ? 136 : section.genre === "grille" ? 128 : 52
                                sourceComponent: section.genre === "cartes" ? carte : section.genre === "grille" ? icone : ligne
                                onChoisiChanged: if (choisi && categorie.auClavier) defile.montrer(place)
                            }
                        }
                    }
                }
            }
        }
    }
    // Une catégorie, sur l'accueil.
    Component {
        id: carte
        Item {
            readonly property var m: parent.m
            Matiere {
                anchors.fill: parent; anchors.rightMargin: 10; anchors.bottomMargin: 10
                rayon: 20; genre: parent.parent.choisi && categorie.auClavier ? "creux" : ""; survol: zoneCarte.containsMouse; presse: zoneCarte.pressed
                Icone { x: 18; y: 18; taille: 22; nom: m.picto; couleur: Theme.texte }
                Column {
                    x: 18; width: parent.width - 32; anchors.bottom: parent.bottom; anchors.bottomMargin: 15
                    Texte { width: parent.width; text: m.nom; font.pixelSize: 16; font.weight: Font.Medium }
                    Texte { width: parent.width; visible: text !== ""; text: m.etat || ""; color: Theme.doux; font.pixelSize: 13 }
                }
                MouseArea { id: zoneCarte; anchors.fill: parent; hoverEnabled: true; onPositionChanged: categorie.survol(m.cle); onClicked: categorie.active(m.cle) }
            }
        }
    }
    // Une application : une grande icône, son nom dessous.
    Component {
        id: icone
        Item {
            readonly property var m: parent.m
            Matiere { anchors.fill: parent; anchors.margins: 3; rayon: 22; genre: parent.parent.choisi ? "creux" : "rien" }
            Matiere { x: (parent.width - 60) / 2; y: 14; width: 60; height: 60; rayon: 18; presse: zoneIcone.pressed; survol: zoneIcone.containsMouse
                Icone { anchors.centerIn: parent; taille: 26; nom: m.image ? "" : m.picto || "grille"; couleur: Theme.texte }
                Image { anchors.centerIn: parent; width: 40; height: 40; sourceSize: Qt.size(80, 80); visible: source != ""; source: m.image || ""; asynchronous: true }
            }
            Texte { x: 8; y: 84; width: parent.width - 16; text: m.nom; font.pixelSize: 14; horizontalAlignment: Text.AlignHCenter; wrapMode: Text.Wrap; maximumLineCount: 2 }
            MouseArea { id: zoneIcone; anchors.fill: parent; hoverEnabled: true; onPositionChanged: categorie.survol(m.cle); onClicked: categorie.active(m.cle) }
        }
    }
    Component {
        id: ligne
        LigneListe {
            readonly property var m: parent.m
            choisie: parent.choisi
            icone: m.picto || ""; image: m.image || ""; oeil: m.genre === "igor"
            nom: m.nom; etat: m.etat || ""; iconeDroite: m.chevron ? "chevron" : ""
            allumee: m.inter === true && m.objet.actif
            attend: m.genre === "maison" && Maison.occupee === m.objet.id
            onSurvol: categorie.survol(m.cle)
            onActive: categorie.active(m.cle)
            Interrupteur { visible: m.inter === true; anchors.verticalCenter: parent.verticalCenter; allume: m.inter === true && m.objet.actif; onBascule: categorie.active(m.cle) }
        }
    }
    // L'indice de défilement, comme dans le volet.
    Rectangle {
        visible: defile.contentHeight > defile.height + 1
        anchors.right: parent.right; anchors.rightMargin: -7
        width: 3; radius: 1.5; color: Theme.texte; opacity: 0.35
        height: Math.max(30, defile.height * defile.height / Math.max(1, defile.contentHeight))
        y: (defile.height - height) * defile.contentY / Math.max(1, defile.contentHeight - defile.height)
    }
}
