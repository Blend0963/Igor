pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "machines.js" as Regles

// Les machines du portable, pour le lanceur. La liste est relue à chaque ouverture ; ouvrir une machine est une commande
// fixe et un identifiant vérifié (machines.js). Sans « igor-machines » (aucune machine installée), rien ne s'affiche.
Singleton {
    id: machines
    readonly property bool la: Theme.demo || Quickshell.env("IGOR_MACHINES_LA") === "1"
    property var liste: Theme.demo ? Regles.lire(JSON.stringify(Demo.machines)) : []
    function rafraichir() { if (!Theme.demo && la && !releve.running) releve.running = true; }
    function toutes(texte) { return la && Regles.toutes(texte); }
    function pour(texte) { return la ? Regles.pour(texte, liste) : []; }
    function parDefaut(liste) { return Regles.parDefaut(liste); }
    function ouvrir(id) { var c = Regles.commande(id); if (c !== null && !Theme.demo) Quickshell.execDetached(c); }
    Process {
        id: releve
        command: ["igor-machines", "liste"]
        stdout: StdioCollector { onStreamFinished: machines.liste = Regles.lire(text) }
    }
    Component.onCompleted: rafraichir()
}
