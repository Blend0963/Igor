import QtQuick
import qs
import qs.composants
import qs.services

// Les écrans : prolonger ou recopier, la place, la résolution, la taille de ce qui s'affiche. Chaque écran garde ses choix.
FocusScope {
    id: page
    signal retour()
    height: colonne.height
    Keys.onEscapePressed: retour()
    Component.onCompleted: { Ecrans.refus = ""; Ecrans.rafraichir(); }
    // L'écran regardé : le premier qu'on a branché, sinon celui du portable.
    property string choisi: ""
    readonly property int rang: {
        var l = Ecrans.liste;
        for (var i = 0; i < l.length; i++) if (l[i].nom === choisi) return i;
        return l.length > 1 ? 1 : 0;
    }
    readonly property var e: Ecrans.liste.length > rang ? Ecrans.liste[rang] : null
    readonly property var places: ["gauche", "droite", "dessus", "dessous"]

    Column {
        id: colonne
        width: parent.width
        spacing: 4
        Item {
            width: parent.width; height: 40
            Item {
                width: 36; height: 36; anchors.verticalCenter: parent.verticalCenter
                Matiere { anchors.fill: parent; genre: "rien"; rayon: 18; survol: zoneRetour.containsMouse; presse: zoneRetour.pressed }
                Icone { anchors.centerIn: parent; nom: "retour"; taille: 20; couleur: Theme.texte }
                MouseArea { id: zoneRetour; anchors.fill: parent; hoverEnabled: true; onClicked: page.retour() }
            }
            Texte { x: 44; anchors.verticalCenter: parent.verticalCenter; text: "Écrans"; font.pixelSize: 17; font.weight: Font.DemiBold }
        }

        // L'essai en cours prend toute la place : une seule question à la fois.
        Column {
            visible: Ecrans.reste > 0
            width: parent.width
            spacing: 14
            topPadding: 10; bottomPadding: 6
            Texte { x: 12; width: parent.width - 24; text: "Cet affichage vous convient ?"; font.pixelSize: 16; font.weight: Font.Medium }
            Texte { x: 12; width: parent.width - 24; text: "Sans réponse, l'ancien revient dans " + Ecrans.reste + " s."; color: Theme.doux; font.pixelSize: 13 }
            Bouton { x: 12; texte: "Garder"; ton: "or"; onActive: Ecrans.garder() }
        }

        Column {
            visible: Ecrans.reste === 0
            width: parent.width
            spacing: 6
            Texte { visible: Ecrans.refus !== ""; x: 12; width: parent.width - 24; text: Ecrans.refus; color: Theme.ambreClair; font.pixelSize: 13; bottomPadding: 4 }
            Texte { visible: Ecrans.liste.length < 2; x: 12; width: parent.width - 24; wrapMode: Text.WordWrap; text: "Aucun autre écran. Branchez-en un : il prolonge le bureau tout seul."; color: Theme.doux; font.pixelSize: 13; bottomPadding: 4 }
            // À partir de trois, une ligne par écran : leurs noms ne tiendraient pas côte à côte.
            Repeater {
                model: Ecrans.liste.length > 2 ? Ecrans.liste : []
                LigneListe {
                    required property var modelData
                    required property int index
                    width: parent.width; icone: "ecran"; nom: modelData.titre; choisie: index === page.rang
                    etat: modelData.interne ? "" : modelData.recopie ? "recopie" : ["à gauche", "à droite", "dessus", "dessous"][page.places.indexOf(modelData.place)]
                    onActive: page.choisi = modelData.nom
                }
            }
            Segments {
                visible: Ecrans.liste.length === 2
                width: parent.width
                choix: Ecrans.liste.map(x => x.titre)
                courant: page.rang
                onChoisi: r => page.choisi = Ecrans.liste[r].nom
            }
            Segments {
                visible: page.e !== null && !page.e.interne
                width: parent.width
                choix: ["Prolonger", "Recopier"]
                courant: page.e && page.e.recopie ? 1 : 0
                onChoisi: r => { if (page.e && (r === 1) !== page.e.recopie) Ecrans.regler(page.e.nom, r === 1 ? "recopie=oui" : "recopie=non"); }
            }
            Etiquette { visible: place.visible; text: "Par rapport au portable"; leftPadding: 12; topPadding: 6 }
            Segments {
                id: place
                visible: page.e !== null && !page.e.interne && !page.e.recopie
                width: parent.width
                choix: ["À gauche", "À droite", "Dessus", "Dessous"]
                courant: page.e ? page.places.indexOf(page.e.place) : -1
                onChoisi: r => { if (page.e) Ecrans.regler(page.e.nom, "place=" + page.places[r]); }
            }
            Etiquette { visible: echelle.visible; text: "Taille de l'affichage"; leftPadding: 12; topPadding: 6 }
            Segments {
                id: echelle
                visible: page.e !== null && page.e.echelles.length > 1
                width: parent.width
                readonly property var offertes: page.e ? page.e.echelles.slice(0, 5) : []
                choix: offertes.map(s => Ecrans.pourcent(s))
                courant: page.e ? Ecrans.rangEchelle(offertes, page.e.echelle) : -1
                onChoisi: r => { if (page.e && r !== courant) Ecrans.regler(page.e.nom, "echelle=" + offertes[r]); }
            }
            Etiquette { visible: page.e !== null; text: "Résolution"; leftPadding: 12; topPadding: 6 }
            Flickable {
                width: parent.width
                height: Math.min(contentHeight, Ecrans.liste.length > 2 ? 138 : 230)
                contentHeight: resolutions.height
                clip: true
                boundsBehavior: Flickable.StopAtBounds
                Column {
                    id: resolutions
                    width: parent.width
                    spacing: 2
                    LigneListe { visible: page.e !== null; width: resolutions.width; icone: "ecran"; nom: "Automatique"; etat: "conseillée"; choisie: page.e !== null && page.e.modeAuto; onActive: if (!page.e.modeAuto) Ecrans.regler(page.e.nom, "mode=auto") }
                    Repeater {
                        model: page.e ? page.e.modes : []
                        LigneListe {
                            required property string modelData
                            width: resolutions.width; icone: "ecran"
                            nom: Ecrans.taille(modelData); etat: Ecrans.hertz(modelData)
                            choisie: page.e !== null && !page.e.modeAuto && Ecrans.meme(modelData, page.e.mode)
                            onActive: if (!choisie) Ecrans.regler(page.e.nom, "mode=" + modelData)
                        }
                    }
                }
            }
        }
    }
}
