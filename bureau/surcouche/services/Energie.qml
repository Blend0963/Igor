pragma Singleton
import QtQuick
import Quickshell
import qs

// La batterie (UPower) et le profil d'énergie (power-profiles-daemon, par UPower).
Singleton {
    readonly property bool batterie: Theme.demo || (reel.item !== null && reel.item.batterie)
    readonly property int pourcent: Theme.demo ? 72 : (reel.item ? reel.item.pourcent : 0)
    readonly property bool enCharge: Theme.demo ? false : (reel.item ? reel.item.enCharge : false)
    readonly property int reste: Theme.demo ? 20400 : (reel.item ? reel.item.reste : 0)      // secondes, 0 : inconnu
    readonly property int profil: Theme.demo ? demoProfil : (reel.item ? reel.item.profil : -1)   // 0 économie, 1 équilibré, 2 performance
    readonly property bool performance: Theme.demo || (reel.item !== null && reel.item.performance)
    property int demoProfil: 1

    readonly property string resume: {
        if (!batterie) return "";
        var t = pourcent + " %";
        if (enCharge) return t + ", en charge";
        if (reste > 60) t += ", environ " + Math.floor(reste / 3600) + " h " + ("0" + Math.floor(reste % 3600 / 60)).slice(-2);
        return t;
    }
    function reglerProfil(rang) { if (Theme.demo) demoProfil = rang; else if (reel.item) reel.item.reglerProfil(rang); }

    Loader { id: reel; active: !Theme.demo; source: "reel/EnergieReel.qml" }
}
