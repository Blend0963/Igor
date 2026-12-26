import QtQuick
import qs

// Le champ de saisie en gorge, avec son bouton rond à droite. Le texte saisi reste du texte brut.
Item {
    id: champ
    property alias texte: saisie.text
    property string invite: ""
    property string icone: "envoi"
    property bool actif: true
    signal valide(string texte)
    function prendre() { saisie.forceActiveFocus(); }
    function vider() { saisie.text = ""; }
    height: 52

    Matiere { anchors.fill: parent; genre: "creux"; rayon: 26 }
    Texte {
        anchors.left: parent.left; anchors.leftMargin: 22
        anchors.verticalCenter: parent.verticalCenter
        text: champ.invite
        color: Theme.muet
        visible: saisie.text === ""
    }
    TextInput {
        id: saisie
        anchors.left: parent.left; anchors.leftMargin: 22
        anchors.right: rond.left; anchors.rightMargin: 10
        anchors.verticalCenter: parent.verticalCenter
        clip: true
        color: Theme.texte
        font.family: Theme.police
        font.pixelSize: 15
        renderType: Text.NativeRendering
        selectionColor: Theme.muet
        selectedTextColor: Theme.texte
        maximumLength: 2000
        enabled: champ.actif
        onAccepted: if (text.trim() !== "") champ.valide(text.trim())
    }
    Item {
        id: rond
        width: 38; height: 38
        anchors.right: parent.right; anchors.rightMargin: 7
        anchors.verticalCenter: parent.verticalCenter
        scale: zone.pressed ? 0.94 : 1
        Behavior on scale { NumberAnimation { duration: Theme.court } }
        Matiere { anchors.fill: parent; genre: "bosse"; rayon: 19; enfonce: zone.pressed ? 1 : 0 }
        Icone { anchors.centerIn: parent; nom: champ.icone; taille: 18; couleur: saisie.text.trim() !== "" ? Theme.texte : Theme.doux }
        MouseArea { id: zone; anchors.fill: parent; onClicked: if (saisie.text.trim() !== "") champ.valide(saisie.text.trim()); else champ.prendre() }
    }
}
