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
        // L'heure : un clic ouvre le mois et la journée (croquis 221), un second les referme.
        Item {
            id: heure
            readonly property bool ouverte: Bureau.panneau === "heure" && Bureau.porte(fenetre.nomEcran, fenetre.rang)
            anchors.centerIn: parent
            width: libelleHeure.implicitWidth + 32; height: 30
            Matiere { anchors.fill: parent; visible: heure.ouverte; genre: "creux"; relief: "aucun"; rayon: 15; contour: Qt.rgba(226 / 255, 169 / 255, 74 / 255, 0.38) }
            Rectangle { anchors.fill: parent; radius: 15; color: "white"; opacity: zoneHeure.containsMouse && !heure.ouverte ? 0.05 : 0 }
            Texte {
                id: libelleHeure
                anchors.centerIn: parent
                text: Horloge.texte
                color: heure.ouverte ? Theme.ambreClair : Theme.texte
                font.family: Theme.chiffres
                font.pixelSize: 14
                font.weight: Font.Medium
            }
            MouseArea { id: zoneHeure; anchors.fill: parent; hoverEnabled: true; onClicked: fenetre.basculer("heure") }
        }

        // ----- à droite -----
        Row {
            anchors.right: parent.right; anchors.rightMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            spacing: 6
            // Le coupe-circuit en pause (« igor-tunnel pause ») : une pastille rouge tant que cela dure. Un appui
            // propose « Reprendre », un second le demande (la fenêtre du système réclame alors le mot de passe).
            // Le tunnel de la maison, toujours visible, en UNE pastille :
            //   cadenas fermé, vert, « Maison »      : le tunnel est monté et la maison a répondu récemment ;
            //   cadenas ouvert, ambre, « Connexion… » : il essaie sans y arriver (rien ne sort du portable) ;
            //   cadenas ouvert, rouge, « Hors tunnel » : la pause du coupe-circuit, tout sort à découvert.
            // Pendant la pause, un appui propose « Reprendre », un second le demande (le système réclame le mot de passe).
            Pastille {
                id: tunnel
                property bool propose: false
                readonly property bool pause: Igor.horsTunnel
                visible: pause || Reseau.tunnel >= 0
                onPauseChanged: propose = false
                icone: !pause && Reseau.tunnel === 1 ? "cadenas" : "cadenasOuvert"
                texte: pause ? (propose ? "Reprendre le tunnel ?" : "Hors tunnel") : Reseau.tunnel === 1 ? "Maison" : Reseau.tunnel === 2 ? "Connexion…" : "Sans tunnel"
                ton: pause ? "rouge" : Reseau.tunnel === 1 ? "vert" : Reseau.tunnel === 2 ? "ambre" : ""
                onActive: {
                    if (!pause) { fenetre.basculer("rapide"); return; }
                    if (propose) { propose = false; Igor.reprendreTunnel(); } else { propose = true; oubli.restart(); }
                }
                Timer { id: oubli; interval: 6000; onTriggered: tunnel.propose = false }
            }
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
                // clic : allumer ou éteindre la lampe de la pièce (sans tuile commandable, rien ne part)
                onActive: { if (Maison.lampe) Maison.basculer(Maison.lampe.id); }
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
            Pastille { visible: !Energie.batterie; icone: "marche"; texte: "Réglages"; ton: "clair"; onActive: fenetre.basculer("rapide") }
            // La batterie : la pile (son niveau, l'éclair en charge) et le pourcentage. Un appui : les réglages rapides.
            Item {
                id: batterie
                visible: Energie.batterie
                height: 30
                width: rangPile.width + 22
                opacity: zonePile.pressed ? 0.7 : 1
                Rectangle { anchors.fill: parent; radius: 15; visible: zonePile.containsMouse; color: Qt.rgba(1, 1, 1, 0.05); antialiasing: true }
                Row {
                    id: rangPile
                    anchors.centerIn: parent
                    spacing: 8
                    Pile { id: pile; niveau: Energie.pourcent; enCharge: Energie.enCharge; anchors.verticalCenter: parent.verticalCenter }
                    Texte {
                        text: Energie.pourcent + " %"
                        color: pile.trait
                        font.family: Theme.chiffres
                        font.pixelSize: 13
                        font.weight: Font.Medium
                        anchors.verticalCenter: parent.verticalCenter
                    }
                }
                MouseArea { id: zonePile; anchors.fill: parent; hoverEnabled: true; onClicked: fenetre.basculer("rapide") }
            }
        }
    }
}
