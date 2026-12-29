import QtQuick
import Quickshell
import qs
import qs.composants
import qs.services
import "../services/poste.js" as Terminal
import "../services/menu.js" as Regles

// Le lanceur (croquis 226, planche 5). Vide, il montre six catégories ; chacune a sa page (« ‹ Maison ») et son champ.
// Dès qu'on tape à l'accueil, il cherche partout : applications, maison, machines, réglages, fichiers, conversations, et
// l'on peut poser la question à Igor (Tab). Les applications sont là tout de suite ; la maison (par la prise du service
// d'Igor) et les fichiers (recherche locale) arrivent un instant après, à partir de 2 caractères.
// Le choix suit la ligne, pas son rang : une section qui arrive ou s'efface ne déplace jamais ce qu'Entrée va faire,
// et rien de la maison n'est choisi sans les flèches ou la souris (Entrée ne bascule pas un appareil par surprise).
Panneau {
    id: lanceur
    bord: 12
    height: colonne.height + 2 * bord
    Behavior on height { enabled: lanceur.ouverture === 1; NumberAnimation { duration: Theme.moyen; easing.type: Easing.OutCubic } }
    property real hauteurMax: 700          // la place sous le champ, donnée par le calque

    property string page: ""               // "" : l'accueil ; "applis", "maison", "reglages", "fichiers", "conversations"
    property int filtre: 0                 // la page « Maison » : tout, lumières, volets…
    readonly property var titres: ({ applis: "Toutes les applications", maison: "Maison", reglages: "Réglages", fichiers: "Fichiers", conversations: "Conversations" })
    readonly property string texte: saisie.text.trim()
    readonly property bool actif: ouvert || visible
    readonly property bool vide: texte === ""
    readonly property bool partout: actif && page === "" && !vide          // on cherche partout
    readonly property var applis: partout ? Applis.chercher(texte, 5) : []
    readonly property bool igor: Igor.present && partout
    // La fenêtre « Maison » et les pages d'Igor : proposées quand on tape le début d'un mot de leur nom.
    readonly property bool fenetre: partout && Fenetre.repond(texte)
    readonly property bool explorer: partout && Fenetre.repondExplorer(texte)
    readonly property var pagesIgor: partout ? Fenetre.pagesPour(texte) : []
    // Les machines : toutes quand on tape « machine » ou « vm », et alors en tête ; sinon celles que le texte nomme.
    readonly property bool machinesDabord: partout && Machines.toutes(texte)
    readonly property var machines: partout ? Machines.pour(texte) : []
    readonly property var reglages: partout || (page === "reglages" && !vide) ? Reglages.chercher(texte) : []
    // La maison, les fichiers et les conversations ne sont montrés que s'ils répondent au texte tel qu'il est écrit maintenant.
    readonly property var maison: partout && texte.length >= 2 && Maison.pour === texte.slice(0, 60) ? Maison.resultats : []
    readonly property var fichiers: (partout || page === "fichiers") && texte.length >= 2 && Fichiers.pour === texte.slice(0, 100) ? Fichiers.resultats : []
    readonly property var fils: partout && texte.length >= 2 && Fils.pour === texte.slice(0, 200) ? Fils.resultats : []
    onTexteChanged: { cle = ""; if (page === "applis" && texte !== "") page = ""; if (actif) chercher(); }
    function chercher() {
        Maison.chercher(page === "" ? texte : ""); Fils.chercher(page === "" ? texte : "");
        Fichiers.chercher(page === "" || page === "fichiers" ? texte : "");
        if (page === "conversations") Fils.lister(texte);
    }

    // ----- les lignes : { cle, genre, objet, nom, etat, picto, image, inter (un interrupteur), chevron } -----
    readonly property var pictosPages: ({ telephone: "mobile", fils: "bulle", memoire: "pages", agenda: "horloge", notes: "notes", rappels: "cloche", bourse: "courbe", actualites: "web", couts: "euro", homelab: "serveur", reglages: "reglages" })
    function lAppli(a, avant) { return { cle: avant + a.id, genre: "appli", objet: a, nom: a.name, picto: a.picto || "grille", image: a.picto || !a.icon ? "" : Quickshell.iconPath(a.icon, true), chevron: true }; }
    function lMachine(m) { return { cle: "v:" + m.id, genre: "machine", objet: m, nom: m.nom, etat: m.detail, picto: m.picto, chevron: true }; }
    function lReglage(r) { return { cle: "r:" + r.id, genre: "reglage", objet: r, nom: r.nom, etat: Reglages.etat(r.id), picto: r.picto, chevron: true }; }
    function lTuile(t, avecPiece) { return { cle: "m:" + t.id, genre: "maison", objet: t, nom: t.nom, etat: avecPiece && t.piece !== "" && t.nom.toLowerCase().indexOf(t.piece.toLowerCase()) < 0 ? (t.texte !== "" ? t.texte + " · " : "") + t.piece : t.texte, picto: Maison.pictos[t.type] || "", inter: t.commandable }; }
    function lAmbiance(a) { return { cle: "s:" + a.id, genre: "ambiance", objet: a, nom: a.nom, etat: a.piece, picto: "soleil" }; }
    function lFichier(f) { return { cle: "f:" + f.chemin + f.nom, genre: "fichier", objet: f, nom: f.nom, etat: f.dossier, picto: f.estDossier ? "pages" : "notes", chevron: true }; }
    function lFil(f) { return { cle: "t:" + f.id, genre: "fil", objet: f, nom: f.titre, etat: Systeme.ilYACourt(f.maj), picto: "bulle", chevron: true }; }
    function lPage(p) { return { cle: "p:" + p.nom, genre: "page", objet: p, nom: p.libelle, picto: pictosPages[p.nom] || "pages", chevron: true }; }
    readonly property var lFenetre: ({ cle: "fenetre", genre: "fenetre", objet: null, nom: "Maison", etat: "Ouvrir la page", picto: "maison", chevron: true })
    readonly property bool terminal: partout && Poste.la && Terminal.repond(texte)
    readonly property var lTerminal: ({ cle: "terminal", genre: "terminal", objet: null, nom: "Terminal", etat: "Machines du réseau", picto: "terminal", chevron: true })
    readonly property var lExplorer: ({ cle: "explorer", genre: "explorer", objet: null, nom: "Explorer", etat: "Ouvrir la carte", picto: "lieu", chevron: true })
    readonly property var sections: {
        if (!actif) return [];
        var s = [];
        function liste(titre, l, genre) { if (l.length > 0) s.push({ titre: titre, genre: genre || "liste", lignes: l }); }
        if (partout) {
            var ma = machines.map(lMachine);
            liste("Igor", (fenetre ? [lFenetre] : []).concat(explorer ? [lExplorer] : [], terminal ? [lTerminal] : [], pagesIgor.map(lPage)));
            if (machinesDabord) liste("Machines", ma);
            liste("Applications", applis.map(a => lAppli(a, "a:")));
            liste("Maison", maison.map(t => lTuile(t, true)));
            if (!machinesDabord) liste("Machines", ma);
            liste("Réglages", reglages.map(lReglage));
            liste("Fichiers", fichiers.map(lFichier));
            liste("Conversations", fils.map(lFil));
            if (igor) liste(" ", [{ cle: "igor", genre: "igor", objet: null, nom: "Demander à Igor", etat: "Tab" }]);
        } else if (page === "") {
            var c = [{ page: "applis", nom: "Applications", etat: "" + Applis.toutes.length, picto: "grille" }];
            if (Igor.present) c.push({ page: "maison", nom: "Maison", etat: Maison.appareils === 0 ? "" : Maison.appareils === 1 ? "1 appareil" : Maison.appareils + " appareils", picto: "maison" });
            if (Machines.la) c.push({ page: "machines", nom: "Machines", etat: Machines.enMarche > 0 ? Machines.enMarche + (Machines.enMarche === 1 ? " allumée" : " allumées") : "", picto: "machine" });
            if (Fenetre.carte) c.push({ page: "explorer", nom: "Explorer", etat: "Carte", picto: "lieu" });
            c.push({ page: "reglages", nom: "Réglages", etat: "", picto: "reglages" });
            c.push({ page: "fichiers", nom: "Fichiers", etat: "Récents", picto: "pages" });
            if (Igor.present && !Fils.sansFils) c.push({ page: "conversations", nom: "Conversations", etat: Fils.liste.length === 0 ? "" : Fils.liste.length === 1 ? "1 récente" : Fils.liste.length + " récentes", picto: "bulle" });
            liste("", c.map(x => Object.assign({ cle: "c:" + x.page, genre: "categorie", objet: x }, x)), "cartes");
        } else if (page === "applis") {
            var f = Applis.frequentes;
            // Les pages d'Igor d'abord, Explorer avec elles : on ne les cherche pas sous toutes les applications.
            if (Fenetre.presente || Fenetre.carte || Poste.la) liste("Igor", (Fenetre.presente ? [lFenetre] : []).concat(Fenetre.carte ? [lExplorer] : [], Poste.la ? [lTerminal] : [], Fenetre.presente ? Fenetre.toutesPages.filter(p => p.nom !== "reglages").map(lPage) : []), "grille");
            liste("Fréquentes", f.map(a => lAppli(a, "u:")), "grille");
            liste(f.length > 0 ? "Toutes" : "", Applis.toutes.map(a => lAppli(a, "a:")), "grille");
        } else if (page === "maison") {
            Regles.maison(Maison.pieces, Maison.ambiances, filtre, texte).forEach(g => liste(g.titre, g.lignes.map(filtre === 5 ? lAmbiance : t => lTuile(t, false))));
        } else if (page === "reglages") {
            if (vide) Reglages.groupes.forEach(g => liste(g.titre, g.liste.map(lReglage)));
            else liste("", reglages.map(lReglage));
        } else if (page === "fichiers") {
            if (vide) liste("Récents", Fichiers.recents.map(lFichier)); else liste("", fichiers.map(lFichier));
        } else if (page === "conversations") liste("", Fils.liste.map(lFil));
        return s;
    }
    readonly property var lignes: [].concat.apply([], sections.map(s => s.lignes))
    property string cle: ""                // la ligne choisie ; "" : celle par défaut
    readonly property string cleParDefaut: {
        if (page === "maison") return "";                                          // jamais un appareil d'avance
        var sure = Machines.parDefaut(partout ? machines : []);
        if (!partout) return lignes.length > 0 ? lignes[0].cle : "";
        if (fenetre) return "fenetre";
        if (explorer) return "explorer";
        if (pagesIgor.length > 0) return "p:" + pagesIgor[0].nom;
        if (machinesDabord && sure) return "v:" + sure.id;
        if (applis.length > 0) return "a:" + applis[0].id;
        return sure ? "v:" + sure.id : reglages.length > 0 ? "r:" + reglages[0].id : igor ? "igor" : "";
    }
    readonly property string choisie: {
        for (var i = 0; i < lignes.length; i++) if (lignes[i].cle === cle) return cle;
        return cleParDefaut;
    }
    readonly property bool enGrille: !partout && (page === "" || page === "applis")
    function aller(dx, dy) { vue.auClavier = true; cle = Regles.voisine(sections, choisie, dx, dy); }
    function pas(sens) {
        if (enGrille) { aller(0, sens); return; }
        var n = lignes.length, rang = lignes.findIndex(l => l.cle === choisie);
        if (n === 0) return;
        vue.auClavier = true;
        cle = lignes[rang < 0 ? (sens > 0 ? 0 : n - 1) : (rang + sens + n) % n].cle;
    }
    function trier(rang) { filtre = Math.max(0, Math.min(Regles.SORTES.length - 1, rang)); cle = ""; vue.remonter(); }
    function cote(sens, event) {
        if (saisie.text !== "") event.accepted = false;
        else if (enGrille) aller(sens, 0);
        else if (page === "maison") trier(filtre + sens);
    }
    function entrer(nom) {
        // Ce que montre la page arrive sous la touche ou le pointeur : une touche tenue ou un double appui n'en ouvre rien.
        retenue.restart();
        page = nom; filtre = 0; cle = ""; vue.auClavier = false; saisie.text = "";
        vue.remonter(); chercher();
        if (nom === "maison") Maison.lireTout();
        saisie.forceActiveFocus();
    }

    onOuvertChanged: {
        if (!ouvert) { Maison.chercher(""); Fichiers.chercher(""); Fils.chercher(""); return; }
        var d = Bureau.demande, amorce = Bureau.amorce;
        Bureau.amorce = "";
        page = Theme.demo ? ({ "lanceur-applis": "applis", "lanceur-maison": "maison", "lanceur-reglages": "reglages", "lanceur-fichiers": "fichiers", "lanceur-conversations": "conversations" })[d] || "" : "";
        filtre = 0; cle = ""; vue.auClavier = false; vue.remonter();
        saisie.text = Theme.demo && d === "lanceur" ? "bureau" : amorce;
        Machines.rafraichir(); Maison.lireTout(); Fichiers.relire(); Fils.lister("");
        if (amorce !== "") saisie.selectAll();       // le mot posé par un raccourci est choisi d'avance : ce qu'on tape le remplace
        chercher();
        saisie.forceActiveFocus();
    }
    function demanderIgor() { if (!igor) return; Bureau.amorce = texte; Bureau.ouvrir("volet"); }
    Timer { id: retenue; interval: 700 }
    // Les appareils arrivent un instant après la frappe et poussent la suite : ce qui vient d'apparaître sous le pointeur
    // n'est pas ce qu'on visait.
    readonly property string appareils: maison.map(t => t.id).join(" ")
    onAppareilsChanged: if (appareils !== "") arrivee.restart()
    Timer { id: arrivee; interval: 500 }
    function valider(laCle) {
        if (retenue.running) { retenue.restart(); return; }
        var l = lignes.find(x => x.cle === laCle);
        if (!l) return;
        if (l.genre === "categorie" && l.objet.page === "machines" || l.genre === "reglage" && l.objet.id === "machines") Bureau.ouvrir("machines");
        else if (l.genre === "categorie" && l.objet.page === "explorer") { Bureau.fermer(); Fenetre.explorer(); }
        else if (l.genre === "categorie") entrer(l.objet.page);
        else if (l.genre === "appli") { Bureau.fermer(); Applis.lancer(l.objet); }
        else if (l.genre === "reglage") Reglages.ouvrir(l.objet.id);
        else if (l.genre === "machine") { Bureau.fermer(); Machines.ouvrir(l.objet.id); }
        else if (l.genre === "fenetre") { Bureau.fermer(); Fenetre.ouvrir(0); }
        else if (l.genre === "terminal") { Bureau.fermer(); Poste.montrer(); }
        else if (l.genre === "explorer") { Bureau.fermer(); Fenetre.explorer(); }
        else if (l.genre === "page") { Bureau.fermer(); Fenetre.pages(l.objet.nom, null); }
        else if (l.genre === "maison" && arrivee.running) return;
        else if (l.genre === "maison") Maison.basculer(l.objet.id);        // le lanceur reste : on voit le résultat
        else if (l.genre === "ambiance") Maison.ambiance(l.objet.id);
        else if (l.genre === "fichier") { Fichiers.ouvrir(l.objet.chemin); Bureau.fermer(); }      // avant de fermer : fermer oublie les résultats
        else if (l.genre === "fil") { Bureau.ouvrir("volet"); Fils.ouvrir(l.objet.id); }      // la conversation s'ouvre dans le volet
        else demanderIgor();
    }

    Column {
        id: colonne
        width: parent.width

        EnTete { visible: lanceur.page !== ""; x: 10; width: parent.width - 20; height: 56; titre: lanceur.titres[lanceur.page] || ""; onRetour: lanceur.entrer("") }
        // Le champ : grand à l'accueil, en creux dans une page ; sur « Toutes les applications », taper cherche partout.
        Item {
            id: champ
            readonly property bool grand: lanceur.page === ""
            width: parent.width; height: grand ? 62 : lanceur.page === "applis" ? 0 : 48
            opacity: lanceur.page === "applis" ? 0 : 1
            Matiere { visible: !champ.grand; x: 4; width: parent.width - 8; height: 46; rayon: 23; genre: "creux" }
            Oeil { visible: champ.grand; x: 16; anchors.verticalCenter: parent.verticalCenter; taille: 24 }
            Icone { visible: !champ.grand; x: 22; y: 14; taille: 18; nom: "loupe"; couleur: Theme.doux }
            Texte {
                x: saisie.x; anchors.verticalCenter: saisie.verticalCenter
                visible: saisie.text === ""
                text: champ.grand ? "Rechercher" : "Rechercher dans " + (lanceur.titres[lanceur.page] || ""); color: Theme.doux
                font.pixelSize: saisie.font.pixelSize
            }
            TextInput {
                id: saisie
                x: champ.grand ? 56 : 52; width: parent.width - x - 24
                y: ((champ.grand ? 62 : 46) - height) / 2
                clip: true
                cursorDelegate: Curseur {}
                color: Theme.texte
                font.family: Theme.police; font.pixelSize: champ.grand ? 23 : 15
                renderType: Text.NativeRendering
                selectionColor: Theme.muet; selectedTextColor: Theme.texte
                maximumLength: 2000
                onAccepted: if (lanceur.choisie !== "") lanceur.valider(lanceur.choisie)
                Keys.onDownPressed: lanceur.pas(1)
                Keys.onUpPressed: lanceur.pas(-1)
                // Rien de tapé : les flèches de côté parcourent la grille, ou les sortes d'appareils.
                Keys.onLeftPressed: event => lanceur.cote(-1, event)
                Keys.onRightPressed: event => lanceur.cote(1, event)
                Keys.onTabPressed: lanceur.demanderIgor()
                // Effacer dans un champ vide : revenir à l'accueil.
                Keys.onPressed: event => { if (event.key === Qt.Key_Backspace && text === "" && lanceur.page !== "") { lanceur.entrer(""); event.accepted = true; } else event.accepted = false; }
            }
        }
        Item { visible: lanceur.page === "maison"; width: 1; height: 8 }
        Segments {
            visible: lanceur.page === "maison"
            x: 4; width: parent.width - 8
            choix: Regles.SORTES
            courant: lanceur.filtre
            onChoisi: rang => { lanceur.trier(rang); saisie.forceActiveFocus(); }
        }
        Item { width: 1; height: 8 }
        Categorie {
            id: vue
            width: parent.width
            hauteurMax: Math.max(150, lanceur.hauteurMax - (lanceur.page === "maison" ? 112 : lanceur.page === "" ? 0 : 50))
            sections: lanceur.sections
            choisie: lanceur.choisie
            onSurvol: laCle => { auClavier = false; lanceur.cle = laCle; }
            onActive: laCle => lanceur.valider(laCle)
        }
        Item {
            visible: lanceur.lignes.length === 0
            width: parent.width; height: 50
            Texte {
                x: 14; anchors.verticalCenter: parent.verticalCenter; color: Theme.doux
                text: lanceur.vide && lanceur.page === "maison" ? (!Igor.relie ? "Igor est hors ligne" : !Maison.vueLue ? "Chargement…" : "Aucun appareil")
                    : lanceur.vide && lanceur.page === "fichiers" ? "Aucun fichier récent"
                    : lanceur.vide && lanceur.page === "conversations" ? (!Igor.relie ? "Igor est hors ligne" : !Fils.listeDemandee && !Theme.demo ? "Chargement…" : "Aucune conversation") : "Aucun résultat"
            }
        }
        Texte { visible: Maison.avis !== "" && (lanceur.page === "maison" || lanceur.maison.length > 0); width: parent.width; topPadding: 8; bottomPadding: 6; leftPadding: 14; text: Maison.avis; color: Theme.ambreClair; font.pixelSize: 14 }
    }
}
