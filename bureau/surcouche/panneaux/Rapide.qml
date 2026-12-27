import QtQuick
import qs
import qs.composants
import qs.services

// Les réglages rapides (croquis 223) : les ronds, les glissières, l'énergie, la session. Chaque chose qui n'existe pas
// sur la machine s'efface. Redémarrer et éteindre demandent une confirmation.
Panneau {
    id: rapide
    // page : "" (les réglages), "wifi", "bluetooth" (croquis 220), "whonix" (le détail), "ecrans" ou "son" : à la place des réglages
    property string page: ""
    height: (page !== "" && liste.item ? liste.item.height : colonne.height) + 2 * bord
    Behavior on height { enabled: rapide.ouvert; NumberAnimation { duration: Theme.long_; easing.type: Easing.OutCubic } }
    property string aConfirmer: ""
    onPageChanged: {
        Reseau.wifiChercher(page === "wifi");
        Reseau.btChercher(page === "bluetooth");
        if (page === "" && ouvert) foyer.forceActiveFocus();   // Échap referme de nouveau le panneau
    }
    Component.onCompleted: if (Bureau.demande.indexOf("rapide-wifi") === 0) page = "wifi"; else if (Bureau.demande === "rapide-bluetooth") page = "bluetooth"; else if (Bureau.demande === "rapide-whonix") page = "whonix"; else if (Bureau.demande.indexOf("rapide-ecrans") === 0) page = "ecrans"; else if (Bureau.demande === "rapide-son") page = "son"; else if (Bureau.demande === "rapide-tunnel") aConfirmer = "tunnel"
    // La barre demande une page précise, panneau ouvert ou non.
    function suivreDemande() { if (ouvert && Bureau.page !== "") { page = Bureau.page; Bureau.page = ""; } }
    Connections { target: Bureau; function onPageChanged() { rapide.suivreDemande(); } }
    Item { id: foyer }
    Loader {
        id: liste
        width: parent.width
        active: rapide.page !== ""
        source: rapide.page === "wifi" ? "ListeWifi.qml" : rapide.page === "bluetooth" ? "ListeBluetooth.qml" : rapide.page === "whonix" ? "DetailWhonix.qml" : rapide.page === "ecrans" ? "ListeEcrans.qml" : rapide.page === "son" ? "ListeSon.qml" : ""
        onLoaded: { item.width = Qt.binding(() => liste.width); item.forceActiveFocus(); }
        opacity: rapide.page !== "" ? 1 : 0
        x: rapide.page !== "" ? 0 : 28
        Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
        Behavior on x { NumberAnimation { duration: Theme.long_; easing.type: Theme.courbe } }
        Connections { target: liste.item; ignoreUnknownSignals: true; function onRetour() { rapide.page = ""; } }
    }

    onOuvertChanged: {
        if (Bureau.demande !== "rapide-tunnel") aConfirmer = "";
        suivreDemande();
        if (!ouvert && Bureau.demande.indexOf("rapide-") !== 0) page = "";
        if (ouvert) { Ecran.rafraichir(); Reseau.rafraichir(); Maison.rafraichir(); }
    }
    Timer { id: oubli; interval: 6000; onTriggered: rapide.aConfirmer = "" }
    function agir(quoi) {
        if (quoi === "verrouiller") { Bureau.fermer(); Session.verrouiller(); }
        else if (quoi === "veille") { Bureau.fermer(); Session.veille(); }
        else if (aConfirmer !== quoi) { aConfirmer = quoi; oubli.restart(); }
        else {
            // Le panneau se ferme d'abord : la fenêtre du mot de passe doit pouvoir prendre le clavier.
            aConfirmer = ""; Bureau.fermer();
            if (quoi === "redemarrer") Session.redemarrer();
            else if (quoi === "eteindre") Session.eteindre();
            else if (quoi === "tunnel") Igor.suspendreTunnel();
        }
    }

    Column {
        id: colonne
        width: parent.width
        move: Transition { enabled: rapide.ouverture === 1; NumberAnimation { property: "y"; duration: Theme.long_; easing.type: Theme.courbe } }
        visible: opacity > 0.001
        opacity: rapide.page === "" ? 1 : 0
        x: rapide.page === "" ? 0 : -28
        Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
        Behavior on x { NumberAnimation { duration: Theme.long_; easing.type: Theme.courbe } }

        // ----- les ronds -----
        Grid {
            id: grille
            width: parent.width
            columns: 4
            columnSpacing: 6; rowSpacing: 18
            readonly property real pas: (width - 18) / 4
            Rond { visible: Reseau.wifiPresent; width: grille.pas; icone: "wifi"; nom: "Wi-Fi"; detail: Reseau.wifiDetail; allume: Reseau.wifi; liste: true; onActive: Reseau.basculerWifi(); onOuvre: rapide.page = "wifi" }
            // Le câble, seulement s'il est branché : un appui le coupe (il reste coupé jusqu'au prochain appui, ou au rebranchement).
            Rond { visible: Reseau.cableBranche; width: grille.pas; icone: "ethernet"; nom: "Câble"; detail: Reseau.cableEnCours ? "un instant…" : Reseau.cable ? "relié" : "coupé"; allume: Reseau.cable; onActive: Reseau.basculerCable() }
            Rond { visible: Reseau.bluetoothPresent; width: grille.pas; icone: "bluetooth"; nom: "Bluetooth"; detail: Reseau.bluetoothDetail; allume: Reseau.bluetooth; liste: true; onActive: Reseau.basculerBluetooth(); onOuvre: rapide.page = "bluetooth" }
            // Le tunnel : le couper demande une confirmation (tout sortira à découvert) ; le reprendre, non. Dans les deux cas,
            // le système réclame ensuite le mot de passe ou le doigt.
            Rond {
                readonly property bool monte: Reseau.tunnel === 1 && !Igor.horsTunnel
                visible: Igor.horsTunnel || Reseau.tunnel >= 0
                width: grille.pas
                inerte: !Igor.tunnelReglable || Igor.tunnelEnCours
                icone: monte ? "cadenas" : "cadenasOuvert"
                nom: "Tunnel"
                detail: Igor.tunnelEnCours ? "un instant…" : Igor.horsTunnel ? "coupé" : monte ? "maison" : Reseau.tunnel === 2 ? "connexion…" : "absent"
                allume: monte
                // Le rond pose la question ou la retire ; il ne la confirme jamais (un double clic non plus) : seul « Oui » le fait.
                onActive: {
                    if (Igor.horsTunnel) { Bureau.fermer(); Igor.reprendreTunnel(); }
                    else if (rapide.aConfirmer === "tunnel") rapide.aConfirmer = "";
                    else rapide.agir("tunnel");
                }
            }
            Rond { visible: Igor.present; width: grille.pas; icone: "calme"; nom: "Calme"; detail: Igor.concentration ? "oui" : "non"; allume: Igor.concentration; onActive: Igor.concentrer(!Igor.concentration) }
            // La lampe de la pièce : un appui l'allume ou l'éteint ; son nom (ou un clic droit) ouvre la fenêtre « Maison ».
            Rond {
                visible: Maison.lampe !== null
                width: grille.pas
                icone: "lampe"; maison: true
                nom: Maison.nom !== "" ? Maison.nom : Maison.lampe ? Maison.lampe.nom : ""
                detail: !Maison.lampe ? "" : !Maison.lampe.actif ? "éteinte" : Maison.lampe.valeur !== null ? Math.round(Maison.lampe.valeur) + " %" : "allumée"
                allume: Maison.lampe !== null && Maison.lampe.actif
                liste: Fenetre.presente
                onActive: { if (Maison.lampe) Maison.basculer(Maison.lampe.id); }
                onOuvre: { Bureau.fermer(); Fenetre.ouvrir(0); }
            }
            Rond { visible: Ecran.nuit >= 0; width: grille.pas; icone: "lune"; nom: "Nuit"; detail: Ecran.nuit === 1 ? "oui" : "non"; allume: Ecran.nuit === 1; onActive: Ecran.basculerNuit() }
            Rond { width: grille.pas; inerte: !Ecrans.la; liste: Ecrans.la; onActive: rapide.page = "ecrans"; onOuvre: rapide.page = "ecrans"; icone: "ecran"; nom: "Écran"; detail: Ecran.externes === 0 ? "aucun" : Ecran.externes === 1 ? "1 relié" : Ecran.externes + " reliés"; allume: Ecran.externes > 0 }
            Rond { width: grille.pas; icone: "tasse"; nom: "Éveil"; detail: Session.eveil ? "pas de veille" : "non"; allume: Session.eveil; onActive: Session.basculerEveil() }
            Rond { visible: Reseau.wifiPresent || Reseau.bluetoothPresent; width: grille.pas; icone: "avion"; nom: "Avion"; detail: Reseau.avion ? "oui" : "non"; allume: Reseau.avion; onActive: Reseau.basculerAvion() }
        }

        // ----- les glissières -----
        Item { width: 1; height: 22 }
        Column {
            width: parent.width
            spacing: 10
            Glissiere { visible: Ecran.luminosite >= 0; width: parent.width; icone: "soleil"; valeur: Math.max(0, Ecran.luminosite); onRegle: v => Ecran.reglerLuminosite(v) }
            Glissiere { visible: Audio.pret; width: parent.width; icone: Audio.icone; valeur: Audio.muet ? 0 : Audio.volume; onRegle: v => Audio.regler(v) }
            Glissiere { visible: Ecran.clavier >= 0; width: parent.width; icone: "clavier"; valeur: Math.max(0, Ecran.clavier); onRegle: v => Ecran.reglerClavier(v) }
        }

        // ----- d'où sort le son, ce qui joue, qui écoute -----
        component Mot: Item {
            id: mot
            property string icone: ""
            property string titre: ""
            property string detail: ""
            property string geste: ""
            property color couleur: Theme.doux
            signal active()
            width: colonne.width; height: 34
            Matiere { anchors.fill: parent; genre: "rien"; rayon: 17; survol: zoneMot.containsMouse; presse: zoneMot.pressed }
            opacity: visible ? 1 : 0
            Behavior on opacity { NumberAnimation { duration: Theme.long_ } }
            Icone { x: 16; anchors.verticalCenter: parent.verticalCenter; taille: 19; nom: mot.icone; couleur: mot.couleur }
            Texte { x: 50; width: parent.width - x - (gesteMot.visible ? 50 : 16); anchors.verticalCenter: parent.verticalCenter; text: mot.titre + (mot.detail !== "" ? ", " + mot.detail : ""); color: Theme.texte; font.pixelSize: 14 }
            Icone { id: gesteMot; visible: mot.geste !== ""; anchors.right: parent.right; anchors.rightMargin: 16; anchors.verticalCenter: parent.verticalCenter; taille: 18; nom: mot.geste; couleur: Theme.texte }
            MouseArea { id: zoneMot; anchors.fill: parent; hoverEnabled: mot.geste !== ""; enabled: mot.geste !== ""; onClicked: mot.active() }
        }
        Item { width: 1; height: 8 }
        Mot { visible: Audio.pret; icone: "casque"; titre: Audio.sortie; detail: Audio.micro !== "" ? "micro : " + Audio.micro : ""; geste: "chevron"; onActive: rapide.page = "son" }
        Mot { visible: Lecteur.present; icone: "enceinte"; titre: "Musique"; detail: Lecteur.texte; geste: Lecteur.joue ? "pause" : "lire"; onActive: Lecteur.basculer() }
        // Une capture : une zone à choisir (Impr), ou tout l'écran (Maj + Impr). Le panneau se referme d'abord.
        Item {
            width: parent.width; height: 40
            Icone { x: 16; anchors.verticalCenter: parent.verticalCenter; taille: 19; nom: "capture"; couleur: Theme.doux }
            Texte { x: 50; anchors.verticalCenter: parent.verticalCenter; text: "Capture"; font.pixelSize: 14 }
            Row {
                anchors.right: parent.right; anchors.rightMargin: 8; anchors.verticalCenter: parent.verticalCenter
                spacing: 6
                Bouton { hauteur: 30; texte: "Une zone"; onActive: { Bureau.fermer(); Session.capturer("zone"); } }
                Bouton { hauteur: 30; texte: "Tout l'écran"; onActive: { Bureau.fermer(); Session.capturer("ecran"); } }
            }
        }
        // Ce que le service d'Igor voit de la caméra et du micro : montré seulement quand ils servent.
        Mot { visible: Igor.present && Igor.etat.visio === true; icone: "micro"; couleur: Theme.ambreClair; titre: "Caméra ou micro en service" }

        // ----- l'énergie -----
        Item { visible: segments.visible; width: 1; height: 8 }
        Segments {
            id: segments
            visible: Energie.profil >= 0
            width: parent.width
            choix: Energie.performance ? ["Économie", "Équilibré", "Performance"] : ["Économie", "Équilibré"]
            courant: Energie.profil
            onChoisi: rang => Energie.reglerProfil(rang)
        }

        // ----- la session -----
        Item { width: 1; height: 14 }
        Item {
            id: bas
            width: parent.width; height: 40
            property string survole: ""
            readonly property var noms: ({ verrouiller: "Verrouiller", veille: "Mettre en veille", redemarrer: "Redémarrer", eteindre: "Éteindre", tunnel: "Couper le tunnel" })
            // La question et ce qu'elle remplace se croisent : l'une s'en va vers le haut, puis l'autre monte d'en bas
            // (l'une après l'autre : deux textes superposés ne se lisent pas).
            readonly property bool demande: rapide.aConfirmer !== ""
            property string derniere: ""              // la question reste lisible le temps de s'effacer
            Connections { target: rapide; function onAConfirmerChanged() { if (rapide.aConfirmer !== "") bas.derniere = rapide.aConfirmer; } }
            Component.onCompleted: derniere = rapide.aConfirmer
            property real croise: demande ? 1 : 0
            Behavior on croise { NumberAnimation { duration: Theme.long_; easing.type: Theme.courbe } }
            Column {
                visible: opacity > 0.001
                opacity: Math.max(0, 1 - 2 * bas.croise)
                transform: Translate { y: -14 * bas.croise }
                anchors.verticalCenter: parent.verticalCenter
                width: parent.width - gestes.width - 10
                Texte { width: parent.width; text: bas.survole !== "" ? bas.noms[bas.survole] : Energie.batterie ? Energie.resume : ""; font.pixelSize: 14 }
                Texte { width: parent.width; visible: bas.survole === "" && Systeme.limiteCharge > 0 && Systeme.limiteCharge < 100; text: "limitée à " + Systeme.limiteCharge + " %, pour la ménager"; color: Theme.doux; font.pixelSize: 12 }
            }
            Row {
                id: gestes
                enabled: !bas.demande
                visible: opacity > 0.001
                opacity: Math.max(0, 1 - 2 * bas.croise)
                transform: Translate { y: -14 * bas.croise }
                anchors.right: parent.right; anchors.rightMargin: -8
                anchors.verticalCenter: parent.verticalCenter
                Repeater {
                    model: [{ quoi: "verrouiller", icone: "cadenas" }, { quoi: "veille", icone: "lune" }, { quoi: "redemarrer", icone: "relancer" }, { quoi: "eteindre", icone: "marche" }]
                    Item {
                        id: geste
                        required property var modelData
                        width: 38; height: 38
                        scale: zoneGeste.pressed ? 0.9 : 1
                        Behavior on scale { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }
                        Matiere { anchors.fill: parent; genre: "rien"; rayon: 19; survol: zoneGeste.containsMouse; presse: zoneGeste.pressed }
                        Icone { anchors.centerIn: parent; taille: 20; nom: geste.modelData.icone; couleur: Theme.texte }
                        MouseArea {
                            id: zoneGeste
                            anchors.fill: parent; hoverEnabled: true
                            onContainsMouseChanged: if (containsMouse) bas.survole = geste.modelData.quoi; else if (bas.survole === geste.modelData.quoi) bas.survole = ""
                            onClicked: rapide.agir(geste.modelData.quoi)
                        }
                    }
                }
            }
            Column {
                visible: opacity > 0.001
                opacity: Math.max(0, 2 * bas.croise - 1)
                transform: Translate { y: 14 * (1 - bas.croise) }
                anchors.verticalCenter: parent.verticalCenter
                Texte { text: (bas.noms[bas.derniere] || "") + (bas.derniere === "tunnel" ? " ?" : " maintenant ?"); font.pixelSize: 14; font.weight: Font.Medium }
                Texte { visible: bas.derniere === "tunnel"; text: "Tout sortira à découvert."; color: Theme.rougeClair; font.pixelSize: 12 }
            }
            Row {
                // On n'appuie sur « Oui » qu'une fois la question bien en place : un double clic sur « Éteindre » n'y tombe pas.
                enabled: bas.demande && bas.croise > 0.95
                visible: opacity > 0.001
                opacity: Math.max(0, 2 * bas.croise - 1)
                transform: Translate { y: 14 * (1 - bas.croise) }
                anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
                spacing: 8
                Bouton { texte: "Non"; onActive: rapide.aConfirmer = "" }
                Bouton { texte: "Oui"; ton: "rouge"; onActive: rapide.agir(rapide.aConfirmer) }
            }
        }
    }
}
