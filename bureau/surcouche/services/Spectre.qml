pragma Singleton
import QtQuick
import Quickshell
import qs
import "musique.js" as Regles

// Le spectre, montré par la seule pastille de la barre (une par écran). Le son sort du PC : cava le mesure. Il sort d'ailleurs : une animation sobre, sans
// mesure. Rien ne tourne quand rien ne joue, quand personne ne le montre, écran verrouillé, sans animations ou en économie d'énergie.
Singleton {
    id: spectre
    property int regards: 0                 // combien de spectres sont à l'écran
    readonly property bool vivant: Musique.joue && regards > 0 && Theme.animations && Energie.profil !== 0
    readonly property bool mesure: vivant && Musique.sonIci && cava.item !== null
    property real temps: 2.6                // l'heure du dessin ; à l'arrêt, une image fixe
    property var mesures: null
    onMesureChanged: if (!mesure) mesures = null
    function hauteur(i, n) { return !Musique.joue ? 0.05 : mesures ? Regles.mesuree(mesures, i, n) : Regles.dessinee(i, temps); }
    Timer { interval: 40; repeat: true; running: spectre.vivant && !spectre.mesures && !Theme.demo; onTriggered: spectre.temps += 0.04 }
    Loader { id: cava; active: !Theme.demo; source: "reel/Cava.qml"
        onLoaded: { item.voulu = Qt.binding(() => spectre.vivant && Musique.sonIci); item.lu.connect(m => { if (spectre.mesure) spectre.mesures = m; }); } }
}
