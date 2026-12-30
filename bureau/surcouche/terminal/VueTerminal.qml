import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.composants
import qs.services
import "../services/poste.js" as Regles

// L'espace « Terminal » (croquis 237) : les onglets au-dessus, les machines à gauche, la machine ou Igor à droite, les
// fichiers dessous. Au milieu, un trou : c'est la vraie fenêtre du terminal (foot, tmux), que Hyprland y pose. Cette
// vue est SOUS les fenêtres (calque « bottom ») : elle ne peut ni recouvrir le terminal, ni lire ce qui s'y tape.
PanelWindow {
    id: vue
    property int rang: 0
    readonly property bool voulue: Poste.la && (Poste.ecran === "*" ? rang === 0 : screen !== null && Poste.ecran === screen.name)
    readonly property var m: Regles.mesures()
    readonly property var trou: Regles.trou(width, height)
    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    color: "transparent"
    visible: voulue
    WlrLayershell.namespace: "igor-terminal"
    WlrLayershell.layer: WlrLayer.Bottom
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.OnDemand

    FocusScope {
        anchors.fill: parent
        focus: true
        Keys.onEscapePressed: Poste.versTerminal()

        ListeMachines { x: vue.m.marge; y: vue.m.haut; width: vue.m.gauche; height: parent.height - y - vue.m.marge }

        Cadre {
            x: vue.trou.x; y: vue.m.haut
            width: vue.trou.largeur; height: vue.m.onglets + vue.trou.hauteur + vue.m.gestes
            BarreOnglets { width: parent.width; height: 48 }
            // Derrière le terminal : ce qu'on voit quand sa fenêtre est fermée.
            Column {
                visible: Poste.etat === null || !Poste.etat.fenetre
                anchors.centerIn: parent
                spacing: 14
                Texte { anchors.horizontalCenter: parent.horizontalCenter; text: Poste.etat === null ? "Service du terminal arrêté" : "Terminal fermé"; color: Theme.doux }
                Bouton { visible: Poste.etat !== null; anchors.horizontalCenter: parent.horizontalCenter; texte: "Ouvrir le terminal"; onActive: Poste.montrer() }
            }
            BarreGestes { y: parent.height - height; width: parent.width; height: 52 }
        }

        ListeFichiers { x: vue.trou.x; y: parent.height - vue.m.marge - height; width: vue.trou.largeur; height: vue.m.fichiers }

        Cadre {
            id: droite
            x: parent.width - vue.m.marge - width; y: vue.m.haut
            width: vue.m.droite; height: parent.height - y - vue.m.marge
            component Page: Loader {
                property string nom: ""
                anchors.fill: parent
                active: Poste.droite === nom && Poste.etat !== null
            }
            Page { nom: "machine"; sourceComponent: ColonneMachine {} }
            Page { nom: "igor"; sourceComponent: ColonneIgor {} }
            Page { nom: "procedures"; sourceComponent: ColonneProcedures {} }
            Page { nom: "fichier"; sourceComponent: ColonneFichier {} }
            Page { nom: "formulaire"; sourceComponent: ColonneFormulaire {} }
            Loader { anchors.fill: parent; active: ["confirmer", "fermer", "retirer"].indexOf(Poste.droite) >= 0; sourceComponent: ColonneQuestion {} }
        }
    }
}
