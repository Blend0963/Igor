pragma Singleton
import QtQuick
import Quickshell
import qs

// Le Wi-Fi (NetworkManager, par Quickshell), le Bluetooth (BlueZ) et l'état du tunnel (lecture seule : la
// pause et la reprise se demandent au système, voir Igor.qml).
Singleton {
    readonly property bool wifiPresent: Theme.demo || (reel.item !== null && reel.item.wifiPresent)
    readonly property bool wifi: Theme.demo ? demoWifi : (reel.item ? reel.item.wifi : false)
    readonly property string wifiDetail: Theme.demo ? (demoWifi ? "maison" : "Désactivé") : (reel.item ? reel.item.wifiDetail : "")
    readonly property bool bluetoothPresent: Theme.demo || (reel.item !== null && reel.item.bluetoothPresent)
    readonly property bool bluetooth: Theme.demo ? demoBluetooth : (reel.item ? reel.item.bluetooth : false)
    readonly property string bluetoothDetail: Theme.demo ? (demoBluetooth ? "Casque" : "Désactivé") : (reel.item ? reel.item.bluetoothDetail : "")
    // tunnel : 1 monté (la maison a répondu récemment), 2 il essaie sans y arriver, 0 absent,
    // -1 inconnu (ni relevé du système ni outil) → la pastille et la tuile s'effacent
    readonly property int tunnel: Theme.demo ? (Quickshell.env("IGOR_OUVRIR") === "tunnel-essai" ? 2 : 1) : (reel.item ? reel.item.tunnel : -1)
    readonly property bool avion: Theme.demo ? demoAvion : (reel.item ? reel.item.avion : false)
    // Le câble (Ethernet) : branché (la prise a du signal), relié (le réseau passe par lui).
    readonly property bool cableBranche: Theme.demo ? demoCable : (reel.item ? reel.item.cableBranche : false)
    readonly property bool cable: Theme.demo ? demoCable && demoCableRelie : (reel.item ? reel.item.cable : false)
    readonly property bool cableEnCours: Theme.demo ? false : (reel.item ? reel.item.cableEnCours : false)
    function basculerCable() { if (Theme.demo) demoCableRelie = !demoCableRelie; else if (reel.item) reel.item.basculerCable(); }
    readonly property string demoNomLong: Quickshell.env("IGOR_DEMO_NOM_LONG") === "1" ? "Un nom de trente-deux caractères" : ""      // la longueur la plus grande d'un réseau Wi-Fi
    readonly property bool demoCable: Quickshell.env("IGOR_DEMO_CABLE") === "1"
    property bool demoCableRelie: true
    property bool demoWifi: !demoCable
    property bool demoBluetooth: true
    property bool demoAvion: false

    function basculerWifi() { if (Theme.demo) demoWifi = !demoWifi; else if (reel.item) reel.item.basculerWifi(); }
    function basculerBluetooth() { if (Theme.demo) demoBluetooth = !demoBluetooth; else if (reel.item) reel.item.basculerBluetooth(); }
    function basculerAvion() {
        if (Theme.demo) { demoAvion = !demoAvion; demoWifi = !demoAvion; demoBluetooth = !demoAvion; }
        else if (reel.item) reel.item.basculerAvion();
    }
    function rafraichir() { if (reel.item) reel.item.rafraichir(); }

    // ----- les listes (croquis 220) -----
    // Un réseau : { nom, force (1 à 4, 0 hors de portée), ferme, entreprise, relie, connu, enCours }.
    readonly property var wifiReseaux: Theme.demo ? (demoWifi ? demoReseaux : []) : (reel.item ? reel.item.wifiReseaux : [])
    // La force du réseau relié, pour la barre (1 à 4 ; 0 : non relié). Reliée sans force connue : pleine.
    readonly property int wifiForce: { var r = wifiReseaux.filter(x => x.relie); return r.length === 0 ? 0 : r[0].force > 0 ? r[0].force : 4; }
    readonly property string wifiErreur: Theme.demo ? "" : (reel.item ? reel.item.wifiErreur : "")
    readonly property string wifiEchec: Theme.demo ? "" : (reel.item ? reel.item.wifiEchec : "")
    // Le mot de passe ne fait que passer : il n'est ni gardé ici, ni écrit dans un journal.
    function wifiRelier(nom, motDePasse) { if (!Theme.demo && reel.item) reel.item.wifiRelier(nom, motDePasse); }
    function wifiCouper(nom) { if (!Theme.demo && reel.item) reel.item.wifiCouper(nom); }
    function wifiOublier(nom) { if (!Theme.demo && reel.item) reel.item.wifiOublier(nom); }
    function wifiChercher(oui) { if (!Theme.demo && reel.item) reel.item.wifiChercher(oui); }
    // Un appareil : { adresse, nom, icone, relie, appaire, pile (-1 : inconnue), enCours }.
    readonly property var btAppareils: Theme.demo ? (demoBluetooth ? demoAppareils : []) : (reel.item ? reel.item.btAppareils : [])
    readonly property bool btCherche: Theme.demo ? demoBluetooth : (reel.item ? reel.item.btCherche : false)
    function btRelier(adresse) { if (!Theme.demo && reel.item) reel.item.btRelier(adresse); }
    function btCouper(adresse) { if (!Theme.demo && reel.item) reel.item.btCouper(adresse); }
    function btOublier(adresse) { if (!Theme.demo && reel.item) reel.item.btOublier(adresse); }
    function btChercher(oui) { if (!Theme.demo && reel.item) reel.item.btChercher(oui); }
    readonly property var demoReseaux: [
        { nom: demoNomLong || "maison", force: 4, ferme: true, relie: true, connu: true, enCours: false },
        { nom: "Reseau-4F2A", force: 3, ferme: true, relie: false, connu: false, enCours: false },
        { nom: "Gare · Wi-Fi gratuit", force: 2, ferme: false, relie: false, connu: false, enCours: false },
        { nom: "Reseau-91C0", force: 1, ferme: true, relie: false, connu: false, enCours: false },
        { nom: "bureau", force: 0, ferme: true, relie: false, connu: true, enCours: false }
    ]
    readonly property var demoAppareils: [
        { adresse: "00:00:00:00:00:01", nom: demoNomLong || "Casque", icone: "casque", relie: true, appaire: true, pile: 80, enCours: false },
        { adresse: "00:00:00:00:00:02", nom: "Souris", icone: "souris", relie: false, appaire: true, pile: -1, enCours: false },
        { adresse: "00:00:00:00:00:03", nom: "Téléphone", icone: "mobile", relie: false, appaire: true, pile: -1, enCours: false },
        { adresse: "00:00:00:00:00:04", nom: "Enceinte", icone: "enceinte", relie: false, appaire: true, pile: -1, enCours: false },
        { adresse: "00:00:00:00:00:05", nom: "Clavier", icone: "clavier", relie: false, appaire: false, pile: -1, enCours: false }
    ]

    Loader { id: reel; active: !Theme.demo; source: "reel/ReseauReel.qml" }
}
