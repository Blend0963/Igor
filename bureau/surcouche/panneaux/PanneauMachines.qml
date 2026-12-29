import QtQuick
import qs
import qs.composants
import qs.services

// Les machines virtuelles (croquis 228) : ce que chacune atteint (Internet, la maison, vos fichiers), ce qu'il en reste
// après la fermeture, et si elle est ouverte (« Partage » : Boxes sait partager un dossier, si on le lui demande). Un clic sur la carte l'ouvre. Rien n'est lancé d'ici : « igor-machines ».
Panneau {
    id: page
    bord: 26
    property real hauteurMax: 100000
    readonly property var cartes: Machines.cartes
    readonly property var tons: ({ rouge: Theme.rougeClair, ambre: Theme.ambre, vert: Theme.vert })
    property int choix: -1                 // la carte choisie aux flèches ; -1 : aucune
    height: Math.min(hauteurMax, tete.height + grille.height + 2 * bord)

    onOuvertChanged: if (ouvert) { retenue.restart(); choix = -1; vue.contentY = 0; Machines.rafraichir(); vue.forceActiveFocus(); }
    // Un double appui n'ouvre rien : ni la carte arrivée sous le pointeur, ni deux fois la même machine.
    Timer { id: retenue; interval: 700 }
    function ouvrir(id) {
        if (!ouvert || retenue.running) return;
        if (id === "page-whonix") { Reglages.ouvrir("whonix"); return; }
        Bureau.fermer(); Machines.ouvrir(id);
    }
    // Aux flèches : les deux gestes de « Nouvelle machine », puis les cartes.
    readonly property var neuves: Machines.boxes ? [
        { id: "creer-iso", picto: "disque", titre: "Depuis une image ISO", sous: "Fichier .iso : Linux, Windows…" },
        { id: "creer", picto: "web", titre: "Depuis le catalogue", sous: "Fedora, Debian, Ubuntu… téléchargés par Boxes" }] : []
    readonly property int total: neuves.length + cartes.length
    function idDe(rang) { return rang < neuves.length ? neuves[rang].id : cartes[rang - neuves.length].id; }
    function aller(pas) {
        if (total === 0) return;
        var nn = neuves.length, n = choix < 0 ? 0 : choix + pas, bas_ = Math.abs(pas) > 1;
        // De haut en bas : on passe d'un groupe à l'autre sans sauter de carte.
        if (choix >= 0 && bas_ && choix < nn) n = pas > 0 ? nn + choix : choix;
        else if (choix >= 0 && bas_ && n < nn) n = Math.min(nn - 1, choix - nn);
        if (n < 0) n = 0;
        choix = Math.max(0, Math.min(total - 1, n));
        var haut = choix < nn ? 0 : cartesGrille.y + Math.floor((choix - nn) / grille.colonnes) * 212, bas = haut + 196 + 24;
        vue.contentY = Math.max(0, Math.min(vue.contentHeight - vue.height, haut < vue.contentY ? haut : bas > vue.contentY + vue.height ? bas - vue.height : vue.contentY));
    }
    // Une machine s'ouvre ou se ferme pendant qu'on regarde.
    Timer { interval: 3000; repeat: true; running: page.ouvert && !Theme.demo; onTriggered: Machines.rafraichir() }

    component Acces: Item {
        id: acces
        property var quoi: ({})
        height: 62
        Matiere { anchors.fill: parent; genre: "creux"; rayon: 14; petit: true }
        Column {
            anchors.centerIn: parent
            width: parent.width - 8
            spacing: 4
            Item {
                anchors.horizontalCenter: parent.horizontalCenter
                width: 21; height: 21
                Icone { nom: acces.quoi.picto || ""; taille: 21; couleur: acces.quoi.oui ? Theme.texte : Theme.muet }
                Icone { nom: acces.quoi.oui ? "" : "barre"; taille: 21; couleur: Theme.muet }
            }
            Texte { width: parent.width; horizontalAlignment: Text.AlignHCenter; text: acces.quoi.mot || ""; font.pixelSize: 13; color: acces.quoi.oui ? Theme.texte : Theme.muet }
        }
    }

    component CarteMachine: Item {
        id: carte
        property var m: ({})
        property bool choisie: false
        readonly property color ton: page.tons[m.ton] || Theme.texte
        height: 196
        scale: zone.pressed ? 0.985 : 1
        Behavior on scale { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }
        Matiere { anchors.fill: parent; rayon: Theme.rayonCarte; survol: zone.containsMouse || carte.choisie; presse: zone.pressed }
        Rectangle { x: 10; anchors.verticalCenter: parent.verticalCenter; width: 4; height: parent.height - 44; radius: 2; color: carte.ton }
        MouseArea { id: zone; anchors.fill: parent; hoverEnabled: true; onClicked: page.ouvrir(carte.m.id) }
        Icone { x: 28; y: 22; nom: carte.m.picto || ""; taille: 25; couleur: carte.ton }
        Column {
            x: 66; y: 14
            width: parent.width - x - 20 - (etat.text === "" ? 0 : etat.width + 12)
            Texte { width: parent.width; text: carte.m.titre || ""; font.pixelSize: 18; font.weight: Font.Medium }
            Texte { width: parent.width; text: carte.m.sous || ""; font.pixelSize: 14; color: Theme.doux }
        }
        Texte { id: etat; anchors.right: parent.right; anchors.rightMargin: 20; y: 17; text: carte.m.etat || ""; font.pixelSize: 14; color: Theme.ambreClair }
        Row {
            x: 28; y: 72
            spacing: 8
            Repeater {
                model: carte.m.acces || []
                Acces { required property var modelData; quoi: modelData; width: (carte.width - 48 - 16) / 3 }
            }
        }
        Icone { x: 28; y: 157; nom: carte.m.garde ? "disquette" : "corbeille"; taille: 17; couleur: Theme.doux }
        Texte { x: 53; y: 156; width: bouton.x - x - 8; text: carte.m.garde ? "Données conservées" : "Données temporaires"; font.pixelSize: 13; color: Theme.doux }
        Bouton {
            id: bouton
            anchors.right: parent.right; anchors.rightMargin: 18
            y: 147
            petit: true
            texte: carte.m.bouton ? carte.m.bouton.texte : ""
            onActive: page.ouvrir(carte.m.bouton.id)
        }
    }

    component Neuve: Item {
        id: neuve
        property var m: ({})
        property bool choisie: false
        height: 84
        scale: zoneNeuve.pressed ? 0.985 : 1
        Behavior on scale { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }
        Matiere { anchors.fill: parent; rayon: Theme.rayonCarte; survol: zoneNeuve.containsMouse || neuve.choisie; presse: zoneNeuve.pressed }
        MouseArea { id: zoneNeuve; anchors.fill: parent; hoverEnabled: true; onClicked: page.ouvrir(neuve.m.id) }
        Icone { x: 26; anchors.verticalCenter: parent.verticalCenter; nom: neuve.m.picto || ""; taille: 27; couleur: Theme.ambre }
        Column {
            x: 70; anchors.verticalCenter: parent.verticalCenter
            width: parent.width - x - 54
            Texte { width: parent.width; text: neuve.m.titre || ""; font.pixelSize: 18; font.weight: Font.Medium }
            Texte { width: parent.width; text: neuve.m.sous || ""; font.pixelSize: 14; color: Theme.doux }
        }
        Icone { anchors.right: parent.right; anchors.rightMargin: 22; anchors.verticalCenter: parent.verticalCenter; nom: "plus"; taille: 22; couleur: Theme.doux }
    }

    Item {
        id: tete
        width: parent.width; height: 52
        Texte { text: "Machines virtuelles"; font.pixelSize: 25; font.weight: Font.Medium }
        Row {
            anchors.right: parent.right; anchors.rightMargin: 4
            y: 8
            spacing: 9
            visible: Machines.majMot.mot !== ""
            Rectangle { anchors.verticalCenter: parent.verticalCenter; width: 9; height: 9; radius: 5; color: page.tons[Machines.majMot.ton] || Theme.muet }
            Texte { text: Machines.majMot.mot; color: Theme.doux }
        }
    }
    Flickable {
        id: vue
        Elan { vue: vue }
        Bords { vue: vue }
        anchors.top: tete.bottom; anchors.bottom: parent.bottom
        anchors.left: parent.left; anchors.right: parent.right
        anchors.margins: -12; anchors.bottomMargin: -page.bord            // la place des ombres ; en bas, jusqu'au bord du verre
        contentHeight: grille.height + 12 + page.bord
        interactive: contentHeight > height
        boundsBehavior: Flickable.StopAtBounds
        focus: true
        Keys.onPressed: event => {
            var pas = ({ [Qt.Key_Left]: -1, [Qt.Key_Right]: 1, [Qt.Key_Up]: -grille.colonnes, [Qt.Key_Down]: grille.colonnes })[event.key];
            if (pas) { page.aller(pas); event.accepted = true; }
            else if ((event.key === Qt.Key_Return || event.key === Qt.Key_Enter) && page.choix >= 0 && !event.isAutoRepeat) { page.ouvrir(page.idDe(page.choix)); event.accepted = true; }
        }
        Column {
            id: grille
            readonly property int colonnes: width > 900 ? 3 : 2
            x: 12; y: 12
            width: vue.width - 24
            spacing: 16
            // Créer une machine : toujours là, en premier. Sans Boxes, ce qu'il faut activer.
            Etiquette { text: "Nouvelle machine" }
            Row {
                visible: page.neuves.length > 0
                spacing: 16
                Repeater {
                    model: page.neuves
                    Neuve { required property var modelData; required property int index; m: modelData; choisie: index === page.choix; width: (grille.width - 16) / 2 }
                }
            }
            Item {
                visible: page.neuves.length === 0
                width: parent.width; height: 74
                Matiere { anchors.fill: parent; genre: "creux"; rayon: Theme.rayonCarte }
                Icone { x: 28; anchors.verticalCenter: parent.verticalCenter; nom: "plus"; taille: 25; couleur: Theme.muet }
                Column {
                    x: 66; anchors.verticalCenter: parent.verticalCenter
                    Texte { text: "Boxes n'est pas installé"; font.pixelSize: 18; font.weight: Font.Medium }
                    Texte { text: "Configuration requise : igor.portable.machines.enable = true"; font.pixelSize: 14; color: Theme.doux }
                }
            }
            Etiquette { text: "Machines installées"; visible: page.cartes.length > 0 }
            Grid {
                id: cartesGrille
                columns: grille.colonnes
                spacing: 16
                Repeater {
                    model: page.cartes
                    CarteMachine { required property var modelData; required property int index; m: modelData; choisie: index + page.neuves.length === page.choix; width: (grille.width - 16 * (grille.colonnes - 1)) / grille.colonnes }
                }
            }
            Texte { visible: page.cartes.length === 0; text: "Aucune machine installée"; color: Theme.doux }
        }
    }
}
