pragma Singleton
import QtQuick
import Quickshell
import qs
import "musique.js" as Regles

// La musique d'Igor, où qu'elle joue (croquis 239) : ce que montrent la pastille de la barre et la surface qui en naît. Tout passe
// par le service (igor_bureau/pages/musique.py). Écran verrouillé, ou Igor hors ligne : plus une demande ne part.
Singleton {
    id: musique
    property var vue: null
    property double a: 0                    // l'heure de la dernière lecture
    readonly property var enceinte: vue && vue.joue >= 0 ? vue.enceintes[vue.joue] : null
    readonly property bool present: enceinte !== null && enceinte.titre !== "" && (enceinte.etat === "lecture" || enceinte.etat === "pause")
    readonly property bool joue: present && enceinte.etat === "lecture"
    readonly property bool sonIci: joue && vue.sonIci        // le son sort de ce PC : le spectre se mesure
    readonly property string titre: present ? enceinte.titre : ""
    readonly property string artiste: present ? enceinte.artiste : ""
    readonly property real duree: present && enceinte.duree ? enceinte.duree : 0
    property real position: 0
    readonly property bool ouverte: Bureau.panneau === "musique"
    readonly property bool _verrouille: Journee.verrouille
    readonly property bool _relie: Igor.relie

    // ----- la pochette -----
    property string pochette: ""
    property color couleur: Qt.rgba(118 / 255, 98 / 255, 160 / 255, 1)      // sa couleur vive (calculée par la pastille)
    readonly property string _version: present && enceinte.lecteur && enceinte.pochette ? enceinte.lecteur + " " + enceinte.pochette : ""
    on_VersionChanged: {
        if (Theme.demo) return;
        var v = _version;
        if (v === "") { pochette = ""; return; }
        image({ lecteur: enceinte.lecteur, v: enceinte.pochette }, function (source) { if (v === musique._version) musique.pochette = source; });
    }
    function image(quoi, fini) {
        Igor.demande(Object.assign({ commande: "musique_image" }, quoi), null, function (r) {
            fini(r.ok && /^image\/(jpeg|png|webp)$/.test(r.type) && typeof r.image === "string" ? "data:" + r.type + ";base64," + r.image : "");
        }, 20000);
    }

    // ----- lire -----
    property int _passe: 0
    readonly property int _pas: Theme.demo ? 0 : Regles.pas({ verrouille: _verrouille, relie: _relie, ouverte: ouverte, joue: joue, present: present })
    on_PasChanged: if (_pas > 0) relire()
    on_VerrouilleChanged: if (_verrouille) { vue = null; suite = []; }
    Component.onCompleted: if (_pas > 0) relire()
    Timer { interval: Math.max(3000, musique._pas); repeat: true; running: musique._pas > 0; onTriggered: musique.relire() }
    readonly property int _oubli: Regles.oubli({ relie: _relie, la: Igor.present, sonIci: sonIci })
    Timer { interval: Math.max(1000, musique._oubli); running: !Theme.demo && musique.vue !== null && musique._oubli > 0; onTriggered: { musique.vue = null; musique.suite = []; } }
    Timer { id: bientot; onTriggered: musique.relire() }
    function relire() {
        if (_pas === 0) return;
        var moi = ++_passe;
        Igor.demande({ commande: "musique" }, null, function (r) {
            if (moi !== musique._passe || musique._verrouille) return;
            var v = r.ok ? Regles.lire(r) : null;
            if (v) { musique.vue = v; musique.a = Date.now(); musique._avancer(); }
            else if (!r.ok && ["non_regle", "introuvable", "pas_le_droit"].indexOf(r.erreur) >= 0) musique.vue = null;
        }, 15000);
    }
    // La place dans le titre avance d'elle-même entre deux lectures, une fois par seconde, seulement quand la surface la montre.
    function _avancer() { position = !present ? 0 : Math.min(duree > 0 ? duree : 360000, (enceinte.position || 0) + (joue ? (Date.now() - a) / 1000 : 0)); }
    Timer { interval: 1000; repeat: true; running: !Theme.demo && musique.ouverte && musique.joue; onTriggered: musique._avancer() }

    // ----- agir : le geste se voit tout de suite, la lecture suivante tranche -----
    property string avis: ""
    Timer { id: efface; interval: 6000; onTriggered: musique.avis = "" }
    function _dire(code) { if (code === "remplace") return; avis = Igor.phrase(code); efface.restart(); }
    function _retoucher(change) {
        var v = Object.assign({}, vue, { enceintes: vue.enceintes.slice() });
        v.enceintes[v.joue] = Object.assign({}, enceinte, { position: position }, change);
        a = Date.now(); vue = v; _avancer();
    }
    function agir(geste, valeur) {
        if (!present || !enceinte.lecteur) return;
        var d = { commande: "musique_agir", geste: geste, lecteur: enceinte.lecteur };
        if (valeur !== undefined) d.valeur = valeur;
        _passe++;
        Igor.demande(d, null, function (r) { if (!r.ok) musique._dire(r.erreur); musique._passe++; bientot.interval = r.ok ? 700 : 100; bientot.restart(); }, 20000);
    }
    function basculer() { if (!present) return; var g = joue ? "pause" : "lecture"; _retoucher({ etat: g }); agir(g); }
    function aller(secondes) { if (!present) return; _retoucher({ position: secondes }); agir("position", Math.round(secondes)); }
    // Toucher une enceinte : la musique y continue. Le dernier geste l'emporte.
    property string enRoute: ""
    function deplacer(rang) {
        var x = vue && vue.enceintes[rang];
        if (!x || !present || rang === vue.joue) return;
        if (vue.ancien) { avis = "La musique partout demande un Igor plus récent"; efface.restart(); return; }
        var cle = Regles.cle(x);
        enRoute = cle; _passe++;
        Igor.demande({ commande: "musique_deplacer", vers: cle, de: Regles.cle(enceinte) }, null, function (r) {
            if (musique.enRoute === cle) musique.enRoute = "";
            if (!r.ok) musique._dire(r.erreur);
            musique._passe++; musique.relire();
        }, 70000);
    }

    // ----- la suite et les modes, seulement quand la surface est ouverte -----
    property var suite: []
    property bool aleatoire: false
    property string repetition: "off"
    readonly property string _quoi: ouverte && present && enceinte.lecteur ? enceinte.lecteur + " " + titre : ""
    on_QuoiChanged: if (_quoi !== "" && !Theme.demo) relireSuite()
    function relireSuite() {
        var q = _quoi, l = enceinte.lecteur;
        Igor.demande({ commande: "musique_etat", lecteur: l }, null, function (r) { if (r.ok && q === musique._quoi) { musique.aleatoire = r.aleatoire === true; musique.repetition = r.repetition; } }, 15000);
        if (vue.ancien) { suite = []; return; }
        Igor.demande({ commande: "musique_file", lecteur: l }, null, function (r) {
            if (q !== musique._quoi) return;
            musique.suite = r.ok && r.file && Array.isArray(r.file.elements) ? r.file.elements.slice(0, 3) : [];
        }, 15000);
    }
    function melanger() { aleatoire = !aleatoire; agir("aleatoire"); if (!Theme.demo) apres.restart(); }
    function repeter() { repetition = { off: "all", all: "one" }[repetition] || "off"; agir("repetition"); }
    Timer { id: apres; interval: 1500; onTriggered: if (musique._quoi !== "") musique.relireSuite() }

    // ----- le bureau animé : éteint d'origine, retenu ; il s'éteint de lui-même en économie d'énergie et sans animations -----
    property bool anime: Theme.demo && Quickshell.env("IGOR_DEMO_ANIME") === "1"
    readonly property bool bureauAnime: anime && joue && Theme.animations && Energie.profil !== 0 && !_verrouille
    function basculerAnime() { anime = !anime; if (souvenir.item) souvenir.item.garder(JSON.stringify({ anime: anime })); }
    readonly property string _dossier: Quickshell.env("XDG_STATE_HOME") || (Quickshell.env("HOME") ? Quickshell.env("HOME") + "/.local/state" : "")
    Loader { id: souvenir; active: !Theme.demo && musique._dossier !== ""; source: "reel/SouvenirMusique.qml"; onLoaded: { item.chemin = musique._dossier + "/igor-surcouche/musique.json"; item.lu.connect(v => musique.anime = v); } }
    // La bordure de la fenêtre active prend la couleur de la pochette ; celle d'origine est rendue dès que le bureau redevient discret.
    Loader { active: !Theme.demo && (Quickshell.env("HYPRLAND_INSTANCE_SIGNATURE") || "") !== ""; source: "reel/Bordure.qml"
        onLoaded: item.couleur = Qt.binding(() => musique.bureauAnime ? Regles.hexa([musique.couleur.r * 255, musique.couleur.g * 255, musique.couleur.b * 255]) : "") }

    // ----- en démonstration -----
    readonly property var _demo: Theme.demo ? Demo.musique : null
    on_DemoChanged: _montrerDemo()
    function _montrerDemo() {
        if (!_demo) return;
        vue = _demo.vue; a = Date.now(); position = _demo.vue.enceintes[_demo.vue.joue].position; pochette = _demo.pochette; suite = _demo.suite; aleatoire = true;
    }
    Timer { running: Theme.demo; interval: 1; onTriggered: musique._montrerDemo() }
}
