pragma Singleton
import QtQuick
import Quickshell
import qs

// La maison vue du bureau : les tuiles de la pièce (volet, barre) et la recherche du lanceur. Tout passe par la
// prise du service d'Igor ; le service a déjà réduit chaque tuile à ses champs connus, et l'on refait ici le tri
// (types connus, textes en texte brut). Si le site refuse ou est absent : plus de tuiles, la partie s'efface.
// Une action ne part que d'un geste de l'utilisateur (un appui, une glissière, Entrée) : rien ici ne la déclenche
// seul, et aucune tuile ne porte autre chose qu'un identifiant opaque à renvoyer tel quel.
Singleton {
    id: maison

    readonly property var types: ["lampe", "volet", "prise", "son", "thermo", "ventilateur", "humidificateur", "aspirateur"]
    readonly property var pictos: ({ lampe: "lampe", volet: "volet", prise: "marche", son: "enceinte", thermo: "thermo", ventilateur: "marche", humidificateur: "marche", aspirateur: "marche" })

    property string nom: Theme.demo ? Demo.piece.nom : ""
    property var tuiles: Theme.demo ? Demo.piece.tuiles : []
    readonly property var grille: tuiles.filter(t => t.type !== "thermo")       // le thermomètre est dans la barre
    readonly property var lampe: premiere("lampe")
    readonly property var thermo: premiere("thermo")
    // la tuile dont la glissière est montrée (en démonstration, IGOR_OUVRIR=reglage montre celle de la lampe)
    property string reglee: Theme.demo && Bureau.demande === "reglage" ? "demo-lampe" : ""
    property string occupee: ""            // la tuile dont une action est en cours
    property string avis: ""

    function premiere(type) { for (var i = 0; i < tuiles.length; i++) if (tuiles[i].type === type) return tuiles[i]; return null; }
    function trouver(id) { for (var i = 0; i < tuiles.length; i++) if (tuiles[i].id === id) return tuiles[i]; return null; }
    // Réglable : une lampe ou un volet que l'on peut commander et dont le site donne une valeur (0 pour une lampe
    // éteinte que l'on peut régler ; sans valeur, pas de glissière).
    function reglable(t) { return t !== null && t !== undefined && t.commandable && t.valeur !== null && (t.type === "lampe" || t.type === "volet"); }

    // Une tuile reçue de la prise : seulement les champs connus, chacun du bon type ; sinon rien.
    function propre(t) {
        if (!t || typeof t !== "object" || typeof t.id !== "string" || t.id === "" || t.id.length > 80) return null;
        if (types.indexOf(t.type) < 0 || typeof t.nom !== "string" || t.nom === "") return null;
        return {
            id: t.id, type: t.type, nom: t.nom.slice(0, 60),
            piece: typeof t.piece === "string" ? t.piece.slice(0, 40) : "",
            actif: t.actif === true,
            valeur: typeof t.valeur === "number" && isFinite(t.valeur) ? t.valeur : null,
            texte: majuscule(typeof t.texte === "string" ? t.texte.slice(0, 40) : ""),
            commandable: t.commandable === true
        };
    }
    function majuscule(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
    function liste(brut, combien) {
        var propres = [];
        if (!Array.isArray(brut)) return propres;
        for (var i = 0; i < brut.length && propres.length < combien; i++) { var t = propre(brut[i]); if (t) propres.push(t); }
        return propres;
    }
    function remplacer(t) {
        tuiles = tuiles.map(x => x.id === t.id ? t : x);
        resultats = resultats.map(x => x.id === t.id ? t : x);
        pieces = pieces.map(p => ({ nom: p.nom, tuiles: p.tuiles.map(x => x.id === t.id ? t : x) }));
    }
    function dire(texte) { avis = texte; oubli.restart(); }
    Timer { id: oubli; interval: 5000; onTriggered: maison.avis = "" }

    // ----- la pièce -----
    // Demandée pour la pastille de la barre (toutes les 30 s), à l'ouverture du volet et peu après une action ;
    // jamais plus d'une fois toutes les 10 s (le site compte ces demandes).
    property double _demandeeA: 0
    function rafraichir() {
        if (Theme.demo) return;
        if (!Igor.relie) { tuiles = []; nom = ""; reglee = ""; return; }
        var attendre = 10000 - (Date.now() - _demandeeA);
        if (attendre > 0) { if (!plusTard.running) { plusTard.interval = attendre + 50; plusTard.start(); } return; }
        _demandeeA = Date.now();
        Igor.demande({ commande: "piece" }, null, function (o) {
            if (!o.ok) { tuiles = []; nom = ""; reglee = ""; return; }      // refus ou site absent : la pièce s'efface
            nom = typeof o.piece === "string" ? o.piece.slice(0, 40) : "";
            tuiles = liste(o.tuiles, 6);
            if (reglee !== "" && !reglable(trouver(reglee))) reglee = "";
        });
    }
    Timer { id: plusTard; onTriggered: maison.rafraichir() }
    Connections { target: Igor; function onRelieChanged() { maison.rafraichir(); } }
    Timer { interval: 30000; repeat: true; running: !Theme.demo && Igor.relie; onTriggered: maison.rafraichir() }
    Component.onCompleted: rafraichir()

    // ----- agir : un appui bascule, une glissière règle (lampes et volets) -----
    function _repondu(o) {
        occupee = "";
        if (!o.ok) { dire(Igor.phrase(o.erreur)); return; }
        // La tuile rendue est l'état attendu, pas un état relu : on la montre, puis la pièce est redemandée.
        var t = propre(o.tuile);
        if (t) remplacer(t);
        relire.restart();
    }
    function basculer(id) {
        var t = trouver(id) || trouverResultat(id) || trouverPiece(id);
        if (!t || !t.commandable || occupee !== "") return;
        if (Theme.demo) {
            var d = JSON.parse(JSON.stringify(t)); d.actif = !d.actif;
            if (d.type === "lampe") d.texte = d.actif ? Math.round(d.valeur || 0) + " %" : "Éteinte";
            remplacer(d); return;
        }
        occupee = id;
        Igor.demande({ commande: "maison_action", id: id, action: "basculer" }, null, _repondu);
    }
    // La glissière : la valeur se voit tout de suite, et ne part qu'une fois le doigt posé (une demande à la fois).
    property string _voulueId: ""
    property int _voulue: -1
    function regler(id, pourcent) {
        var t = trouver(id);
        if (!reglable(t)) return;
        pourcent = Math.max(0, Math.min(100, Math.round(pourcent)));
        var d = JSON.parse(JSON.stringify(t)); d.valeur = pourcent; d.texte = pourcent + " %";
        if (d.type === "lampe") d.actif = pourcent > 0;
        remplacer(d);
        if (Theme.demo) return;
        if (_voulueId !== "" && _voulueId !== id) envoyerReglage();
        _voulueId = id; _voulue = pourcent;
        pose.restart();
    }
    function envoyerReglage() {
        if (_voulueId === "" || _voulue < 0) return;
        if (occupee !== "") { pose.restart(); return; }
        var id = _voulueId, v = _voulue;
        _voulueId = ""; _voulue = -1;
        occupee = id;
        Igor.demande({ commande: "maison_action", id: id, action: "regler", valeur: v }, null, _repondu);
    }
    Timer { id: pose; interval: 450; onTriggered: maison.envoyerReglage() }
    Timer { id: relire; interval: 2500; onTriggered: { maison.rafraichir(); if (Bureau.panneau === "lanceur") maison.lireTout(); } }

    // ----- toute la maison (la page « Maison » du lanceur) : relue à l'ouverture du lanceur, au plus toutes les 10 s -----
    property var pieces: Theme.demo ? rangees(Demo.vue) : []           // [{ nom, tuiles }]
    property var ambiances: Theme.demo ? scenes(Demo.vue) : []         // [{ id, nom, piece }]
    readonly property int appareils: pieces.reduce((n, p) => n + p.tuiles.length, 0)
    property bool vueLue: Theme.demo
    property double _vueA: 0
    function rangees(v) {
        var l = [];
        if (Array.isArray(v.pieces)) v.pieces.slice(0, 30).forEach(p => { if (p && typeof p.nom === "string") l.push({ nom: p.nom.slice(0, 40), tuiles: liste(p.tuiles, 40) }); });
        l.push({ nom: "Autres", tuiles: liste(v.ailleurs, 40) });
        return l.filter(p => p.tuiles.length > 0);
    }
    function scenes(v) {
        return (Array.isArray(v.ambiances) ? v.ambiances : []).slice(0, 20).filter(a => a && typeof a.id === "string" && a.id !== "" && a.id.length <= 80 && typeof a.nom === "string" && a.nom !== "")
            .map(a => ({ id: a.id, nom: a.nom.slice(0, 60), piece: typeof a.piece === "string" ? a.piece.slice(0, 40) : "" }));
    }
    function trouverPiece(id) { for (var i = 0; i < pieces.length; i++) for (var j = 0; j < pieces[i].tuiles.length; j++) if (pieces[i].tuiles[j].id === id) return pieces[i].tuiles[j]; return null; }
    function lireTout() {
        if (Theme.demo || Date.now() - _vueA < 10000) return;
        if (!Igor.relie) { pieces = []; ambiances = []; return; }
        _vueA = Date.now();
        Igor.demande({ commande: "maison_vue" }, null, function (o) {
            vueLue = true;
            // Pas fraîche, ou refusée (un ordinateur borné) : on montre la pièce, rien d'autre.
            if (!o.ok || !o.fraiche || !o.vue || typeof o.vue !== "object") { ambiances = []; pieces = tuiles.length > 0 ? [{ nom: nom || "Pièce", tuiles: tuiles }] : []; return; }
            pieces = rangees(o.vue); ambiances = scenes(o.vue);
        });
    }
    function ambiance(id) {
        if (occupee !== "" || !ambiances.some(a => a.id === id)) return;
        if (Theme.demo) return;
        occupee = id;
        Igor.demande({ commande: "maison_ambiance", id: id }, null, function (o) { occupee = ""; if (!o.ok) dire(Igor.phrase(o.erreur)); _vueA = 0; relire.restart(); });
    }

    // ----- chercher (le lanceur) : à partir de 2 caractères, 0,3 seconde après la dernière touche -----
    // Le site compte ces demandes (60 par minute) : une seule à la fois, celle d'avant est abandonnée ; et s'il dit
    // « trop de demandes », la section garde son dernier résultat, puis la question est reposée un peu plus tard.
    property var resultats: []
    property string pour: ""               // la question à laquelle `resultats` répond
    property string _attendue: ""
    property int _tour: 0
    property var _enCours: null
    function trouverResultat(id) { for (var i = 0; i < resultats.length; i++) if (resultats[i].id === id) return resultats[i]; return null; }
    function chercher(q) {
        q = String(q).trim().slice(0, 60);
        if (q === pour && _attendue === "") return;
        _tour++;                           // toute réponse encore en route est périmée
        attente.stop(); encore.stop(); _attendue = "";
        if (_enCours) { _enCours.abandonner(); _enCours = null; }
        if (q.length < 2 || (!Theme.demo && !Igor.relie)) { resultats = []; pour = ""; return; }
        if (Theme.demo) { resultats = Demo.maison.filter(t => Applis.net(t.nom).indexOf(Applis.net(q)) >= 0); pour = q; return; }
        _attendue = q;
        attente.restart();
    }
    Timer {
        id: attente
        interval: 300
        onTriggered: {
            var q = maison._attendue, tour = maison._tour;
            maison._attendue = "";
            maison._enCours = Igor.demande({ commande: "maison", q: q }, null, function (o) {
                if (tour !== maison._tour) return;
                maison._enCours = null;
                if (o.ok) maison.resultats = maison.liste(o.resultats, 8);
                else if (o.erreur === "trop_de_demandes") { maison._attendue = q; encore.restart(); }     // le dernier résultat reste
                else maison.resultats = [];                                                              // un refus : la section s'efface
                maison.pour = q;
            });
        }
    }
    // Après « trop de demandes » : la même question, reposée une fois le quota retombé (si elle est toujours voulue).
    Timer { id: encore; interval: 5000; onTriggered: if (maison._attendue !== "") attente.restart() }
}
