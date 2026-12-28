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
    // Aux flèches : les cartes, puis les deux boutons de « Nouvelle machine ».
    readonly property int total: cartes.length + (Machines.boxes ? 2 : 0)
    function aller(pas) {
        if (total === 0) return;
        var n = choix < 0 ? 0 : choix + pas;
        if (choix >= 0 && choix < cartes.length && pas > 1 && n >= cartes.length) n = Machines.boxes ? cartes.length : cartes.length - 1;
        choix = Math.max(0, Math.min(total - 1, n));
        var haut = choix < cartes.length ? Math.floor(choix / grille.colonnes) * 212 : vue.contentHeight, bas = haut + 196 + 24;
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
        anchors.top: tete.bottom; anchors.bottom: parent.bottom
        anchors.left: parent.left; anchors.right: parent.right
        anchors.margins: -12; anchors.topMargin: -12            // la place des ombres
        contentHeight: grille.height + 24
        clip: true
        interactive: contentHeight > height
        boundsBehavior: Flickable.StopAtBounds
        focus: true
        Keys.onPressed: event => {
            var pas = ({ [Qt.Key_Left]: -1, [Qt.Key_Right]: 1, [Qt.Key_Up]: -grille.colonnes, [Qt.Key_Down]: grille.colonnes })[event.key];
            if (pas) { page.aller(pas); event.accepted = true; }
            else if ((event.key === Qt.Key_Return || event.key === Qt.Key_Enter) && page.choix >= 0 && !event.isAutoRepeat) { page.ouvrir(page.choix < page.cartes.length ? page.cartes[page.choix].id : page.choix === page.cartes.length ? "creer" : "creer-iso"); event.accepted = true; }
        }
        Column {
            id: grille
            readonly property int colonnes: width > 900 ? 3 : 2
            x: 12; y: 12
            width: vue.width - 24
            spacing: 16
            Grid {
                columns: grille.colonnes
                spacing: 16
                Repeater {
                    model: page.cartes
                    CarteMachine { required property var modelData; required property int index; m: modelData; choisie: index === page.choix; width: (grille.width - 16 * (grille.colonnes - 1)) / grille.colonnes }
                }
            }
            Texte { visible: page.cartes.length === 0; text: "Aucune machine installée"; color: Theme.doux }
            Item {
                visible: Machines.boxes
                width: parent.width; height: 74
                Matiere { anchors.fill: parent; rayon: Theme.rayonCarte }
                Icone { x: 28; anchors.verticalCenter: parent.verticalCenter; nom: "plus"; taille: 25; couleur: Theme.texte }
                Column {
                    x: 66; anchors.verticalCenter: parent.verticalCenter
                    Texte { text: "Nouvelle machine"; font.pixelSize: 18; font.weight: Font.Medium }
                    Texte { text: "Système du catalogue de Boxes ou image ISO"; font.pixelSize: 14; color: Theme.doux }
                }
                Row {
                    anchors.right: parent.right; anchors.rightMargin: 18; anchors.verticalCenter: parent.verticalCenter
                    spacing: 12
                    Bouton { texte: "Ouvrir Boxes"; opacity: page.choix === page.cartes.length ? 0.7 : 1; onActive: page.ouvrir("creer") }
                    Bouton { texte: "Installer une image ISO"; ton: "or"; opacity: page.choix === page.cartes.length + 1 ? 0.7 : 1; onActive: page.ouvrir("creer-iso") }
                }
            }
        }
    }
}
