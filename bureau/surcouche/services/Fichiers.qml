pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "ouvrir.js" as Ouvrir

// La recherche de fichiers du lanceur : par nom, dans le dossier personnel, hors dossiers cachés. Rien ne passe par
// le réseau ni par Igor. L'outil (`fd`) est lancé par une liste d'arguments fixe, sans interpréteur de commandes ;
// le texte tapé est UN argument, pris comme un motif littéral (`--fixed-strings`), placé après `--` : il ne peut
// être lu ni comme une option, ni comme une expression, ni comme une commande. Huit résultats au plus ; la
// recherche précédente est arrêtée dès qu'une autre commence, et toute recherche est coupée après 4 secondes.
// Ouvrir : `xdg-open` avec le chemin en argument unique, et seulement un chemin que cette recherche a rendu.
// Jamais un lanceur (`.desktop`), un script ni un fichier exécutable : pour ceux-là, c'est le dossier qui les contient
// qui s'ouvre (un fichier téléchargé ne doit pas pouvoir se lancer d'un appui sur Entrée).
Singleton {
    id: fichiers

    readonly property string maison: {
        var h = Quickshell.env("HOME") || "";
        return /^\/[^\u0000]+$/.test(h) && h !== "/" ? h.replace(/\/+$/, "") : "";
    }
    property var resultats: []             // { chemin, nom, dossier }
    property string pour: ""
    property string _attendue: ""
    property var _enCours: null

    function decrire(chemin) {
        var coupe = chemin.replace(/\/+$/, "").lastIndexOf("/");
        var parent = chemin.slice(0, coupe);
        var dedans = parent === maison ? "" : parent.slice(maison.length + 1);
        return { chemin: chemin, nom: chemin.replace(/\/+$/, "").slice(coupe + 1), dossier: dedans === "" ? "Dossier personnel" : dedans, estDossier: /\/$/.test(chemin) };
    }
    function arreter() {
        attente.stop(); _attendue = "";
        if (_enCours) { var p = _enCours; _enCours = null; p.abandon = true; p.running = false; p.destroy(1000); }
    }
    function chercher(q) {
        q = String(q).trim().slice(0, 100);
        if (q === pour && _attendue === "" && _enCours === null) return;
        arreter();
        if (q.length < 2 || q.indexOf("\u0000") >= 0) { resultats = []; pour = ""; return; }
        if (Theme.demo) { resultats = Demo.fichiers.filter(f => Applis.net(f.nom).indexOf(Applis.net(q)) >= 0); pour = q; return; }
        if (maison === "") { resultats = []; pour = ""; return; }
        _attendue = q;
        attente.restart();
    }
    Timer {
        id: attente
        interval: 250
        onTriggered: {
            var q = fichiers._attendue;
            fichiers._attendue = "";
            fichiers._enCours = recherche.createObject(fichiers, { motif: q });
        }
    }
    Component {
        id: recherche
        Process {
            id: outil
            property string motif: ""
            property bool abandon: false
            // Arguments fixes ; seuls varient le motif (littéral, après « -- ») et le dossier personnel.
            command: ["fd", "--fixed-strings", "--ignore-case", "--max-results", "8", "--one-file-system", "--color", "never", "--print0",
                      "--", motif, fichiers.maison]
            stdout: StdioCollector {
                onStreamFinished: {
                    if (outil.abandon) return;
                    var trouves = [];
                    var chemins = text.split("\u0000");
                    for (var i = 0; i < chemins.length && trouves.length < 8; i++) {
                        var c = chemins[i];
                        if (c.indexOf(fichiers.maison + "/") === 0 && c.length < 4096) trouves.push(fichiers.decrire(c));
                    }
                    fichiers.resultats = trouves;
                    fichiers.pour = outil.motif;
                }
            }
            onRunningChanged: {
                if (running || abandon) return;
                if (fichiers._enCours === outil) fichiers._enCours = null;
                destroy(1000);
            }
            property Timer garde: Timer { interval: 4000; running: true; onTriggered: outil.running = false }
            Component.onCompleted: running = true
        }
    }

    // Les fichiers ouverts récemment, relus à l'ouverture du lanceur (la liste que tiennent les applications du bureau).
    property var recents: Theme.demo ? Demo.fichiers : []
    readonly property string _registre: Theme.demo || maison === "" ? "" : (Quickshell.env("XDG_DATA_HOME") || maison + "/.local/share") + "/recently-used.xbel"
    function relire() { if (registre.item) registre.item.reload(); }
    Loader {
        id: registre
        active: fichiers._registre !== ""
        sourceComponent: Component { FileView { path: fichiers._registre; printErrors: false; onLoaded: fichiers.recents = Ouvrir.recents(text(), fichiers.maison, 20).map(fichiers.decrire) } }
    }

    // Ouvrir avec l'application par défaut. Le chemin doit être l'un de ceux que la recherche ou les récents viennent de rendre.
    function ouvrir(chemin) {
        if (Theme.demo || maison === "") return;
        var f = resultats.concat(recents).find(x => x.chemin === chemin);
        if (f && chemin.indexOf(maison + "/") === 0) Quickshell.execDetached(Ouvrir.commande(f));
    }
}
