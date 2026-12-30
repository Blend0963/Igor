import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.composants
import qs.services
import qs.verre

// Le calque des panneaux : une seule fenêtre par écran, au-dessus de tout, qui n'existe que le temps d'un
// panneau. Un clic à côté ou Échap referme. Elle ne garde le clavier que tant qu'un panneau est ouvert.
// Avant de se montrer, elle prend une image de l'écran (CopieEcran) : c'est elle que le verre dévie.
PanelWindow {
    id: calque
    property int rang: 0
    readonly property string nomEcran: screen ? screen.name : ""
    readonly property string voulu: Bureau.porte(nomEcran, rang) ? Bureau.panneau : ""
    property bool pret: false
    readonly property string montre: pret ? voulu : ""

    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    color: "transparent"
    visible: montre !== "" || volet.visible || rapide.visible || lanceur.visible || aide.visible || heure.visible || surface.visible || machines.visible
    WlrLayershell.namespace: "igor-panneaux"
    WlrLayershell.layer: WlrLayer.Overlay
    // La fenêtre n'existe que le temps d'un panneau : elle prend le clavier tant qu'elle est là, pas plus.
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive

    // L'image ne se prend que calque absent (il se verrait lui-même), un instant après que les notifications
    // se sont effacées. Si elle tarde, le panneau s'ouvre sans elle : simple teinte, floutée par Hyprland.
    onVouluChanged: {
        if (voulu === "") { effacement.stop(); garde.stop(); pret = false; if (!visible) copie.voulue = false; return; }
        if (visible) pret = true;                                  // d'un panneau à l'autre : la même image
        else if (!pret && !effacement.running && !garde.running) effacement.restart();
    }
    onVisibleChanged: if (!visible) copie.voulue = false
    function montrerSans() { garde.stop(); if (!copie.prete) copie.voulue = false; pret = voulu !== ""; }
    Timer { id: effacement; interval: 45; onTriggered: if (copie.possible) { garde.restart(); copie.voulue = true; } else calque.montrerSans() }
    Timer { id: garde; interval: Theme.demo ? 4000 : 250; onTriggered: calque.montrerSans() }
    CopieEcran {
        id: copie
        anchors.fill: parent
        ecran: calque.screen
        onPreteChanged: if (prete && calque.voulu !== "") { garde.stop(); calque.pret = true; }
    }

    MouseArea { anchors.fill: parent; acceptedButtons: Qt.AllButtons; onClicked: Bureau.fermer() }

    FocusScope {
        anchors.fill: parent
        focus: true
        Keys.onEscapePressed: Bureau.fermer()

        Volet {
            id: volet
            copie: copie
            ouvert: calque.montre === "volet"
            x: Theme.marge                 // sous l'œil d'Igor ; les réglages rapides sont en face, à droite
            y: Theme.sousBarre
            width: 400
            // à la hauteur de son contenu, jusqu'au bas de l'écran ; toute la hauteur pour une conversation
            height: Math.min(parent.height - Theme.sousBarre - Theme.marge, conversation ? 100000 : hauteurVoulue)
        }
        Rapide {
            id: rapide
            copie: copie
            ouvert: calque.montre === "rapide"
            x: parent.width - width - Theme.marge
            y: Theme.sousBarre
            width: 388
            hauteurMax: parent.height - Theme.sousBarre - Theme.marge
        }
        Lanceur {
            id: lanceur
            copie: copie
            ouvert: calque.montre === "lanceur"
            x: Math.round((parent.width - width) / 2)
            y: Math.round(Math.min(190, parent.height * 0.2))
            width: 660
            hauteurMax: parent.height - y - 58 - 2 * bord - 8 - 40
        }
        Heure {
            id: heure
            copie: copie
            ouvert: calque.montre === "heure"
            x: Math.round((parent.width - width) / 2)
            y: Theme.sousBarre
            width: Math.min(1000, parent.width - 2 * Theme.marge)
            hauteurMax: parent.height - Theme.sousBarre - Theme.marge
            depart: Qt.rect((width - 170) / 2, Theme.barreHaut - Theme.sousBarre, 170, Theme.barreHauteur)
        }
        SurfaceMusique {
            id: surface
            copie: copie
            ouvert: calque.montre === "musique"
            width: Math.min(680, parent.width - 2 * Theme.marge)
            x: Math.round((parent.width - width) / 2)
            y: Theme.sousBarre
            depart: Bureau.depart.width > 0 ? Qt.rect(Bureau.depart.x - x, Bureau.depart.y - y, Bureau.depart.width, Bureau.depart.height) : Qt.rect(width / 2 + 104, Theme.barreHaut + 4 - Theme.sousBarre, 160, 30)
        }
        PanneauMachines {
            id: machines
            copie: copie
            ouvert: calque.montre === "machines"
            x: Math.round((parent.width - width) / 2)
            y: Theme.sousBarre
            width: Math.min(1180, parent.width - 40)
            hauteurMax: parent.height - Theme.sousBarre - Theme.marge
        }
        Aide {
            id: aide
            copie: copie
            ouvert: calque.montre === "aide"
            x: Math.round((parent.width - width) / 2)
            y: Theme.sousBarre
            width: Math.min(1180, parent.width - 40)
            hauteurMax: parent.height - Theme.sousBarre
        }
    }
}
