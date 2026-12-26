import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.composants
import qs.services

// La barre : l'œil, les espaces de travail, le titre de la fenêtre ; l'heure au centre ; à droite le tunnel,
// la pièce, le son, le téléphone, la température, la batterie. Ce qui n'a pas de source s'efface.
PanelWindow {
    id: fenetre
    property int rang: 0
    readonly property string nomEcran: screen ? screen.name : ""

    anchors { top: true; left: true; right: true }
    implicitHeight: Theme.barreHaut + Theme.barreHauteur + 24      // la place de l'ombre sous la barre
    exclusiveZone: Theme.barreHaut + Theme.barreHauteur
    color: "transparent"
    WlrLayershell.namespace: "igor-barre"
    WlrLayershell.layer: WlrLayer.Top
    mask: Region { item: barre }

    function basculer(nom) { Bureau.ecran = nomEcran; Bureau.basculer(nom); }

    Item {
        id: barre
        x: Theme.marge
        y: Theme.barreHaut
        width: parent.width - 2 * Theme.marge
        height: Theme.barreHauteur

        Matiere { anchors.fill: parent; genre: "barre"; relief: "aucun"; rayon: Theme.barreHauteur / 2; contour: Theme.ligne }

        // ----- à gauche -----
        Row {
            anchors.left: parent.left; anchors.leftMargin: 14
            anchors.verticalCenter: parent.verticalCenter
            spacing: 14
            Item {
                width: 20; height: 20
                anchors.verticalCenter: parent.verticalCenter
                opacity: Igor.present ? 1 : 0.45
                scale: zoneOeil.pressed ? 0.9 : zoneOeil.containsMouse ? 1.08 : 1
                Behavior on scale { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }
                Oeil { taille: 20; pense: Igor.occupe; couleur: Igor.present && !Igor.relie ? Theme.doux : Theme.rouge }
                MouseArea { id: zoneOeil; anchors.fill: parent; anchors.margins: -8; hoverEnabled: true; onClicked: fenetre.basculer("volet") }
            }
            Loader {
                anchors.verticalCenter: parent.verticalCenter
                source: Quickshell.env("HYPRLAND_INSTANCE_SIGNATURE") && !Theme.demo ? "EspacesHyprland.qml" : "EspacesInertes.qml"
                onLoaded: if (item.hasOwnProperty("ecran")) item.ecran = Qt.binding(() => fenetre.nomEcran)
            }
            Texte {
                anchors.verticalCenter: parent.verticalCenter
                width: Math.min(implicitWidth, 300)
                text: Theme.demo ? Demo.titreFenetre : (ToplevelManager.activeToplevel ? ToplevelManager.activeToplevel.title : "")
                color: Theme.doux
                font.pixelSize: 14
            }
        }

        // ----- au centre -----
        Texte {
            anchors.centerIn: parent
            text: Horloge.texte
            font.family: Theme.chiffres
            font.pixelSize: 14
            font.weight: Font.Medium
        }

        // ----- à droite -----
        Row {
            anchors.right: parent.right; anchors.rightMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            spacing: 6
            Pastille { visible: Reseau.tunnel >= 0; icone: "cadenas"; texte: Reseau.tunnel === 1 ? "Maison" : "Hors tunnel"; ton: Reseau.tunnel === 1 ? "vert" : ""; onActive: fenetre.basculer("rapide") }
            Pastille {
                visible: Igor.piece !== null
                icone: "lampe"
                texte: Igor.piece ? Igor.piece.nom + (Igor.piece.lampe.allumee ? " " + Igor.piece.lampe.niveau + " %" : "") : ""
                ton: Igor.piece && Igor.piece.lampe.allumee ? "ambre" : ""
                onActive: fenetre.basculer("volet")
            }
            Pastille { visible: Lecteur.present; icone: "enceinte"; texte: Lecteur.texte; onActive: Lecteur.basculer() }
            Pastille {
                visible: Igor.telephone !== null
                icone: "telephone"
                texte: Igor.telephone && Igor.telephone.batterie !== null ? Igor.telephone.batterie + " %" : Igor.telephone && Igor.telephone.joignable ? "joignable" : "injoignable"
                ton: Igor.telephone && Igor.telephone.sonne ? "ambre" : ""
                onActive: fenetre.basculer("volet")
            }
            Pastille { visible: Igor.piece !== null && Igor.piece.temperature !== undefined; icone: "thermo"; texte: Igor.piece ? Igor.piece.temperature + "°" : ""; onActive: fenetre.basculer("volet") }
            Pastille {
                icone: Energie.batterie ? "" : "marche"
                texte: Energie.batterie ? Energie.pourcent + " %" + (Energie.enCharge ? " ↑" : "") : "Réglages"
                ton: Energie.batterie && Energie.pourcent <= 15 && !Energie.enCharge ? "ambre" : "clair"
                onActive: fenetre.basculer("rapide")
            }
        }
    }
}
