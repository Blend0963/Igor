import QtQuick
import Quickshell
import Quickshell.Io

// La limite de charge de la batterie, telle que le noyau la montre (selon la machine : BAT1 ou BAT0).
// Lecture seule. (La version du système, elle, vient du service d'Igor : voir Systeme.qml.)
Item {
    id: systeme
    property int limiteCharge: 0
    function lireLimite(texte) { var n = parseInt(texte); if (n > 0 && n < 100) limiteCharge = n; }
    FileView { path: "/sys/class/power_supply/BAT1/charge_control_end_threshold"; printErrors: false; onLoaded: systeme.lireLimite(text()) }
    FileView { path: "/sys/class/power_supply/BAT0/charge_control_end_threshold"; printErrors: false; onLoaded: systeme.lireLimite(text()) }
}
