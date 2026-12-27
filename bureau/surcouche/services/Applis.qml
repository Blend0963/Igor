pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "menu.js" as Regles

// Les applications installées (entrées de bureau du système). On ne lance que ce que le système a lui-même
// déclaré ; jamais une commande composée ici.
Singleton {
    id: applis
    function net(t) { return String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
    // Déjà dans le lanceur en tant que machines (services/Machines.qml) : pas deux fois la même ligne.
    readonly property var deja: ["igor-jetable", "igor-jetable-lien", "igor-jetable-tor", "igor-navigateur-isole"]
    readonly property var installees: Theme.demo ? Demo.applis : DesktopEntries.applications.values.filter(a => !a.noDisplay && !(Machines.la && deja.indexOf(a.id) >= 0))
    // Toutes, par ordre alphabétique, et les plus lancées (une rangée), pour le lanceur vide.
    readonly property var toutes: installees.slice().sort((x, y) => net(x.name) < net(y.name) ? -1 : net(x.name) > net(y.name) ? 1 : 0)
    readonly property var frequentes: Regles.frequents(usages, toutes.map(a => a.id)).map(id => toutes.find(a => a.id === id))
    // Combien de fois chaque application a été lancée d'ici : un petit fichier de ce portable, que rien n'envoie ailleurs.
    property var usages: Theme.demo ? Demo.usages : ({})
    readonly property string _dossier: Quickshell.env("XDG_STATE_HOME") || (Quickshell.env("HOME") ? Quickshell.env("HOME") + "/.local/state" : "")
    Loader {
        id: memoire
        active: !Theme.demo && applis._dossier !== ""
        sourceComponent: Component {
            Item {
                function garder(texte) { fichier.setText(texte); }
                FileView { id: fichier; path: applis._dossier + "/igor-surcouche/applis.json"; printErrors: false; atomicWrites: true; onLoaded: applis.usages = Regles.lireUsages(text()) }
            }
        }
    }
    function chercher(texte, combien) {
        var q = net(texte).trim();
        var toutes = installees;
        var trouvees = [];
        for (var i = 0; i < toutes.length; i++) {
            var a = toutes[i];
            var nom = net(a.name);
            var rang = q === "" ? 1 : nom.indexOf(q) === 0 ? 0 : nom.indexOf(q) > 0 ? 1 : net(a.genericName || "").indexOf(q) >= 0 ? 2 : -1;
            if (rang >= 0) trouvees.push({ rang: rang, nom: nom, entree: a });
        }
        trouvees.sort((x, y) => x.rang - y.rang || (x.nom < y.nom ? -1 : x.nom > y.nom ? 1 : 0));
        return trouvees.slice(0, combien).map(t => t.entree);
    }
    function lancer(entree) { if (!Theme.demo && entree && typeof entree.execute === "function") {
        entree.execute();
        usages = Regles.compter(usages, entree.id);
        if (memoire.item) memoire.item.garder(JSON.stringify(usages));
    } }
}
