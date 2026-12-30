pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "fenetre.js" as Regles

// La fenêtre « Maison » (Super + M) : la surcouche ne fait que la demander. Le programme « igor-fenetre » est fourni
// par le module (nixos/fenetre.nix), enfermé sans réseau ni dossier personnel ; déjà ouverte, la fenêtre revient
// devant. S'il n'est pas installé (igor.bureau.maison.enable = false), rien ne se passe.
// Écran verrouillé : la surcouche ne reçoit pas de clic ; la fenêtre, elle, se vide d'elle-même (voir son hôte).
Singleton {
    id: fenetre
    // La fenêtre est-elle installée ? Demandé une fois, au démarrage (en démonstration : oui, pour les captures).
    property bool presente: Theme.demo
    function repond(texte) { return presente && Regles.repond(texte); }
    Process {
        command: Regles.sonde()
        running: !Theme.demo
        onExited: (code, etat) => { fenetre.presente = code === 0; }
    }
    // rang : 0 pour toute la maison, 1 à 9 pour une pièce. Rien d'autre n'atteint la ligne de commande.
    function ouvrir(rang) { if (Theme.demo) return; Quickshell.execDetached(Regles.commande(rang)); }
    // La fenêtre « Igor » (Super + G), les pages d'Igor : `nom`, une page de la liste fixe de fenetre.js ; `fil`,
    // l'identifiant d'un fil. Le même programme, la même présence. Rien d'autre n'atteint la ligne de commande.
    readonly property var toutesPages: presente ? Regles.pages() : []
    function pagesPour(texte) { return presente ? Regles.pagesPour(texte) : []; }
    // Ce qu'une fenêtre d'Igor, enfermée, demande à la surcouche (gestes.py) : choisir un fichier, dicter. Un mot de la
    // liste de fenetre.js et un jeton, une seule fois ; le choix du fichier est un programme à part (igor-bureau joindre).
    property double _geste: 0
    function geste(g) {
        if (Theme.demo) return;
        const d = Regles.geste(g, _geste, Date.now());
        if (!d) return;
        _geste = g.a;
        if (d.genre === "joindre") Quickshell.execDetached(["igor-bureau", "joindre", d.jeton]);
        else if (d.genre === "dicter") Voix.dicter(d.jeton);
        else Voix.dicterFin(d.jeton);
    }
    property double _derniere: 0
    function demandee(ouvrir) {
        if (Theme.demo) return;
        const c = Regles.demandee(ouvrir, _derniere, Date.now());
        if (!c) return;
        _derniere = ouvrir.a;
        Quickshell.execDetached(c);
    }
    // La fenêtre « Explorer » (Super + X), la carte : une commande fixe, sans argument.
    property bool carte: Theme.demo
    Process {
        command: Regles.sondeExplorer()
        running: !Theme.demo
        onExited: (code, etat) => { fenetre.carte = code === 0; }
    }
    function repondExplorer(texte) { return carte && Regles.repondExplorer(texte); }
    function explorer() { if (Theme.demo) return; Quickshell.execDetached(Regles.commandeExplorer()); }
    // La fenêtre « Homelab », sur son terminal : une commande fixe, sans nom de machine.
    function repondTerminal(texte) { return presente && Regles.repondTerminal(texte); }
    function terminal() { if (Theme.demo) return; Quickshell.execDetached(Regles.commandeHomelab(true)); }
    function pages(nom, fil) { if (Theme.demo) return; Quickshell.execDetached(Regles.commandePages(nom, fil)); }
}
