import QtQuick
import qs
import qs.composants
import qs.services
import "../services/heure.js" as Regles

// Le panneau de l'heure (croquis 221, planche A) : à gauche l'heure et le mois ; à droite le jour choisi, les rappels
// et la météo. Il ne fait que lire ; « Rendez-vous » et « Ouvrir l'agenda » ouvrent la page Agenda.
Panneau {
    id: heure
    bord: 24
    height: Math.max(gauche.height, droite.height) + 2 * bord
    readonly property int rdvMax: 4
    readonly property int rappelsMax: 3
    onOuvertChanged: if (ouvert) foyer.forceActiveFocus()

    Item {
        id: foyer
        focus: true
        Keys.onLeftPressed: Journee.changerJour(-1)
        Keys.onRightPressed: Journee.changerJour(1)
        Keys.onUpPressed: Journee.changerJour(-7)
        Keys.onDownPressed: Journee.changerJour(7)
        Keys.onPressed: e => {
            if (e.key === Qt.Key_PageUp) Journee.changerMois(-1);
            else if (e.key === Qt.Key_PageDown) Journee.changerMois(1);
            else if (e.key === Qt.Key_Home) Journee.aller(Journee.aujourdhui);
            else return;
            e.accepted = true;
        }
    }

    component Fleche: Item {
        id: fleche
        property bool avant: false
        signal active()
        width: 32; height: 32
        Matiere { anchors.fill: parent; rayon: 16; enfonce: zoneFleche.pressed ? 1 : 0 }
        Rectangle { anchors.fill: parent; radius: 16; color: "white"; opacity: zoneFleche.containsMouse ? 0.05 : 0 }
        Icone { anchors.centerIn: parent; nom: "chevron"; taille: 16; rotation: fleche.avant ? 0 : 180 }
        MouseArea { id: zoneFleche; anchors.fill: parent; hoverEnabled: true; onClicked: fleche.active() }
    }

    // ----- à gauche : l'heure et le mois -----
    Column {
        id: gauche
        width: 356
        spacing: 0
        Texte { x: 6; text: Horloge.heure; font.family: Theme.chiffres; font.pixelSize: 54 }
        Texte { x: 6; text: Regles.titreJour(Journee.aujourdhui); color: Theme.doux; font.pixelSize: 18 }
        Item { width: 1; height: 18 }
        Item {
            width: parent.width; height: 36
            Texte {
                x: 6; anchors.verticalCenter: parent.verticalCenter
                text: Journee.titreMois; font.pixelSize: 20; font.weight: Font.DemiBold
                MouseArea { anchors.fill: parent; onClicked: Journee.aller(Journee.aujourdhui) }
            }
            Row {
                anchors.right: parent.right; anchors.rightMargin: 6; anchors.verticalCenter: parent.verticalCenter
                spacing: 8
                Fleche { onActive: Journee.changerMois(-1) }
                Fleche { avant: true; onActive: Journee.changerMois(1) }
            }
        }
        Item { width: 1; height: 8 }
        Row {
            Repeater {
                model: ["L", "M", "M", "J", "V", "S", "D"]
                Texte { required property string modelData; width: gauche.width / 7; horizontalAlignment: Text.AlignHCenter; text: modelData; color: Theme.muet; font.pixelSize: 13 }
            }
        }
        Item { width: 1; height: 4 }
        Item {
            width: parent.width
            height: mois.height
            Grid {
                id: mois
                columns: 7
                Repeater {
                    model: Journee.cases
                    Item {
                        id: jour
                        required property var modelData
                        readonly property bool auj: modelData.cle === Journee.aujourdhui
                        readonly property bool vise: modelData.cle === Journee.choisi
                        readonly property int combien: Math.min(3, Journee.nombre(modelData.cle))
                        width: gauche.width / 7; height: 46
                        Loader {
                            anchors.fill: parent; anchors.margins: 2
                            active: jour.auj || jour.vise
                            sourceComponent: Matiere { genre: jour.auj ? "or" : "creux"; relief: jour.auj ? "doux" : "aucun"; rayon: 14; contour: Qt.rgba(226 / 255, 169 / 255, 74 / 255, jour.vise ? 0.45 : 0) }
                        }
                        Rectangle { anchors.fill: parent; anchors.margins: 2; radius: 14; color: "white"; opacity: zoneJour.containsMouse && !jour.auj ? 0.05 : 0 }
                        Texte {
                            anchors.centerIn: parent
                            text: jour.modelData.jour
                            font.family: Theme.chiffres; font.pixelSize: 14; font.weight: jour.auj ? Font.DemiBold : Font.Normal
                            color: jour.auj ? Theme.surAmbre : jour.modelData.hors ? Theme.muet : Theme.texte
                            opacity: jour.modelData.hors && !jour.auj ? 0.7 : 1
                        }
                        Row {
                            anchors.horizontalCenter: parent.horizontalCenter
                            anchors.bottom: parent.bottom; anchors.bottomMargin: 7
                            spacing: 3
                            Repeater { model: jour.combien; Rectangle { width: 4; height: 4; radius: 2; color: jour.auj ? Theme.surAmbre : Theme.ambre } }
                        }
                        MouseArea { id: zoneJour; anchors.fill: parent; hoverEnabled: true; onClicked: Journee.aller(jour.modelData.cle) }
                    }
                }
            }
            // La molette, un mois par cran (le pavé tactile envoie de petits pas : on les additionne).
            WheelHandler {
                property real somme: 0
                acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
                onWheel: e => { somme += e.angleDelta.y; if (Math.abs(somme) >= 120) { Journee.changerMois(somme > 0 ? -1 : 1); somme = 0; } }
            }
        }
    }

    Rectangle { x: gauche.width + 18; width: 1; height: parent.height; color: Theme.ligne }

    // ----- à droite : le jour, les rappels, la météo -----
    Column {
        id: droite
        x: gauche.width + 38
        width: parent.width - x
        spacing: 6
        Etiquette { text: Regles.titreJour(Journee.choisi || Journee.aujourdhui) }
        Repeater {
            model: Journee.duJour.slice(0, heure.rdvMax)
            Item {
                id: rdv
                required property var modelData
                readonly property var h: Regles.horaires(modelData, Journee.choisi || Journee.aujourdhui)
                width: droite.width; height: 42
                Column {
                    id: heures
                    width: 54; anchors.verticalCenter: parent.verticalCenter
                    Texte { text: rdv.h.de; font.family: Theme.chiffres; font.pixelSize: rdv.modelData.journee ? 12 : 14 }
                    Texte { visible: rdv.h.a !== ""; text: rdv.h.a; color: Theme.doux; font.family: Theme.chiffres; font.pixelSize: 12 }
                }
                Rectangle { x: 62; anchors.verticalCenter: parent.verticalCenter; width: 4; height: 34; radius: 2; color: rdv.modelData.couleur || Theme.ambre }
                Column {
                    x: 78; width: parent.width - x; anchors.verticalCenter: parent.verticalCenter
                    Texte { width: parent.width; text: rdv.modelData.titre || "(sans titre)"; font.pixelSize: 16 }
                    Texte { width: parent.width; visible: text !== ""; text: rdv.modelData.lieu || ""; color: Theme.doux; font.pixelSize: 13 }
                }
            }
        }
        Texte {
            width: parent.width
            visible: Journee.duJour.length === 0 || Journee.duJour.length > heure.rdvMax
            wrapMode: Text.WordWrap
            color: Theme.doux; font.pixelSize: 14
            text: Journee.duJour.length > heure.rdvMax ? "et " + (Journee.duJour.length - heure.rdvMax) + (Journee.duJour.length - heure.rdvMax > 1 ? " autres" : " autre")
                : Journee.erreur !== "" ? Journee.erreur : Journee.attend ? "Un instant…" : "Rien ce jour-là."
        }

        Item { width: 1; height: 6; visible: Journee.rappels.length > 0 }
        Etiquette { visible: Journee.rappels.length > 0; text: "Rappels" }
        Repeater {
            model: Journee.rappels.slice(0, heure.rappelsMax)
            Item {
                id: rappel
                required property var modelData
                width: droite.width; height: 30
                Icone { nom: "cloche"; taille: 18; anchors.verticalCenter: parent.verticalCenter }
                Texte { x: 32; width: parent.width - x - quand.width - 12; anchors.verticalCenter: parent.verticalCenter; text: rappel.modelData.texte; font.pixelSize: 15 }
                Texte { id: quand; anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter; text: Regles.quandRappel(rappel.modelData.quand, Journee.aujourdhui); color: Theme.doux; font.family: Theme.chiffres; font.pixelSize: 13 }
            }
        }

        Item { width: 1; height: 6; visible: Journee.meteo.length > 0 }
        Etiquette { visible: Journee.meteo.length > 0; text: "Météo" }
        Item {
            visible: Journee.meteo.length > 0
            width: parent.width; height: 108
            Matiere { anchors.fill: parent; genre: "creux"; relief: "aucun"; rayon: Theme.rayonTuile }
            Row {
                anchors.centerIn: parent
                Repeater {
                    model: Journee.meteo
                    Column {
                        id: temps
                        required property var modelData
                        readonly property string ciel: Regles.ciel(modelData.code)
                        width: (droite.width - 16) / Math.max(1, Journee.meteo.length)
                        spacing: 1
                        Texte { anchors.horizontalCenter: parent.horizontalCenter; text: Regles.jourMeteo(temps.modelData.date, Journee.aujourdhui); color: Theme.doux; font.pixelSize: 13 }
                        Icone { anchors.horizontalCenter: parent.horizontalCenter; nom: temps.ciel; taille: 26; couleur: temps.ciel === "soleil" ? Theme.ambre : Theme.texte }
                        Texte { anchors.horizontalCenter: parent.horizontalCenter; text: Regles.degres(temps.modelData.max); font.family: Theme.chiffres; font.pixelSize: 16; font.weight: Font.Medium }
                        Texte { anchors.horizontalCenter: parent.horizontalCenter; text: Regles.degres(temps.modelData.min); color: Theme.doux; font.family: Theme.chiffres; font.pixelSize: 13 }
                    }
                }
            }
        }

        Item { width: 1; height: 4; visible: Fenetre.presente }
        Row {
            visible: Fenetre.presente
            spacing: 10
            Bouton { texte: "+  Rendez-vous"; onActive: heure.agenda() }
            Bouton { texte: "Ouvrir l'agenda"; onActive: heure.agenda() }
        }
    }
    function agenda() { Bureau.fermer(); Fenetre.pages("agenda", null); }
}
