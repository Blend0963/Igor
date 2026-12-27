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
    readonly property bool usb: Usb.actif       // (ce qui fait vivre le guet des appareils USB bloqués)

    function surgir(n) { if (surgies.indexOf(n) < 0) surgies = surgies.concat([n]); }
    function retirer(n) { surgies = surgies.filter(x => x !== n); }
    function fermer(n) { retirer(n); if (Theme.demo) demoToutes = demoToutes.filter(x => x !== n); else n.dismiss(); }
    // (Une notification locale, comme celle d'un appareil USB bloqué, a la même forme et son propre `dismiss`.)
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
        // Les deux notifications du tunnel, telles que « igor-tunnel-etat --avis » les envoie.
        if (Theme.demo && Quickshell.env("IGOR_OUVRIR") === "notifs-tunnel")
            surgies = [
                faux("Igor · système", "cadenas", "Tunnel de la maison connecté", "Tout ce qui sort du portable passe par la maison.", [], false),
                faux("Igor · système", "cadenasOuvert", "Le tunnel n'arrive pas à se connecter", "Sans lui, rien ne sort du portable (c'est voulu). Portail d'un Wi-Fi : igor-portail. Panne de la maison : igor-tunnel pause.", [], false)
            ];
        // La notification locale des mises à jour, telle que « igor-maj --avis » l'envoie.
        if (Theme.demo && Quickshell.env("IGOR_OUVRIR") === "notif-maj")
            surgies = [faux("Igor · système", "bulle", "Mises à jour", "Des mises à jour sont disponibles depuis 3 jours. Rien ne s'installe tout seul : le volet d'Igor (« Mettre à jour ») ou la commande igor-maj.", [], false)];
        if (Theme.demo && Quickshell.env("IGOR_OUVRIR") === "notifs")
            // Seulement ce qui existe : une notification d'une application, une d'Igor, un appareil USB bloqué.
            surgies = [
                faux("Messagerie", "", "Nouveau message", "« J'arrive dans 10 minutes. »", ["Ouvrir"], false),
                faux("Igor", "bulle", "", "La machine à laver a terminé.", [], false),
                faux("USB", "cadenas", "Appareil USB bloqué : Clé de 32 Go", "Il se présente comme : stockage. Il reste bloqué tant que vous ne l'autorisez pas.", ["Autoriser cette fois", "Ignorer"], false)
            ];
    }

    Loader { id: reel; active: !Theme.demo; source: "reel/NotifsReel.qml" }
}
