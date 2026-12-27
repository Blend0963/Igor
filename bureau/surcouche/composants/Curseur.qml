import QtQuick
import qs

// Le curseur de saisie : un trait d'ambre, qui clignote.
Rectangle {
    id: curseur
    width: 2; radius: 1
    color: Theme.ambre
    visible: parent && parent.cursorVisible !== undefined ? parent.cursorVisible : true
    SequentialAnimation on opacity {
        running: curseur.visible && Theme.animations
        loops: Animation.Infinite
        PauseAnimation { duration: 550 }
        NumberAnimation { to: 0; duration: 90 }
        PauseAnimation { duration: 400 }
        NumberAnimation { to: 1; duration: 90 }
    }
}
