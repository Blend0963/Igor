pragma Singleton
import QtQuick
import Quickshell

// Les jetons du bureau d'Igor (verre clair du croquis 223, relief doux du croquis 227) : un seul endroit pour les couleurs, les rayons, les polices
// et les durées. Les couleurs pleines viennent toutes d'ici ; quelques composants (Pile, Pastille, points d'espaces, Fond,
// Notifications) posent en plus des variantes à transparence de « texte » ou « ambre » que le Theme n'expose pas encore.
Singleton {
    // ----- modes -----
    // IGOR_DEMO=1 : toutes les sources sont remplacées par des données fictives (captures, banc d'essai).
    readonly property bool demo: Quickshell.env("IGOR_DEMO") === "1"
    // IGOR_SANS_ANIMATION=1 : tout apparaît d'un coup (machine lente, goût, captures).
    property bool animations: Quickshell.env("IGOR_SANS_ANIMATION") !== "1"
    // IGOR_VERRE=simple : pas de copie de l'écran ni de déviation, seulement une teinte que Hyprland floute (repli, économie).
    readonly property bool verreLiquide: Quickshell.env("IGOR_VERRE") !== "simple"
    // La seule durée de la surcouche : tout le reste en est une fraction ou un multiple.
    property int duree: 200
    readonly property int court: animations ? Math.round(duree * 0.6) : 0
    readonly property int moyen: animations ? duree : 0
    readonly property int long_: animations ? Math.round(duree * 1.25) : 0
    readonly property int lent: animations ? Math.round(duree * 2) : 0       // ce qui traverse : une notification
    readonly property int courbe: Easing.OutCubic

    // ----- couleurs -----
    readonly property color fond: "#272727"            // les fenêtres, mates et pleines
    readonly property color verreSombre: "#232221"     // le verre quand il n'y a pas de carte graphique
    readonly property color aplat: Qt.rgba(1, 1, 1, 0.10)        // un bouton rond, une glissière, une tuile
    readonly property color aplatDoux: Qt.rgba(1, 1, 1, 0.07)    // un bloc, un champ
    readonly property color aplatFort: Qt.rgba(1, 1, 1, 0.17)    // le choisi
    // Le relief : deux couleurs, en haut à gauche et en bas à droite (Matiere).
    readonly property var bosse: [Qt.rgba(1, 1, 1, 0.16), Qt.rgba(1, 1, 1, 0.055)]
    readonly property var gorge: [Qt.rgba(0, 0, 0, 0.24), Qt.rgba(0, 0, 0, 0.24)]
    readonly property var zone: [Qt.rgba(0, 0, 0, 0.17), Qt.rgba(0, 0, 0, 0.17)]
    readonly property var pleinRelief: ["#f6f2ea", "#d6d0c4"]
    readonly property var ambreRelief: ["#f0bd62", "#cf9638"]
    readonly property var ambreDoux: ["#5d4a2c", "#463823"]
    readonly property var danger: ["#54302f", "#3f2625"]
    readonly property var rien: [Qt.rgba(1, 1, 1, 0), Qt.rgba(1, 1, 1, 0)]
    readonly property color surDanger: "#ff9298"
    readonly property color plein: "#ece7de"           // allumé
    readonly property color surPlein: "#1b1a18"
    readonly property color texte: "#ece7de"
    readonly property color doux: "#b5afa5"
    readonly property color muet: "#8f897f"
    readonly property color ligne: Qt.rgba(1, 1, 1, 0.075)
    readonly property color rouge: "#e5323b"
    readonly property color rougeClair: "#ff6b73"
    readonly property color ambre: Qt.rgba(226 / 255, 169 / 255, 74 / 255, 1)
    readonly property color ambreClair: "#f0bd63"
    readonly property color surAmbre: "#1a1408"
    readonly property color vert: Qt.rgba(127 / 255, 199 / 255, 154 / 255, 1)
    // La musique, et elle seule (croquis 239).
    readonly property var violetRelief: ["#cdb4f3", "#9775d0"]
    readonly property color violet: "#c4a8ee"
    readonly property color violetSombre: "#9775d0"
    readonly property color surViolet: "#1c1230"
    readonly property color vertClair: "#9fcf9a"

    // ----- polices -----
    readonly property string police: "Barlow"
    readonly property string chiffres: "Rubik"

    // ----- la marque -----
    // « IGOR » à côté de l'œil, écrit comme au mur et sur l'autoradio : Barlow, graisse 500, en capitales, lettres
    // très espacées (0,42 em), gris doux. Sources : la signature du mur (cards/src/wall/toile/toile-invite.js,
    // « .entete .nom ») et celle de l'autoradio (igor-android, voiture-ecrans, « SignatureIgor »).
    readonly property string marque: "IGOR"
    readonly property string marquePolice: "Barlow"
    readonly property int marqueGraisse: Font.Medium
    readonly property real marqueInterlettrage: 0.42      // en em : à multiplier par la taille
    readonly property color marqueCouleur: doux

    // ----- mesures -----
    readonly property int marge: 14          // entre le bord de l'écran et la barre ou un panneau
    readonly property int barreHaut: 10
    readonly property int barreHauteur: 38
    readonly property int sousBarre: 58      // le haut des panneaux
    readonly property int rayonPanneau: 34
    readonly property int rayonCarte: 22
    readonly property int rayonTuile: 20
}
