pragma Singleton
import QtQuick
import Quickshell
import qs
import "notifs.js" as Regles

// Les notifications : `toutes` (gardées pour le volet) et `surgies` (affichées en ce moment en haut à droite).
// Leur texte vient d'autres programmes : il est toujours montré en texte brut, jamais interprété.
Singleton {
    id: notifs
    readonly property var toutes: Theme.demo ? demoToutes : (reel.item ? reel.item.toutes : [])
    property var cartes: []                     // ce qu'on voit en haut à droite : les surgies, et celles qui finissent de partir
    readonly property var surgies: cartes.filter(c => !c.part)
    readonly property bool actif: Theme.demo || reel.item !== null
    readonly property bool usb: Usb.actif       // (ce qui fait vivre le guet des appareils USB bloqués)

    // Ce qu'on voit d'une notification. Quand elle part, son texte est recopié : le programme qui l'a envoyée peut la
    // détruire aussitôt, elle garde ses mots le temps de sortir de l'écran.
    component Carte: QtObject {
        property var n: null
        property bool part: false
        property string qui: n ? n.appName || "" : ""
        property string picto: n ? n.picto || "" : ""
        property string titre: n ? n.summary || "" : ""
        property string corps: n ? n.body || "" : ""
        property bool urgente: n !== null && n.urgency === 2
        property real duree: n ? n.expireTimeout || 0 : 0          // en secondes ; 0 : à nous de choisir
        property bool actionOr: n !== null && n.actionOr === true
        property var gestes: Regles.boutons(n ? n.actions : null)       // { texte, rang }
        function figer() {
            qui = qui; picto = picto; titre = titre; corps = corps; urgente = urgente; duree = duree; actionOr = actionOr; gestes = gestes;
            n = null; part = true;
        }
    }
    Component { id: fabrique; Carte {} }

    function surgir(n) {
        if (cartes.some(c => c.n === n)) return;
        var c = fabrique.createObject(notifs);
        c.n = n;          // (donnée à createObject, une notification locale serait recopiée, et `retirer` ne la reconnaîtrait plus)
        cartes = cartes.concat([c]);
    }
    // Elle s'en va : la fenêtre la fait sortir de l'écran, puis dit `finie`.
    function retirer(n) {
        var c = n ? cartes.find(c => c.n === n) : null;
        if (!c) return;
        c.figer();
        cartes = cartes.slice();                  // (pour que `surgies` suive)
    }
    function finie(carte) {
        if (cartes.indexOf(carte) < 0) return;
        cartes = cartes.filter(c => c !== carte);
        carte.destroy(1000);
    }
    function agir(carte, rang) {
        var n = carte.n;
        if (!n || !n.actions[rang]) return;
        n.actions[rang].invoke();
        retirer(n);
    }
    // Un clic sur la notification : ce que son programme a prévu (souvent, montrer sa fenêtre) ; sinon elle s'efface, sans plus.
    function cliquer(carte) {
        var rang = carte.n ? Regles.auClic(carte.n.actions) : -1;
        if (rang >= 0) agir(carte, rang); else retirer(carte.n);
    }
    function fermer(n) { if (!n) return; retirer(n); if (Theme.demo) demoToutes = demoToutes.filter(x => x !== n); else n.dismiss(); }
    // (Une notification locale, comme celle d'un appareil USB bloqué, a la même forme et son propre `dismiss`.)
    function toutFermer() { var liste = toutes.slice(); for (var i = 0; i < liste.length; i++) fermer(liste[i]); }

    // ----- démonstration -----
    function faux(app, picto, resume, corps, actions, or) {
        return { appName: app, picto: picto, summary: resume, body: corps, urgency: 1, expireTimeout: 0,
                 actions: actions.map(t => ({ text: t, invoke: function () {} })), actionOr: or === true };
    }
    property var demoToutes: [
        faux("il y a 20 min", "", "Sauvegarde terminée", "", [], false),
        faux("09:30, place du Lavoir", "", "Marché demain", "", [], false)
    ]
    Component.onCompleted: {
        // Les deux notifications du tunnel, telles que « igor-tunnel-etat --avis » les envoie.
        if (Theme.demo && Quickshell.env("IGOR_OUVRIR") === "notifs-tunnel")
            [
                faux("Igor", "cadenas", "Tunnel connecté", "Tout ce qui sort du portable passe par la maison.", [], false),
                faux("Igor", "cadenasOuvert", "Le tunnel ne répond pas", "Rien ne sort du portable tant qu'il n'est pas revenu.", ["Réessayer", "Portail Wi-Fi"], true)
            ].forEach(surgir);
        // La notification locale des mises à jour, telle que « igor-maj --avis » l'envoie.
        if (Theme.demo && Quickshell.env("IGOR_OUVRIR") === "notif-maj")
            surgir(faux("Igor", "bulle", "Mises à jour", "Des mises à jour sont disponibles depuis 3 jours. Rien ne s'installe tout seul : le volet d'Igor (« Mettre à jour ») ou la commande igor-maj.", [], false));
        if (Theme.demo && Quickshell.env("IGOR_OUVRIR") === "notifs")
            // Seulement ce qui existe : une notification d'une application, une d'Igor, un appareil USB bloqué.
            [
                faux("Messagerie", "", "Nouveau message", "« J'arrive dans 10 minutes. »", ["Ouvrir"], false),
                faux("Igor", "bulle", "", "La machine à laver a terminé.", [], false),
                faux("USB", "cadenas", "Appareil USB bloqué : Clé de 32 Go", "Il se présente comme : stockage. Il reste bloqué tant que vous ne l'autorisez pas.", ["Autoriser cette fois", "Ignorer"], false)
            ].forEach(surgir);
    }

    Loader { id: reel; active: !Theme.demo; source: "reel/NotifsReel.qml" }
}
