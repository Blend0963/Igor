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
    // Les sorties et les micros du système (jamais le son d'une application : « isStream »).
    readonly property var materiels: Pipewire.nodes.values.filter(n => !n.isStream && n.audio !== null)
    function fiches(sorties, courant) {
        return materiels.filter(n => n.isSink === sorties).map(n => ({ id: n.id, nom: n.description || n.nickname || n.name, courant: n === courant }));
    }
    readonly property var sorties: fiches(true, puits)
    readonly property var entrees: fiches(false, capteur)
    function choisir(id, sortie) {
        for (var i = 0; i < materiels.length; i++) {
            if (materiels[i].id !== id || materiels[i].isSink !== sortie) continue;
            if (sortie) Pipewire.preferredDefaultAudioSink = materiels[i]; else Pipewire.preferredDefaultAudioSource = materiels[i];
            return;
        }
    }
}
