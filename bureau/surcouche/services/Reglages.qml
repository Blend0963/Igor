pragma Singleton
import QtQuick
import Quickshell
import qs
import "menu.js" as Regles

// Tous les réglages du portable, pour le lanceur. Seulement ceux qui existent ici. Choisir un réglage ouvre sa page : rien
// n'est allumé, coupé ni changé depuis le lanceur.
Singleton {
    id: reglages
    readonly property bool _lumiere: Ecran.luminosite >= 0 || Ecran.nuit >= 0
    readonly property bool _tunnel: Igor.horsTunnel || Reseau.tunnel >= 0
    readonly property bool _telephone: Igor.telephone !== null
    readonly property var liste: [
        { id: "wifi", groupe: "Réseau", nom: "Wi-Fi", picto: "wifi", la: Reseau.wifiPresent, mots: ["réseau", "internet", "mot de passe"] },
        { id: "cable", groupe: "Réseau", nom: "Câble", picto: "ethernet", la: Reseau.cableBranche, mots: ["ethernet", "réseau"] },
        { id: "bluetooth", groupe: "Réseau", nom: "Bluetooth", picto: "bluetooth", la: Reseau.bluetoothPresent, mots: ["casque", "appareils"] },
        { id: "tunnel", groupe: "Réseau", nom: "Tunnel", picto: "cadenas", la: _tunnel, mots: ["vpn", "wireguard", "maison"] },
        { id: "whonix", groupe: "Réseau", nom: "Whonix", picto: "passerelle", la: Whonix.present, mots: ["tor", "passerelle", "pont"] },
        { id: "ecrans", groupe: "Écran et son", nom: "Écrans", picto: "ecran", la: Ecrans.la, mots: ["affichage", "moniteur", "résolution", "taille"] },
        { id: "son", groupe: "Écran et son", nom: "Son et micro", picto: "son", la: Audio.pret, mots: ["audio", "volume", "casque", "enceintes"] },
        { id: "lumiere", groupe: "Écran et son", nom: "Luminosité", picto: "soleil", la: _lumiere, mots: ["lumière", "nuit", "clavier éclairé"] },
        { id: "energie", groupe: "Système", nom: "Énergie", picto: "marche", la: true, mots: ["batterie", "pile", "économie", "performance", "arrêt", "éteindre", "redémarrer", "veille", "verrouiller"] },
        { id: "maj", groupe: "Système", nom: "Mises à jour", picto: "relancer", la: Systeme.majActive, mots: ["version"] },
        { id: "machines", groupe: "Système", nom: "Machines", picto: "machine", la: Machines.la, mots: [] },
        { id: "raccourcis", groupe: "Système", nom: "Raccourcis", picto: "clavier", la: true, mots: ["aide", "touches"] },
        { id: "rapides", groupe: "Système", nom: "Réglages rapides", picto: "reglages", la: true, mots: ["avion", "ne pas déranger", "calme", "concentration", "rester actif", "éveil", "capture", "paramètres"] },
        { id: "telephone", groupe: "Igor", nom: "Téléphone", picto: "mobile", la: _telephone, mots: ["faire sonner"] },
        { id: "igor", groupe: "Igor", nom: "Réglages d'Igor", picto: "bulle", la: Fenetre.presente, mots: ["paramètres"] }
    ].filter(r => r.la)
    readonly property var groupes: {
        var g = [];
        liste.forEach(r => { var d = g.find(x => x.titre === r.groupe); if (d) d.liste.push(r); else g.push({ titre: r.groupe, liste: [r] }); });
        return g;
    }
    function chercher(texte) { return Regles.reglages(texte, liste); }

    // L'état, à droite du nom ; lu en direct.
    function etat(id) {
        switch (id) {
        case "wifi": return Reseau.wifiDetail;
        case "cable": return Reseau.cable ? "Connecté" : "Désactivé";
        case "bluetooth": return Reseau.bluetoothDetail;
        case "tunnel": return Igor.horsTunnel ? "Désactivé" : Reseau.tunnel === 1 ? "Connecté" : Reseau.tunnel === 2 ? "Connexion…" : "Déconnecté";
        case "whonix": return Whonix.etat === "reliee" ? "Connecté" : Whonix.etat === "arret" ? "Éteint" : Whonix.vue.mot;
        case "ecrans": return Ecran.externes === 0 ? "Intégré" : Ecran.externes === 1 ? "1 externe" : Ecran.externes + " externes";
        case "son": return Audio.muet ? "Désactivé" : Audio.sortie;
        case "lumiere": return Ecran.luminosite >= 0 ? Math.round(Ecran.luminosite * 100) + " %" : "";
        case "energie": return Energie.batterie ? Energie.pourcent + " %" : "";
        case "maj": return Systeme.majDisponibles ? "Disponibles" : Systeme.majVerifiee && Systeme.majNonSuivies === 0 && !Systeme.majEnPause ? "À jour" : "";
        case "telephone": return Igor.telephone && typeof Igor.telephone.batterie === "number" ? Igor.telephone.batterie + " %" : "";
        }
        return "";
    }
    // Ouvre la page. « machines » a son panneau (le lanceur l'ouvre).
    readonly property var _pages: ({ wifi: "wifi", bluetooth: "bluetooth", whonix: "whonix", ecrans: "ecrans", son: "son" })
    function ouvrir(id) {
        if (id === "raccourcis") Bureau.ouvrir("aide");
        else if (id === "maj" || id === "telephone") Bureau.ouvrir("volet");
        else if (id === "igor") { Bureau.fermer(); Fenetre.pages("reglages", null); }
        else { Bureau.ouvrir("rapide"); if (_pages[id]) Bureau.page = _pages[id]; }
    }
}
