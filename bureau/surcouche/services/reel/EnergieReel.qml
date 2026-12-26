import QtQuick
import Quickshell
import Quickshell.Services.UPower

Item {
    readonly property var pile: UPower.displayDevice
    readonly property bool batterie: pile !== null && pile.ready && pile.isLaptopBattery
    readonly property int pourcent: batterie ? Math.round(pile.percentage * 100) : 0
    readonly property bool enCharge: batterie && (pile.state === UPowerDeviceState.Charging || pile.state === UPowerDeviceState.FullyCharged || pile.state === UPowerDeviceState.PendingCharge)
    readonly property int reste: batterie ? Math.round(pile.timeToEmpty) : 0
    readonly property int profil: PowerProfiles.profile === PowerProfile.PowerSaver ? 0 : PowerProfiles.profile === PowerProfile.Performance ? 2 : 1
    readonly property bool performance: PowerProfiles.hasPerformanceProfile

    function reglerProfil(rang) {
        if (rang === 2 && !performance) return;
        PowerProfiles.profile = rang === 0 ? PowerProfile.PowerSaver : rang === 2 ? PowerProfile.Performance : PowerProfile.Balanced;
    }
}
