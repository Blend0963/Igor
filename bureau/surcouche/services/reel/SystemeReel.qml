import QtQuick
import Quickshell
import Quickshell.Io

// Lecture seule, par des commandes à arguments fixes : la surcouche ne change jamais de version elle-même
// (revenir en arrière se fait au démarrage, ou par le système avec son mot de passe).
Item {
    id: systeme
    property var versions: []
    property int courante: -1
    property int limiteCharge: 0
    readonly property var fr: Qt.locale("fr_FR")

    function rafraichir() { if (!liste.running) liste.running = true; if (!lien.running) lien.running = true; }
    Component.onCompleted: rafraichir()

    function quand(secondes) {
        var d = new Date(secondes * 1000), a = new Date();
        var jour = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
        var ecart = Math.round((jour(a) - jour(d)) / 86400000);
        if (ecart === 0) return "aujourd'hui " + Qt.formatTime(d, "HH:mm");
        if (ecart === 1) return "hier " + Qt.formatTime(d, "HH:mm");
        return d.toLocaleDateString(fr, a.getFullYear() === d.getFullYear() ? "d MMMM" : "d MMMM yyyy");
    }
    Process {
        id: liste
        command: ["find", "/nix/var/nix/profiles", "-maxdepth", "1", "-name", "system-*-link", "-printf", "%f %T@\\n"]
        stdout: StdioCollector {
            onStreamFinished: {
                var trouvees = [];
                var lignes = text.split("\n");
                for (var i = 0; i < lignes.length; i++) {
                    var m = /^system-(\d+)-link (\d+)/.exec(lignes[i]);
                    if (m) trouvees.push({ numero: parseInt(m[1]), quand: systeme.quand(parseInt(m[2])) });
                }
                trouvees.sort((a, b) => b.numero - a.numero);
                systeme.versions = trouvees.slice(0, 3);
            }
        }
    }
    Process {
        id: lien
        command: ["readlink", "/nix/var/nix/profiles/system"]
        stdout: StdioCollector {
            onStreamFinished: { var m = /^system-(\d+)-link/.exec(text.trim()); systeme.courante = m ? parseInt(m[1]) : -1; }
        }
    }

    // La limite de charge, telle que le noyau la montre (selon la machine : BAT1 ou BAT0).
    function lireLimite(texte) { var n = parseInt(texte); if (n > 0 && n < 100) limiteCharge = n; }
    FileView { path: "/sys/class/power_supply/BAT1/charge_control_end_threshold"; printErrors: false; onLoaded: systeme.lireLimite(text()) }
    FileView { path: "/sys/class/power_supply/BAT0/charge_control_end_threshold"; printErrors: false; onLoaded: systeme.lireLimite(text()) }
}
