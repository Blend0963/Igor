pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs

// Le lien avec le service d'Igor (igor-bureau) : la lecture de son fichier d'état et les requêtes à sa prise locale.
// Si le service est absent (pas de fichier, pas de prise), `present` est faux et tout ce qui dépend d'Igor s'efface.
// Rien de ce qui vient d'ici n'est jamais exécuté : ce sont des textes et des nombres à afficher.
Singleton {
    id: igor

    readonly property string dossier: (Quickshell.env("XDG_RUNTIME_DIR") || "") + "/igor"
    property var etat: Theme.demo ? Demo.etat : null
    readonly property bool present: etat !== null
    readonly property bool relie: present && etat.site === "relie"
    readonly property var telephone: present && etat.telephone ? etat.telephone : null
    readonly property var machine: present && etat.machine ? etat.machine : null
    readonly property bool concentration: present && etat.concentration && etat.concentration.active === true
    // La pause du coupe-circuit (« igor-tunnel pause ») : lue dans l'état du service, et dans le fichier du système
    // lui-même (la pastille doit se voir même si le service d'Igor est arrêté). La surcouche n'y touche pas elle-même ;
    // elle peut seulement demander la pause (réglages rapides, après confirmation) et la reprise, par la même commande que
    // vous : c'est le système qui demande le mot de passe ou le doigt, et rien ne change sans lui.
    property bool _pauseLue: false
    readonly property bool horsTunnel: Theme.demo ? ["hors-tunnel", "volet-maj-pause", "rapide-hors-tunnel"].indexOf(Quickshell.env("IGOR_OUVRIR")) >= 0 : (_pauseLue || (present && etat.horsTunnel === true))
    // Sans coupe-circuit (le lanceur de la surcouche ne pose pas IGOR_TUNNEL), ces commandes n'existent pas.
    readonly property bool tunnelReglable: Theme.demo || Quickshell.env("IGOR_TUNNEL") === "1"
    readonly property bool tunnelEnCours: suspension.running || reprise.running
    function reprendreTunnel() { if (!Theme.demo && tunnelReglable && !tunnelEnCours) reprise.running = true; }
    function suspendreTunnel() { if (!Theme.demo && tunnelReglable && !tunnelEnCours) suspension.running = true; }
    Process { id: reprise; command: ["igor-tunnel", "reprise"] }
    Process { id: suspension; command: ["igor-tunnel", "pause"] }
    Loader {
        active: !Theme.demo
        sourceComponent: Component {
            Item {
                FileView {
                    id: pause
                    path: "/run/igor-tunnel/pause"
                    watchChanges: true
                    printErrors: false
                    onFileChanged: reload()
                    onLoaded: igor._pauseLue = true
                    onLoadFailed: igor._pauseLue = false
                }
                Timer { interval: 5000; running: true; repeat: true; onTriggered: pause.reload() }
            }
        }
    }
    // La pièce (lampe, son, volet, température) n'est pas dans le fichier d'état : elle se demande à la prise
    // (voir Maison.qml).
    readonly property double maintenant: Theme.demo ? 0 : _horloge

    property double _horloge: Date.now()
    property bool sonnerieEnCours: false
    property string avis: ""               // la dernière erreur à dire, en clair
    // La conversation (les fils de discussion) est dans Fils.qml.

    readonly property var phrases: ({
        hors_ligne: "Igor est hors ligne.",
        refuse: "Igor ne reconnaît pas cette machine.",
        pas_le_droit: "Cette machine n'a pas le droit de faire cela.",
        trop_de_demandes: "Trop de demandes à la fois : réessayez dans un instant.",
        igor_indisponible: "Le service d'Igor ne répond pas.",
        occupe: "Igor est occupé : réessayez dans un instant.",
        aucun_telephone: "Aucun téléphone n'est relié à Igor.",
        aucun_enregistrement: "Le micro n'a rien enregistré.",
        injoignable: "Le téléphone est injoignable.",
        requete_invalide: "Igor n'a pas compris la demande.",
        introuvable: "Ce fil n'existe plus.",
        igor_a_refuse: "Igor n'a pas pu répondre.",
        commande_inconnue: "Igor ne connaît pas cette commande.",
        // Une action lourde (portail, garage…) : le volet et le lanceur ne posent pas la question, ils le disent.
        a_confirmer: "Cette action demande une confirmation : faites-la dans la fenêtre Maison ou au téléphone.",
        verrouille: "L'écran est verrouillé, ou la session n'a pas pu être lue.",
        erreur: "Quelque chose n'a pas marché."
    })
    function phrase(code) { return phrases[code] || phrases.erreur; }

    // ----- le fichier d'état -----
    function lire(texte) {
        var e = null;
        try { e = JSON.parse(texte); } catch (x) { e = null; }
        if (!e || typeof e !== "object" || e.version !== 1 || typeof e.maj !== "number") { etat = null; return; }
        // Un `maj` vieux de plus de deux minutes : le service ne tourne plus.
        if (Math.abs(Date.now() - e.maj) > 150000) { etat = null; return; }
        etat = e;
    }
    Loader {
        active: !Theme.demo && igor.dossier !== "/igor"
        sourceComponent: Component {
            Item {
                FileView {
                    id: fichier
                    path: igor.dossier + "/etat.json"
                    watchChanges: true
                    printErrors: false
                    onFileChanged: reload()
                    onLoaded: igor.lire(text())
                    onLoadFailed: igor.etat = null
                }
                // Le fichier est remplacé par renommage : on le relit aussi à intervalle, par sûreté.
                Timer { interval: 10000; running: true; repeat: true; onTriggered: { igor._horloge = Date.now(); fichier.reload(); } }
            }
        }
    }

    // ----- la prise -----
    // Une requête = une connexion : une ligne JSON envoyée, des lignes JSON reçues, la dernière porte `ok`.
    Component {
        id: fabrique
        Socket {
            id: prise
            property var requete
            property var surLigne
            property var surFin
            property bool fini: false
            property int delai: 150000
            path: igor.dossier + "/prise"
            parser: SplitParser { onRead: ligne => prise.recu(ligne) }
            onConnectedChanged: {
                if (connected) { write(JSON.stringify(requete) + "\n"); flush(); }
                else finir({ ok: false, erreur: "igor_indisponible" });
            }
            onError: finir({ ok: false, erreur: "igor_indisponible" })
            function recu(ligne) {
                var o = null;
                try { o = JSON.parse(ligne); } catch (x) { o = null; }
                if (!o || typeof o !== "object") return;
                if (typeof o.ok === "boolean") finir(o);
                else if (surLigne) surLigne(o);
            }
            function finir(o) {
                if (fini) return;
                fini = true;
                if (surFin) surFin(o);
                connected = false;
                destroy();
            }
            // Abandonner : plus aucune réponse n'est rendue à celui qui a demandé (une recherche remplacée par une autre).
            function abandonner() {
                if (fini) return;
                fini = true;
                connected = false;
                destroy();
            }
            property Timer garde: Timer { interval: prise.delai; running: true; onTriggered: prise.finir({ ok: false, erreur: "igor_indisponible" }) }
            Component.onCompleted: connected = true
        }
    }
    // Rend la demande en cours (ou null) : `abandonner()` dessus la fait taire. `delai` : au bout de combien de
    // millisecondes on cesse d'attendre (150 s ; plus long pour la réponse d'un fil).
    function demande(requete, surLigne, surFin, delai) {
        if (Theme.demo) { if (surFin) surFin({ ok: true }); return null; }
        return fabrique.createObject(igor, { requete: requete, surLigne: surLigne, surFin: surFin, delai: delai > 0 ? delai : 150000 });
    }

    // ----- le téléphone, la concentration -----
    function _retouche(cle, valeur) { var e = JSON.parse(JSON.stringify(etat)); e[cle] = valeur; etat = e; }
    function sonner() {
        avis = "";
        if (Theme.demo) { var t = JSON.parse(JSON.stringify(etat.telephone)); t.sonne = true; _retouche("telephone", t); return; }
        sonnerieEnCours = true;
        demande({ commande: "sonner" }, null, function (o) {
            sonnerieEnCours = false;
            if (!o.ok) avis = phrase(o.erreur);
            else if (o.etat === "injoignable") avis = phrase("injoignable");
            else if (etat && etat.telephone) { var t = JSON.parse(JSON.stringify(etat.telephone)); t.sonne = true; _retouche("telephone", t); }
        });
    }
    function silence() {
        avis = "";
        if (Theme.demo) { var t = JSON.parse(JSON.stringify(etat.telephone)); t.sonne = false; _retouche("telephone", t); return; }
        demande({ commande: "silence" }, null, function (o) {
            if (!o.ok) avis = phrase(o.erreur);
            else if (etat && etat.telephone) { var t = JSON.parse(JSON.stringify(etat.telephone)); t.sonne = false; _retouche("telephone", t); }
        });
    }
    function concentrer(active) {
        avis = "";
        if (Theme.demo) { _retouche("concentration", { active: active, jusqua: null }); return; }
        demande({ commande: "concentration", active: active === true }, null, function (o) {
            if (!o.ok) avis = phrase(o.erreur);
            else if (etat && o.concentration && typeof o.concentration === "object")
                _retouche("concentration", { active: o.concentration.active === true, jusqua: typeof o.concentration.jusqua === "number" ? o.concentration.jusqua : null });
        });
    }
}
