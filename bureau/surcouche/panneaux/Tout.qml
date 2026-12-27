import QtQuick
import Quickshell
import qs
import qs.composants
import qs.services
import "../services/menu.js" as Regles

// Ce que le lanceur montre tant qu'on n'a rien tapé (croquis 225) : toutes les applications, ou tous les réglages.
Item {
    id: tout
    property int onglet: 0                 // 0 : applications, 1 : réglages
    property bool actif: false
    property string choisie: ""
    property bool auClavier: false         // le choix vient des flèches : on fait défiler jusqu'à lui
    signal survol(string cle)
    signal active(string cle)

    // Les sections : { titre, genre: "grille" | "liste", lignes: [{ cle, genre, objet }] }
    readonly property var sections: {
        if (!actif) return [];
        if (onglet === 1) return Reglages.groupes.map(g => ({ titre: g.titre, genre: "liste", lignes: g.liste.map(r => ({ genre: "reglage", cle: "r:" + r.id, objet: r })) }));
        var l = Applis.toutes, s = [];
        var f = Applis.frequentes;
        if (f.length > 0) s.push({ titre: "Les plus utilisées", genre: "grille", lignes: f.map(a => ({ genre: "appli", cle: "u:" + a.id, objet: a })) });
        s.push({ titre: f.length > 0 ? "Toutes" : "", genre: "grille", lignes: l.map(a => ({ genre: "appli", cle: "a:" + a.id, objet: a })) });
        if (Fenetre.presente) s.push({ titre: "Avec Igor", genre: "grille",
            lignes: [{ genre: "fenetre", cle: "fenetre", objet: { libelle: "Maison" } }].concat(Fenetre.toutesPages.filter(p => p.nom !== "reglages").map(p => ({ genre: "page", cle: "p:" + p.nom, objet: p }))) });
        return s;
    }
    readonly property var lignes: [].concat.apply([], sections.map(s => s.lignes))
    function voisine(dx, dy) { return Regles.voisine(sections, choisie, dx, dy); }
    onOngletChanged: defile.contentY = 0
    onActifChanged: if (actif) defile.contentY = 0
    readonly property var pictosPages: ({ telephone: "mobile", fils: "bulle", memoire: "pages", agenda: "horloge", notes: "notes", rappels: "cloche", bourse: "courbe", actualites: "web", couts: "pile" })

    Flickable {
        id: defile
        anchors.fill: parent
        contentHeight: pile.height
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        function montrer(item) {
            var y = item.mapToItem(pile, 0, 0).y;
            if (y < contentY + 30) contentY = Math.max(0, y - 30);              // (le titre de la section avec)
            else if (y + item.height > contentY + height) contentY = y + item.height - height;
        }
        Column {
            id: pile
            width: defile.width
            Repeater {
                model: tout.sections
                Column {
                    id: section
                    required property var modelData
                    readonly property bool grille: modelData.genre === "grille"
                    width: pile.width
                    bottomPadding: 6
                    Item {
                        visible: section.modelData.titre !== ""
                        width: parent.width; height: 30
                        Texte { x: 14; anchors.verticalCenter: parent.verticalCenter; text: section.modelData.titre; color: Theme.doux; font.pixelSize: 13 }
                    }
                    Flow {
                        width: parent.width
                        Repeater {
                            model: section.modelData.lignes
                            Item {
                                id: case_
                                required property var modelData
                                readonly property var o: modelData.objet
                                readonly property bool choisi: tout.choisie === modelData.cle
                                readonly property string image: modelData.genre !== "appli" || o.picto || !o.icon ? "" : Quickshell.iconPath(o.icon, true)
                                readonly property string picto: modelData.genre === "reglage" ? o.picto : modelData.genre === "fenetre" ? "maison" : modelData.genre === "page" ? tout.pictosPages[o.nom] || "pages" : o.picto || "grille"
                                width: section.grille ? Math.floor(pile.width / Regles.COLONNES) : pile.width
                                height: section.grille ? 104 : 48
                                onChoisiChanged: if (choisi && tout.auClavier) defile.montrer(case_)
                                Rectangle {
                                    anchors.fill: parent; radius: 18; color: "white"; antialiasing: true
                                    opacity: case_.choisi ? 0.12 : 0
                                    Behavior on opacity { NumberAnimation { duration: Theme.court } }
                                }
                                Item {
                                    id: signe
                                    readonly property real cote: section.grille ? 44 : 34
                                    x: section.grille ? (parent.width - cote) / 2 : 14
                                    y: section.grille ? 12 : (parent.height - cote) / 2
                                    width: cote; height: cote
                                    Matiere { anchors.fill: parent; visible: case_.image === ""; rayon: section.grille ? 14 : 11 }
                                    Icone { anchors.centerIn: parent; taille: section.grille ? 24 : 20; nom: case_.image !== "" ? "" : case_.picto; couleur: Theme.texte }
                                    Image { anchors.fill: parent; sourceSize: Qt.size(88, 88); visible: case_.image !== ""; source: case_.image; asynchronous: true }
                                }
                                Texte {
                                    id: nom
                                    readonly property string mots: case_.modelData.genre === "appli" ? case_.o.name : case_.modelData.genre === "reglage" ? case_.o.nom : case_.o.libelle
                                    x: section.grille ? 6 : 62
                                    y: section.grille ? 61 : (parent.height - height) / 2
                                    width: section.grille ? parent.width - 12 : parent.width - x - etat.width - 32
                                    text: mots
                                    font.pixelSize: section.grille ? 13 : 16
                                    font.weight: section.grille ? Font.Normal : Font.Medium
                                    horizontalAlignment: section.grille ? Text.AlignHCenter : Text.AlignLeft
                                    wrapMode: section.grille ? Text.Wrap : Text.NoWrap
                                    maximumLineCount: section.grille ? 2 : 1
                                }
                                Texte {
                                    id: etat
                                    visible: !section.grille
                                    anchors.right: parent.right; anchors.rightMargin: 16; anchors.verticalCenter: parent.verticalCenter
                                    width: Math.min(implicitWidth, parent.width * 0.45)
                                    text: section.grille ? "" : Reglages.etat(case_.o.id)
                                    color: Theme.doux; font.pixelSize: 14
                                }
                                MouseArea { anchors.fill: parent; hoverEnabled: true; onPositionChanged: tout.survol(case_.modelData.cle); onClicked: tout.active(case_.modelData.cle) }
                            }
                        }
                    }
                }
            }
        }
    }
    // L'indice de défilement, comme dans le volet.
    Rectangle {
        visible: defile.contentHeight > defile.height + 1
        anchors.right: parent.right; anchors.rightMargin: -6
        width: 3; radius: 1.5; color: Theme.texte; opacity: 0.35
        height: Math.max(30, defile.height * defile.height / Math.max(1, defile.contentHeight))
        y: (defile.height - height) * defile.contentY / Math.max(1, defile.contentHeight - defile.height)
    }
}
