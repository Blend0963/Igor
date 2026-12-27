pragma Singleton
import QtQuick
import Quickshell
import qs

// Le Wi-Fi (NetworkManager, par Quickshell), le Bluetooth (BlueZ) et l'état du tunnel (lecture seule : la
// surcouche ne monte ni ne coupe jamais le tunnel, c'est l'affaire du système).
Singleton {
    readonly property bool wifiPresent: Theme.demo || (reel.item !== null && reel.item.wifiPresent)
    readonly property bool wifi: Theme.demo ? demoWifi : (reel.item ? reel.item.wifi : false)
    readonly property string wifiDetail: Theme.demo ? (demoWifi ? "maison · très bon" : "éteint") : (reel.item ? reel.item.wifiDetail : "")
    readonly property bool bluetoothPresent: Theme.demo || (reel.item !== null && reel.item.bluetoothPresent)
    readonly property bool bluetooth: Theme.demo ? demoBluetooth : (reel.item ? reel.item.bluetooth : false)
    readonly property string bluetoothDetail: Theme.demo ? (demoBluetooth ? "casque relié" : "éteint") : (reel.item ? reel.item.bluetoothDetail : "")
    // tunnel : 1 monté (la maison a répondu récemment), 2 il essaie sans y arriver, 0 absent,
    // -1 inconnu (ni relevé du système ni outil) → la pastille et la tuile s'effacent
    readonly property int tunnel: Theme.demo ? (Quickshell.env("IGOR_OUVRIR") === "tunnel-essai" ? 2 : 1) : (reel.item ? reel.item.tunnel : -1)
    readonly property bool avion: Theme.demo ? demoAvion : (reel.item ? reel.item.avion : false)
    property bool demoWifi: true
    property bool demoBluetooth: true
    property bool demoAvion: false

    function basculerWifi() { if (Theme.demo) demoWifi = !demoWifi; else if (reel.item) reel.item.basculerWifi(); }
    function basculerBluetooth() { if (Theme.demo) demoBluetooth = !demoBluetooth; else if (reel.item) reel.item.basculerBluetooth(); }
    function basculerAvion() {
        if (Theme.demo) { demoAvion = !demoAvion; demoWifi = !demoAvion; demoBluetooth = !demoAvion; }
        else if (reel.item) reel.item.basculerAvion();
    }
    function rafraichir() { if (reel.item) reel.item.rafraichir(); }

    Loader { id: reel; active: !Theme.demo; source: "reel/ReseauReel.qml" }
}
