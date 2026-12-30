import QtQuick
import qs
import qs.composants
import qs.services
import "../services/poste.js" as Regles

// Les fichiers du dossier où l'on est, dans le terminal. Les noms viennent de la machine : du texte brut, déjà nettoyé.
Cadre {
    id: cadre
    readonly property var f: Poste.fichiers
    readonly property bool suivi: Poste.actif !== null && Poste.actif.dossier !== null
    // Ce qui reste entre le nom de la machine et les boutons.
    readonly property real place: boutons.x - 18 - 24 - titre.width - (suivi ? 0 : 125)
    Row {
        id: chemin
        x: 18; y: 13; height: 34
        spacing: 7
        Texte { id: titre; anchors.verticalCenter: parent.verticalCenter; text: Poste.actif ? Poste.actif.titre : ""; color: Theme.doux; width: Math.min(implicitWidth, 130) }
        Repeater {
            model: cadre.f ? Regles.chemin(cadre.f.chemin, cadre.place) : []
            Row {
                id: morceau
                required property var modelData
                required property int index
                readonly property bool dernier: cadre.f !== null && modelData.chemin === cadre.f.chemin
                anchors.verticalCenter: parent ? parent.verticalCenter : undefined
                spacing: 7
                Texte { text: "›"; color: Theme.muet }
                Texte {
                    text: morceau.modelData.nom; width: Math.min(implicitWidth, morceau.dernier ? 170 : 90)
                    color: morceau.dernier || zone.containsMouse ? Theme.texte : Theme.doux; font.weight: morceau.dernier ? Font.Medium : Font.Normal
                    MouseArea { id: zone; anchors.fill: parent; anchors.margins: -6; hoverEnabled: true; enabled: !morceau.dernier; onClicked: Poste.aller(morceau.modelData.chemin) }
                }
            }
        }
        Texte { visible: cadre.f !== null && !cadre.suivi; anchors.verticalCenter: parent.verticalCenter; leftPadding: 6; text: "Dossier non suivi"; color: Theme.ambreClair; font.pixelSize: 13 }
    }
    Row {
        id: boutons
        anchors.right: parent.right; anchors.rightMargin: 14
        y: 13
        spacing: 10
        visible: cadre.f !== null
        Bouton { petit: true; hauteur: 34; texte: "Tri : " + Poste.tri.toLowerCase(); onActive: Poste.tri = Regles.TRIS[(Regles.TRIS.indexOf(Poste.tri) + 1) % Regles.TRIS.length] }
        Bouton { visible: !Poste.local; petit: true; hauteur: 34; texte: "Envoyer un fichier"; actif: Poste.transfert === null; onActive: Poste.envoyer() }
        BoutonRond { width: 34; height: 34; icone: "monter"; actif: cadre.f !== null && cadre.f.chemin !== "/"; onActive: Poste.aller(Regles.parent(cadre.f.chemin)) }
    }
    Texte {
        anchors.centerIn: parent; anchors.verticalCenterOffset: 20
        color: Theme.doux
        text: Poste.etat === null ? "" : cadre.f === null ? (Poste.erreurFichiers !== "" ? Poste.erreurFichiers : Poste.ouverte ? "" : Regles.lien(Poste.actif).mot) : cadre.f.entrees.length === 0 ? "Dossier vide" : ""
    }
    GridView {
        id: grille
        Elan { vue: grille }
        Bords { vue: grille }
        x: 12; y: 54
        width: parent.width - 24; height: parent.height - y
        bottomMargin: 10
        cellWidth: Math.floor(width / Math.max(1, Math.floor(width / 108))); cellHeight: 88
        boundsBehavior: Flickable.StopAtBounds
        model: Poste.entrees
        delegate: Item {
            id: un
            required property var modelData
            width: grille.cellWidth; height: grille.cellHeight
            opacity: modelData.utilisable ? 1 : 0.5
            Rectangle { anchors.fill: parent; anchors.margins: 3; radius: 14; color: "white"; opacity: zoneUn.containsMouse ? 0.06 : 0; Behavior on opacity { NumberAnimation { duration: Theme.court } } }
            Icone { anchors.horizontalCenter: parent.horizontalCenter; y: 10; taille: 26; nom: Regles.picto(un.modelData); couleur: Theme.texte }
            Texte { x: 7; y: 42; width: parent.width - 14; horizontalAlignment: Text.AlignHCenter; elide: Text.ElideMiddle; text: un.modelData.nom; font.pixelSize: 13 }
            Texte { x: 7; y: 60; width: parent.width - 14; horizontalAlignment: Text.AlignHCenter; text: Regles.taille(un.modelData.taille); color: Theme.doux; font.pixelSize: 12 }
            MouseArea { id: zoneUn; anchors.fill: parent; hoverEnabled: true; enabled: un.modelData.utilisable; onClicked: Poste.choisir(un.modelData) }
        }
    }
}
