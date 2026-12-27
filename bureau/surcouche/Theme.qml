pragma Singleton
import QtQuick
import Quickshell

// Les jetons de la matière d'Igor (croquis 214 à 216) : un seul endroit pour les couleurs, les rayons, les polices
// et les durées. Rien d'autre dans la surcouche n'écrit une couleur en dur.
Singleton {
    // ----- modes -----
    // IGOR_DEMO=1 : toutes les sources sont remplacées par des données fictives (captures, banc d'essai).
    readonly property bool demo: Quickshell.env("IGOR_DEMO") === "1"
    // IGOR_SANS_ANIMATION=1 : tout apparaît d'un coup (machine lente, goût, captures).
    property bool animations: Quickshell.env("IGOR_SANS_ANIMATION") !== "1"
    // La seule durée de la surcouche : tout le reste en est une fraction ou un multiple.
    property int duree: 200
    readonly property int court: animations ? Math.round(duree * 0.6) : 0
    readonly property int moyen: animations ? duree : 0
    readonly property int long_: animations ? Math.round(duree * 1.25) : 0
    readonly property int courbe: Easing.OutCubic

    // ----- couleurs -----
    readonly property color fond: "#202020"
    readonly property color bosseHaut: "#343434"
    readonly property color bosseBas: "#292929"
    readonly property color creux: "#171717"
    readonly property color texte: "#ece7de"
    readonly property color doux: "#a29c92"
    readonly property color muet: "#6f6a62"
    readonly property color ligne: Qt.rgba(1, 1, 1, 0.075)
    readonly property color rouge: "#e5323b"
    readonly property color rougeClair: "#ff5a63"
    readonly property color ambre: Qt.rgba(226 / 255, 169 / 255, 74 / 255, 1)
    readonly property color ambreClair: "#f0bd63"
    readonly property color ambreSombre: "#c98f33"
    readonly property color surAmbre: "#1a1408"
    readonly property color vert: Qt.rgba(127 / 255, 199 / 255, 154 / 255, 1)
    readonly property color vertClair: "#9fcf9a"
    readonly property color jauge: Qt.rgba(236 / 255, 231 / 255, 222 / 255, 0.75)
    readonly property color ombre: Qt.rgba(0, 0, 0, 0.52)
    readonly property color lueur: Qt.rgba(1, 1, 1, 0.055)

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
    readonly property int marge: 10          // entre le bord de l'écran et la barre ou un panneau
    readonly property int barreHaut: 8
    readonly property int barreHauteur: 42
    readonly property int sousBarre: 58      // le haut des panneaux
    readonly property int rayonPanneau: 28
    readonly property int rayonCarte: 20
    readonly property int rayonTuile: 18
}
