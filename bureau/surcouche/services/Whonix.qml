pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "whonix.js" as Regles

// La passerelle Whonix, vue du portable (croquis de la barre, demande du 27 décembre 2026). Lecture seule : ce service
// ne démarre ni n'arrête aucune machine (allumer et éteindre passent par « igor-machines », comme dans le lanceur). Le relevé est une commande fixe, sans argument, dont le chemin absolu est donné
// par le module NixOS (IGOR_WHONIX) ; sans elle, ou sans image installée, tout s'efface.
Singleton {
    id: whonix
    readonly property string bin: {
        var p = Quickshell.env("IGOR_WHONIX");
        return !Theme.demo && typeof p === "string" && p.indexOf("/") === 0 ? p : "";
    }
    readonly property string demande: Theme.demo ? (Quickshell.env("IGOR_DEMO_WHONIX") || "marche") : ""
    property var lu: Regles.lire(!Theme.demo ? "" : demande === "marche" ? "passerelle=marche\npont=oui\nliaisons=2\npostes=1" : demande === "attente" ? "passerelle=marche\npont=oui" : demande === "recale" ? "passerelle=marche\npont=oui\nage=20\nveille=horloge" : demande === "bloquee" ? "passerelle=marche\npont=oui\nveille=abandon" : "passerelle=" + demande)
    readonly property bool tunnel: Reseau.tunnel === 1 && !Igor.horsTunnel
    readonly property string etat: Regles.etat(lu, tunnel)
    readonly property var vue: Regles.vue(etat)
    readonly property bool present: etat !== "absent"
    property bool suivi: false         // le détail est sous les yeux : on regarde plus souvent

    function rafraichir() { if (bin !== "" && !releve.running) releve.running = true; }
    onSuiviChanged: if (suivi) rafraichir()
    Process {
        id: releve
        command: [whonix.bin]
        stdout: StdioCollector { onStreamFinished: whonix.lu = Regles.lire(text) }
        onExited: (code, statut) => { if (code !== 0) whonix.lu = Regles.lire(""); }
    }
    Timer { interval: whonix.suivi || whonix.vue.souffle ? 3000 : 10000; running: whonix.bin !== ""; repeat: true; triggeredOnStart: true; onTriggered: whonix.rafraichir() }
}
