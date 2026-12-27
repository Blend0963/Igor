import QtQuick
import Quickshell
import qs
import qs.composants
import qs.services

// Le lanceur : on tape, on choisit la fenêtre « Maison » (en tapant le début de son nom), une application, un appareil de la maison, un fichier, un fil de discussion, ou
// l'on pose la question à Igor (Tab). Tant que rien n'est tapé, il montre tout : les applications, ou les réglages (Tout.qml). Les applications et « Demander à Igor » sont là tout de suite ; la maison (par la prise du service
// d'Igor) et les fichiers (recherche locale) arrivent un instant après, à partir de 2 caractères.
// Le choix suit la ligne, pas son rang : une section qui arrive ou s'efface ne déplace jamais ce qu'Entrée va faire,
// et rien de la maison n'est choisi sans les flèches ou la souris (Entrée ne bascule pas un appareil par surprise).
Panneau {
    id: lanceur
    bord: 12
    height: colonne.height + 2 * bord
    Behavior on height { enabled: lanceur.ouverture === 1; NumberAnimation { duration: Theme.moyen; easing.type: Easing.OutCubic } }
    property real hauteurMax: 700          // la place sous le champ, donnée par le calque

    readonly property string texte: saisie.text.trim()
    readonly property bool actif: ouvert || visible
    readonly property bool vide: texte === ""
    readonly property var applis: actif && !vide ? Applis.chercher(texte, 5) : []
    readonly property bool igor: Igor.present && texte !== ""
    // La fenêtre « Maison » : proposée quand on tape le début de son nom (et seulement si elle est installée).
    readonly property bool fenetre: actif && Fenetre.repond(texte)
    // Les pages de la fenêtre « Igor » (Super + G) : proposées quand on tape le début d'un mot de leur nom.
    readonly property var pagesIgor: actif ? Fenetre.pagesPour(texte) : []
    // Les machines : toutes quand on tape « machine » ou « vm » (ou par Super + O), et alors en tête ; sinon celles que le
    // texte nomme, après les applications.
    readonly property bool machinesDabord: actif && Machines.toutes(texte)
    readonly property var machines: actif ? Machines.pour(texte) : []
    // Les réglages : taper cherche aussi parmi eux.
    readonly property var reglages: actif ? Reglages.chercher(texte) : []
    // La maison et les fichiers ne sont montrés que s'ils répondent au texte tel qu'il est écrit maintenant.
    readonly property var maison: actif && texte.length >= 2 && Maison.pour === texte.slice(0, 60) ? Maison.resultats : []
    readonly property var fichiers: actif && texte.length >= 2 && Fichiers.pour === texte.slice(0, 100) ? Fichiers.resultats : []
    readonly property var fils: actif && texte.length >= 2 && Fils.pour === texte.slice(0, 200) ? Fils.resultats : []
    onTexteChanged: { cle = ""; if (actif) { Maison.chercher(texte); Fichiers.chercher(texte); Fils.chercher(texte); } }

    // Les lignes, dans l'ordre de l'écran : { genre: "fenetre" | "page" | "appli" | "machine" | "reglage" | "maison" | "fichier" | "fil" | "igor", cle, … }
    readonly property var lignes: {
        var l = [], i;
        if (fenetre) l.push({ genre: "fenetre", cle: "fenetre", objet: null });
        for (i = 0; i < pagesIgor.length; i++) l.push({ genre: "page", cle: "p:" + pagesIgor[i].nom, objet: pagesIgor[i] });
        function lesMachines() { for (var j = 0; j < machines.length; j++) l.push({ genre: "machine", cle: "v:" + machines[j].id, objet: machines[j] }); }
        if (machinesDabord) lesMachines();
        for (i = 0; i < applis.length; i++) l.push({ genre: "appli", cle: "a:" + i + ":" + applis[i].name, objet: applis[i] });
        if (!machinesDabord) lesMachines();
        for (i = 0; i < reglages.length; i++) l.push({ genre: "reglage", cle: "r:" + reglages[i].id, objet: reglages[i] });
        for (i = 0; i < maison.length; i++) l.push({ genre: "maison", cle: "m:" + maison[i].id, objet: maison[i] });
        for (i = 0; i < fichiers.length; i++) l.push({ genre: "fichier", cle: "f:" + i + ":" + fichiers[i].chemin, objet: fichiers[i] });
        for (i = 0; i < fils.length; i++) l.push({ genre: "fil", cle: "t:" + fils[i].id, objet: fils[i] });
        if (igor) l.push({ genre: "igor", cle: "igor", objet: null });
        return l;
    }
    readonly property var choix: vide ? tout.lignes : lignes
    property string cle: ""                // la ligne choisie ; "" : la fenêtre « Maison », la première application, sinon « Demander à Igor »
    readonly property var machineSure: Machines.parDefaut(machines)
    readonly property string cleParDefaut: vide ? (tout.lignes.length > 0 ? tout.lignes[0].cle : "") : fenetre ? "fenetre" : pagesIgor.length > 0 ? "p:" + pagesIgor[0].nom : machinesDabord && machineSure ? "v:" + machineSure.id : applis.length > 0 ? "a:0:" + applis[0].name : machineSure ? "v:" + machineSure.id : reglages.length > 0 ? "r:" + reglages[0].id : igor ? "igor" : ""
    readonly property string choisie: {
        for (var i = 0; i < choix.length; i++) if (choix[i].cle === cle) return cle;
        return cleParDefaut;
    }
    function pas(sens) {
        if (choix.length === 0) return;
        if (vide) { aller(0, sens); return; }
        var rang = -1;
        for (var i = 0; i < choix.length; i++) if (choix[i].cle === choisie) rang = i;
        cle = choix[rang < 0 ? (sens > 0 ? 0 : choix.length - 1) : (rang + sens + choix.length) % choix.length].cle;
    }

    function aller(dx, dy) { tout.auClavier = true; cle = tout.voisine(dx, dy); }
    function changerOnglet(rang) { tout.onglet = rang; cle = ""; }

    onOuvertChanged: {
        if (!ouvert) { Maison.chercher(""); Fichiers.chercher(""); Fils.chercher(""); return; }
        tout.onglet = Bureau.demande === "lanceur-reglages" ? 1 : 0;
        saisie.text = Theme.demo && Bureau.demande === "lanceur-maison" ? "maison" : Theme.demo && Bureau.demande === "lanceur-machines" ? "machines" : Theme.demo && Bureau.demande === "lanceur-tout" ? "" : Theme.demo && (Bureau.demande === "lanceur" || Bureau.demande === "lanceur-fils") ? "bureau" : Bureau.amorce;
        Machines.rafraichir();
        // Le mot posé par un raccourci est choisi d'avance : ce qu'on tape le remplace.
        if (Bureau.amorce !== "") saisie.selectAll();
        Bureau.amorce = "";
        cle = "";
        Maison.chercher(texte); Fichiers.chercher(texte); Fils.chercher(texte);
        saisie.forceActiveFocus();
    }
    function demanderIgor() { if (!igor) return; Bureau.amorce = texte; Bureau.ouvrir("volet"); }
    // La liste vient de changer sous la touche Entrée (les machines) : une touche tenue ou un double appui n'en ouvre pas une.
    Timer { id: retenue; interval: 700 }
    function valider(laCle) {
        if (retenue.running) { retenue.restart(); return; }
        for (var i = 0; i < choix.length; i++) {
            if (choix[i].cle !== laCle) continue;
            var l = choix[i];
            if (l.genre === "appli") { Bureau.fermer(); Applis.lancer(l.objet); }
            else if (l.genre === "reglage") { if (l.objet.id === "machines") { retenue.restart(); Machines.rafraichir(); saisie.text = "machines"; saisie.selectAll(); } else Reglages.ouvrir(l.objet.id); }
            else if (l.genre === "machine") { Bureau.fermer(); Machines.ouvrir(l.objet.id); }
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
        return morceaux.join(", ");
    }

    Column {
        id: colonne
        width: parent.width

        Item {
            width: parent.width; height: 58
            Oeil { id: oeil; x: 14; anchors.verticalCenter: parent.verticalCenter; taille: 24 }
            Texte {
                x: 52; anchors.verticalCenter: parent.verticalCenter
                visible: saisie.text === ""
                text: "Chercher, lancer, demander"; color: Theme.doux
                font.pixelSize: 23
            }
            TextInput {
                id: saisie
                x: 52; width: parent.width - x - 14
                anchors.verticalCenter: parent.verticalCenter
                clip: true
                cursorDelegate: Curseur {}
                color: Theme.texte
                font.family: Theme.police; font.pixelSize: 23
                renderType: Text.NativeRendering
                selectionColor: Theme.muet; selectedTextColor: Theme.texte
                maximumLength: 2000
                onAccepted: if (lanceur.choisie !== "") lanceur.valider(lanceur.choisie)
                Keys.onDownPressed: lanceur.pas(1)
                Keys.onUpPressed: lanceur.pas(-1)
                // Rien de tapé : les flèches parcourent la grille, et Tab passe d'un onglet à l'autre.
                Keys.onLeftPressed: event => { if (text === "") lanceur.aller(-1, 0); else event.accepted = false; }
                Keys.onRightPressed: event => { if (text === "") lanceur.aller(1, 0); else event.accepted = false; }
                Keys.onTabPressed: if (lanceur.vide) lanceur.changerOnglet(1 - tout.onglet); else lanceur.demanderIgor()
            }
        }
        Item { visible: lanceur.choix.length > 0; width: 1; height: 8 }

        Segments {
            visible: lanceur.vide
            width: parent.width
            choix: ["Applications", "Réglages"]
            courant: tout.onglet
            onChoisi: rang => { lanceur.changerOnglet(rang); saisie.forceActiveFocus(); }
        }
        Item { visible: lanceur.vide; width: 1; height: 6 }
        Tout {
            id: tout
            visible: lanceur.vide
            width: parent.width
            height: Math.min(470, Math.max(150, lanceur.hauteurMax - 46))
            actif: lanceur.actif && lanceur.vide
            choisie: lanceur.choisie
            onSurvol: laCle => { auClavier = false; lanceur.cle = laCle; }
            onActive: laCle => lanceur.valider(laCle)
        }

        Flickable {
            id: liste
            visible: !lanceur.vide
            width: parent.width
            height: Math.min(contentHeight, Math.max(100, lanceur.hauteurMax))
            contentHeight: rangees.height
            clip: contentHeight > height
            boundsBehavior: Flickable.StopAtBounds
            function montrer(item) {
                if (item.y < contentY) contentY = Math.max(0, item.y);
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
                        readonly property bool choisi: lanceur.choisie === modelData.cle
                        readonly property var o: modelData.objet
                        width: rangees.width
                        height: 54
                        onChoisiChanged: if (choisi) liste.montrer(rangee)
                        Resultat {
                            anchors.fill: parent
                            igor: rangee.modelData.genre === "igor"
                            choisi: rangee.choisi
                            titre: rangee.modelData.genre === "igor" ? "Demander à Igor : « " + lanceur.texte + " »" : rangee.modelData.genre === "fenetre" ? "Maison" : rangee.modelData.genre === "page" ? rangee.o.libelle : rangee.modelData.genre === "appli" ? rangee.o.name : rangee.modelData.genre === "fil" ? rangee.o.titre : rangee.o.nom
                            detail: {
                                var g = rangee.modelData.genre;
                                if (g === "appli") return "Application";
                                if (g === "maison") return lanceur.detailMaison(rangee.o, rangee.choisi);
                                if (g === "fichier") return rangee.o.dossier || "Fichier";
                                if (g === "fil") return "Fil de discussion";
                                if (g === "machine") return rangee.o.detail;
                                if (g === "reglage") return Reglages.etat(rangee.o.id) || "Réglage";
                                if (g === "fenetre") return "La maquette et les pièces";
                                if (g === "page") return "Page d'Igor";
                                return "";
                            }
                            picto: {
                                var g = rangee.modelData.genre;
                                if (g === "appli") return rangee.o.picto || "";
                                if (g === "maison") return Maison.pictos[rangee.o.type] || "";
                                if (g === "fichier") return rangee.o.estDossier ? "pages" : "notes";
                                if (g === "fenetre") return "maison";
                                if (g === "machine" || g === "reglage") return rangee.o.picto;
                                if (g === "page") return "pages";
                                return g === "igor" || g === "fil" ? "bulle" : "";
                            }
                            image: rangee.modelData.genre !== "appli" || rangee.o.picto || !rangee.o.icon ? "" : Quickshell.iconPath(rangee.o.icon, true)
                            allume: rangee.modelData.genre === "maison" && rangee.o.actif
                            touche: rangee.modelData.genre === "igor" ? "Tab" : ""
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
    }

    component Resultat: Item {
        id: resultat
        property bool choisi: false
        property bool igor: false
        property string titre: ""
        property string detail: ""
        property string picto: ""
        property string image: ""
        property string touche: ""
        property bool allume: false
        signal active()
        signal survol()

        Rectangle {
            anchors.fill: parent; radius: 18; color: "white"; antialiasing: true
            opacity: resultat.choisi ? 0.12 : 0
            Behavior on opacity { NumberAnimation { duration: Theme.court } }
        }
        Item {
            id: rond
            x: 14; anchors.verticalCenter: parent.verticalCenter
            width: 34; height: 34
            Matiere { anchors.fill: parent; visible: !resultat.igor && resultat.image === ""; genre: resultat.allume ? "ambre" : ""; rayon: 11 }
            Oeil { visible: resultat.igor; anchors.centerIn: parent; taille: 20 }
            Icone { anchors.centerIn: parent; taille: 20; nom: resultat.igor || resultat.image !== "" ? "" : (resultat.picto || "grille"); couleur: resultat.allume ? Theme.surAmbre : Theme.texte }
            Image { anchors.centerIn: parent; width: 32; height: 32; sourceSize: Qt.size(64, 64); visible: resultat.image !== ""; source: resultat.image; asynchronous: true }
        }
        Texte {
            anchors.left: rond.right; anchors.leftMargin: 14
            anchors.right: details.left; anchors.rightMargin: 14
            anchors.verticalCenter: parent.verticalCenter
            text: resultat.titre; font.pixelSize: 16; font.weight: Font.Medium
            color: resultat.igor && !resultat.choisi ? Theme.doux : Theme.texte
        }
        Texte {
            id: details
            anchors.right: parent.right; anchors.rightMargin: 16; anchors.verticalCenter: parent.verticalCenter
            width: Math.min(implicitWidth, resultat.width * 0.45)
            text: resultat.touche !== "" ? resultat.touche : resultat.detail; color: Theme.doux; font.pixelSize: 14
        }
        MouseArea { anchors.fill: parent; hoverEnabled: true; onPositionChanged: resultat.survol(); onClicked: resultat.active() }
    }
}
