import QtQuick
import qs
import qs.composants
import qs.services

// Les réglages rapides (croquis 227) : les ronds, les glissières, l'énergie, la session. Chaque chose qui n'existe pas
// sur la machine s'efface. Redémarrer et éteindre demandent une confirmation.
Panneau {
    id: rapide
    // page : "" (les réglages), "wifi", "bluetooth" (croquis 220), "whonix" (le détail), "ecrans" ou "son" : à la place des réglages
    property string page: ""
    readonly property real voulue: page !== "" && liste.item ? liste.item.height : colonne.height
    property real hauteurMax: 100000       // donnée par le calque : sur un petit écran, le panneau défile
    height: Math.min(hauteurMax, voulue + 2 * bord)
    Behavior on height { enabled: rapide.ouvert; NumberAnimation { duration: Theme.long_; easing.type: Easing.OutCubic } }
    property string aConfirmer: ""
    onPageChanged: {
        Reseau.wifiChercher(page === "wifi");
        Reseau.btChercher(page === "bluetooth");
        if (page === "" && ouvert) foyer.forceActiveFocus();   // Échap referme de nouveau le panneau
        vue.contentY = 0;
    }
    Component.onCompleted: if (Bureau.demande.indexOf("rapide-wifi") === 0) page = "wifi"; else if (Bureau.demande === "rapide-bluetooth") page = "bluetooth"; else if (Bureau.demande === "rapide-whonix") page = "whonix"; else if (Bureau.demande.indexOf("rapide-ecrans") === 0) page = "ecrans"; else if (Bureau.demande === "rapide-son") page = "son"; else if (Bureau.demande === "rapide-tunnel") aConfirmer = "tunnel"
    // La barre demande une page précise, panneau ouvert ou non.
    function suivreDemande() { if (ouvert && Bureau.page !== "") { page = Bureau.page; Bureau.page = ""; } }
    Connections { target: Bureau; function onPageChanged() { rapide.suivreDemande(); } }
    Item { id: foyer }
    onOuvertChanged: {
        if (Bureau.demande !== "rapide-tunnel") aConfirmer = "";
        suivreDemande();
        if (ouvert) vue.contentY = 0;
        if (!ouvert && Bureau.demande.indexOf("rapide-") !== 0) page = "";
        if (ouvert) { Ecran.rafraichir(); Reseau.rafraichir(); Maison.rafraichir(); }
    }
    Timer { id: oubli; interval: 6000; onTriggered: rapide.aConfirmer = "" }
    function agir(quoi) {
        if (quoi === "verrouiller") { Bureau.fermer(); Session.verrouiller(); }
        else if (quoi === "veille") { Bureau.fermer(); Session.veille(); }
        else if (quoi === "zone" || quoi === "ecran") { Bureau.fermer(); Session.capturer(quoi); }
        else if (aConfirmer !== quoi) { aConfirmer = quoi; oubli.restart(); }
        else {
            // Le panneau se ferme d'abord : la fenêtre du mot de passe doit pouvoir prendre le clavier.
            aConfirmer = ""; Bureau.fermer();
            if (quoi === "redemarrer") Session.redemarrer();
            else if (quoi === "eteindre") Session.eteindre();
            else if (quoi === "tunnel") Igor.suspendreTunnel();
        }
    }

    Flickable {
        id: vue
        Elan { vue: vue }
        Bords { vue: vue; deborde: vue.utile }
        readonly property bool utile: rapide.voulue + 2 * rapide.bord > rapide.hauteurMax + 1
        anchors.fill: parent
        anchors.margins: -rapide.bord        // jusqu'au bord du verre : ni les ombres ni un bouton ne sont coupés
        contentHeight: rapide.voulue + 2 * rapide.bord
        interactive: utile
        boundsBehavior: Flickable.StopAtBounds
        // Une question se pose tout en bas : elle doit se voir en entier.
        onContentHeightChanged: if (rapide.aConfirmer !== "") contentY = Math.max(0, contentHeight - height)

        Loader {
            id: liste
            y: rapide.bord
            width: vue.width - 2 * rapide.bord
            active: rapide.page !== ""
            source: rapide.page === "wifi" ? "ListeWifi.qml" : rapide.page === "bluetooth" ? "ListeBluetooth.qml" : rapide.page === "whonix" ? "DetailWhonix.qml" : rapide.page === "ecrans" ? "ListeEcrans.qml" : rapide.page === "son" ? "ListeSon.qml" : ""
            onLoaded: { item.width = Qt.binding(() => liste.width); item.forceActiveFocus(); }
            opacity: rapide.page !== "" ? 1 : 0
            x: rapide.bord + (rapide.page !== "" ? 0 : 28)
            Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
            Behavior on x { NumberAnimation { duration: Theme.long_; easing.type: Theme.courbe } }
            Connections { target: liste.item; ignoreUnknownSignals: true; function onRetour() { rapide.page = ""; } }
        }

        Column {
            id: colonne
            y: rapide.bord
            width: vue.width - 2 * rapide.bord
            move: Transition { enabled: rapide.ouverture === 1; NumberAnimation { property: "y"; duration: Theme.long_; easing.type: Theme.courbe } }
            visible: opacity > 0.001
            opacity: rapide.page === "" ? 1 : 0
            x: rapide.bord + (rapide.page === "" ? 0 : -28)
            Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
            Behavior on x { NumberAnimation { duration: Theme.long_; easing.type: Theme.courbe } }

            // ----- les ronds -----
            Grid {
                id: grille
                width: parent.width
                columns: 4
                columnSpacing: 8; rowSpacing: 18
                readonly property real pas: (width - 24) / 4
                Rond { visible: Reseau.wifiPresent; width: grille.pas; icone: "wifi"; nom: "Wi-Fi"; detail: Reseau.wifiDetail; allume: Reseau.wifi; liste: true; onActive: Reseau.basculerWifi(); onOuvre: rapide.page = "wifi" }
                // Le câble, seulement s'il est branché : un appui le coupe (il reste coupé jusqu'au prochain appui, ou au rebranchement).
                Rond { visible: Reseau.cableBranche; width: grille.pas; icone: "ethernet"; nom: "Câble"; detail: Reseau.cableEnCours ? "Connexion…" : Reseau.cable ? "Connecté" : "Désactivé"; allume: Reseau.cable; onActive: Reseau.basculerCable() }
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
                    detail: Igor.tunnelEnCours || (!Igor.horsTunnel && Reseau.tunnel === 2) ? "Connexion…" : Igor.horsTunnel ? "Désactivé" : monte ? "Connecté" : "Déconnecté"
                    allume: monte
                    // Le rond pose la question ou la retire ; il ne la confirme jamais (un double clic non plus) : seul « Couper » le fait.
                    onActive: {
                        if (Igor.horsTunnel) { Bureau.fermer(); Igor.reprendreTunnel(); }
                        else if (rapide.aConfirmer === "tunnel") rapide.aConfirmer = "";
                        else rapide.agir("tunnel");
                    }
                }
                Rond { visible: Igor.present; width: grille.pas; icone: "calme"; nom: "Ne pas déranger"; detail: Igor.concentration ? "Activé" : "Désactivé"; allume: Igor.concentration; onActive: Igor.concentrer(!Igor.concentration) }
                // La lampe de la pièce : un appui l'allume ou l'éteint ; son nom (ou un clic droit) ouvre la fenêtre « Maison ».
                Rond {
                    visible: Maison.lampe !== null
                    width: grille.pas
                    icone: "lampe"; maison: true
                    nom: Maison.nom !== "" ? Maison.nom : Maison.lampe ? Maison.lampe.nom : ""
                    detail: !Maison.lampe ? "" : !Maison.lampe.actif ? "Éteinte" : Maison.lampe.valeur !== null ? Math.round(Maison.lampe.valeur) + " %" : "Allumée"
                    allume: Maison.lampe !== null && Maison.lampe.actif
                    liste: Fenetre.presente
                    onActive: { if (Maison.lampe) Maison.basculer(Maison.lampe.id); }
                    onOuvre: { Bureau.fermer(); Fenetre.ouvrir(0); }
                }
                Rond { visible: Ecran.nuit >= 0; width: grille.pas; icone: "lune"; nom: "Nuit"; detail: Ecran.nuit === 1 ? "Activé" : "Désactivé"; allume: Ecran.nuit === 1; onActive: Ecran.basculerNuit() }
                Rond { width: grille.pas; inerte: !Ecrans.la; liste: Ecrans.la; onActive: rapide.page = "ecrans"; onOuvre: rapide.page = "ecrans"; icone: "ecran"; nom: "Écrans"; detail: Ecran.externes === 0 ? "Intégré" : Ecran.externes === 1 ? "1 externe" : Ecran.externes + " externes"; allume: Ecran.externes > 0 }
                Rond { width: grille.pas; icone: "tasse"; nom: "Rester actif"; detail: Session.eveil ? "Activé" : "Désactivé"; allume: Session.eveil; onActive: Session.basculerEveil() }
                // Le spectre sous les fenêtres et la bordure à la couleur de la pochette ; seulement quand il y a de la musique, ou qu'il est allumé.
                Rond { visible: Musique.present || Musique.anime; width: grille.pas; icone: "spectre"; nom: "Bureau animé"; detail: !Musique.anime ? "Désactivé" : Energie.profil === 0 || !Theme.animations ? "En économie" : "Activé"; allume: Musique.anime; onActive: Musique.basculerAnime() }
                Rond { visible: Reseau.wifiPresent || Reseau.bluetoothPresent; width: grille.pas; icone: "avion"; nom: "Avion"; detail: Reseau.avion ? "Activé" : "Désactivé"; allume: Reseau.avion; onActive: Reseau.basculerAvion() }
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
            Mot { visible: Audio.pret; icone: "casque"; titre: Audio.sortie; detail: Audio.micro; geste: "chevron"; onActive: rapide.page = "son" }
            Mot { visible: Lecteur.present; icone: "enceinte"; titre: "Musique"; detail: Lecteur.texte; geste: Lecteur.joue ? "pause" : "lire"; onActive: Lecteur.basculer() }
            // Ce que le service d'Igor voit de la caméra et du micro : montré seulement quand ils servent.
            Mot { visible: Igor.present && Igor.etat.visio === true; icone: "micro"; couleur: Theme.ambreClair; titre: "Caméra ou micro utilisé" }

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
            Item { width: 1; height: 18 }
            Item {
                id: bas
                width: parent.width
                height: 46 + (question.height - 46) * Math.max(0, 2 * croise - 1)
                property string survole: ""
                readonly property var noms: ({ capture: "Capture", verrouiller: "Verrouiller", veille: "Mettre en veille", redemarrer: "Redémarrer", eteindre: "Éteindre" })
                readonly property var questions: ({ capture: "Capture", redemarrer: "Redémarrer l'ordinateur ?", eteindre: "Éteindre l'ordinateur ?", tunnel: "Couper le tunnel ?" })
                readonly property var gestesOui: ({ redemarrer: "Redémarrer", eteindre: "Éteindre", tunnel: "Couper" })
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
                    height: 46
                    width: parent.width - gestes.width - 10
                    Item { width: 1; height: (46 - pile.height - (detailPile.visible ? detailPile.height : 0)) / 2 }
                    Texte { id: pile; width: parent.width; text: bas.survole !== "" ? bas.noms[bas.survole] : Energie.batterie ? Energie.pourcent + " %" : ""; font.pixelSize: bas.survole !== "" ? 14 : 16; font.weight: Font.Medium; wrapMode: Text.WordWrap; maximumLineCount: 2 }
                    Texte { id: detailPile; width: parent.width; visible: bas.survole === "" && text !== ""; text: Energie.detail; color: Theme.doux; font.pixelSize: 14 }
                }
                Row {
                    id: gestes
                    enabled: !bas.demande
                    visible: opacity > 0.001
                    opacity: Math.max(0, 1 - 2 * bas.croise)
                    transform: Translate { y: -14 * bas.croise }
                    anchors.right: parent.right
                    y: 1
                    spacing: 8
                    Repeater {
                        model: [{ quoi: "capture", icone: "capture" }, { quoi: "verrouiller", icone: "cadenas" }, { quoi: "veille", icone: "lune" }, { quoi: "redemarrer", icone: "relancer" }, { quoi: "eteindre", icone: "marche" }]
                        BoutonRond {
                            id: geste
                            required property var modelData
                            icone: modelData.icone
                            onSurvolChanged: if (survol) bas.survole = modelData.quoi; else if (bas.survole === modelData.quoi) bas.survole = ""
                            onActive: rapide.agir(modelData.quoi)
                        }
                    }
                }
                Column {
                    id: question
                    visible: opacity > 0.001
                    opacity: Math.max(0, 2 * bas.croise - 1)
                    transform: Translate { y: 14 * (1 - bas.croise) }
                    width: parent.width
                    spacing: 4
                    Texte { width: parent.width; text: bas.questions[bas.derniere] || ""; font.pixelSize: 16; font.weight: Font.Medium }
                    Texte { visible: bas.derniere === "tunnel"; width: parent.width; text: "Internet ne passera plus par la maison."; color: "#cfc9bf"; font.pixelSize: 14 }
                    Item { width: 1; height: 8 }
                    Row {
                        // On n'appuie sur « Éteindre » qu'une fois la question bien en place : un double clic n'y tombe pas.
                        enabled: bas.demande && bas.croise > 0.95
                        spacing: 10
                        // Une capture : une zone à choisir (Impr), ou tout l'écran (Maj + Impr). Le panneau se referme d'abord.
                        Bouton { visible: bas.derniere === "capture"; texte: "Capturer une zone"; onActive: rapide.agir("zone") }
                        Bouton { visible: bas.derniere === "capture"; texte: "Capturer l'écran"; onActive: rapide.agir("ecran") }
                        Bouton { visible: bas.derniere !== "capture"; texte: "Annuler"; onActive: rapide.aConfirmer = "" }
                        Bouton { visible: bas.derniere !== "capture"; texte: bas.gestesOui[bas.derniere] || ""; ton: "rouge"; onActive: rapide.agir(rapide.aConfirmer) }
                    }
                }
            }
        }
    }
    // Un petit écran : une barre fine dit où l'on en est.
    Rectangle {
        visible: vue.utile
        x: vue.x + vue.width - 9; width: 3; radius: 1.5
        readonly property real course: parent.height
        height: Math.max(30, course * vue.height / Math.max(1, vue.contentHeight))
        y: (course - height) * vue.contentY / Math.max(1, vue.contentHeight - vue.height)
        color: Theme.doux; opacity: 0.55
    }
}
