pragma Singleton
import QtQuick
import Quickshell
import qs

// Ce que le système dit de lui-même, en lecture seule : la version du système en service (une « génération » de
// NixOS), le nombre de versions gardées, et la limite de charge de la batterie.
// La version vient du fichier d'état du service d'Igor (champs machine.generation et machine.generations) : c'est
// lui, et lui seul, qui lit /nix/var/nix/profiles. Sans le service, ou ailleurs que sous NixOS, la ligne s'efface.
Singleton {
    id: systeme
    readonly property var generation: Igor.machine && Igor.machine.generation && typeof Igor.machine.generation === "object" ? Igor.machine.generation : null
    // -1 : inconnue
    readonly property int courante: generation !== null && typeof generation.numero === "number" && generation.numero >= 0 ? Math.round(generation.numero) : -1
    // quand elle a été mise en place, en clair ("" : inconnu)
    readonly property string quand: courante < 0 ? "" : Theme.demo ? Demo.versionQuand : typeof generation.date === "number" && generation.date > 0 ? dire(generation.date) : ""
    // 0 : inconnu
    readonly property int gardees: Igor.machine && typeof Igor.machine.generations === "number" && Igor.machine.generations > 0 ? Math.round(Igor.machine.generations) : 0
    // 0 : inconnue ou sans limite
    readonly property int limiteCharge: Theme.demo ? 80 : (reel.item ? reel.item.limiteCharge : 0)
    readonly property var fr: Qt.locale("fr_FR")

    function dire(ms) {
        var d = new Date(ms), a = new Date();
        var jour = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
        var ecart = Math.round((jour(a) - jour(d)) / 86400000);
        if (ecart === 0) return "aujourd'hui " + Qt.formatTime(d, "HH:mm");
        if (ecart === 1) return "hier " + Qt.formatTime(d, "HH:mm");
        return d.toLocaleDateString(fr, a.getFullYear() === d.getFullYear() ? "d MMMM" : "d MMMM yyyy");
    }
    // ----- les mises à jour (« igor-maj ») -----
    // Le relevé vient du fichier d'état du service d'Igor (champ miseAJour), qui le lit lui-même dans un fichier du
    // système : la surcouche ne vérifie rien. Elle ne met rien à jour non plus : le bouton ouvre un terminal sur la
    // commande « igor-maj », qui montre ce qui change, demande confirmation, puis laisse le système demander le mot
    // de passe. La commande lancée est fixe, sans argument.
    readonly property bool majActive: Theme.demo || Quickshell.env("IGOR_MAJ") === "1"
    readonly property var maj: Theme.demo ? (Quickshell.env("IGOR_OUVRIR") === "volet-maj" ? Demo.miseAJourDisponible : Demo.miseAJour)   // (« volet-maj-pause » : le relevé « à jour », pendant la pause)
        : Igor.present && Igor.etat.miseAJour && typeof Igor.etat.miseAJour === "object" ? Igor.etat.miseAJour : null
    readonly property bool majVerifiee: maj !== null && typeof maj.verifie === "number"
    readonly property bool majDisponibles: maj !== null && typeof maj.depuis === "number"
    // Des entrées du verrou que le relevé n'a pas su vérifier : on ne dit alors jamais « À jour ».
    readonly property int majNonSuivies: maj !== null && typeof maj.nonSuivies === "number" && maj.nonSuivies > 0 ? Math.round(maj.nonSuivies) : 0
    // Pendant la pause du coupe-circuit, le relevé ne se fait pas (il sortirait hors tunnel).
    readonly property bool majEnPause: Theme.demo ? Quickshell.env("IGOR_OUVRIR") === "volet-maj-pause" : Igor.horsTunnel
    readonly property int majJours: majDisponibles ? Math.max(0, Math.floor((Igor.maintenant - maj.depuis) / 86400000)) : 0
    readonly property string majTitre: majDisponibles ? "Mises à jour disponibles" : majVerifiee && majNonSuivies === 0 && !majEnPause ? "À jour" : "Mises à jour"
    readonly property string majDetail: {
        var verifie = majVerifiee ? "Vérifié " + ilYA(maj.verifie) : "Jamais vérifié";
        if (majEnPause) verifie = "Vérification suspendue";
        if (!majDisponibles && majNonSuivies > 0) return (majNonSuivies === 1 ? "1 source non vérifiée" : majNonSuivies + " sources non vérifiées") + " · " + verifie;
        if (!majDisponibles) return verifie;
        return (majJours === 0 ? "Depuis aujourd'hui" : majJours === 1 ? "Depuis 1 jour" : "Depuis " + majJours + " jours") + " · " + verifie;
    }
    // Court, pour une ligne : « 5 min », « 3 h », « 2 j » ("" : inconnu).
    function ilYACourt(ms) {
        if (typeof ms !== "number") return "";
        var mn = Math.max(0, Math.round(((ms < 0 ? 0 : Igor.maintenant) - ms) / 60000));
        return mn < 1 ? "Maintenant" : mn < 60 ? mn + " min" : mn < 1440 ? Math.round(mn / 60) + " h" : Math.round(mn / 1440) + " j";
    }
    function ilYA(ms) {
        var s = Math.max(0, Math.round((Igor.maintenant - ms) / 1000));
        if (s < 90) return "à l'instant";
        if (s < 3600) return "il y a " + Math.round(s / 60) + " min";
        if (s < 172800) return "il y a " + Math.round(s / 3600) + " h";
        return "il y a " + Math.round(s / 86400) + " jours";
    }
    function mettreAJour() { if (!Theme.demo && majActive) Quickshell.execDetached(["igor-maj-terminal"]); }

    Loader { id: reel; active: !Theme.demo; source: "reel/SystemeReel.qml" }
}
