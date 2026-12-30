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
    // « Éveil » : tant qu'il est allumé, le compositeur ne se dit jamais inactif (hypridle attend donc).
    IdleInhibitor { window: fenetre; enabled: Session.eveil }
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
        // Igor parle : sa phrase sort de l'œil et pousse la suite ; le nom de la fenêtre se referme d'autant, et revient après.
        // Ni l'un ni l'autre ne va jamais jusqu'à l'heure.
        Row {
            id: gauche
            readonly property real place: heure.x - 14 - 20
            // où commence le nom de la fenêtre quand Igor se tait
            readonly property real repos: 18 + 18 + espaces.width + 3 * spacing + (micro.width > 0 ? micro.width + spacing : 0)
            anchors.left: parent.left; anchors.leftMargin: 14
            anchors.verticalCenter: parent.verticalCenter
            spacing: 15
            Row {
            anchors.verticalCenter: parent.verticalCenter
            Item {
                width: 18; height: 18
                anchors.verticalCenter: parent.verticalCenter
                opacity: Igor.present ? 1 : 0.45
                scale: zoneOeil.pressed ? 0.9 : zoneOeil.containsMouse ? 1.08 : 1
                Behavior on scale { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }
                Oeil { taille: 18; pense: Fils.occupe || Paroles.danger; ecoute: Voix.ecoute; parle: Voix.sonne; couleur: Igor.present && !Igor.relie ? Theme.doux : Theme.rouge }
                MouseArea { id: zoneOeil; anchors.fill: parent; anchors.margins: -10; hoverEnabled: true; onClicked: fenetre.basculer("volet") }
            }
            Bulle {
                id: parole
                anchors.verticalCenter: parent.verticalCenter
                dehors: Paroles.dehors
                texte: Paroles.dite ? Paroles.dite.texte : ""
                couleur: Paroles.ton === "rouge" ? Theme.rougeClair : Paroles.ton === "ambre" ? Theme.ambreClair : Paroles.ton === "vert" ? Theme.vert : Theme.texte
                largeurMax: Math.max(60, gauche.place - 18 - 7 - 18 - espaces.width - 3 * gauche.spacing)
                MouseArea {
                    anchors.fill: parent; hoverEnabled: true
                    onContainsMouseChanged: Paroles.tenue = containsMouse
                    onClicked: { Bureau.ecran = fenetre.nomEcran; Paroles.cliquer(); }
                }
            }
            }
            // Tout : le lanceur, avec toutes les applications et tous les réglages (croquis 225).
            Item {
                width: 18; height: 18
                anchors.verticalCenter: parent.verticalCenter
                opacity: zoneTout.pressed ? 0.6 : 1
                Matiere { anchors.fill: parent; anchors.margins: -6; genre: "rien"; rayon: 15; survol: zoneTout.containsMouse }
                Icone { anchors.centerIn: parent; taille: 18; nom: "grille"; couleur: Theme.texte }
                MouseArea { id: zoneTout; anchors.fill: parent; anchors.margins: -7; hoverEnabled: true; onClicked: fenetre.basculer("lanceur") }
            }
            // Le témoin de micro : visible tant qu'Igor écoute (et le temps de dire ce qu'il en a fait). Un appui arrête.
            Pastille {
                id: micro
                anchors.verticalCenter: parent.verticalCenter
                presente: Voix.visible_
                icone: "micro"
                texte: Voix.ecoute ? "Écoute en cours" : Voix.etat === "envoi" ? "Envoi…" : Voix.avis
                ton: Voix.ecoute ? "rouge" : ""
                tenu: true
                onActive: Voix.fin()
            }
            Loader {
                id: espaces
                anchors.verticalCenter: parent.verticalCenter
                source: Quickshell.env("HYPRLAND_INSTANCE_SIGNATURE") && !Theme.demo ? "EspacesHyprland.qml" : "EspacesInertes.qml"
                onLoaded: if (item.hasOwnProperty("ecran")) item.ecran = Qt.binding(() => fenetre.nomEcran)
            }
            Item {
                readonly property real reste: Math.max(0, 1 - 2.5 * parole.sortie)
                anchors.verticalCenter: parent.verticalCenter
                width: reste * titre.width; height: titre.height
                opacity: reste
                visible: reste > 0
                clip: reste < 1
                Texte {
                    id: titre
                    width: Math.min(implicitWidth, 360, Math.max(0, gauche.place - gauche.repos))
                    text: Theme.demo ? Demo.titreFenetre : (ToplevelManager.activeToplevel ? ToplevelManager.activeToplevel.title : "")
                    color: Theme.doux
                    font.pixelSize: 14
                }
            }
        }

        // ----- au centre -----
        // L'heure : un clic ouvre le calendrier, l'agenda, la météo et les rappels. Elle reste en vue, le panneau naît d'elle.
        Item {
            id: heure
            anchors.centerIn: parent
            width: rangHeure.width + 30; height: 38
            opacity: zoneHeure.pressed ? 0.6 : 1
            Matiere { anchors.fill: parent; anchors.topMargin: 4; anchors.bottomMargin: 4; genre: "rien"; rayon: 15; survol: zoneHeure.containsMouse }
            Row {
                id: rangHeure
                anchors.centerIn: parent
                spacing: 13
                Texte { text: Horloge.heure; font.family: Theme.chiffres; font.pixelSize: 14; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter }
                Texte { text: Horloge.jour; color: Theme.doux; font.pixelSize: 14; anchors.verticalCenter: parent.verticalCenter }
            }
            MouseArea { id: zoneHeure; anchors.fill: parent; hoverEnabled: true; onClicked: fenetre.basculer("heure") }
        }

        // La musique, à droite de l'heure (croquis 239) ; rien sans musique. Un appui ouvre la surface, qui naît d'elle.
        PastilleMusique {
            id: disque
            anchors.verticalCenter: parent.verticalCenter
            x: Math.max(heure.x + heure.width + 14, parent.width / 2 + 104)
            place: droite.x - x - 16
            onActive: { Bureau.depart = Qt.rect(barre.x + x, barre.y + y, width, height); fenetre.basculer("musique"); }
        }

        // ----- à droite -----
        Row {
            id: droite
            anchors.right: parent.right; anchors.rightMargin: 7
            anchors.verticalCenter: parent.verticalCenter
            spacing: 1
            // Le téléphone ne se montre ici que lorsqu'il sonne.
            Pastille { presente: Igor.telephone !== null && Igor.telephone.sonne === true; icone: "mobile"; texte: "Sonnerie en cours"; tenu: true; ton: "ambre"; onActive: fenetre.basculer("volet") }
            // Hors tunnel (rouge) : la pause du coupe-circuit, tout sort à découvert. Un bouton à part, car il agit : un appui
            // propose « Reprendre », un second le demande (le système réclame le mot de passe).
            Pastille {
                id: tunnel
                property bool propose: false
                readonly property bool pause: Igor.horsTunnel
                presente: pause
                onPauseChanged: propose = false
                icone: "cadenasOuvert"
                texte: propose ? "Reprendre le tunnel ?" : "Tunnel désactivé"
                tenu: propose
                ton: "rouge"
                onActive: {
                    if (!pause) return;
                    if (propose) { propose = false; Igor.reprendreTunnel(); } else { propose = true; oubli.restart(); }
                }
                Timer { id: oubli; interval: 6000; onTriggered: tunnel.propose = false }
            }
            // Rester éveillé : la tasse reste en vue tant que c'est allumé ; un appui l'éteint.
            Pastille { presente: Session.eveil; icone: "tasse"; texte: "Rester actif"; ton: "ambre"; onActive: Session.basculerEveil() }
            // La passerelle Whonix, si elle est installée : verte quand Tor tient une liaison par le tunnel, ambre
            // quand elle démarre, se recale, s'éteint ou attend, rouge quand Tor reste bloqué, pâle éteinte. Un bouton à part : un appui montre son détail.
            Pastille {
                presente: Whonix.present
                icone: "passerelle"
                eteint: Whonix.etat === "arret"
                ton: Whonix.vue.ton
                texte: Whonix.vue.mot
                souffle: Whonix.vue.souffle
                onActive: { Bureau.ecran = fenetre.nomEcran; Bureau.ouvrir("rapide"); Bureau.page = "whonix"; }
            }
            // Le reste ouvre un seul et même volet, les réglages rapides : un seul bouton, qui s'éclaire et se presse d'un bloc.
            // Le cadenas : fermé et vert, le tunnel est monté et la maison a répondu récemment ; ouvert et ambre, « Tunnel… »,
            // il essaie sans y arriver (rien ne sort du portable). Sur le son, la molette le règle et le clic du milieu le coupe.
            Item {
                id: reglages
                width: signes.width; height: 30
                opacity: zoneReglages.pressed ? 0.6 : 1
                Behavior on opacity { NumberAnimation { duration: Theme.court } }
                Matiere { anchors.fill: parent; genre: "rien"; rayon: 15; survol: zoneReglages.containsMouse }
                Row {
                    id: signes
                    enabled: false          // des signes, pas des boutons : c'est la zone du dessus qui répond
                    spacing: 1
                    Pastille {
                        presente: !Igor.horsTunnel && Reseau.tunnel >= 0
                        icone: Reseau.tunnel === 1 ? "cadenas" : "cadenasOuvert"
                        texte: Reseau.tunnel === 1 ? "" : Reseau.tunnel === 2 ? "Connexion…" : "Tunnel déconnecté"
                        ton: Reseau.tunnel === 1 ? "vert" : Reseau.tunnel === 2 ? "ambre" : ""
                    }
                    // Le câble, quand il est relié. Le Wi-Fi s'efface alors, sauf s'il est relié lui aussi.
                    Pastille { presente: Reseau.cable; icone: "ethernet"; texte: "Câble connecté" }
                    Pastille {
                        readonly property int force: Reseau.wifiForce
                        presente: Reseau.wifiPresent && !(Reseau.cable && force === 0)
                        eteint: !Reseau.wifi || force === 0
                        fond: eteint ? "" : "wifi"
                        icone: eteint || force >= 4 ? "wifi" : force === 3 ? "wifi3" : force === 2 ? "wifi2" : "wifi1"
                    }
                    Pastille { id: son; presente: Audio.pret; fond: Audio.muet ? "" : "son"; icone: Audio.icone; eteint: Audio.muet }
                    Pastille { presente: !Energie.batterie; icone: "reglages" }
                    Item {
                        visible: Energie.batterie
                        height: 30; width: pile.width + 16
                        Pile { id: pile; anchors.centerIn: parent; niveau: Energie.pourcent; enCharge: Energie.enCharge }
                    }
                }
                MouseArea {
                    id: zoneReglages
                    anchors.fill: parent; hoverEnabled: true
                    acceptedButtons: Qt.LeftButton | Qt.MiddleButton | Qt.RightButton
                    function surSon(x) { return Audio.pret && x >= son.x && x < son.x + son.width; }
                    onClicked: mouse => { if (mouse.button === Qt.LeftButton) fenetre.basculer("rapide"); else if (surSon(mouse.x)) Audio.basculerMuet(); }
                    onWheel: wheel => { if (wheel.angleDelta.y !== 0 && surSon(wheel.x)) Audio.pas(wheel.angleDelta.y > 0 ? 0.05 : -0.05); }
                }
            }
        }
    }
}
