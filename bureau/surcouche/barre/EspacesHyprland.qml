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

    // L'espace « Terminal » : l'écran qui le montre (la vue s'y dessine), y aller, en revenir, rendre le clavier au vrai
    // terminal. Des commandes fixes : aucun nom de machine ne passe par ici.
    readonly property string ecranTerminal: { var e = Hyprland.workspaces.values.find(e => e.name === "Terminal" && e.active); return e && e.monitor ? e.monitor.name : ""; }
    Binding { target: Poste; property: "ecran"; value: espaces.ecranTerminal; when: Poste.la && !Theme.demo }
    Connections {
        target: Poste
        enabled: Quickshell.screens.length > 0 && espaces.ecran === Quickshell.screens[0].name     // une barre par écran : une seule répond
        function onVersEspace() { Hyprland.dispatch('hl.dsp.focus({ workspace = "name:Terminal" })'); }
        function onVersTerminal() { Hyprland.dispatch('hl.dsp.focus({ window = "class:^igor-terminal$" })'); }
        function onRetour() { Hyprland.dispatch('hl.dsp.focus({ workspace = "previous" })'); }
    }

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
