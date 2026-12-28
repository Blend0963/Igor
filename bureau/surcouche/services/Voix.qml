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

    function dire(texte) { avis = texte; oubli.restart(); }
    Timer { id: oubli; interval: 4000; onTriggered: voix.avis = "" }

    // Le geste local « touche enfoncée ». Sans la voix (Igor absent, hors ligne) : le volet s'ouvre, pour écrire.
    function debut() {
        if (etat !== "") return;
        if (!possible) { Bureau.ouvrir("volet"); return; }
        avis = ""; libre = false;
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
    // Le micro s'ouvre : la touche est toujours tenue, et le service vient de dire la session ouverte.
    function ouvrir() {
        if (etat !== "attente" || _session === "") return;
        if (_session !== "actif" || !possible) { etat = ""; if (_session !== "actif") dire("Écran verrouillé : le micro reste fermé."); return; }
        etat = "ecoute";
        duree.restart();
        enregistreur.running = true;
    }
    // Le bouton micro du volet. Un clic : il écoute ; un second clic : il envoie. Tenu : il envoie au relâchement.
    // Le volet refermé pendant l'écoute libre, elle est abandonnée : jamais un micro ouvert sans rien pour l'arrêter.
    function appui() { if (etat === "ecoute") { libre = false; fin(); } else debut(); }
    function relache() { if (etat === "attente") libre = true; else if (etat === "ecoute" && !libre) fin(); }
    readonly property string panneau: Bureau.panneau
    onPanneauChanged: if (libre && panneau !== "volet" && !Theme.demo) couper("")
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
    readonly property string verrouille: "Écran verrouillé : l'écoute est arrêtée, rien n'est envoyé."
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
    function tropLong() { if (libre) couper("Écoute arrêtée au bout de 30 secondes. Rien n'est envoyé."); else fin(); }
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
            else if (voix.etat === "coupe") Igor.demande({ commande: "voix", annuler: true }, null, function (o) { voix.etat = ""; });
        }
    }
    function envoyer() {
        Igor.demande({ commande: "voix" }, null, function (o) {
            etat = "";
            if (!o.ok) {
                // 403 : le rôle de ce PC n'a pas le droit « parler », ou le PC n'a pas de propriétaire sur le site.
                dire(o.erreur === "pas_le_droit" ? "Ce PC n'a pas le droit de parler à Igor" : o.erreur === "requete_invalide" ? "Enregistrement refusé" : o.erreur === "aucun_enregistrement" && Audio.entrees.length === 0 ? "Aucun micro détecté" : Igor.phrase(o.erreur));
                return;
            }
            var texte = typeof o.texte === "string" ? o.texte.trim().slice(0, 500) : "";
            if (texte === "") { dire("Je n'ai rien entendu."); return; }
            Bureau.ouvrir("volet");
            Fils.demander(texte);          // une question ordinaire : affichée, puis la réponse d'Igor
        });
    }
}
