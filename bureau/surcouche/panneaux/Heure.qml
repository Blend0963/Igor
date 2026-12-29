import QtQuick
import qs
import qs.composants
import qs.services
import "../services/heure.js" as Regles

// Le panneau de l'heure (croquis 227) : le calendrier, l'agenda du jour choisi, la météo de quatre jours, les rappels.
// Il ne fait que lire ; « Nouvel événement » et « Ouvrir l'agenda » ouvrent la page Agenda.
Panneau {
    id: heure
    bord: 20
    readonly property real ecart: 16
    property real hauteurMax: 100000       // donnée par le calque : sur un écran bas, les semaines se resserrent (un mois peut en avoir six)
    readonly property bool serre: hauteurMax < 680
    readonly property real demi: (interieur.width - ecart) / 2
    height: calendrier.height + ecart + meteo.height + 2 * bord
    Behavior on height { enabled: heure.ouverture === 1; NumberAnimation { duration: Theme.moyen; easing.type: Easing.OutCubic } }
    onOuvertChanged: if (ouvert) foyer.forceActiveFocus()
    function agenda() { Bureau.fermer(); Fenetre.pages("agenda", null); }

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
        width: 36; height: 36
        Matiere { anchors.fill: parent; rayon: 18; survol: zoneFleche.containsMouse; presse: zoneFleche.pressed }
        Icone { anchors.centerIn: parent; nom: fleche.avant ? "chevron" : "retour"; taille: 19; couleur: Theme.texte }
        MouseArea { id: zoneFleche; anchors.fill: parent; hoverEnabled: true; onClicked: fleche.active() }
    }

    Zone {
        id: calendrier
        width: heure.demi
        height: 2 * bord + tete + 28 + mois.height
        titre: Journee.titreMois
        aDroite: [
            Fleche { onActive: Journee.changerMois(-1) },
            Bouton { petit: true; texte: "Aujourd'hui"; onActive: Journee.aller(Journee.aujourdhui) },
            Fleche { avant: true; onActive: Journee.changerMois(1) }
        ]
        Row {
            Repeater {
                model: ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"]
                Texte { required property string modelData; width: mois.width / 7; height: 28; horizontalAlignment: Text.AlignHCenter; text: modelData; color: Theme.doux; font.pixelSize: 13 }
            }
        }
        Grid {
            id: mois
            y: 28
            width: parent.width
            columns: 7
            rowSpacing: heure.serre ? 0 : 3
            Repeater {
                model: Journee.cases
                Item {
                    id: jour
                    required property var modelData
                    readonly property bool auj: modelData.cle === Journee.aujourdhui
                    readonly property bool vise: modelData.cle === Journee.choisi && !auj
                    width: mois.width / 7; height: heure.serre ? 35 : 38
                    Matiere { anchors.centerIn: parent; width: 42; height: parent.height; rayon: height / 2; petit: true; genre: jour.auj ? "ambre" : jour.vise ? "creux" : "rien"; survol: zoneJour.containsMouse; presse: zoneJour.pressed }
                    Texte {
                        anchors.centerIn: parent
                        text: jour.modelData.jour
                        font.pixelSize: 15; font.weight: jour.auj ? Font.DemiBold : Font.Normal
                        color: jour.auj ? Theme.surAmbre : jour.modelData.hors ? Qt.rgba(236 / 255, 231 / 255, 222 / 255, 0.4) : Theme.texte
                    }
                    Rectangle {
                        visible: Journee.nombre(jour.modelData.cle) > 0 && !jour.auj
                        anchors.horizontalCenter: parent.horizontalCenter
                        anchors.bottom: parent.bottom; anchors.bottomMargin: 3
                        width: 4; height: 4; radius: 2; antialiasing: true; color: Theme.ambre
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

    Zone {
        id: agenda
        x: heure.demi + heure.ecart
        width: heure.demi; height: calendrier.height
        titre: "Agenda"
        droite: Regles.titreJour(Journee.choisi || Journee.aujourdhui)
        Flickable {
            id: jourChoisi
            Elan { vue: jourChoisi }
            Bords { vue: jourChoisi }
            width: parent.width
            height: Math.min(evenements.height, agenda.place - (gestes.visible ? gestes.height + 14 : 0))
            contentHeight: evenements.height
            boundsBehavior: Flickable.StopAtBounds
            Column {
                id: evenements
                width: jourChoisi.width
                Repeater {
                    model: Journee.duJour
                    Moment {
                        required property var modelData
                        readonly property var h: Regles.horaires(modelData, Journee.choisi || Journee.aujourdhui)
                        width: evenements.width
                        de: h.de; a: h.a
                        titre: modelData.titre || "Sans titre"
                        detail: modelData.lieu || ""
                        couleur: modelData.couleur || Theme.ambre
                    }
                }
                Texte {
                    visible: Journee.duJour.length === 0
                    width: parent.width; height: 44; verticalAlignment: Text.AlignVCenter
                    color: Theme.doux
                    text: Journee.erreur !== "" ? Journee.erreur : Journee.attend ? "Chargement…" : "Aucun événement"
                }
            }
        }
        Row {
            id: gestes
            visible: Fenetre.presente
            y: jourChoisi.height + 14
            spacing: 12
            Bouton { texte: "Nouvel événement"; ton: "or"; onActive: heure.agenda() }
            Bouton { texte: "Ouvrir l'agenda"; onActive: heure.agenda() }
        }
    }

    Zone {
        id: meteo
        y: calendrier.height + heure.ecart
        width: heure.demi; height: 248
        titre: "Météo"
        droite: jours.length > 0 ? "Domicile" : ""
        readonly property var jours: Regles.aVenir(Journee.meteo, Journee.aujourdhui)
        Row {
            id: cartes
            width: parent.width
            spacing: 10
            Repeater {
                model: meteo.jours
                Item {
                    id: carte
                    required property var modelData
                    required property int index
                    readonly property string ciel: Regles.ciel(modelData.code)
                    width: (cartes.width - 30) / 4; height: 158
                    Matiere { anchors.fill: parent; rayon: 20; petit: true; genre: carte.index === 0 ? "" : "creux" }
                    Column {
                        anchors.centerIn: parent
                        width: parent.width - 8
                        spacing: 3
                        Texte { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: Regles.jourMeteo(carte.modelData.date, Journee.aujourdhui); color: "#cfc9bf"; font.pixelSize: 13 }
                        Item { width: parent.width; height: 40; Icone { anchors.centerIn: parent; nom: carte.ciel; taille: 30; trait: 1.5; couleur: Theme.texte } }
                        Texte { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: Regles.degres(carte.modelData.max); font.pixelSize: 21; font.weight: Font.Medium }
                        Texte { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: Regles.degres(carte.modelData.min); color: Theme.doux; font.pixelSize: 15; bottomPadding: 5 }
                        Texte { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: Regles.mot(carte.modelData.code); color: "#cfc9bf"; font.pixelSize: 13 }
                    }
                }
            }
        }
        Texte { visible: meteo.jours.length === 0; height: 44; verticalAlignment: Text.AlignVCenter; color: Theme.doux; text: Journee.meteoAttend ? "Chargement…" : "Prévisions indisponibles" }
    }

    Zone {
        id: rappels
        x: agenda.x; y: meteo.y
        width: heure.demi; height: meteo.height
        titre: "Rappels"
        droite: Journee.rappels.length > 0 ? Journee.rappels.length + " à venir" : ""
        Flickable {
            id: suiteRappels
            Elan { vue: suiteRappels }
            Bords { vue: suiteRappels }
            anchors.fill: parent
            contentHeight: lesRappels.height
            boundsBehavior: Flickable.StopAtBounds
            Column {
                id: lesRappels
                width: suiteRappels.width
                Repeater {
                    model: Journee.rappels
                    Moment {
                        required property var modelData
                        width: lesRappels.width
                        de: Regles.heure(modelData.quand)
                        titre: modelData.texte
                        detail: Regles.jourRappel(modelData.quand, Journee.aujourdhui)
                    }
                }
                Texte { visible: Journee.rappels.length === 0; height: 44; verticalAlignment: Text.AlignVCenter; color: Theme.doux; text: Journee.rappelsAttend ? "Chargement…" : "Aucun rappel" }
            }
        }
    }
}
