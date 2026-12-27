pragma Singleton
import QtQuick
import Quickshell
import qs

// Les applications installées (entrées de bureau du système). On ne lance que ce que le système a lui-même
// déclaré ; jamais une commande composée ici.
Singleton {
    function net(t) { return String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
    // Déjà dans le lanceur en tant que machines (services/Machines.qml) : pas deux fois la même ligne.
    readonly property var deja: ["igor-jetable", "igor-jetable-lien", "igor-jetable-tor", "igor-navigateur-isole"]
    function chercher(texte, combien) {
        var q = net(texte).trim();
        var toutes = Theme.demo ? Demo.applis : DesktopEntries.applications.values.filter(a => !a.noDisplay && !(Machines.la && deja.indexOf(a.id) >= 0));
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
    function lancer(entree) { if (!Theme.demo && entree && typeof entree.execute === "function") entree.execute(); }
}
