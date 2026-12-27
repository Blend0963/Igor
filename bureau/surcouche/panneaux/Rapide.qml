import QtQuick
import qs
import qs.composants
import qs.services

// Les réglages rapides : les radios, la lumière, le son, l'énergie, la session. Chaque chose qui n'existe pas
// sur la machine s'efface. Redémarrer et éteindre demandent une confirmation.
Panneau {
    id: rapide
    bord: 18
    // page : "" (les réglages), "wifi" ou "bluetooth" (la liste, à la place des réglages : croquis 220)
    property string page: ""
    height: (page !== "" && liste.item ? liste.item.height : colonne.height) + 2 * bord
    Behavior on height { enabled: rapide.ouvert; NumberAnimation { duration: Theme.long_; easing.type: Easing.OutBack; easing.overshoot: 0.6 } }
    property string aConfirmer: ""
    onPageChanged: {
        Reseau.wifiChercher(page === "wifi");
        Reseau.btChercher(page === "bluetooth");
        if (page === "" && ouvert) foyer.forceActiveFocus();   // Échap referme de nouveau le panneau
    }
    Component.onCompleted: if (Bureau.demande.indexOf("rapide-wifi") === 0) page = "wifi"; else if (Bureau.demande === "rapide-bluetooth") page = "bluetooth"
    Item { id: foyer }
    Loader {
        id: liste
        width: parent.width
        active: rapide.page !== ""
        source: rapide.page === "wifi" ? "ListeWifi.qml" : rapide.page === "bluetooth" ? "ListeBluetooth.qml" : ""
        onLoaded: { item.width = Qt.binding(() => liste.width); item.forceActiveFocus(); }
        opacity: rapide.page !== "" ? 1 : 0
        x: rapide.page !== "" ? 0 : 28
        Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
        Behavior on x { NumberAnimation { duration: Theme.long_; easing.type: Theme.courbe } }
        Connections { target: liste.item; ignoreUnknownSignals: true; function onRetour() { rapide.page = ""; } }
    }

    onOuvertChanged: {
        aConfirmer = "";
        if (!ouvert && Bureau.demande.indexOf("rapide-") !== 0) page = "";
        if (ouvert) { Ecran.rafraichir(); Reseau.rafraichir(); }
    }
    Timer { id: oubli; interval: 5000; onTriggered: rapide.aConfirmer = "" }
    function confirmer(quoi, action) {
        if (aConfirmer === quoi) { aConfirmer = ""; Bureau.fermer(); action(); }
        else { aConfirmer = quoi; oubli.restart(); }
    }

    Column {
        id: colonne
        width: parent.width
        spacing: 12
        visible: opacity > 0.001
        opacity: rapide.page === "" ? 1 : 0
        x: rapide.page === "" ? 0 : -28
        Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
        Behavior on x { NumberAnimation { duration: Theme.long_; easing.type: Theme.courbe } }

        // ----- les tuiles -----
        Grid {
            id: grille
            width: parent.width
            columns: 2
            spacing: 10
            readonly property real pas: (width - 10) / 2
            Tuile { visible: Reseau.wifiPresent; width: grille.pas; rang: 0; montre: rapide.ouvert; enLigne: true; icone: "wifi"; nom: "Wi-Fi"; detail: Reseau.wifiDetail; allumee: Reseau.wifi; onActive: Reseau.basculerWifi(); fleche: true; onOuvre: rapide.page = "wifi" }
            Tuile { visible: Reseau.tunnel >= 0; width: grille.pas; rang: 1; montre: rapide.ouvert; enLigne: true; inerte: true; icone: "cadenas"; nom: "Tunnel"; detail: Reseau.tunnel === 1 ? "monté" : Reseau.tunnel === 2 ? "connexion…" : "absent"; allumee: Reseau.tunnel === 1 }
            Tuile { visible: Reseau.bluetoothPresent; width: grille.pas; rang: 2; montre: rapide.ouvert; enLigne: true; icone: "bluetooth"; nom: "Bluetooth"; detail: Reseau.bluetoothDetail; allumee: Reseau.bluetooth; onActive: Reseau.basculerBluetooth(); fleche: true; onOuvre: rapide.page = "bluetooth" }
            Tuile { visible: Ecran.nuit >= 0; width: grille.pas; rang: 3; montre: rapide.ouvert; enLigne: true; icone: "lune"; nom: "Lumière de nuit"; detail: Ecran.nuit === 1 ? "allumée" : "éteinte"; allumee: Ecran.nuit === 1; onActive: Ecran.basculerNuit() }
            Tuile { width: grille.pas; rang: 4; montre: rapide.ouvert; enLigne: true; inerte: true; icone: "ecran"; nom: "Écran externe"; detail: Ecran.externes === 0 ? "aucun" : Ecran.externes === 1 ? "1 relié" : Ecran.externes + " reliés"; allumee: Ecran.externes > 0 }
            Tuile { visible: Reseau.wifiPresent || Reseau.bluetoothPresent; width: grille.pas; rang: 5; montre: rapide.ouvert; enLigne: true; icone: "avion"; nom: "Mode avion"; detail: Reseau.avion ? "allumé" : "éteint"; allumee: Reseau.avion; onActive: Reseau.basculerAvion() }
        }

        // ----- les glissières -----
        Carte {
            visible: Ecran.luminosite >= 0 || Ecran.clavier >= 0 || Audio.pret
            width: parent.width
            bordH: 14; bordV: 10
            Glissiere { visible: Ecran.luminosite >= 0; width: parent.width; icone: "soleil"; valeur: Math.max(0, Ecran.luminosite); onRegle: v => Ecran.reglerLuminosite(v) }
            Glissiere { visible: Ecran.clavier >= 0; width: parent.width; icone: "clavier"; valeur: Math.max(0, Ecran.clavier); onRegle: v => Ecran.reglerClavier(v) }
            Glissiere { visible: Audio.pret; width: parent.width; icone: Audio.muet ? "sonCoupe" : "son"; valeur: Audio.muet ? 0 : Audio.volume; onRegle: v => Audio.regler(v) }
            Item { visible: Audio.pret; width: 1; height: 4 }
            Item {
                visible: Audio.pret
                width: parent.width; height: sortie.height
                Ligne { id: sortie; width: parent.width; titre: "Sortie : " + Audio.sortie; detail: Audio.micro !== "" ? "micro : " + Audio.micro : "" }
                MouseArea { anchors.fill: parent; onClicked: Audio.sortieSuivante() }
            }
        }

        // ----- l'énergie -----
        Carte {
            visible: Energie.batterie || Energie.profil >= 0
            width: parent.width
            bordH: 14; bordV: 12
            ecart: 10
            Etiquette { text: Energie.batterie ? "Énergie · " + Energie.resume : "Énergie"; font.pixelSize: 11 }
            Segments {
                visible: Energie.profil >= 0
                width: parent.width
                choix: Energie.performance ? ["Économie", "Équilibré", "Performance"] : ["Économie", "Équilibré"]
                courant: Energie.profil
                onChoisi: rang => Energie.reglerProfil(rang)
            }
            Ligne {
                visible: Systeme.limiteCharge > 0
                width: parent.width
                point: "vert"
                titre: "Charge limitée à " + Systeme.limiteCharge + " %"
                detail: "ménage la batterie quand il reste branché"
            }
        }

        // ----- la caméra et le micro : ce que le service d'Igor en voit (en service ou au repos) -----
        Carte {
            visible: Igor.present && typeof Igor.etat.visio === "boolean"
            width: parent.width
            bordH: 14; bordV: 4
            Ligne {
                width: parent.width
                filet: false
                point: Igor.present && Igor.etat.visio === true ? "ambre" : "vert"
                titre: "Caméra et micro"
                detail: Igor.present && Igor.etat.visio === true ? "en service en ce moment" : "au repos"
            }
        }

        // ----- la session -----
        Row {
            id: session
            width: parent.width
            spacing: 8
            readonly property real pas: (width - 24) / 4
            Bouton { plein: true; width: session.pas; texte: "Verrouiller"; onActive: { Bureau.fermer(); Session.verrouiller(); } }
            Bouton { plein: true; width: session.pas; texte: "Veille"; onActive: { Bureau.fermer(); Session.veille(); } }
            Bouton { plein: true; width: session.pas; texte: rapide.aConfirmer === "redemarrer" ? "Confirmer ?" : "Redémarrer"; ton: rapide.aConfirmer === "redemarrer" ? "rouge" : ""; onActive: rapide.confirmer("redemarrer", Session.redemarrer) }
            Bouton { plein: true; width: session.pas; texte: rapide.aConfirmer === "eteindre" ? "Confirmer ?" : "Éteindre"; ton: rapide.aConfirmer === "eteindre" ? "rouge" : ""; onActive: rapide.confirmer("eteindre", Session.eteindre) }
        }
    }
}
