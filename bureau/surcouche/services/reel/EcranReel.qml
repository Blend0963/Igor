import QtQuick
import Quickshell
import Quickshell.Io

// Toutes les commandes sont des listes d'arguments fixes ; les seules parties variables sont un pourcentage
// entier borné et le nom du rétroéclairage du clavier, tel que le système l'a lui-même listé.
Item {
    id: ecran
    property real luminosite: -1
    property real clavier: -1
    property string nomClavier: ""
    property int nuit: -1

    function rafraichir() {
        if (!lecture.running) lecture.running = true;
        if (!leds.running) leds.running = true;
        if (!sondeNuit.running) sondeNuit.running = true;
    }
    Component.onCompleted: rafraichir()

    // « nom,classe,valeur,pourcent%,maximum »
    function part(ligne) {
        var c = ligne.split(",");
        var max = parseInt(c[4]), val = parseInt(c[2]);
        return c.length >= 5 && max > 0 && !isNaN(val) ? val / max : -1;
    }
    Process {
        id: lecture
        command: ["brightnessctl", "-m", "-c", "backlight"]
        stdout: StdioCollector { onStreamFinished: ecran.luminosite = ecran.part(text.split("\n")[0]) }
        onExited: (code, statut) => { if (code !== 0) ecran.luminosite = -1; }
    }
    Process {
        id: leds
        command: ["brightnessctl", "-m", "-l", "-c", "leds"]
        stdout: StdioCollector {
            onStreamFinished: {
                var lignes = text.split("\n");
                for (var i = 0; i < lignes.length; i++) {
                    var nom = lignes[i].split(",")[0];
                    if (/^[A-Za-z0-9_.:-]+$/.test(nom) && nom.indexOf("kbd_backlight") >= 0) {
                        ecran.nomClavier = nom; ecran.clavier = ecran.part(lignes[i]); return;
                    }
                }
                ecran.nomClavier = ""; ecran.clavier = -1;
            }
        }
    }

    // Une seule écriture à la fois ; pendant qu'elle court, on ne garde que la dernière valeur voulue.
    property int voulue: -1
    property int voulueClavier: -1
    function reglerLuminosite(v) { luminosite = v; voulue = Math.max(1, Math.min(100, Math.round(v * 100))); pousser(); }
    function reglerClavier(v) { if (nomClavier === "") return; clavier = v; voulueClavier = Math.max(0, Math.min(100, Math.round(v * 100))); pousserClavier(); }
    function pousser() {
        if (ecriture.running || voulue < 0) return;
        ecriture.command = ["brightnessctl", "-q", "-c", "backlight", "set", voulue + "%"];
        voulue = -1;
        ecriture.running = true;
    }
    function pousserClavier() {
        if (ecritureClavier.running || voulueClavier < 0) return;
        ecritureClavier.command = ["brightnessctl", "-q", "-d", nomClavier, "set", voulueClavier + "%"];
        voulueClavier = -1;
        ecritureClavier.running = true;
    }
    Process { id: ecriture; onExited: ecran.pousser() }
    Process { id: ecritureClavier; onExited: ecran.pousserClavier() }

    // ----- la lumière de nuit : le service utilisateur hyprsunset, s'il existe -----
    Process {
        id: sondeNuit
        command: ["systemctl", "--user", "is-active", "--quiet", "hyprsunset.service"]
        // 0 : en marche ; 3 : arrêté ; 4 : le service n'existe pas
        onExited: (code, statut) => ecran.nuit = code === 0 ? 1 : code === 3 ? 0 : -1
    }
    Process { id: ordreNuit; onExited: sondeNuit.running = true }
    function basculerNuit() {
        if (nuit < 0 || ordreNuit.running) return;
        ordreNuit.command = ["systemctl", "--user", nuit === 1 ? "stop" : "start", "hyprsunset.service"];
        ordreNuit.running = true;
    }
}
