import QtQuick
import qs
import qs.composants
import qs.services
import "../services/heure.js" as Regles

// Le panneau de l'heure (croquis 223) : l'heure de la barre s'étire et devient le mois et la journée. Il ne fait que lire ;
// « Nouveau rendez-vous » et « Agenda » ouvrent la page Agenda.
Panneau {
    id: heure
    bord: 28
    height: Math.max(gauche.height, droite.height) + 2 * bord
    readonly property int rdvMax: 4
    readonly property int rappelsMax: 3
    readonly property bool auj: Journee.choisi === "" || Journee.choisi === Journee.aujourdhui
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
        width: 34; height: 34
        Matiere { anchors.fill: parent; genre: "rien"; rayon: 17; survol: zoneFleche.containsMouse; presse: zoneFleche.pressed }
        Icone { anchors.centerIn: parent; nom: fleche.avant ? "chevron" : "retour"; taille: 19; couleur: Theme.texte }
        MouseArea { id: zoneFleche; anchors.fill: parent; hoverEnabled: true; onClicked: fleche.active() }
    }

    // ----- à gauche : l'heure et le mois -----
    Column {
        id: gauche
        width: 300
        Row {
            spacing: 14
            Texte { id: grande; text: Horloge.heure; font.family: Theme.chiffres; font.pixelSize: 52; font.letterSpacing: -1 }
            Texte { anchors.baseline: grande.baseline; text: Regles.titreJour(Journee.aujourdhui).split(" ")[0]; color: Theme.doux; font.pixelSize: 16 }
        }
        Item { width: 1; height: 14 }
        Item {
            width: parent.width; height: 34
            Texte {
                x: 12; anchors.verticalCenter: parent.verticalCenter
                text: Journee.titreMois; font.pixelSize: 16; font.weight: Font.DemiBold; font.capitalization: Font.Capitalize
                MouseArea { anchors.fill: parent; anchors.margins: -8; onClicked: Journee.aller(Journee.aujourdhui) }
            }
            Row {
                anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
                Fleche { onActive: Journee.changerMois(-1) }
                Fleche { avant: true; onActive: Journee.changerMois(1) }
            }
        }
        Item { width: 1; height: 6 }
        Row {
            Repeater {
                model: ["L", "M", "M", "J", "V", "S", "D"]
                Texte { required property string modelData; width: gauche.width / 7; height: 24; horizontalAlignment: Text.AlignHCenter; text: modelData; color: Theme.doux; font.pixelSize: 12 }
            }
        }
        Item {
            width: parent.width
            height: mois.height
            Grid {
                id: mois
                columns: 7
                rowSpacing: 3
                Repeater {
                    model: Journee.cases
                    Item {
                        id: jour
                        required property var modelData
                        readonly property bool auj: modelData.cle === Journee.aujourdhui
                        readonly property bool vise: modelData.cle === Journee.choisi && !auj
                        readonly property int combien: Math.min(3, Journee.nombre(modelData.cle))
                        width: gauche.width / 7; height: 38
                        Matiere { anchors.centerIn: parent; width: 38; height: 38; rayon: 19; genre: jour.auj ? "ambre" : jour.vise ? "fort" : "rien"; survol: zoneJour.containsMouse }
                        Texte {
                            anchors.centerIn: parent
                            text: jour.modelData.jour
                            font.family: Theme.chiffres; font.pixelSize: 14; font.weight: jour.auj ? Font.DemiBold : Font.Normal
                            color: jour.auj ? Theme.surAmbre : jour.modelData.hors ? Qt.rgba(236 / 255, 231 / 255, 222 / 255, 0.4) : Theme.texte
                        }
                        Row {
                            anchors.horizontalCenter: parent.horizontalCenter
                            anchors.bottom: parent.bottom; anchors.bottomMargin: 3.5
                            spacing: 2
                            Repeater { model: jour.combien; Rectangle { width: 4; height: 4; radius: 2; antialiasing: true; color: jour.auj ? Theme.surAmbre : Theme.ambre } }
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

    // ----- à droite : le temps, le jour choisi, les rappels -----
    Column {
        id: droite
        x: gauche.width + 42
        width: parent.width - x
        topPadding: 8
        Item {
            readonly property var jour0: { var l = Journee.meteo.filter(j => j.date === Journee.aujourdhui); return l.length > 0 ? l[0] : null; }
            id: temps
            visible: jour0 !== null
            width: parent.width; height: 34
            readonly property string ciel: jour0 ? Regles.ciel(jour0.code) : "nuage"
            Icone { id: pictoTemps; anchors.verticalCenter: parent.verticalCenter; nom: temps.ciel; taille: 30; trait: 1.4; couleur: temps.ciel === "soleil" ? Theme.ambreClair : Theme.texte }
            Texte { id: chaud; x: 42; anchors.verticalCenter: parent.verticalCenter; text: temps.jour0 ? Regles.degres(temps.jour0.max) : ""; font.family: Theme.chiffres; font.pixelSize: 24 }
            Texte { anchors.left: chaud.right; anchors.leftMargin: 12; anchors.right: parent.right; anchors.baseline: chaud.baseline; text: Regles.temps(Journee.meteo, Journee.aujourdhui); color: Theme.doux; font.pixelSize: 14 }
        }
        // les jours d'après, en petit
        Item { visible: suite.visible; width: 1; height: 8 }
        Row {
            id: suite
            readonly property var jours: Journee.meteo.filter(j => j.date > Journee.aujourdhui).slice(0, 3)
            visible: jours.length > 0
            spacing: 20
            Repeater {
                model: suite.jours
                Row {
                    id: apres
                    required property var modelData
                    spacing: 6
                    Texte { text: Regles.jourMeteo(apres.modelData.date, Journee.aujourdhui); color: Theme.doux; font.pixelSize: 13; anchors.verticalCenter: parent.verticalCenter }
                    Icone { nom: Regles.ciel(apres.modelData.code); taille: 17; couleur: Theme.texte; anchors.verticalCenter: parent.verticalCenter }
                    Texte { text: Regles.degres(apres.modelData.min) + " " + Regles.degres(apres.modelData.max); font.family: Theme.chiffres; font.pixelSize: 12; anchors.verticalCenter: parent.verticalCenter }
                }
            }
        }
        Item { visible: temps.visible || suite.visible; width: 1; height: 16 }

        Texte { visible: !heure.auj; height: 28; text: Regles.titreJour(Journee.choisi || Journee.aujourdhui); font.pixelSize: 14; color: Theme.doux; font.capitalization: Font.Capitalize }
        Repeater {
            model: Journee.duJour.slice(0, heure.rdvMax)
            Item {
                id: rdv
                required property var modelData
                readonly property var h: Regles.horaires(modelData, Journee.choisi || Journee.aujourdhui)
                width: droite.width; height: textes.height + 20
                Rectangle { y: 10; width: 3; height: textes.height; radius: 1.5; antialiasing: true; color: rdv.modelData.couleur || Theme.ambre }
                Column {
                    id: textes
                    x: 17; y: 10; width: parent.width - x
                    spacing: 2
                    Texte { width: parent.width; text: rdv.modelData.titre || "(sans titre)"; font.pixelSize: 16; font.weight: Font.Medium }
                    Texte { width: parent.width; text: (rdv.h.de === "journée" ? "toute la journée" : rdv.h.de + (rdv.h.a !== "" ? " à " + rdv.h.a : "")) + (rdv.modelData.lieu ? ", " + rdv.modelData.lieu : ""); color: Theme.doux; font.pixelSize: 14 }
                }
            }
        }
        Texte {
            width: parent.width
            visible: Journee.duJour.length === 0 || Journee.duJour.length > heure.rdvMax
            wrapMode: Text.WordWrap; elide: Text.ElideNone
            topPadding: 6; bottomPadding: 6
            color: Theme.doux; font.pixelSize: 14
            text: Journee.duJour.length > heure.rdvMax ? "et " + (Journee.duJour.length - heure.rdvMax) + (Journee.duJour.length - heure.rdvMax > 1 ? " autres" : " autre")
                : Journee.erreur !== "" ? Journee.erreur : Journee.attend ? "Un instant…" : heure.auj ? "Rien aujourd'hui." : "Rien ce jour-là."
        }

        Item { width: 1; height: 8; visible: Journee.rappels.length > 0 }
        Repeater {
            model: Journee.rappels.slice(0, heure.rappelsMax)
            Item {
                id: rappel
                required property var modelData
                width: droite.width; height: 30
                Icone { x: -2; nom: "cloche"; taille: 19; couleur: Theme.doux; anchors.verticalCenter: parent.verticalCenter }
                Texte { x: 27; width: parent.width - x - quand.width - 12; anchors.verticalCenter: parent.verticalCenter; text: rappel.modelData.texte; font.pixelSize: 14 }
                Texte { id: quand; anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter; text: Regles.quandRappel(rappel.modelData.quand, Journee.aujourdhui); color: Theme.doux; font.family: Theme.chiffres; font.pixelSize: 13 }
            }
        }

        Item { width: 1; height: 18; visible: Fenetre.presente }
        Row {
            visible: Fenetre.presente
            spacing: 10
            Bouton { texte: "Nouveau rendez-vous"; onActive: heure.agenda() }
            Bouton { texte: "Agenda"; onActive: heure.agenda() }
        }
    }
    function agenda() { Bureau.fermer(); Fenetre.pages("agenda", null); }
}
