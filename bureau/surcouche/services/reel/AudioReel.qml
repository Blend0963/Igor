import QtQuick
import Quickshell
import Quickshell.Services.Pipewire

Item {
    id: son
    readonly property var puits: Pipewire.defaultAudioSink
    readonly property var capteur: Pipewire.defaultAudioSource
    readonly property bool pret: puits !== null && puits.audio !== null
    readonly property real volume: pret ? puits.audio.volume : 0
    readonly property bool muet: pret ? puits.audio.muted : false
    readonly property string sortie: puits ? (puits.description || puits.nickname || puits.name) : ""
    readonly property string micro: capteur ? (capteur.description || capteur.nickname || capteur.name) : ""

    // Sans ce suivi, PipeWire ne donne ni le volume ni le droit de le régler (il resterait à 0). « son », et non
    // « parent » : le suivi n'est pas un élément visuel, il n'a pas de parent.
    PwObjectTracker { objects: [son.puits, son.capteur].filter(o => o !== null && o !== undefined) }

    function regler(v) { if (pret) { puits.audio.muted = false; puits.audio.volume = v; } }
    function basculerMuet() { if (pret) puits.audio.muted = !puits.audio.muted; }
    // Passe à la sortie suivante (haut-parleurs, casque…).
    function sortieSuivante() {
        var sorties = Pipewire.nodes.values.filter(n => n.isSink && !n.isStream && n.audio !== null);
        if (sorties.length < 2) return;
        var rang = sorties.indexOf(puits);
        Pipewire.preferredDefaultAudioSink = sorties[(rang + 1) % sorties.length];
    }
}
