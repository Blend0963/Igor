import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.composants
import qs.services

// La barre : l'œil, les espaces de travail, le titre de la fenêtre ; l'heure au centre ; à droite le tunnel,
// la pièce, le son, le téléphone, la température, la batterie. Le témoin de micro vient juste après l'œil. Ce qui n'a pas de source s'efface.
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
                Oeil { taille: 20; pense: Fils.occupe; ecoute: Voix.ecoute; couleur: Igor.present && !Igor.relie ? Theme.doux : Theme.rouge }
                MouseArea { id: zoneOeil; anchors.fill: parent; anchors.margins: -8; hoverEnabled: true; onClicked: fenetre.basculer("volet") }
            }
            // Le témoin de micro : visible tant qu'Igor écoute (et le temps de dire ce qu'il en a fait). Un appui arrête.
            Pastille {
                anchors.verticalCenter: parent.verticalCenter
                visible: Voix.visible_
                icone: "micro"
                texte: Voix.ecoute ? "Igor écoute" : Voix.etat === "envoi" ? "Un instant…" : Voix.avis
                ton: Voix.ecoute ? "rouge" : ""
                onActive: Voix.fin()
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
            // Le coupe-circuit en pause (« igor-tunnel pause ») : une pastille rouge tant que cela dure. Un appui
            // propose « Reprendre », un second le demande (la fenêtre du système réclame alors le mot de passe).
            Pastille {
                id: horsTunnel
                property bool propose: false
                visible: Igor.horsTunnel
                onVisibleChanged: propose = false
                icone: "cadenas"
                texte: propose ? "Reprendre le tunnel ?" : "Hors tunnel"
                ton: "rouge"
                onActive: { if (propose) { propose = false; Igor.reprendreTunnel(); } else { propose = true; oubli.restart(); } }
                Timer { id: oubli; interval: 6000; onTriggered: horsTunnel.propose = false }
            }
            Pastille { visible: Reseau.tunnel >= 0 && !Igor.horsTunnel; icone: "cadenas"; texte: Reseau.tunnel === 1 ? "Maison" : "Hors tunnel"; ton: Reseau.tunnel === 1 ? "vert" : ""; onActive: fenetre.basculer("rapide") }
            Pastille {
                visible: Maison.lampe !== null
                icone: "lampe"
                texte: {
                    var l = Maison.lampe;
                    if (!l) return "";
                    var nom = (Maison.nom !== "" ? Maison.nom : l.nom).slice(0, 18);
                    return nom + (l.actif && l.valeur !== null ? " " + Math.round(l.valeur) + " %" : "");
                }
                ton: Maison.lampe && Maison.lampe.actif ? "ambre" : ""
                onActive: fenetre.basculer("volet")
                onAutre: Fenetre.ouvrir(0)      // clic du milieu ou droit : la fenêtre « Maison »
            }
            Pastille { visible: Lecteur.present; icone: "enceinte"; texte: Lecteur.texte; onActive: Lecteur.basculer() }
            Pastille {
                visible: Igor.telephone !== null
                icone: "telephone"
                texte: Igor.telephone && Igor.telephone.batterie !== null ? Igor.telephone.batterie + " %" : Igor.telephone && Igor.telephone.joignable ? "joignable" : "injoignable"
                ton: Igor.telephone && Igor.telephone.sonne ? "ambre" : ""
                onActive: fenetre.basculer("volet")
            }
            Pastille { visible: Maison.thermo !== null && Maison.thermo.valeur !== null; icone: "thermo"; texte: Maison.thermo && Maison.thermo.valeur !== null ? Math.round(Maison.thermo.valeur) + "°" : ""; onActive: fenetre.basculer("volet") }
            Pastille {
                icone: Energie.batterie ? "" : "marche"
                texte: Energie.batterie ? Energie.pourcent + " %" : "Réglages"
                ton: Energie.batterie && Energie.enCharge ? "vert" : Energie.batterie && Energie.pourcent <= 15 ? "ambre" : "clair"
                onActive: fenetre.basculer("rapide")
            }
        }
    }
}
