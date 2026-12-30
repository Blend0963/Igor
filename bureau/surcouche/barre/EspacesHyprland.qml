import QtQuick
import Quickshell
import Quickshell.Hyprland
import qs
import qs.composants
import qs.services

// Les espaces de travail : le seul endroit de la surcouche qui parle à Hyprland. Chargé seulement quand
// Hyprland tourne (voir Barre.qml) ; ailleurs, c'est EspacesInertes.qml.
Points {
    id: espaces
    property string ecran: ""          // le nom de l'écran de cette barre

    // Les panneaux s'ouvrent sur l'écran qui a le clavier.
    Binding { target: Bureau; property: "ecran"; value: Hyprland.focusedMonitor ? Hyprland.focusedMonitor.name : "" }

    // Un espace dont l'écran n'est pas encore connu n'est montré que s'il n'y a qu'un écran : pas de doute possible.
    etats: {
        var r = {};
        var tous = Hyprland.workspaces.values;
        for (var i = 0; i < tous.length; i++) {
            var e = tous[i];
            if (e.id > 0 && (e.monitor ? e.monitor.name === ecran : Quickshell.screens.length === 1)) r[e.id] = { actif: e.active, urgent: e.urgent };
        }
        return r;
    }
    onChoisi: numero => { var e = Hyprland.workspaces.values.find(e => e.id === numero); if (e) e.activate(); }
}
