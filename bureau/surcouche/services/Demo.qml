pragma Singleton
import QtQuick
import Quickshell

// Les données fictives du mode démonstration (IGOR_DEMO=1) : celles du croquis, rien de réel.
Singleton {
    readonly property var etat: ({
        version: 1, maj: 0, site: "relie", presence: "actif", maison: true, batterie: 72, enCharge: false, visio: false,
        concentration: { active: false, jusqua: null },
        telephone: { joignable: true, batterie: 64, enCharge: false, sonnerie: "silencieux", vuA: -120000, sonne: false, attente: false },
        machine: { disqueLibre: 195000000000, disqueTotal: 500000000000, generation: { numero: 43, date: null }, generations: 3 },
        ligne: "Igor est là"
    })
    // La pièce, en tuiles comme le site les rend (contrat « fichiers, maison, voix »).
    readonly property var piece: ({ nom: "Bureau", tuiles: [
        { id: "demo-lampe", type: "lampe", nom: "Lampe", piece: "Bureau", actif: true, valeur: 40, texte: "40 %", commandable: true },
        { id: "demo-son", type: "son", nom: "Son", piece: "Bureau", actif: false, valeur: null, texte: "en pause", commandable: true },
        { id: "demo-volet", type: "volet", nom: "Volet", piece: "Bureau", actif: false, valeur: 0, texte: "fermé", commandable: true },
        { id: "demo-thermo", type: "thermo", nom: "Dehors", piece: "", actif: false, valeur: 4, texte: "4°", commandable: false }
    ] })
    // Ce que le lanceur trouve dans la maison et dans les fichiers.
    readonly property var maison: [
        { id: "demo-lampe", type: "lampe", nom: "Lampe du bureau", piece: "Bureau", actif: true, valeur: 40, texte: "40 %", commandable: true }
    ]
    readonly property var fichiers: [
        { chemin: "", nom: "plan-bureau.pdf", dossier: "Documents", estDossier: false }
    ]
    readonly property string titreFenetre: "igor.nix"
    readonly property string heure: "21:14 • sam. 26 déc."
    readonly property var espaces: [false, true, false, false]
    readonly property string question: "Il y a des mises à jour ?"
    readonly property string reponse: "Oui : trois paquets attendent, dont le pilote graphique. Rien ne presse ; je peux vous le rappeler ce soir, quand la machine sera branchée."
    readonly property string versionQuand: "aujourd'hui 21:10"
    readonly property var applis: [
        { name: "Bureau à distance", genericName: "application", picto: "ecran" },
        { name: "Fichiers", genericName: "application", picto: "notes" },
        { name: "Navigateur", genericName: "application", picto: "grille" },
        { name: "Terminal", genericName: "application", picto: "clavier" },
        { name: "Notes", genericName: "application", picto: "notes" }
    ]
}
