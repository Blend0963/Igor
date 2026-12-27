import QtQuick
import Quickshell
import qs
import qs.composants
import qs.services

// Le lanceur : on tape, on choisit la fenêtre « Maison » (en tapant le début de son nom), une application, un appareil de la maison, un fichier, un fil de discussion, ou
// l'on pose la question à Igor (Tab). Les applications et « Demander à Igor » sont là tout de suite ; la maison (par la prise du service
// d'Igor) et les fichiers (recherche locale) arrivent un instant après, à partir de 2 caractères.
// Le choix suit la ligne, pas son rang : une section qui arrive ou s'efface ne déplace jamais ce qu'Entrée va faire,
// et rien de la maison n'est choisi sans les flèches ou la souris (Entrée ne bascule pas un appareil par surprise).
Panneau {
    id: lanceur
    rayon: 30
    bord: 16
    height: colonne.height + 2 * bord
    property real hauteurMax: 700          // la place sous le champ, donnée par le calque

    readonly property string texte: saisie.text.trim()
    readonly property bool actif: ouvert || visible
    readonly property var applis: actif ? Applis.chercher(texte, 5) : []
    readonly property bool igor: Igor.present && texte !== ""
    // La fenêtre « Maison » : proposée quand on tape le début de son nom (et seulement si elle est installée).
    readonly property bool fenetre: actif && Fenetre.repond(texte)
    // Les pages de la fenêtre « Igor » (Super + G) : proposées quand on tape le début d'un mot de leur nom.
    readonly property var pagesIgor: actif ? Fenetre.pagesPour(texte) : []
    // La maison et les fichiers ne sont montrés que s'ils répondent au texte tel qu'il est écrit maintenant.
    readonly property var maison: actif && texte.length >= 2 && Maison.pour === texte.slice(0, 60) ? Maison.resultats : []
    readonly property var fichiers: actif && texte.length >= 2 && Fichiers.pour === texte.slice(0, 100) ? Fichiers.resultats : []
    readonly property var fils: actif && texte.length >= 2 && Fils.pour === texte.slice(0, 200) ? Fils.resultats : []
    onTexteChanged: { cle = ""; if (actif) { Maison.chercher(texte); Fichiers.chercher(texte); Fils.chercher(texte); } }

    // Les lignes, dans l'ordre de l'écran : { genre: "titre" | "appli" | "maison" | "fichier" | "igor", cle, … }
    readonly property var lignes: {
        var l = [], i;
        if (fenetre || pagesIgor.length > 0) l.push({ genre: "titre", cle: "", titre: "Igor" });
        if (fenetre) l.push({ genre: "fenetre", cle: "fenetre", objet: null });
        for (i = 0; i < pagesIgor.length; i++) l.push({ genre: "page", cle: "p:" + pagesIgor[i].nom, objet: pagesIgor[i] });
        if (applis.length > 0) l.push({ genre: "titre", cle: "", titre: "Applications" });
        for (i = 0; i < applis.length; i++) l.push({ genre: "appli", cle: "a:" + i + ":" + applis[i].name, objet: applis[i] });
        if (maison.length > 0) l.push({ genre: "titre", cle: "", titre: "Maison" });
        for (i = 0; i < maison.length; i++) l.push({ genre: "maison", cle: "m:" + maison[i].id, objet: maison[i] });
        if (fichiers.length > 0) l.push({ genre: "titre", cle: "", titre: "Fichiers" });
        for (i = 0; i < fichiers.length; i++) l.push({ genre: "fichier", cle: "f:" + i + ":" + fichiers[i].chemin, objet: fichiers[i] });
        if (fils.length > 0) l.push({ genre: "titre", cle: "", titre: "Fils" });
        for (i = 0; i < fils.length; i++) l.push({ genre: "fil", cle: "t:" + fils[i].id, objet: fils[i] });
        if (igor) { l.push({ genre: "titre", cle: "", titre: fenetre || pagesIgor.length > 0 ? "Demander" : "Igor" }); l.push({ genre: "igor", cle: "igor", objet: null }); }
        return l;
    }
    readonly property var choix: lignes.filter(l => l.genre !== "titre")
    property string cle: ""                // la ligne choisie ; "" : la fenêtre « Maison », la première application, sinon « Demander à Igor »
    readonly property string cleParDefaut: fenetre ? "fenetre" : pagesIgor.length > 0 ? "p:" + pagesIgor[0].nom : applis.length > 0 ? "a:0:" + applis[0].name : igor ? "igor" : ""
    readonly property string choisie: {
        for (var i = 0; i < choix.length; i++) if (choix[i].cle === cle) return cle;
        return cleParDefaut;
    }
    function pas(sens) {
        if (choix.length === 0) return;
        var rang = -1;
        for (var i = 0; i < choix.length; i++) if (choix[i].cle === choisie) rang = i;
        cle = choix[rang < 0 ? (sens > 0 ? 0 : choix.length - 1) : (rang + sens + choix.length) % choix.length].cle;
    }

    onOuvertChanged: {
        if (!ouvert) { Maison.chercher(""); Fichiers.chercher(""); Fils.chercher(""); return; }
        saisie.text = Theme.demo && Bureau.demande === "lanceur-maison" ? "maison" : Theme.demo && (Bureau.demande === "lanceur" || Bureau.demande === "lanceur-fils") ? "bureau" : Bureau.amorce;
        Bureau.amorce = "";
        cle = "";
        Maison.chercher(texte); Fichiers.chercher(texte); Fils.chercher(texte);
        saisie.forceActiveFocus();
    }
    function demanderIgor() { if (!igor) return; Bureau.amorce = texte; Bureau.ouvrir("volet"); }
    function valider(laCle) {
        for (var i = 0; i < choix.length; i++) {
            if (choix[i].cle !== laCle) continue;
            var l = choix[i];
            if (l.genre === "appli") { Bureau.fermer(); Applis.lancer(l.objet); }
            else if (l.genre === "fenetre") { Bureau.fermer(); Fenetre.ouvrir(0); }
            else if (l.genre === "page") { Bureau.fermer(); Fenetre.pages(l.objet.nom, null); }
            else if (l.genre === "maison") Maison.basculer(l.objet.id);        // le lanceur reste : on voit le résultat
            else if (l.genre === "fichier") { Fichiers.ouvrir(l.objet.chemin); Bureau.fermer(); }      // avant de fermer : fermer oublie les résultats
            else if (l.genre === "fil") { Bureau.ouvrir("volet"); Fils.ouvrir(l.objet.id); }      // le fil s'ouvre dans le volet
            else demanderIgor();
            return;
        }
    }
    function detailMaison(t, choisi) {
        var morceaux = [];
        if (t.texte !== "") morceaux.push(t.texte);
        if (t.piece !== "") morceaux.push(t.piece);
        if (choisi && t.commandable) morceaux.push("Entrée pour " + (t.type === "volet" ? "basculer" : t.actif ? "éteindre" : "allumer"));
        return morceaux.join(" · ");
    }

    Column {
        id: colonne
        width: parent.width

        Item {
            width: parent.width; height: 58
            Matiere { anchors.fill: parent; genre: "creux"; rayon: 22 }
            Oeil { id: oeil; x: 20; anchors.verticalCenter: parent.verticalCenter; taille: 24 }
            Texte {
                anchors.left: oeil.right; anchors.leftMargin: 14; anchors.verticalCenter: parent.verticalCenter
                visible: saisie.text === ""
                text: "Chercher, lancer, demander…"; color: Theme.muet
                font.pixelSize: 24; font.weight: Font.Light
            }
            TextInput {
                id: saisie
                anchors.left: oeil.right; anchors.leftMargin: 14
                anchors.right: parent.right; anchors.rightMargin: 20
                anchors.verticalCenter: parent.verticalCenter
                clip: true
                color: Theme.texte
                font.family: Theme.police; font.pixelSize: 24; font.weight: Font.Light
                renderType: Text.NativeRendering
                selectionColor: Theme.muet; selectedTextColor: Theme.texte
                maximumLength: 2000
                onAccepted: if (lanceur.choisie !== "") lanceur.valider(lanceur.choisie)
                Keys.onDownPressed: lanceur.pas(1)
                Keys.onUpPressed: lanceur.pas(-1)
                Keys.onTabPressed: lanceur.demanderIgor()
            }
        }

        Flickable {
            id: liste
            width: parent.width
            height: Math.min(contentHeight, Math.max(100, lanceur.hauteurMax))
            contentHeight: rangees.height
            clip: contentHeight > height
            boundsBehavior: Flickable.StopAtBounds
            function montrer(item) {
                if (item.y < contentY) contentY = Math.max(0, item.y - 38);
                else if (item.y + item.height > contentY + height) contentY = item.y + item.height - height;
            }
            Column {
                id: rangees
                width: liste.width
                Repeater {
                    model: lanceur.lignes
                    Item {
                        id: rangee
                        required property var modelData
                        readonly property bool titre: modelData.genre === "titre"
                        readonly property bool choisi: !titre && lanceur.choisie === modelData.cle
                        readonly property var o: modelData.objet
                        width: rangees.width
                        height: titre ? 38 : 50
                        onChoisiChanged: if (choisi) liste.montrer(rangee)
                        Etiquette { visible: rangee.titre; x: 14; y: 16; text: rangee.titre ? rangee.modelData.titre : ""; font.pixelSize: 11 }
                        Resultat {
                            visible: !rangee.titre
                            anchors.fill: parent
                            choisi: rangee.choisi
                            titre: rangee.titre ? "" : rangee.modelData.genre === "igor" ? "Demander à Igor : « " + lanceur.texte + " »" : rangee.modelData.genre === "fenetre" ? "Maison" : rangee.modelData.genre === "page" ? rangee.o.libelle : rangee.modelData.genre === "appli" ? rangee.o.name : rangee.modelData.genre === "fil" ? rangee.o.titre : rangee.o.nom
                            detail: {
                                var g = rangee.modelData.genre;
                                if (g === "appli") return rangee.o.genericName || rangee.o.comment || "application";
                                if (g === "maison") return lanceur.detailMaison(rangee.o, rangee.choisi);
                                if (g === "fichier") return rangee.o.dossier;
                                if (g === "fil") return rangee.o.extrait;
                                if (g === "fenetre") return "la maquette et toutes les pièces";
                                if (g === "page") return "une page d'Igor, en fenêtre";
                                return "";
                            }
                            picto: {
                                var g = rangee.modelData.genre;
                                if (g === "appli") return rangee.o.picto || "";
                                if (g === "maison") return Maison.pictos[rangee.o.type] || "";
                                if (g === "fichier") return rangee.o.estDossier ? "pages" : "notes";
                                if (g === "fenetre") return "maison";
                                if (g === "page") return "pages";
                                return g === "igor" || g === "fil" ? "bulle" : "";
                            }
                            image: rangee.modelData.genre !== "appli" || rangee.o.picto || !rangee.o.icon ? "" : Quickshell.iconPath(rangee.o.icon, true)
                            allume: rangee.modelData.genre === "maison" && rangee.o.actif
                            touche: rangee.modelData.genre === "igor" ? "Tab" : rangee.choisi ? "Entrée" : ""
                            onSurvol: lanceur.cle = rangee.modelData.cle
                            onActive: lanceur.valider(rangee.modelData.cle)
                        }
                    }
                }
            }
        }
        Item {
            visible: lanceur.choix.length === 0
            width: parent.width; height: 50
            Texte { x: 14; anchors.verticalCenter: parent.verticalCenter; color: Theme.doux; text: "Rien de ce nom." }
        }
        Item { width: 1; height: 4 }
    }

    component Resultat: Item {
        id: resultat
        property bool choisi: false
        property string titre: ""
        property string detail: ""
        property string picto: ""
        property string image: ""
        property string touche: ""
        property bool allume: false
        signal active()
        signal survol()
        height: 50

        Rectangle {
            anchors.fill: parent; radius: 16; color: "white"
            opacity: resultat.choisi ? 0.08 : 0
            Behavior on opacity { NumberAnimation { duration: Theme.court } }
        }
        Item {
            id: rond
            x: 14; anchors.verticalCenter: parent.verticalCenter
            width: 32; height: 32
            Matiere { anchors.fill: parent; genre: "bosse"; rayon: 10 }
            Icone { anchors.centerIn: parent; taille: 16; nom: resultat.image === "" ? (resultat.picto || "grille") : ""; couleur: resultat.allume ? Theme.ambreClair : Theme.doux }
            Image { anchors.centerIn: parent; width: 20; height: 20; sourceSize: Qt.size(40, 40); visible: resultat.image !== ""; source: resultat.image; asynchronous: true }
        }
        Row {
            anchors.left: rond.right; anchors.leftMargin: 14
            anchors.right: clef.left; anchors.rightMargin: 10
            anchors.verticalCenter: parent.verticalCenter
            spacing: 8
            clip: true
            Texte { id: nom; text: resultat.titre; font.weight: Font.Medium; width: Math.min(implicitWidth, parent.width) }
            Texte { text: resultat.detail; color: Theme.doux; font.pixelSize: 13; anchors.baseline: nom.baseline; width: Math.max(0, Math.min(implicitWidth, parent.width - nom.width - 8)) }
        }
        Rectangle {
            id: clef
            visible: resultat.touche !== ""
            anchors.right: parent.right; anchors.rightMargin: 14; anchors.verticalCenter: parent.verticalCenter
            width: visible ? motClef.implicitWidth + 16 : 0; height: 20; radius: 8
            color: Qt.rgba(1, 1, 1, 0.07)
            Texte { id: motClef; anchors.centerIn: parent; text: resultat.touche; color: Theme.doux; font.family: Theme.chiffres; font.pixelSize: 11; font.weight: Font.Medium }
        }
        MouseArea { anchors.fill: parent; hoverEnabled: true; onPositionChanged: resultat.survol(); onClicked: resultat.active() }
    }
}
