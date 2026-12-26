pragma Singleton
import QtQuick
import Quickshell
import qs

// Les notifications : `toutes` (gardées pour le volet) et `surgies` (affichées en ce moment en haut à droite).
// Leur texte vient d'autres programmes : il est toujours montré en texte brut, jamais interprété.
Singleton {
    id: notifs
    readonly property var toutes: Theme.demo ? demoToutes : (reel.item ? reel.item.toutes : [])
    property var surgies: []
    readonly property bool actif: Theme.demo || reel.item !== null

    function surgir(n) { if (surgies.indexOf(n) < 0) surgies = surgies.concat([n]); }
    function retirer(n) { surgies = surgies.filter(x => x !== n); }
    function fermer(n) { retirer(n); if (Theme.demo) demoToutes = demoToutes.filter(x => x !== n); else n.dismiss(); }
    function toutFermer() { var liste = toutes.slice(); for (var i = 0; i < liste.length; i++) fermer(liste[i]); }

    // ----- démonstration -----
    function faux(app, picto, resume, corps, actions, or) {
        return { appName: app, picto: picto, summary: resume, body: corps, urgency: 1, expireTimeout: 0,
                 actions: actions.map(t => ({ text: t, invoke: function () {} })), actionOr: or === true };
    }
    property var demoToutes: [
        faux("il y a 20 min", "", "Sauvegarde terminée", "", [], false),
        faux("09:30 · place du Lavoir", "", "Marché demain", "", [], false)
    ]
    Component.onCompleted: {
        if (Theme.demo && Quickshell.env("IGOR_OUVRIR") === "notifs")
            surgies = [
                faux("Téléphone · message", "telephone", "", "« J'arrive dans 10 minutes. »", ["Répondre d'ici", "Ignorer"], false),
                faux("Presse-papiers du téléphone", "pages", "", "Un code à 6 chiffres vient d'être copié sur le téléphone.", ["Coller ici"], true),
                faux("Le téléphone s'éloigne", "cadenas", "", "Je verrouille cette machine dans 30 secondes.", ["Annuler", "Verrouiller tout de suite"], false)
            ];
    }

    Loader { id: reel; active: !Theme.demo; source: "reel/NotifsReel.qml" }
}
