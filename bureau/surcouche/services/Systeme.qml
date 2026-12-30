pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "systeme.js" as Regles

// Ce que le système dit de lui-même, en lecture seule : la version du système en service (une « génération » de
// NixOS), le nombre de versions gardées, et la limite de charge de la batterie.
// La version vient du fichier d'état du service d'Igor (champs machine.generation et machine.generations) : c'est
// lui, et lui seul, qui lit /nix/var/nix/profiles. Sans le service, ou ailleurs que sous NixOS, la ligne s'efface.
Singleton {
    id: systeme
    readonly property var generation: Igor.machine && Igor.machine.generation && typeof Igor.machine.generation === "object" ? Igor.machine.generation : null
    // -1 : inconnue
    readonly property int courante: generation !== null && typeof generation.numero === "number" && generation.numero >= 0 ? Math.round(generation.numero) : -1
    // quand elle a été mise en place, en clair ("" : inconnu)
    readonly property string quand: courante < 0 ? "" : Theme.demo ? Demo.versionQuand : typeof generation.date === "number" && generation.date > 0 ? dire(generation.date) : ""
    // 0 : inconnu
    readonly property int gardees: Igor.machine && typeof Igor.machine.generations === "number" && Igor.machine.generations > 0 ? Math.round(Igor.machine.generations) : 0
    // 0 : inconnue ou sans limite
    readonly property int limiteCharge: Theme.demo ? 80 : (reel.item ? reel.item.limiteCharge : 0)
    // La version de NixOS et du noyau en marche ("" : inconnue, la ligne s'efface)
    readonly property string nixos: Theme.demo ? Demo.nixos : reel.item ? reel.item.nixos : ""
    readonly property string noyau: Theme.demo ? Demo.noyau : reel.item ? reel.item.noyau : ""
    function rafraichir() { if (reel.item) reel.item.relire(); }
    readonly property var fr: Qt.locale("fr_FR")

    function dire(ms) {
        var d = new Date(ms), a = new Date();
        var jour = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
        var ecart = Math.round((jour(a) - jour(d)) / 86400000);
        if (ecart === 0) return "aujourd'hui " + Qt.formatTime(d, "HH:mm");
        if (ecart === 1) return "hier " + Qt.formatTime(d, "HH:mm");
        return d.toLocaleDateString(fr, a.getFullYear() === d.getFullYear() ? "d MMMM" : "d MMMM yyyy");
    }
    // ----- les mises à jour (« igor-maj ») -----
    // Le relevé vient du fichier d'état du service d'Igor (champ miseAJour), qui le lit lui-même dans un fichier du
    // système. La surcouche ne vérifie rien elle-même : « Vérifier » demande au système de refaire ce relevé (« igor-maj-verifier »).
    // Elle ne met rien à jour non plus : « Installer » ouvre un terminal sur la commande « igor-maj », qui montre ce qui
    // change, demande confirmation, puis laisse le système demander le mot de passe. Ces deux commandes sont fixes, sans argument.
    readonly property bool majActive: Theme.demo || Quickshell.env("IGOR_MAJ") === "1"
    readonly property var maj: Theme.demo ? (Quickshell.env("IGOR_OUVRIR") === "volet-maj" ? Demo.miseAJourDisponible : Demo.miseAJour)   // (« volet-maj-pause » : le relevé « à jour », pendant la pause)
        : Igor.present && Igor.etat.miseAJour && typeof Igor.etat.miseAJour === "object" ? Igor.etat.miseAJour : null
    readonly property bool majVerifiee: maj !== null && typeof maj.verifie === "number"
    readonly property bool majDisponibles: maj !== null && typeof maj.depuis === "number"
    // Des entrées du verrou que le relevé n'a pas su vérifier : on ne dit alors jamais « À jour ».
    readonly property int majNonSuivies: maj !== null && typeof maj.nonSuivies === "number" && maj.nonSuivies > 0 ? Math.round(maj.nonSuivies) : 0
    // Pendant la pause du coupe-circuit, le relevé ne se fait pas (il sortirait hors tunnel).
    readonly property bool majEnPause: Theme.demo ? Quickshell.env("IGOR_OUVRIR") === "volet-maj-pause" : Igor.horsTunnel
    readonly property int majJours: majDisponibles ? Math.max(0, Math.floor((Igor.maintenant - maj.depuis) / 86400000)) : 0
    readonly property string majTitre: majDisponibles ? "Mises à jour disponibles" : majVerifiee && majNonSuivies === 0 && !majEnPause ? "À jour" : "Mises à jour"
    readonly property string majDetail: {
        if (majVerifie) return "Vérification…";
        if (majEchec) return "Vérification impossible";
        var verifie = majVerifiee ? "Vérifié " + ilYA(maj.verifie) : "Jamais vérifié";
        if (majEnPause) verifie = "Vérification suspendue";
        if (!majDisponibles && majNonSuivies > 0) return (majNonSuivies === 1 ? "1 source non vérifiée" : majNonSuivies + " sources non vérifiées") + " · " + verifie;
        if (!majDisponibles) return verifie;
        var quoi = Regles.entrees(maj.entrees);
        return (quoi === "" ? "" : quoi + " · ") + (majJours === 0 ? "Aujourd'hui" : majJours + " j");
    }
    // Court, pour une ligne : « 5 min », « 3 h », « 2 j » ("" : inconnu).
    function ilYACourt(ms) {
        if (typeof ms !== "number") return "";
        var mn = Math.max(0, Math.round(((ms < 0 ? 0 : Igor.maintenant) - ms) / 60000));
        return mn < 1 ? "Maintenant" : mn < 60 ? mn + " min" : mn < 1440 ? Math.round(mn / 60) + " h" : Math.round(mn / 1440) + " j";
    }
    function ilYA(ms) {
        var s = Math.max(0, Math.round((Igor.maintenant - ms) / 1000));
        if (s < 90) return "à l'instant";
        if (s < 3600) return "il y a " + Math.round(s / 60) + " min";
        if (s < 172800) return "il y a " + Math.round(s / 3600) + " h";
        return "il y a " + Math.round(s / 86400) + " jours";
    }
    // Le relevé refait à la demande. Une fois fini, le service d'Igor le relit en quelques secondes : on l'attend.
    // Avec une source que le relevé ne sait pas suivre, il ne dira jamais « À jour » : une fois refait, le bouton propose
    // « Mettre à jour » pendant dix minutes, puis « Vérifier » de nouveau.
    readonly property bool majVerifiable: majActive && Igor.present && !majEnPause && !(majNonSuivies > 0 && majVerifiee && Igor.maintenant - maj.verifie < 600000)
    readonly property bool majVerifie: verification.running || relecture.running
    property bool majEchec: false
    function verifier() { if (Theme.demo || !majVerifiable || majVerifie) return; majEchec = false; verification.running = true; }
    readonly property double majHeure: majVerifiee ? maj.verifie : 0      // l'état est relu sans cesse : seul un relevé neuf compte
    onMajHeureChanged: relecture.stop()
    Process {
        id: verification
        command: ["igor-maj-verifier"]
        onExited: code => { if (code === 0) relecture.restart(); else { systeme.majEchec = true; oubli.restart(); } }
    }
    Timer { id: relecture; interval: 12000 }
    Timer { id: oubli; interval: 10000; onTriggered: systeme.majEchec = false }
    function mettreAJour() { if (!Theme.demo && majActive) Quickshell.execDetached(["igor-maj-terminal"]); }

    // ----- le serveur d'Igor (igor_bureau/coeur_maj.py) -----
    // Lu à l'ouverture du volet, puis toutes les 5 secondes pendant une mise à jour (180 lectures au plus, 15 minutes). « Installer » demande au
    // service : c'est lui qui pose la question, dans sa fenêtre, et qui parle au site. Le serveur redémarre en route : un
    // silence n'efface pas la ligne. Un PC borné, un écran verrouillé ou un Igor plus ancien : pas de ligne.
    property var _serveur: Theme.demo ? Demo.serveurIgor : null
    property var _suivi: null                    // { id, vers, lectures } : la mise à jour demandée d'ici
    property var _lecture: null
    property bool serveurDemande: false          // la question est ouverte, ou la demande part
    property string _serveurErreur: ""
    property bool _serveurMuet: false            // hors mise à jour : la dernière lecture n'a pas abouti, ce qu'on sait est peut-être périmé
    readonly property var _ligneServeur: Regles.serveurIgor(_serveur, _suivi)
    readonly property bool serveurMontre: _ligneServeur !== null
    readonly property string serveurNom: serveurMontre ? _ligneServeur.nom : ""
    readonly property string serveurDetail: !serveurMontre ? "" : _serveurErreur !== "" ? _serveurErreur : _serveurMuet ? Igor.phrase("hors_ligne") : _ligneServeur.detail
    readonly property bool serveurBouton: serveurMontre && _ligneServeur.bouton && !_serveurMuet
    readonly property bool _voletOuvert: Bureau.panneau === "volet"
    on_VoletOuvertChanged: if (_voletOuvert && !serveurDemande) { _serveurErreur = ""; lireServeur(); }
    function lireServeur() {
        if (Theme.demo || !Igor.present || _lecture) return;
        _lecture = Igor.demande({ commande: "igor_maj", quoi: "etat" }, null, o => {
            systeme._lecture = null;
            systeme._serveurMuet = !o.ok && !systeme._suivi && !(systeme._serveur && systeme._serveur.enCours);
            // Le compte des lectures, pas l'heure : une veille ou un écran verrouillé ne font pas conclure trop tôt.
            if (systeme._suivi && o.erreur !== "verrouille") systeme._suivi.lectures++;
            if (o.ok) systeme._serveur = o;
            else if (["pas_le_droit", "refuse", "introuvable"].indexOf(o.erreur) >= 0) systeme._serveur = null;
            var l = systeme._ligneServeur;
            if (systeme._suivi && l && l.fini !== "") systeme.serveurFini(l.fini === "ok", l);
        }, 30000);
    }
    function installerServeur() {
        if (Theme.demo || !serveurBouton || serveurDemande) return;
        serveurDemande = true; _serveurErreur = "";
        Igor.demande({ commande: "igor_maj", quoi: "installer" }, null, o => {
            systeme.serveurDemande = false;
            if (o.ok && typeof o.id === "string") { systeme._suivi = { id: o.id, vers: o.vers, lectures: 0 }; systeme.lireServeur(); return; }
            if (!o.ok && o.erreur === "annule") return;
            systeme._serveurErreur = Igor.phrase(o.erreur);
            systeme.direServeur(o.erreur === "maj_incertaine" ? "Mise à jour d'Igor non confirmée" : "Mise à jour d'Igor non lancée", systeme._serveurErreur);
            systeme.lireServeur();
        });
    }
    function serveurFini(bien, l) {
        _suivi = null;
        direServeur(bien ? "Igor mis à jour" : "Mise à jour d'Igor en échec", bien ? "Version " + _serveur.installee + " en service" : l.detail);
    }
    function direServeur(resume, corps) {
        var n = { appName: "Igor", picto: "relancer", summary: resume, body: corps, urgency: 1, expireTimeout: 0, actionOr: false, locale: true, actions: [] };
        n.dismiss = function () {};
        Notifs.surgir(n);
    }
    Timer {
        interval: 5000; repeat: true
        running: !Theme.demo && (systeme._suivi !== null || (systeme._voletOuvert && systeme._serveur !== null && systeme._serveur.enCours === true))
        onTriggered: {
            if (systeme._suivi && systeme._suivi.lectures > 180) { systeme._suivi = null; systeme.direServeur("Mise à jour d'Igor non confirmée", "État à vérifier dans le volet"); return; }
            systeme.lireServeur();
        }
    }

    Loader { id: reel; active: !Theme.demo; source: "reel/SystemeReel.qml" }
}
