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

    // Le navigateur Tor vient de s'ouvrir : on rappelle de vérifier les mises à jour. Du dehors, personne ne peut les VOIR
    // (les machines sont closes, exprès) : seul « updatecheck », tapé dedans, le sait.
    property int _postes: -1           // -1 : pas encore lu (la surcouche vient de démarrer : on ne dit rien)
    onLuChanged: { rappeler(); prevenirHeure(); }
    // Un navigateur Tor resté ouvert pendant une veille : son heure est fausse, et une heure fausse se voit. On ne le ferme
    // pas à votre place.
    property var _heure: null
    property bool _heureDite: false
    function prevenirHeure() {
        if (!lu.posteheure) { _heureDite = false; if (_heure) { Notifs.retirer(_heure); _heure = null; } return; }
        if (Theme.demo || _heureDite) return;
        var n = { appName: "Whonix", picto: "horloge", summary: "Rouvrez le navigateur Tor", body: "Son heure est fausse depuis la mise en veille : cela peut vous distinguer des autres. Fermez-le, puis rouvrez-en un.", urgency: 2, expireTimeout: 0, actionOr: false, locale: true, actions: [] };
        n.dismiss = function () { whonix._heure = null; };
        n.actions = [{ text: "Compris", invoke: function () { whonix._heure = null; } }];
        _heure = n; _heureDite = true;
        Notifs.surgir(n);
    }
    function rappeler() {
        if (lu.passerelle === "") return;
        var ouvert = _postes === 0 && lu.postes > 0;
        _postes = lu.postes;
        if (Theme.demo || !ouvert) return;
        var n = { appName: "Whonix", picto: "passerelle", summary: "Vérifier les mises à jour de Whonix", body: "Passerelle : cliquez ci-dessous. Navigateur Tor : fermez-le, puis icône Whonix de la barre, « Vérifier les mises à jour ».", urgency: 1, expireTimeout: 15, actionOr: false, locale: true, actions: [] };
        n.dismiss = function () {};
        n.actions = [{ text: "Vérifier la passerelle", invoke: function () { Machines.ouvrir("tor-maj-passerelle"); } }];
        Notifs.surgir(n);
    }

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
