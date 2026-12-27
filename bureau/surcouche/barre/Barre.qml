import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.composants
import qs.services

// La barre (croquis 223) : trois groupes posés à même le fond d'écran, sans planche ni capsule. À gauche l'œil, les espaces
// de travail et le titre ; au centre l'heure ; à droite le tunnel, le Wi-Fi, le son et la pile. Des mots seulement quand il y
// a quelque chose à dire. Les fenêtres commencent dessous : rien ne passe derrière.
PanelWindow {
    id: fenetre
    property int rang: 0
    readonly property string nomEcran: screen ? screen.name : ""

    anchors { top: true; left: true; right: true }
    implicitHeight: Theme.barreHaut + Theme.barreHauteur
    exclusiveZone: Theme.barreHaut + Theme.barreHauteur - 4
    color: "transparent"
    WlrLayershell.namespace: "igor-barre"
    WlrLayershell.layer: WlrLayer.Top

    function basculer(nom) { Bureau.ecran = nomEcran; Bureau.basculer(nom); }

    Item {
        id: barre
        x: Theme.marge
        y: Theme.barreHaut
        width: parent.width - 2 * Theme.marge
        height: Theme.barreHauteur

        // ----- à gauche -----
        Row {
            anchors.left: parent.left; anchors.leftMargin: 14
            anchors.verticalCenter: parent.verticalCenter
            spacing: 15
            Item {
                width: 18; height: 18
                anchors.verticalCenter: parent.verticalCenter
                opacity: Igor.present ? 1 : 0.45
                scale: zoneOeil.pressed ? 0.9 : zoneOeil.containsMouse ? 1.08 : 1
                Behavior on scale { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }
                Oeil { taille: 18; pense: Fils.occupe; ecoute: Voix.ecoute; couleur: Igor.present && !Igor.relie ? Theme.doux : Theme.rouge }
                MouseArea { id: zoneOeil; anchors.fill: parent; anchors.margins: -10; hoverEnabled: true; onClicked: fenetre.basculer("volet") }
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
                width: Math.min(implicitWidth, 360)
                text: Theme.demo ? Demo.titreFenetre : (ToplevelManager.activeToplevel ? ToplevelManager.activeToplevel.title : "")
                color: Theme.doux
                font.pixelSize: 14
            }
        }

        // ----- au centre -----
        // L'heure : un clic ouvre le mois et la journée ; le panneau naît de sa place même, elle s'efface donc le temps qu'il est là.
        Item {
            id: heure
            readonly property bool ouverte: Bureau.panneau === "heure" && Bureau.porte(fenetre.nomEcran, fenetre.rang)
            anchors.centerIn: parent
            width: rangHeure.width + 30; height: 38
            opacity: ouverte ? 0 : zoneHeure.pressed ? 0.6 : 1
            Matiere { anchors.fill: parent; anchors.topMargin: 4; anchors.bottomMargin: 4; genre: "rien"; rayon: 15; survol: zoneHeure.containsMouse && !heure.ouverte }
            Row {
                id: rangHeure
                anchors.centerIn: parent
                spacing: 13
                Texte { text: Horloge.heure; font.family: Theme.chiffres; font.pixelSize: 14; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter }
                Texte { text: Horloge.jour; color: Theme.doux; font.pixelSize: 14; anchors.verticalCenter: parent.verticalCenter }
            }
            MouseArea { id: zoneHeure; anchors.fill: parent; hoverEnabled: true; onClicked: fenetre.basculer("heure") }
        }

        // ----- à droite -----
        Row {
            anchors.right: parent.right; anchors.rightMargin: 7
            anchors.verticalCenter: parent.verticalCenter
            spacing: 1
            // Le téléphone ne se montre ici que lorsqu'il sonne.
            Pastille { visible: Igor.telephone !== null && Igor.telephone.sonne === true; icone: "mobile"; texte: "Il sonne"; ton: "ambre"; onActive: fenetre.basculer("volet") }
            // Le tunnel de la maison, toujours visible :
            //   cadenas fermé, vert              : le tunnel est monté et la maison a répondu récemment ;
            //   cadenas ouvert, ambre, « Tunnel… » : il essaie sans y arriver (rien ne sort du portable) ;
            //   cadenas ouvert, rouge, « Hors tunnel » : la pause du coupe-circuit, tout sort à découvert.
            // Pendant la pause, un appui propose « Reprendre », un second le demande (le système réclame le mot de passe).
            Pastille {
                id: tunnel
                property bool propose: false
                readonly property bool pause: Igor.horsTunnel
                visible: pause || Reseau.tunnel >= 0
                onPauseChanged: propose = false
                icone: !pause && Reseau.tunnel === 1 ? "cadenas" : "cadenasOuvert"
                texte: pause ? (propose ? "Reprendre le tunnel ?" : "Hors tunnel") : Reseau.tunnel === 1 ? "" : Reseau.tunnel === 2 ? "Tunnel…" : "Sans tunnel"
                ton: pause ? "rouge" : Reseau.tunnel === 1 ? "vert" : Reseau.tunnel === 2 ? "ambre" : ""
                onActive: {
                    if (!pause) { fenetre.basculer("rapide"); return; }
                    if (propose) { propose = false; Igor.reprendreTunnel(); } else { propose = true; oubli.restart(); }
                }
                Timer { id: oubli; interval: 6000; onTriggered: tunnel.propose = false }
            }
            // La passerelle Whonix, si elle est installée : verte quand Tor tient une liaison par le tunnel, ambre quand elle
            // tourne sans y arriver, pâle quand elle est éteinte. Un appui montre le détail.
            Pastille {
                visible: Whonix.present
                icone: "passerelle"
                eteint: Whonix.etat === "arret"
                ton: Whonix.etat === "reliee" ? "vert" : Whonix.etat === "arret" ? "" : "ambre"
                onActive: { Bureau.ecran = fenetre.nomEcran; Bureau.ouvrir("rapide"); Bureau.page = "whonix"; }
            }
            Pastille {
                readonly property int force: Reseau.wifiForce
                visible: Reseau.wifiPresent
                eteint: !Reseau.wifi || force === 0
                fond: eteint ? "" : "wifi"
                icone: eteint || force >= 4 ? "wifi" : force === 3 ? "wifi3" : force === 2 ? "wifi2" : "wifi1"
                onActive: fenetre.basculer("rapide")
            }
            // Le son : la molette le règle, le clic du milieu le coupe.
            Pastille { visible: Audio.pret; icone: Audio.muet ? "sonCoupe" : "son"; eteint: Audio.muet; onActive: fenetre.basculer("rapide"); onAutre: Audio.basculerMuet(); onMolette: sens => Audio.pas(0.05 * sens) }
            Pastille { visible: !Energie.batterie; icone: "reglages"; onActive: fenetre.basculer("rapide") }
            Item {
                visible: Energie.batterie
                height: 30; width: pile.width + 16
                opacity: zonePile.pressed ? 0.6 : 1
                Matiere { anchors.fill: parent; genre: "rien"; rayon: 15; survol: zonePile.containsMouse }
                Pile { id: pile; anchors.centerIn: parent; niveau: Energie.pourcent; enCharge: Energie.enCharge }
                MouseArea { id: zonePile; anchors.fill: parent; hoverEnabled: true; onClicked: fenetre.basculer("rapide") }
            }
        }
    }
}
