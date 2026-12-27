pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import "paroles.js" as Regles

// Igor parle dans la barre (croquis 224) : une phrase sort de son œil, reste six secondes, puis il la ravale
// (un danger, en rouge, reste tant qu'il dure ou qu'on ne l'a pas cliqué). Tout vient de
// ce que le bureau sait déjà (la prise du service, la batterie) ; rien n'est inventé, et un clic ouvre seulement un panneau.
// Il se tait écran verrouillé, en plein écran, caméra ou micro en service, quand il écoute ou qu'un panneau est ouvert.
Singleton {
    id: paroles
    property var dite: null                // gardée le temps que la phrase rentre
    property bool dehors: false
    property bool tenue: false             // le pointeur est dessus : elle reste
    readonly property string ton: Regles.ton(dite)
    readonly property var fenetreActive: ToplevelManager.activeToplevel
    readonly property bool muet: Journee.verrouille || pleinEcran || (Igor.present && Igor.etat.visio === true) || Voix.visible_ || Bureau.panneau !== ""
    onMuetChanged: if (muet && !danger) dehors = false
    readonly property bool danger: dite !== null && dehors && dite.urgence === 2
    readonly property bool pleinEcran: fenetreActive !== null && fenetreActive.fullscreen
    property var _securite: null           // l'alarme et les détecteurs, relus toutes les trente secondes

    property var _dites: ({})
    property double _dernier: 0
    property var _occurrences: []
    property double _reponse: 0

    function regarder() {
        if (Theme.demo) return;
        _dites = Regles.noter(_dites, "", Date.now(), Energie.enCharge);
        var m = Igor.machine, l = Maison.lampe;
        var liste = Regles.choses({
            securite: Igor.relie && !Journee.verrouille ? _securite : null,
            maintenant: Date.now(), occurrences: Igor.present ? _occurrences : [],
            pile: Energie.batterie ? Energie.pourcent : -1, enCharge: Energie.enCharge,
            telephone: Igor.telephone, reponse: _reponse,
            disque: m && m.disqueTotal > 0 && typeof m.disqueLibre === "number" ? m.disqueLibre / m.disqueTotal : -1,
            lampe: _parti && l && l.actif ? l.nom : "",
            majJours: Systeme.majDisponibles ? Systeme.majJours : -1
        });
        if (danger) { if (!liste.some(c => c.cle === paroles.dite.cle)) rentrer(); return; }
        var c = Regles.choisir(liste, _dites, _dernier, Date.now(), Igor.concentration);
        // Le danger passe malgré tout le reste (sauf l'écran verrouillé) ; en plein écran, où la barre est cachée, il devient une notification.
        if (c && (c.urgence === 2 || (!dehors && !muet))) dire(c);
    }
    // Le danger est passé (ou l'écran se verrouille) sans qu'on l'ait cliqué : s'il revient, il se redit aussitôt.
    function rentrer() { var d = {}; for (var k in _dites) if (!dite || k !== dite.cle) d[k] = _dites[k]; _dites = d; dehors = false; }
    function dire(c) {
        dite = c; dehors = true; _dernier = Date.now();
        _dites = Regles.noter(_dites, c.cle, _dernier, false);
        if (c.urgence === 2) fin.stop(); else fin.restart();
        if (c.urgence === 2 && pleinEcran) {
            var n = { appName: "Igor", picto: "bulle", summary: c.texte, body: "", urgency: 2, expireTimeout: 0, actionOr: false, locale: true, actions: [] };
            n.dismiss = function () {};
            Notifs.surgir(n);
        }
    }
    function cliquer() {
        var g = dite && dehors ? dite.geste : "";
        dehors = false; tenue = false;
        if (g === "maison") Fenetre.ouvrir(0); else if (g !== "") Bureau.ouvrir(g);
        return g !== "";
    }
    Timer { id: fin; interval: 6000; onTriggered: if (paroles.tenue) restart(); else paroles.dehors = false }
    // La session s'ouvre : il laisse deux minutes avant de parler.
    Timer { interval: 120000; running: !Theme.demo; onTriggered: { ronde.running = true; paroles.lireAgenda(); } }
    // L'alarme et les détecteurs, eux, dès le début. Un PC qui n'a pas le droit de voir la maison ne redemande plus.
    property bool _refuse: false
    Connections { target: Igor; function onRelieChanged() { paroles._refuse = false; if (!Igor.relie) paroles._securite = null; } }
    Timer {
        interval: 30000; repeat: true; triggeredOnStart: true
        running: !Theme.demo && Igor.relie && !paroles._refuse && !Journee.verrouille
        onTriggered: Igor.demande({ commande: "maison_vue" }, null, o => {
            if (!o.ok) { if (o.erreur === "pas_le_droit") paroles._refuse = true; paroles._securite = null; }
            else paroles._securite = o.fraiche === true && o.vue && typeof o.vue.securite === "object" ? o.vue.securite : null;
            paroles.regarderDanger();
        }, 25000)
    }
    function regarderDanger() { if (danger || (_securite && Regles.choses({ securite: _securite }).length > 0)) regarder(); }
    Timer { id: ronde; interval: 20000; repeat: true; onTriggered: paroles.regarder() }

    // Une réponse arrivée pendant que le volet est fermé.
    Connections { target: Fils; function onRepondu() { if (Bureau.panneau !== "volet") { paroles._reponse = Date.now(); paroles.regarder(); } } }
    Connections { target: Bureau; function onPanneauChanged() { if (Bureau.panneau === "volet") paroles._reponse = 0; } }

    // Parti de la maison : il y était (Wi-Fi de la maison), il n'y est plus depuis cinq minutes, et pas sur un câble. Sans ce
    // passage vu de ses yeux, il ne suppose rien.
    property bool _parti: false
    readonly property bool _la: Igor.present && Igor.etat.maison === true
    on_LaChanged: { if (_la) { _parti = false; depart.stop(); } else if (Igor.present) depart.restart(); }
    Timer { id: depart; interval: 300000; onTriggered: paroles._parti = Igor.present && !paroles._la && !Reseau.cable }

    // Les rendez-vous du jour, en lecture, tous les quarts d'heure ; en mémoire seulement, oubliés au verrouillage.
    Timer { interval: 900000; repeat: true; running: ronde.running; onTriggered: paroles.lireAgenda() }
    function lireAgenda() {
        if (Theme.demo || !Igor.relie || Journee.verrouille) return;
        Igor.demande({ commande: "heure", quoi: "agenda", de: Journee.aujourdhui, a: Journee.demain }, null,
                     o => { if (o.ok && !Journee.verrouille) paroles._occurrences = Array.isArray(o.occurrences) ? o.occurrences : []; }, 30000);
    }
    Connections { target: Journee; function onVerrouilleChanged() { if (Journee.verrouille) { paroles._occurrences = []; if (paroles.dite && !Theme.demo) { if (paroles.danger) paroles.rentrer(); paroles.dehors = false; paroles.dite = null; } } else if (ronde.running) paroles.lireAgenda(); } }

    // ----- démonstration : IGOR_DEMO_PAROLE = info, ambre, rouge ou vert -----
    Component.onCompleted: {
        var quoi = Theme.demo ? Quickshell.env("IGOR_DEMO_PAROLE") || "" : "", n = Horloge.date.getTime();
        var c = Regles.choses(quoi === "rouge" ? { securite: { alarme: { etat: "declenchee" } } } : quoi === "ambre" ? { telephone: { batterie: 12, enCharge: false } } : quoi === "vert" ? { reponse: 1 } : quoi === "info" ? { maintenant: n, occurrences: [{ debut: n + 1200000 }] } : {});
        if (c.length > 0) dire(c[0]);
    }
}
