import QtQuick
import qs

// Le champ de saisie, une pilule en creux, avec son bouton rond à droite (dedans, ou à part : `separe`). Le texte saisi reste du texte brut.
// Avec `micro`, le bouton devient un micro tant que le champ est vide : enfoncé = `voixDebut`, relâché =
// `voixFin` (c'est le volet qui décide quoi en faire : un clic, ou une touche tenue).
Item {
    id: champ
    property alias texte: saisie.text
    property string invite: ""
    property string icone: "envoi"
    property bool actif: true
    property bool micro: false
    property bool separe: false
    property bool ecoute: false
    property bool secret: false        // un mot de passe : des points à la place des lettres
    property bool montre: false        // … sauf si l'on demande à le voir
    readonly property bool vide: saisie.text.trim() === ""
    signal valide(string texte)
    signal voixDebut()
    signal voixFin()
    function prendre() { saisie.forceActiveFocus(); }
    function poser(t) { saisie.text = t; saisie.cursorPosition = t.length; }
    function vider() { saisie.text = ""; }
    height: 46

    Matiere { width: parent.width - (champ.separe ? rond.width + 10 : 0); height: parent.height; genre: "creux"; rayon: 23 }
    Texte {
        anchors.left: parent.left; anchors.leftMargin: 22      // le curseur, à 18, ne mord pas la première lettre
        anchors.verticalCenter: parent.verticalCenter
        text: champ.invite
        color: Theme.doux
        visible: saisie.text === ""
    }
    TextInput {
        id: saisie
        anchors.left: parent.left; anchors.leftMargin: 18
        anchors.right: rond.left; anchors.rightMargin: champ.separe ? 24 : 10
        anchors.verticalCenter: parent.verticalCenter
        clip: true
        cursorDelegate: Curseur {}
        color: Theme.texte
        font.family: Theme.police
        font.pixelSize: 15
        renderType: Text.NativeRendering
        selectionColor: Theme.muet
        selectedTextColor: Theme.texte
        maximumLength: 2000
        echoMode: champ.secret && !champ.montre ? TextInput.Password : TextInput.Normal
        passwordCharacter: "•"
        inputMethodHints: champ.secret ? Qt.ImhSensitiveData | Qt.ImhNoPredictiveText | Qt.ImhNoAutoUppercase : Qt.ImhNone
        enabled: champ.actif
        onAccepted: if (text.trim() !== "") champ.valide(champ.secret ? text : text.trim())
    }
    Item {
        id: rond
        width: champ.separe ? 44 : 34; height: width
        anchors.right: parent.right; anchors.rightMargin: champ.separe ? 0 : 6
        anchors.verticalCenter: parent.verticalCenter
        scale: zone.pressed ? 0.94 : 1
        Behavior on scale { NumberAnimation { duration: Theme.court } }
        Matiere { anchors.fill: parent; rayon: rond.width / 2; petit: !champ.separe; presse: zone.pressed }
        Rectangle { anchors.fill: parent; radius: rond.width / 2; color: Theme.rouge; opacity: champ.ecoute ? 0.22 : 0; Behavior on opacity { NumberAnimation { duration: Theme.court } } }
        Icone {
            anchors.centerIn: parent; taille: champ.separe ? 20 : 18
            nom: champ.micro && champ.vide ? "micro" : champ.icone
            couleur: champ.ecoute ? Theme.rougeClair : !champ.vide || champ.micro ? Theme.texte : Theme.doux
        }
        MouseArea {
            id: zone
            property bool parle: false
            anchors.fill: parent
            onPressed: if (champ.micro && champ.vide) { parle = true; champ.voixDebut(); }
            onReleased: if (parle) { parle = false; champ.voixFin(); }
            onCanceled: if (parle) { parle = false; champ.voixFin(); }
            onClicked: if (!champ.vide) champ.valide(champ.secret ? saisie.text : saisie.text.trim()); else if (!champ.micro) champ.prendre()
        }
    }
}
