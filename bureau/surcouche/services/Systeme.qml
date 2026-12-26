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
    Loader { id: reel; active: !Theme.demo; source: "reel/SystemeReel.qml" }
}
