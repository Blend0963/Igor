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
    readonly property string wifiNom: { var r = wifiReseaux.find(x => x.relie); return r ? r.nom : ""; }
    readonly property string wifiDetail: !wifi ? "Désactivé" : wifiRelie ? wifiNom || "Connecté" : "Déconnecté"
    function basculerWifi() { Networking.wifiEnabled = !Networking.wifiEnabled; }

    // ----- le câble -----
    readonly property var prises: Networking.devices.values.filter(d => d.type === DeviceType.Wired && d.nmManaged && (d.hasLink || d.connected))
    readonly property bool cableBranche: prises.length > 0
    readonly property bool cable: prises.some(d => d.connected)
    readonly property bool cableEnCours: !cable && prises.some(d => d.state === ConnectionState.Connecting)
    function basculerCable() {
        // Couper vaut aussi pour une prise qui cherche encore son adresse : sinon elle se relierait juste après.
        var couper = cable || cableEnCours;
        prises.forEach(d => {
            if (couper) { if (d.state === ConnectionState.Connected || d.state === ConnectionState.Connecting) d.disconnect(); }
            else if (d.network && !d.connected) d.network.connect();
        });
    }

    // ----- Bluetooth -----
    readonly property var adaptateur: Bluetooth.defaultAdapter
    readonly property bool bluetoothPresent: adaptateur !== null
    readonly property bool bluetooth: adaptateur !== null && adaptateur.enabled
    readonly property int relies: adaptateur ? adaptateur.devices.values.filter(d => d.connected).length : 0
    readonly property string btNom: { var a = btAppareils.find(x => x.relie); return a ? a.nom : ""; }
    readonly property string bluetoothDetail: !bluetooth ? "Désactivé" : relies === 0 ? "Aucun appareil" : relies === 1 ? btNom || "1 appareil" : relies + " appareils"
    function basculerBluetooth() { if (adaptateur) adaptateur.enabled = !adaptateur.enabled; }

    // ----- la liste des réseaux (croquis 220) -----
    readonly property var carte: cartes.length > 0 ? cartes[0] : null
    property string wifiErreur: ""
    property string wifiEchec: ""       // le réseau qui vient d'échouer : son mot de passe est redemandé, même connu
    property var cible: null            // le réseau qu'on est en train de relier
    readonly property var wifiReseaux: {
        if (!carte || !wifi) return [];
        var vus = {}, liste = [], tous = carte.networks.values;
        for (var i = 0; i < tous.length; i++) {
            var r = tous[i], nom = String(r.name || "");
            if (nom === "" || nom.length > 64) continue;
            var s = Number(r.signalStrength) || 0;
            if (s > 1) s = s / 100;
            var force = s <= 0 ? 0 : s > 0.75 ? 4 : s > 0.5 ? 3 : s > 0.25 ? 2 : 1;
            var u = { nom: nom, force: force, ferme: r.security !== WifiSecurityType.Open && r.security !== WifiSecurityType.Owe,
                      entreprise: entreprise(r.security), relie: r.connected, connu: r.known, enCours: r.stateChanging };
            if (vus[nom] !== undefined) { if (liste[vus[nom]].force < force && !liste[vus[nom]].relie) liste[vus[nom]] = u; continue; }
            vus[nom] = liste.length; liste.push(u);
        }
        liste.sort((a, b) => (b.relie - a.relie) || (b.force - a.force) || a.nom.localeCompare(b.nom));
        return liste.slice(0, 40);
    }
    function entreprise(s) {
        return [WifiSecurityType.Wpa3SuiteB192, WifiSecurityType.Wpa2Eap, WifiSecurityType.WpaEap, WifiSecurityType.DynamicWep, WifiSecurityType.Leap].indexOf(s) >= 0;
    }
    function reseauNomme(nom) {
        if (!carte) return null;
        var tous = carte.networks.values;
        for (var i = 0; i < tous.length; i++) if (tous[i].name === nom) return tous[i];
        return null;
    }
    // Le mot de passe va tout droit à NetworkManager : jamais gardé, jamais écrit.
    function wifiRelier(nom, motDePasse) {
        var r = reseauNomme(nom);
        if (!r) return;
        wifiErreur = ""; wifiEchec = "";
        cible = r;
        if (motDePasse !== undefined && motDePasse !== "") r.connectWithPsk(motDePasse); else r.connect();
    }
    function wifiCouper(nom) { var r = reseauNomme(nom); if (r) r.disconnect(); }
    function wifiOublier(nom) { var r = reseauNomme(nom); if (r) r.forget(); }
    function wifiChercher(oui) { if (carte) carte.scannerEnabled = oui; }
    Connections {
        target: reseau.cible
        ignoreUnknownSignals: true
        function onConnectionFailed(raison) { reseau.wifiEchec = reseau.cible.name; reseau.wifiErreur = "La connexion à « " + reseau.cible.name + " » a échoué."; }
        function onConnectedChanged() { if (reseau.cible && reseau.cible.connected) reseau.wifiErreur = ""; }
    }

    // ----- la liste des appareils Bluetooth (croquis 220) -----
    property string aRelier: ""         // un appareil qu'on appaire : il sera relié dès que c'est fait
    function pictoDe(icone) {
        var i = String(icone || "");
        if (i.indexOf("head") >= 0) return "casque";
        if (i.indexOf("mouse") >= 0) return "souris";
        if (i.indexOf("keyboard") >= 0) return "clavier";
        if (i.indexOf("phone") >= 0) return "mobile";
        if (i.indexOf("audio") >= 0 || i.indexOf("speaker") >= 0) return "enceinte";
        if (i.indexOf("computer") >= 0 || i.indexOf("video") >= 0) return "ecran";
        return "bluetooth";
    }
    readonly property var btAppareils: {
        if (!adaptateur || !bluetooth) return [];
        var liste = [], tous = adaptateur.devices.values;
        for (var i = 0; i < tous.length; i++) {
            var d = tous[i], nom = String(d.name || d.deviceName || "");
            if (nom === "" || nom === d.address || nom.length > 64) { if (!d.paired) continue; nom = nom || String(d.address); }
            var p = -1;
            if (d.batteryAvailable) { p = Number(d.battery); p = Math.round(p <= 1 ? p * 100 : p); }
            liste.push({ adresse: String(d.address), nom: nom, icone: pictoDe(d.icon), relie: d.connected, appaire: d.paired, pile: p, enCours: d.pairing });
        }
        liste.sort((a, b) => (b.relie - a.relie) || (b.appaire - a.appaire) || a.nom.localeCompare(b.nom));
        return liste.slice(0, 40);
    }
    readonly property bool btCherche: adaptateur !== null && adaptateur.discovering
    function appareilA(adresse) {
        if (!adaptateur) return null;
        var tous = adaptateur.devices.values;
        for (var i = 0; i < tous.length; i++) if (tous[i].address === adresse) return tous[i];
        return null;
    }
    function btRelier(adresse) {
        var d = appareilA(adresse);
        if (!d) return;
        if (d.paired) { d.connect(); return; }
        aRelier = adresse;
        oubliAppairage.restart();
        d.pair();
    }
    // Un appairage qui n'aboutit pas ne doit pas rendre l'appareil « de confiance » s'il s'appaire plus tard, autrement.
    Timer { id: oubliAppairage; interval: 60000; onTriggered: reseau.aRelier = "" }
    onBtAppareilsChanged: {
        if (aRelier === "") return;
        var d = appareilA(aRelier);
        if (!d) { aRelier = ""; return; }
        if (d.paired) { aRelier = ""; d.trusted = true; if (!d.connected) d.connect(); }
    }
    function btCouper(adresse) { var d = appareilA(adresse); if (d) d.disconnect(); }
    function btOublier(adresse) { var d = appareilA(adresse); if (d) d.forget(); }
    function btChercher(oui) { if (adaptateur && bluetooth) adaptateur.discovering = oui; }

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
        command: ["nmcli", "-t", "-f", "TYPE,STATE,DEVICE", "device"]
        stdout: StdioCollector {
            onStreamFinished: {
                var monte = false;
                var lignes = text.split("\n");
                for (var i = 0; i < lignes.length; i++) {
                    var champs = lignes[i].split(":");
                    // Par son nom : les cartes virtuelles de Whonix (« wx-… ») sont, pour nmcli, des tunnels elles aussi.
                    if (champs[2] === "maison" && (champs[0] === "wireguard" || champs[0] === "tun" || champs[0] === "vpn")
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
