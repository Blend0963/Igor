pragma Singleton
import QtQuick
import Quickshell
import qs

// L'état de la surcouche : quel panneau est ouvert, sur quel écran, et l'indicateur de volume ou de luminosité.
Singleton {
    id: bureau
    readonly property var panneaux: ["volet", "rapide", "lanceur", "aide", "heure", "machines", "musique"]
    property string panneau: ""
    property string ecran: ""              // nom de l'écran qui porte les panneaux ("" : le premier)
    property string page: ""               // la page des réglages rapides à montrer à l'ouverture ("whonix"), une seule fois
    property rect depart: Qt.rect(0, 0, 0, 0)      // d'où naît la surface de la musique : sa pastille, dans l'écran
    property string amorce: ""             // texte à poser dans le lanceur ou le volet à l'ouverture

    function ouvrir(nom) { if (panneaux.indexOf(nom) < 0) return; if (nom !== "rapide") page = ""; panneau = nom; }
    function fermer() { page = ""; panneau = ""; }
    function basculer(nom) { if (panneau === nom) fermer(); else ouvrir(nom); }
    function porte(nomEcran, rang) { return ecran === "" ? rang === 0 : ecran === nomEcran; }

    // ----- l'indicateur -----
    property string indicGenre: "volume"   // "volume" ou "luminosite"
    property bool indicVisible: false
    function montrer(genre) {
        if (panneau === "rapide") return;  // les glissières sont déjà sous les yeux
        indicGenre = genre;
        indicVisible = true;
        repli.restart();
    }
    Timer { id: repli; interval: 1600; onTriggered: bureau.indicVisible = false }

    // Mode démonstration : IGOR_OUVRIR choisit ce qui est ouvert au lancement (pour les captures).
    readonly property string demande: Theme.demo ? (Quickshell.env("IGOR_OUVRIR") || "") : ""
    Component.onCompleted: {
        if (["conversation", "voix", "reglage", "volet-fil", "volet-fils", "volet-maj", "volet-maj-pause", "volet-parle", "volet-compose", "volet-compose-haut"].indexOf(demande) >= 0) ouvrir("volet");
        else if (demande.indexOf("lanceur-") === 0) ouvrir("lanceur");
        else if (demande === "rapide-wifi" || demande === "rapide-wifi-cle" || demande === "rapide-bluetooth" || demande === "rapide-whonix" || demande === "rapide-tunnel" || demande === "rapide-ecrans" || demande === "rapide-ecrans-essai" || demande === "rapide-ecrans-trois" || demande === "rapide-son" || demande === "rapide-hors-tunnel") ouvrir("rapide");
        else if (demande === "indicateur") { indicVisible = true; }
        else ouvrir(demande);
    }
}
