pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "ecrans.js" as Regles

// Les écrans reliés et ce qu'on leur demande (igor-ecrans, fourni par le module NixOS). Une résolution, une échelle ou une
// recopie est un ESSAI : sans « Garder » dans les 15 secondes, igor-ecrans remet tout seul l'affichage d'avant.
Singleton {
    id: ecrans
    readonly property bool la: Theme.demo || Quickshell.env("IGOR_ECRANS") === "1"
    property var liste: Theme.demo ? Regles.lire(JSON.stringify(Bureau.demande === "rapide-ecrans-trois" ? Demo.ecrans.concat([Demo.troisieme]) : Demo.ecrans)) : []
    readonly property bool enCours: ordre.running
    property int reste: Theme.demo && Bureau.demande === "rapide-ecrans-essai" ? 12 : 0      // les secondes de l'essai
    property string refus: ""

    function taille(m) { return Regles.taille(m); }
    function hertz(m) { return Regles.hertz(m); }
    function meme(a, b) { return Regles.meme(a, b); }
    function pourcent(e) { return Regles.pourcent(e); }
    function rangEchelle(l, a) { return Regles.rangEchelle(l, a); }

    function rafraichir() { if (!Theme.demo && la && !releve.running) releve.running = true; }
    function regler(nom, demande) {
        var c = Regles.commande(nom, demande);
        if (c === null || Theme.demo || ordre.running) return;
        refus = "";
        ordre.command = c;
        ordre.running = true;
        if (Regles.aConfirmer(demande)) reste = 15;
    }
    function garder() { reste = 0; if (!Theme.demo) Quickshell.execDetached(["igor-ecrans", "garder"]); }

    Timer { interval: 1000; repeat: true; running: ecrans.reste > 0 && !Theme.demo; onTriggered: ecrans.reste = Math.max(0, ecrans.reste - 1) }
    // Hyprland met un instant à reposer les écrans : on relit un peu après.
    Timer { id: relire; interval: 900; onTriggered: ecrans.rafraichir() }
    Process {
        id: releve
        command: ["igor-ecrans", "liste"]
        stdout: StdioCollector { onStreamFinished: ecrans.liste = Regles.lire(text) }
    }
    Process {
        id: ordre
        onStarted: relire.restart()
        onExited: (code, statut) => {
            ecrans.reste = 0;
            if (code === 4) ecrans.refus = "L'affichage d'avant est revenu.";
            else if (code !== 0) ecrans.refus = "Ce réglage n'a pas pu être posé.";
            ecrans.rafraichir(); relire.restart();
        }
    }
    Connections { target: Quickshell; function onScreensChanged() { relire.restart(); } }
}
