import QtQuick
import Quickshell
import Quickshell.Io
import "../systeme.js" as Regles

// La limite de charge de la batterie, telle que le noyau la montre (selon la machine : BAT1 ou BAT0), la version de NixOS
// (relue quand le volet s'ouvre : une mise à jour la change) et celle du noyau en marche.
// Lecture seule. (Le numéro de version du système, lui, vient du service d'Igor : voir Systeme.qml.)
Item {
    id: systeme
    property int limiteCharge: 0
    function lireLimite(texte) { var n = parseInt(texte); if (n > 0 && n < 100) limiteCharge = n; }
    property string nixos: ""
    property string noyau: ""
    function relire() { os.reload(); }
    FileView { id: os; path: "/etc/os-release"; printErrors: false; onLoaded: systeme.nixos = Regles.nixos(text()) }
    FileView { path: "/proc/sys/kernel/osrelease"; printErrors: false; onLoaded: systeme.noyau = Regles.noyau(text()) }
    FileView { path: "/sys/class/power_supply/BAT1/charge_control_end_threshold"; printErrors: false; onLoaded: systeme.lireLimite(text()) }
    FileView { path: "/sys/class/power_supply/BAT0/charge_control_end_threshold"; printErrors: false; onLoaded: systeme.lireLimite(text()) }
}
