pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs

// La voix : touche tenue, Igor écoute ; relâchée, l'enregistrement part au service, qui le fait transcrire, et le
// texte reconnu est posé comme une question ordinaire dans le volet (on voit ce qui a été compris).
//
// Le micro n'est ouvert QUE d'ici, par `debut()`, que seuls appellent un geste local (`voixDebut`, lié à une touche
// tenue) et le bouton micro du volet. Rien de ce qui vient du site, d'Igor ou d'une notification n'y mène. Il ne
// s'ouvre pas si l'écran est verrouillé (et Hyprland ne passe pas ces touches écran verrouillé), ni sans Igor :
// à chaque geste, l'état de la session est redemandé au service À L'INSTANT (commande `session` de la prise), et
// le micro ne s'ouvre que s'il répond « actif ». Le fichier d'état, vieux de quelques secondes, ne suffit pas.
// `pw-record` est lancé par des arguments fixes : mono, 16 kHz, 16 bits, 30 s au plus (il s'arrête seul à
// 480 000 échantillons, et une minuterie le coupe aussi), vers le seul fichier `voix.wav` du dossier d'Igor, créé
// en 600 (« umask 177 », texte constant : aucun texte venu d'ailleurs n'entre dans cette commande).
// Tant qu'il écoute, la barre le montre (témoin de micro) et l'œil le dit.
Singleton {
    id: voix

    property string etat: Theme.demo && Bureau.demande === "voix" ? "ecoute" : ""      // "", "attente", "ecoute", "envoi"
    property string avis: ""
    readonly property bool ecoute: etat === "ecoute"
    property bool libre: false                 // ouvert d'un simple clic : il écoute sans qu'on tienne rien
    readonly property bool visible_: etat === "ecoute" || etat === "envoi" || avis !== ""
    // Possible : Igor est relié, la session est ouverte (pas verrouillée, pas en veille), aucune question en cours.
    readonly property bool possible: Theme.demo || (Igor.relie && Igor.etat.presence === "actif" && !Fils.occupe && !Fils.charge && Igor.dossier !== "/igor")
    readonly property string fichier: Igor.dossier + "/voix.wav"
    readonly property int dureeMax: 30000
    readonly property int appuiCourt: 300      // en dessous : un simple appui, le micro ne s'ouvre pas

    // ----- la réponse, à voix haute -----
    // Seulement après une question dite au micro ; une question tapée reste muette. Le service la dit (parole.py). Elle
    // se tait dès que l'on reparle, que l'on écrit autre chose, que l'on ferme le volet ou que l'écran se verrouille.
    property bool parle: Theme.demo && Bureau.demande === "volet-parle"
    property bool sonne: parle && Theme.demo   // le son est parti : l'œil et l'onde s'animent avec lui
    property int _lecture: 0
    function lire(texte) {
        texte = String(texte).trim().slice(0, 4000);
        if (Theme.demo || texte === "" || Bureau.panneau !== "volet" || etat !== "") return;
        var tour = ++_lecture;
        parle = true; sonne = false;
        Igor.demande({ commande: "dire", texte: texte }, function (o) { if (tour === voix._lecture && o.debut === true) voix.sonne = true; }, function (o) {
            if (tour !== voix._lecture) return;
            parle = false; sonne = false;
            if (!o.ok) Fils.dire(o.erreur === "aucune_sortie_son" ? Igor.phrase(o.erreur) : "Voix indisponible");
        }, 600000);
    }
    // `sur` : même si rien ne semble parler (une réponse partie juste avant, une surcouche redémarrée pendant la lecture).
    function taire(sur) {
        if (!parle && !(sur === true && Igor.relie)) return;
        parle = false; sonne = false; _lecture++;
        if (!Theme.demo) Igor.demande({ commande: "taire" }, null, null);
    }
    Connections {
        target: Fils
        function onADire(texte) { voix.lire(texte); }
        function onADemande() { voix.taire(); }
    }

    function dire(texte) { avis = texte; oubli.restart(); }
    Timer { id: oubli; interval: 4000; onTriggered: voix.avis = "" }

    // Le geste local « touche enfoncée ». Sans la voix (Igor absent, hors ligne) : le volet s'ouvre, pour écrire.
    property string _vers: ""              // l'endroit où ira la question, choisi quand on commence à parler
    function debut() {
        taire(true);
        if (etat !== "") return;
        if (!possible) { Bureau.ouvrir("volet"); return; }
        avis = ""; libre = false; _vers = Fils.endroit();
        if (Theme.demo) { etat = "ecoute"; return; }
        etat = "attente";
        _session = ""; _echu = false;
        var tour = ++_tour;
        Igor.demande({ commande: "session" }, null, function (o) {
            if (tour !== voix._tour) return;
            voix._session = o.ok && o.presence === "actif" ? "actif" : "non";
            if (voix._echu) voix.ouvrir();
        }, 3000);
        avant.restart();
    }
    property string _session: ""           // "" : pas encore de réponse ; "actif" ; "non" (verrouillé, en veille, inconnu)
    property bool _echu: false             // les 0,3 seconde sont passées
    property int _tour: 0
    // ----- dicter pour une fenêtre d'Igor (« Conversations »), qui n'a pas de micro -----
    // Le service pose un geste dans le fichier d'état (gestes.py) ; ici, on l'ouvre comme d'un clic : session relue, témoin
    // dans la barre, trente secondes au plus. Le texte retourne à la fenêtre, jamais dans le volet.
    property string _pour: ""
    readonly property bool _permis: possible || (_pour !== "" && Igor.relie && Igor.etat.presence === "actif" && Igor.dossier !== "/igor")
    function dicter(jeton) {
        if (Theme.demo) return;
        if (etat !== "" || !Igor.relie) { rendre(jeton); return; }
        taire(true);
        avis = ""; libre = true; _pour = jeton; etat = "attente"; _session = ""; _echu = true;
        var tour = ++_tour;
        Igor.demande({ commande: "session" }, null, function (o) {
            if (tour !== voix._tour) return;
            voix._session = o.ok && o.presence === "actif" ? "actif" : "non";
            voix.ouvrir();
        }, 3000);
    }
    function dicterFin(jeton) { if (jeton === _pour && jeton !== "") { if (etat === "ecoute") fin(); else if (etat === "attente") { _tour++; etat = ""; } } }
    function rendre(jeton) { Igor.demande({ commande: "geste_rendu", genre: "dicter", jeton: jeton, erreur: "annule" }, null, null); }
    // Revenue au repos sans avoir rien envoyé : la fenêtre ne reste pas à attendre.
    onEtatChanged: if (etat === "" && _pour !== "") { var j = _pour; _pour = ""; libre = false; rendre(j); }
    // Le micro s'ouvre : la touche est toujours tenue, et le service vient de dire la session ouverte.
    function ouvrir() {
        if (etat !== "attente" || _session === "") return;
        if (_session !== "actif" || !_permis) { etat = ""; if (_session !== "actif") dire("Écran verrouillé, micro désactivé"); return; }
        etat = "ecoute";
        duree.restart();
        enregistreur.running = true;
    }
    // Le bouton micro du volet. Un clic : il écoute ; un second clic : il envoie. Tenu : il envoie au relâchement.
    // Le volet refermé pendant l'écoute libre, elle est abandonnée : jamais un micro ouvert sans rien pour l'arrêter.
    function appui() { if (etat === "ecoute") { libre = false; fin(); } else debut(); }
    // La touche d'Igor (F12). Un appui : il écoute, volet ouvert ; un second : il envoie. Tenue : il envoie au relâchement.
    // Les deux gestes arrivent par deux programmes : si le relâchement passe devant, il compte pour l'appui qui le suit.
    property double _relachee: 0
    function touche() { appui(); if (etat === "attente" && Date.now() - _relachee < 150) toucheRelachee(); }
    function toucheRelachee() { _relachee = Date.now(); if (etat !== "attente") { relache(); return; } libre = true; Bureau.ouvrir("volet"); }
    function relache() { if (etat === "attente") libre = true; else if (etat === "ecoute" && !libre) fin(); }
    readonly property string panneau: Bureau.panneau
    property bool _voletOuvert: false
    onPanneauChanged: {
        if (libre && _pour === "" && panneau !== "volet" && !Theme.demo) couper("");
        if (panneau !== "volet") taire(_voletOuvert);
        _voletOuvert = panneau === "volet";
    }
    // L'écran se verrouille (ou la session s'endort) PENDANT l'écoute : le micro s'arrête aussitôt, l'enregistrement
    // est supprimé, rien ne part. Deux guets : le fichier d'état (quand le service l'écrit), et la session
    // redemandée au service chaque seconde tant que le micro est ouvert (elle est relue à l'instant).
    function couper(mot) {
        if (Theme.demo || (etat !== "ecoute" && etat !== "attente")) return;
        var ouvert = etat === "ecoute";
        avant.stop(); duree.stop(); _tour++;
        if (!ouvert) { etat = ""; return; }
        etat = "coupe";
        enregistreur.signal(2);
        dernier.restart();
        if (mot !== "") dire(mot);
    }
    readonly property string verrouille: "Écran verrouillé. Écoute arrêtée, rien n'est envoyé."
    readonly property string presence: Igor.present && typeof Igor.etat.presence === "string" ? Igor.etat.presence : ""
    onPresenceChanged: if (presence !== "actif") couper(verrouille)
    Timer {
        interval: 1000; repeat: true
        running: voix.etat === "ecoute" && !Theme.demo
        onTriggered: {
            var tour = voix._tour;
            Igor.demande({ commande: "session" }, null, function (o) {
                if (tour === voix._tour && voix.etat === "ecoute" && !(o.ok && o.presence === "actif")) voix.couper(voix.verrouille);
            }, 3000);
        }
    }
    // Au bout de la durée : tenu, ce qui est dit part ; ouvert d'un clic (peut-être par erreur), rien ne part tout seul.
    function tropLong() { if (libre && _pour === "") couper("Écoute arrêtée après 30 secondes. Rien n'est envoyé."); else fin(); }
    // Le geste local « touche relâchée ».
    function fin() {
        if (etat === "attente") { avant.stop(); _tour++; etat = ""; if (!_echu) Bureau.ouvrir("volet"); return; }      // un simple appui : écrire
        if (etat !== "ecoute") return;
        if (Theme.demo) { etat = ""; return; }
        etat = "envoi";
        duree.stop();
        // SIGINT : pw-record finit d'écrire son fichier (les tailles de l'en-tête) puis s'arrête. On attend sa fin
        // avant d'envoyer quoi que ce soit ; s'il traîne plus de 2 secondes, il est arrêté d'autorité.
        enregistreur.signal(2);
        dernier.restart();
    }
    Timer {
        id: avant
        interval: voix.appuiCourt
        onTriggered: {
            if (voix.etat !== "attente" || !voix.possible) { voix.etat = ""; return; }
            voix._echu = true;
            voix.ouvrir();          // si le service n'a pas encore répondu, c'est sa réponse qui ouvrira (ou non)
        }
    }
    Timer { id: duree; interval: voix.dureeMax; onTriggered: voix.tropLong() }
    Timer { id: dernier; interval: 2000; onTriggered: enregistreur.running = false }

    Process {
        id: enregistreur
        command: ["sh", "-c", "umask 177 && exec pw-record --rate 16000 --channels 1 --format s16 --sample-count 480000 -- \"$1\"",
                  "igor-ecoute", voix.fichier]
        onRunningChanged: {
            if (running) return;
            dernier.stop();
            // Arrêté par `fin()`, par sa propre limite, ou faute de micro : dans tous les cas, on envoie ce qu'il y a.
            if (voix.etat === "ecoute") { duree.stop(); voix.etat = "envoi"; }
            if (voix.etat === "envoi") voix.envoyer();
            // Coupé par le verrouillage : le service supprime le fichier sans rien envoyer.
            else if (voix.etat === "coupe") Igor.demande(voix._pour === "" ? { commande: "voix", annuler: true } : { commande: "voix", annuler: true, pour: voix._pour }, null, function (o) { voix.etat = ""; });
        }
    }
    function envoyer() {
        var pour = _pour;
        Igor.demande(pour === "" ? { commande: "voix" } : { commande: "voix", pour: pour }, null, function (o) {
            _pour = ""; if (pour !== "") libre = false;
            etat = "";
            if (!o.ok) {
                // 403 : le rôle de ce PC n'a pas le droit « parler », ou le PC n'a pas de propriétaire sur le site.
                dire(o.erreur === "pas_le_droit" ? "Accès à Igor non autorisé" : o.erreur === "aucun_enregistrement" && Audio.entrees.length === 0 ? "Aucun micro détecté" : Igor.phrase(o.erreur));
                return;
            }
            if (pour !== "") return;                  // le texte est déjà parti à la fenêtre
            var texte = typeof o.texte === "string" ? o.texte.trim().slice(0, 500) : "";
            if (texte === "") { dire("Aucune parole détectée"); return; }
            Bureau.ouvrir("volet");
            Fils.demander(texte, true, _vers);    // une question ordinaire : affichée, puis la réponse d'Igor
        });
    }
}
