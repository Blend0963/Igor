import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Networking
import Quickshell.Bluetooth

Item {
    id: reseau
    // ----- Wi-Fi -----
    readonly property var cartes: Networking.devices.values.filter(d => d.type === DeviceType.Wifi)
    readonly property bool wifiPresent: Networking.backend !== NetworkBackendType.None && cartes.length > 0
    readonly property bool wifi: Networking.wifiEnabled
    readonly property bool wifiRelie: cartes.some(d => d.connected)
    readonly property string wifiDetail: !wifi ? "éteint" : wifiRelie ? "relié" : "non relié"
    function basculerWifi() { Networking.wifiEnabled = !Networking.wifiEnabled; }

    // ----- Bluetooth -----
    readonly property var adaptateur: Bluetooth.defaultAdapter
    readonly property bool bluetoothPresent: adaptateur !== null
    readonly property bool bluetooth: adaptateur !== null && adaptateur.enabled
    readonly property int relies: adaptateur ? adaptateur.devices.values.filter(d => d.connected).length : 0
    readonly property string bluetoothDetail: !bluetooth ? "éteint" : relies === 0 ? "aucun appareil" : relies === 1 ? "1 appareil relié" : relies + " appareils reliés"
    function basculerBluetooth() { if (adaptateur) adaptateur.enabled = !adaptateur.enabled; }

    // ----- mode avion : toutes les radios coupées -----
    readonly property bool avion: (wifiPresent || bluetoothPresent) && !wifi && !bluetooth
    function basculerAvion() {
        var couper = !avion;
        if (wifiPresent) Networking.wifiEnabled = !couper;
        if (adaptateur) adaptateur.enabled = !couper;
    }

    // ----- le tunnel -----
    // D'abord le relevé du système (unité « igor-tunnel-etat », module NixOS) : un petit fichier de /run, lisible de
    // tous, qui dit « monte » (la maison a répondu il y a moins de 200 s) ou « essai ». La surcouche n'appelle jamais
    // « wg ». Sans ce relevé (ou s'il a plus de 30 s), l'ancienne mesure, plus pauvre : NetworkManager voit-il une
    // interface de tunnel en service (cela ne dit pas que la maison répond).
    property string releve: ""          // "monte", "essai", ou "" : pas de relevé frais
    property int interfaceVue: -1
    readonly property int tunnel: releve === "monte" ? 1 : releve === "essai" ? 2 : interfaceVue
    function lireReleve(texte) {
        var etat = "", quand = 0, lignes = String(texte).split("\n");
        for (var i = 0; i < lignes.length && i < 8; i++) {
            var m = /^(etat|releve)=([a-z0-9]{1,12})$/.exec(lignes[i]);
            if (m && m[1] === "etat") etat = m[2];
            if (m && m[1] === "releve") quand = parseInt(m[2]);
        }
        releve = (etat === "monte" || etat === "essai") && Math.abs(Date.now() / 1000 - quand) < 30 ? etat : "";
    }
    FileView {
        id: fichierReleve
        path: "/run/igor-tunnel-etat/etat"
        printErrors: false
        onLoaded: reseau.lireReleve(text())
        onLoadFailed: reseau.releve = ""
    }
    Timer { interval: 5000; running: true; repeat: true; onTriggered: fichierReleve.reload() }
    function rafraichir() { if (!sonde.running) sonde.running = true; }
    Process {
        id: sonde
        command: ["nmcli", "-t", "-f", "TYPE,STATE", "device"]
        stdout: StdioCollector {
            onStreamFinished: {
                var monte = false;
                var lignes = text.split("\n");
                for (var i = 0; i < lignes.length; i++) {
                    var champs = lignes[i].split(":");
                    if ((champs[0] === "wireguard" || champs[0] === "tun" || champs[0] === "vpn")
                        && champs.length > 1 && (champs[1].indexOf("connect") === 0 && champs[1].indexOf("connecting") !== 0 || champs[1] === "unmanaged"))
                        monte = true;
                }
                reseau.interfaceVue = monte ? 1 : 0;
            }
        }
        onExited: (code, statut) => { if (code !== 0) reseau.interfaceVue = -1; }
    }
    Timer { interval: 15000; running: true; repeat: true; triggeredOnStart: true; onTriggered: reseau.rafraichir() }
}
