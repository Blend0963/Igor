pragma Singleton
import QtQuick
import Quickshell

// Les données fictives du mode démonstration (IGOR_DEMO=1) : celles du croquis, rien de réel.
Singleton {
    readonly property var etat: ({
        version: 1, maj: 0, site: "relie", presence: "actif", maison: true, batterie: 72, enCharge: false, visio: false,
        concentration: { active: false, jusqua: null },
        telephone: { joignable: true, batterie: 64, enCharge: false, sonnerie: "silencieux", vuA: -120000, sonne: false, attente: false },
        machine: { disqueLibre: 195000000000, disqueTotal: 500000000000 },
        ligne: "Igor est là"
    })
    readonly property var piece: ({ nom: "Bureau", lampe: { allumee: true, niveau: 40 }, son: "en pause", volet: "fermé", temperature: 4 })
    readonly property string titreFenetre: "igor.nix"
    readonly property string heure: "21:14 • sam. 26 déc."
    readonly property var espaces: [false, true, false, false]
    readonly property string question: "Il y a des mises à jour ?"
    readonly property string reponse: "Oui : trois paquets attendent, dont le pilote graphique. Rien ne presse ; je peux vous le rappeler ce soir, quand la machine sera branchée."
    readonly property var versions: [
        { numero: 43, quand: "aujourd'hui 21:10" },
        { numero: 42, quand: "hier 22:10" },
        { numero: 41, quand: "20 décembre" }
    ]
    readonly property var applis: [
        { name: "Bureau à distance", genericName: "application", picto: "ecran" },
        { name: "Fichiers", genericName: "application", picto: "notes" },
        { name: "Navigateur", genericName: "application", picto: "grille" },
        { name: "Terminal", genericName: "application", picto: "clavier" },
        { name: "Notes", genericName: "application", picto: "notes" }
    ]
}
