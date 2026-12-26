import QtQuick
import Quickshell
import qs
import qs.composants
import qs.services

// Le lanceur : on tape, on choisit une application, ou l'on pose la question à Igor (Tab).
Panneau {
    id: lanceur
    rayon: 30
    bord: 16
    height: colonne.height + 2 * bord

    readonly property string texte: saisie.text.trim()
    readonly property var applis: ouvert || visible ? Applis.chercher(texte, 6) : []
    readonly property bool igor: Igor.present && texte !== ""
    readonly property int total: applis.length + (igor ? 1 : 0)
    property int choisi: 0
    onTexteChanged: choisi = 0

    onOuvertChanged: {
        if (!ouvert) return;
        saisie.text = Theme.demo && Bureau.demande === "lanceur" ? "bureau" : Bureau.amorce;
        Bureau.amorce = "";
        choisi = 0;
        saisie.forceActiveFocus();
    }
    function demanderIgor() { if (!igor) return; Bureau.amorce = texte; Bureau.ouvrir("volet"); }
    function valider(rang) {
        if (rang < applis.length) { var a = applis[rang]; Bureau.fermer(); Applis.lancer(a); }
        else demanderIgor();
    }

    Column {
        id: colonne
        width: parent.width

        Item {
            width: parent.width; height: 58
            Matiere { anchors.fill: parent; genre: "creux"; rayon: 22 }
            Oeil { id: oeil; x: 20; anchors.verticalCenter: parent.verticalCenter; taille: 24 }
            Texte {
                anchors.left: oeil.right; anchors.leftMargin: 14; anchors.verticalCenter: parent.verticalCenter
                visible: saisie.text === ""
                text: "Chercher, lancer, demander…"; color: Theme.muet
                font.pixelSize: 24; font.weight: Font.Light
            }
            TextInput {
                id: saisie
                anchors.left: oeil.right; anchors.leftMargin: 14
                anchors.right: parent.right; anchors.rightMargin: 20
                anchors.verticalCenter: parent.verticalCenter
                clip: true
                color: Theme.texte
                font.family: Theme.police; font.pixelSize: 24; font.weight: Font.Light
                renderType: Text.NativeRendering
                selectionColor: Theme.muet; selectedTextColor: Theme.texte
                maximumLength: 2000
                onAccepted: if (lanceur.total > 0) lanceur.valider(lanceur.choisi)
                Keys.onDownPressed: if (lanceur.total > 0) lanceur.choisi = (lanceur.choisi + 1) % lanceur.total
                Keys.onUpPressed: if (lanceur.total > 0) lanceur.choisi = (lanceur.choisi + lanceur.total - 1) % lanceur.total
                Keys.onTabPressed: lanceur.demanderIgor()
            }
        }

        Item { visible: lanceur.applis.length > 0; width: 1; height: 38; Etiquette { x: 14; y: 16; text: "Applications"; font.pixelSize: 11 } }
        Repeater {
            model: lanceur.applis
            Resultat {
                required property var modelData
                required property int index
                width: colonne.width
                choisi: lanceur.choisi === index
                titre: modelData.name
                detail: modelData.genericName || modelData.comment || "application"
                picto: modelData.picto || ""
                image: modelData.picto || !modelData.icon ? "" : Quickshell.iconPath(modelData.icon, true)
                touche: choisi ? "Entrée" : ""
                onSurvol: lanceur.choisi = index
                onActive: lanceur.valider(index)
            }
        }

        Item { visible: lanceur.igor; width: 1; height: 38; Etiquette { x: 14; y: 16; text: "Igor"; font.pixelSize: 11 } }
        Resultat {
            visible: lanceur.igor
            width: colonne.width
            choisi: lanceur.choisi === lanceur.applis.length
            titre: "Demander à Igor : « " + lanceur.texte + " »"
            detail: ""
            picto: "bulle"
            touche: "Tab"
            onSurvol: lanceur.choisi = lanceur.applis.length
            onActive: lanceur.demanderIgor()
        }
        Item {
            visible: lanceur.total === 0
            width: parent.width; height: 50
            Texte { x: 14; anchors.verticalCenter: parent.verticalCenter; color: Theme.doux; text: "Rien de ce nom." }
        }
        Item { width: 1; height: 4 }
    }

    component Resultat: Item {
        id: resultat
        property bool choisi: false
        property string titre: ""
        property string detail: ""
        property string picto: ""
        property string image: ""
        property string touche: ""
        signal active()
        signal survol()
        height: 50

        Rectangle {
            anchors.fill: parent; radius: 16; color: "white"
            opacity: resultat.choisi ? 0.08 : 0
            Behavior on opacity { NumberAnimation { duration: Theme.court } }
        }
        Item {
            id: rond
            x: 14; anchors.verticalCenter: parent.verticalCenter
            width: 32; height: 32
            Matiere { anchors.fill: parent; genre: "bosse"; rayon: 10 }
            Icone { anchors.centerIn: parent; taille: 16; nom: resultat.image === "" ? (resultat.picto || "grille") : ""; couleur: Theme.doux }
            Image { anchors.centerIn: parent; width: 20; height: 20; sourceSize: Qt.size(40, 40); visible: resultat.image !== ""; source: resultat.image; asynchronous: true }
        }
        Row {
            anchors.left: rond.right; anchors.leftMargin: 14
            anchors.right: clef.left; anchors.rightMargin: 10
            anchors.verticalCenter: parent.verticalCenter
            spacing: 8
            clip: true
            Texte { id: nom; text: resultat.titre; font.weight: Font.Medium; width: Math.min(implicitWidth, parent.width) }
            Texte { text: resultat.detail; color: Theme.doux; font.pixelSize: 13; anchors.baseline: nom.baseline; width: Math.max(0, Math.min(implicitWidth, parent.width - nom.width - 8)) }
        }
        Rectangle {
            id: clef
            visible: resultat.touche !== ""
            anchors.right: parent.right; anchors.rightMargin: 14; anchors.verticalCenter: parent.verticalCenter
            width: visible ? motClef.implicitWidth + 16 : 0; height: 20; radius: 8
            color: Qt.rgba(1, 1, 1, 0.07)
            Texte { id: motClef; anchors.centerIn: parent; text: resultat.touche; color: Theme.doux; font.family: Theme.chiffres; font.pixelSize: 11; font.weight: Font.Medium }
        }
        MouseArea { anchors.fill: parent; hoverEnabled: true; onPositionChanged: resultat.survol(); onClicked: resultat.active() }
    }
}
