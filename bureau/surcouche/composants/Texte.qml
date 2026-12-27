import QtQuick
import qs

// Le texte de la surcouche : toujours du texte brut (jamais de balisage interprété), police d'Igor.
Text {
    textFormat: Text.PlainText
    color: Theme.texte
    font.family: Theme.police
    font.pixelSize: 15
    renderType: Text.NativeRendering
    elide: Text.ElideRight
    Behavior on color { ColorAnimation { duration: Theme.court } }
}
