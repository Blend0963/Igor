import QtQuick
import qs
import qs.composants

// Un champ de formulaire : son nom au-dessus, la saisie en creux. Tab et Maj + Tab passent d'un champ à l'autre.
Item {
    id: saisie
    property string nom: ""
    property alias texte: champ.text
    property bool faux: false
    signal valide()
    function prendre() { champ.forceActiveFocus(); champ.cursorPosition = champ.text.length; }
    height: 66
    Etiquette { x: 4; text: saisie.nom; color: saisie.faux ? Theme.rougeClair : Theme.doux }
    Matiere { y: 24; width: parent.width; height: 42; genre: "creux"; rayon: 21 }
    TextInput {
        id: champ
        x: 18; y: 24; width: parent.width - 36; height: 42
        verticalAlignment: TextInput.AlignVCenter
        activeFocusOnTab: true
        clip: true
        cursorDelegate: Curseur {}
        color: Theme.texte
        font.family: Theme.police; font.pixelSize: 15
        renderType: Text.NativeRendering
        selectionColor: Theme.muet; selectedTextColor: Theme.texte
        maximumLength: 254
        inputMethodHints: Qt.ImhNoPredictiveText | Qt.ImhNoAutoUppercase
        onAccepted: saisie.valide()
    }
}
