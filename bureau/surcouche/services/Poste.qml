pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs
import "poste.js" as Regles

// Le terminal des machines : ce que montre et demande la vue « Terminal » (dossier terminal/).
//
// Deux services, qui ne se connaissent pas : igor-poste (les terminaux, les fichiers ; aucun lien avec le site d'Igor) et
// igor-bureau (Igor ; aucun accès aux machines). Seule cette surcouche parle aux deux. Une sortie du terminal ne passe de
// l'un à l'autre que par un geste : elle est d'abord montrée telle qu'elle partira, secrets masqués.
Singleton {
    id: poste
    readonly property bool la: Theme.demo || Quickshell.env("IGOR_POSTE_LA") === "1"
    property string ecran: Theme.demo ? (vuDemo ? "*" : "") : (Quickshell.env("IGOR_TERMINAL_ECRAN") || "")     // l'écran qui montre l'espace « Terminal » ("*" : le premier)
    readonly property bool vuDemo: (Quickshell.env("IGOR_OUVRIR") || "").indexOf("terminal") === 0
    signal versEspace()          // aller à l'espace « Terminal » (EspacesHyprland.qml)
    signal versTerminal()        // rendre le clavier au vrai terminal
    signal retour()              // revenir à l'espace d'avant

    property var etat: null
    readonly property var machines: etat ? etat.machines : []
    readonly property var onglets: etat ? etat.onglets : []
    readonly property var actif: _onglet(etat ? etat.actif : "")
    readonly property var deux: _onglet(etat && etat.deux ? etat.deux : "")
    readonly property string nom: actif ? actif.nom : ""
    readonly property bool local: nom === "local"
    readonly property bool ouverte: actif !== null && actif.lien === "ouverte"
    readonly property var machine: _machine(nom)
    function _onglet(n) { for (var i = 0; i < onglets.length; i++) if (onglets[i].nom === n) return onglets[i]; return null; }
    function _machine(n) { for (var i = 0; i < machines.length; i++) if (machines[i].nom === n) return machines[i]; return null; }
    function ongletDe(n) { return _onglet(n); }

    property string _precedent: ""
    property string _vu: ""
    // Un autre onglet : rien de ce qui se préparait pour le précédent ne peut tomber sur celui-ci.
    onNomChanged: { if (_vu !== "" && _vu !== nom) _precedent = _vu; _vu = nom; if (["fichier", "confirmer", "retirer"].indexOf(droite) >= 0) droite = "machine"; empreinte = null; sortie = null; aConfirmer = null; fichiers = null; choisi = null; apercu = null; }
    readonly property string cible: Regles.cible(etat)
    onCibleChanged: if (aConfirmer && aConfirmer.cible !== cible) renoncer()

    // Ce que montre la colonne de droite : "machine", "igor", "formulaire", "fichier", "confirmer", "retirer".
    property string droite: "machine"
    property string avis: ""
    property string aCopier: ""          // la commande qui n'a pas pu s'écrire : elle se copie
    function dire(texte, commande) { avis = texte; aCopier = commande || ""; effacement.restart(); }
    Timer { id: effacement; interval: 8000; onTriggered: { poste.avis = ""; poste.aCopier = ""; } }
    function copier() { if (aCopier !== "") Quickshell.clipboardText = aCopier; dire("Commande copiée"); }

    // ----- la prise d'igor-poste -----
    readonly property string prise: (Quickshell.env("XDG_RUNTIME_DIR") || "") + "/igor-poste/prise"
    Component {
        id: fabrique
        Socket {
            id: s
            property var requete
            property var surLigne
            property var surFin
            property bool fini: false
            path: poste.prise
            parser: SplitParser { onRead: ligne => s.recu(ligne) }
            onConnectedChanged: if (connected) { write(JSON.stringify(requete) + "\n"); flush(); } else finir({ ok: false, erreur: "poste_absent" })
            onError: finir({ ok: false, erreur: "poste_absent" })
            function recu(ligne) {
                var o = null;
                try { o = JSON.parse(ligne); } catch (x) { o = null; }
                if (!o || typeof o !== "object" || fini) return;
                if (typeof o.ok === "boolean") finir(o); else if (surLigne) surLigne(o);
            }
            function finir(o) { if (fini) return; fini = true; if (surFin) surFin(o); connected = false; destroy(); }
            function abandonner() { if (fini) return; fini = true; connected = false; destroy(); }
            Component.onCompleted: connected = true
        }
    }
    function appel(commande, champs, surFin, surLigne) {
        if (Theme.demo) return null;
        return fabrique.createObject(poste, { requete: Object.assign({ commande: commande }, champs || {}), surFin: surFin || null, surLigne: surLigne || null });
    }
    // Un geste sans réponse à montrer : l'erreur se dit, c'est tout.
    function geste(commande, champs, ensuite) { appel(commande, champs, o => { if (!o.ok) dire(Regles.phrase(o.erreur)); else if (ensuite) ensuite(o); }); }

    // L'état arrive tant que la vue est à l'écran : ailleurs, aucune machine n'est interrogée.
    property var _suivi: null
    readonly property bool vue: la && ecran !== ""
    onVueChanged: suivre()
    function suivre() {
        if (Theme.demo) return;
        if (!vue) { if (_suivi) { _suivi.abandonner(); _suivi = null; } return; }
        if (_suivi) return;
        _suivi = appel("suivre", {}, () => { poste._suivi = null; poste.etat = null; reprise.restart(); }, o => { if (o.etat) poste.etat = o.etat; });
    }
    Timer { id: reprise; interval: 2000; onTriggered: poste.suivre() }

    // ----- aller au terminal -----
    function montrer() {
        if (!la || Theme.demo) return;
        versEspace();
        Quickshell.execDetached(["igor-poste", "terminal"]);      // une seule fenêtre : déjà là, la commande s'arrête d'elle-même
    }
    // Un nom venu d'une page. Inconnu : aucune connexion, le formulaire avec ce nom. L'espace déjà sous les yeux : la page ne
    // change pas d'onglet et ne prend pas le clavier à la place de la personne, elle propose.
    property string proposition: ""
    function demander(n) {
        if (!la || (vue && n === nom)) return;
        if (vue) { proposition = n; oubliProposition.restart(); return; }
        montrer(); ouvrir(n);
    }
    function accepterProposition() { var n = proposition; proposition = ""; if (n !== "") ouvrir(n); }
    Timer { id: oubliProposition; interval: 30000; onTriggered: poste.proposition = "" }
    function ouvrir(n) {
        appel("ouvrir", { nom: n }, o => {
            if (o.ok) { if (droite !== "igor") droite = "machine"; versTerminal(); }
            else if (o.erreur === "machine_inconnue") remplir({ nom: n });
            else dire(Regles.phrase(o.erreur));
        });
    }
    function fermer(n) {
        appel("fermer", { nom: n }, o => { if (!o.ok && o.erreur === "a_confirmer") { aFermer = n; droite = "fermer"; } else if (!o.ok) dire(Regles.phrase(o.erreur)); });
    }
    property string aFermer: ""
    function fermerQuandMeme() { geste("fermer", { nom: aFermer, confirme: true }); droite = "machine"; }
    function reconnecter() { geste("reconnecter", { nom: nom }, versTerminal); }
    function diviser() { geste("diviser", { nom: deux ? null : Regles.acote(onglets, nom, _precedent) }, versTerminal); }
    readonly property bool divisible: deux !== null || onglets.length > 1
    function ensemble() { geste("ensemble", { actif: !(etat && etat.ensemble) }, versTerminal); }

    // ----- la clé de la machine, la clé de l'ordinateur -----
    property var empreinte: null         // {empreinte, genre, nom}
    property bool empreinteAttend: false
    function lireEmpreinte() {
        var n = nom;
        empreinteAttend = true;
        appel("cle", { nom: n }, o => { empreinteAttend = false; if (!o.ok) dire(Regles.phrase(o.erreur)); else if (n === nom) empreinte = { empreinte: o.empreinte, genre: o.genre }; });
    }
    function accepterEmpreinte() { var e = empreinte; empreinte = null; if (e) geste("cle_accepter", { nom: nom, empreinte: e.empreinte }, versTerminal); }
    function installerCle() { geste("cle_installer", { nom: nom }, () => { dire("Commande écrite dans Local"); versTerminal(); }); }

    // ----- ajouter, modifier, retirer une machine : seul ce formulaire écrit la liste -----
    property var formulaire: ({})
    property string ancien: ""
    property string erreurChamp: ""
    property string erreurFormulaire: ""
    signal formulairePret()
    function remplir(f) { ancien = ""; _poser(f); }
    function modifier() { if (!machine || machine.fixe) return; ancien = machine.nom; _poser(machine); }
    function _poser(f) {
        formulaire = { nom: f.nom || "", adresse: f.adresse || "", utilisateur: f.utilisateur || "", port: String(f.port || 22), genre: f.genre || "linux" };
        erreurChamp = ""; erreurFormulaire = ""; droite = "formulaire"; formulairePret();
    }
    function enregistrer(f) {
        var r = Regles.saisie(f);
        if (r.erreur) { erreurChamp = r.champ; erreurFormulaire = r.erreur; return; }
        appel("machine_ecrire", Object.assign({ machine: r.machine }, ancien !== "" ? { ancien: ancien } : {}), o => {
            if (!o.ok) { erreurChamp = o.erreur === "nom_pris" ? "nom" : ""; erreurFormulaire = Regles.phrase(o.erreur); return; }
            droite = "machine";
            ouvrir(o.nom);
        });
    }
    function retirer() { geste("machine_retirer", { nom: nom }); droite = "machine"; }

    // ----- les fichiers, sous le terminal : ils suivent « cd » -----
    property var fichiers: null          // {nom (la machine), chemin, chez, entrees, tronque, gestes}
    property string erreurFichiers: ""
    property string tri: "Nom"
    readonly property var entrees: fichiers ? Regles.trier(fichiers.entrees, tri) : []
    readonly property var gestes: fichiers && fichiers.nom === nom && ouverte ? fichiers.gestes : []
    readonly property string repere: !actif ? "" : [nom, actif.lien, actif.dossier || "", actif.derniere ? actif.derniere.rang : 0].join("\n")
    property string _ici: ""
    property var _lecture: null
    onRepereChanged: {
        if (Theme.demo) return;
        var ici = !actif ? "" : nom + "\n" + (actif.dossier || "");
        var bouge = ici !== _ici;
        _ici = ici;
        lireFichiers(bouge || !fichiers ? "" : fichiers.chemin);
    }
    function lireFichiers(chemin) {
        if (Theme.demo) return;
        if (_lecture) { _lecture.abandonner(); _lecture = null; }
        if (!ouverte) { fichiers = null; erreurFichiers = ""; return; }
        var n = nom;
        _lecture = appel("fichiers", Object.assign({ nom: n }, chemin ? { chemin: chemin } : {}), o => {
            poste._lecture = null;
            if (n !== nom) return;
            erreurFichiers = o.ok ? "" : Regles.phrase(o.erreur);
            if (o.ok) fichiers = Object.assign({}, o, { nom: n }); else if (!chemin) fichiers = null;
        });
    }
    // Un dossier choisi : la liste y va, et « cd » s'écrit à l'invite si elle est libre (à envoyer d'Entrée).
    function aller(chemin) {
        if (!fichiers || fichiers.nom !== nom) return;
        lireFichiers(chemin);
        if (actif && actif.etat === "invite") appel("cd", { nom: nom, chemin: chemin }, o => { if (o.ok) versTerminal(); });
    }
    property var choisi: null            // l'entrée montrée à droite, avec son chemin et sa machine
    property var apercu: null
    function choisir(e) {
        if (!fichiers || fichiers.nom !== nom || !e.utilisable) return;
        var c = Regles.joindre(fichiers.chemin, e.nom);
        if (e.dossier) { aller(c); return; }
        var n = nom;
        choisi = Object.assign({}, e, { chemin: c, machine: n }); apercu = null; droite = "fichier";
        appel("apercu", { nom: n, chemin: c }, o => { if (choisi && choisi.chemin === c && choisi.machine === n) apercu = o.ok ? o : { texte: null, erreur: Regles.phrase(o.erreur) }; });
    }
    readonly property bool choisiIci: choisi !== null && choisi.machine === nom
    function editer() { if (choisiIci) geste("editer", { nom: choisi.machine, chemin: choisi.chemin }, versTerminal); }
    function supprimer() { if (choisiIci) _ecrire({ nom: choisi.machine, texte: "", chemin: choisi.chemin, etape: false }, false); }
    property var transfert: null         // {sens, nom, part}
    property var _transport: null
    function _transferer(commande, n, chemin, titre) {
        if (transfert) return;
        transfert = { sens: commande, nom: titre, part: -1 };
        _transport = appel(commande, { nom: n, chemin: chemin }, o => {
            poste._transport = null; transfert = null;
            if (o.ok) { dire(commande === "recevoir" ? o.nom + " : enregistré dans " + o.dossier : o.nom + " : envoyé"); if (commande === "envoyer" && fichiers && fichiers.nom === n) lireFichiers(fichiers.chemin); }
            else if (o.erreur !== "annule") dire(Regles.phrase(o.erreur));
        }, o => { if (transfert && o.total > 0) transfert = Object.assign({}, transfert, { part: o.fait / o.total }); });
    }
    function telecharger() { if (choisiIci) _transferer("recevoir", choisi.machine, choisi.chemin, choisi.nom); }
    function envoyer() { if (fichiers && fichiers.nom === nom) _transferer("envoyer", fichiers.nom, fichiers.chemin, "Envoi"); }
    function annuler() { if (_transport) _transport.abandonner(); _transport = null; transfert = null; }

    // ----- écrire à l'invite : jamais envoyé d'ici, la personne appuie sur Entrée -----
    // La question d'une commande risquée. Elle garde SA machine : la réponse n'écrit jamais ailleurs, et une question remplacée,
    // refusée ou dont l'onglet a changé ne s'écrit plus, même si l'instantané demandé pour elle finit après.
    property var aConfirmer: null        // {jeton, cible, nom, texte, etape, chemin (« Supprimer »), retour}
    property int _jeton: 0
    property bool instantaneEnCours: false
    function ecrire(texte, etape) { _ecrire({ nom: nom, texte: texte, etape: etape === true }, false); }
    function _ecrire(d, confirme) {
        var o1 = _onglet(d.nom), rang = o1 && o1.derniere ? o1.derniere.rang : 0;
        appel(d.chemin ? "supprimer" : "ecrire", Object.assign({ nom: d.nom, confirme: confirme === true }, d.chemin ? { chemin: d.chemin } : { texte: d.texte }), o => {
            if (o.ok) { if (d.etape) ecrites = Object.assign({}, ecrites, { [d.nom + "\n" + d.texte]: rang }); if (d.nom === nom) versTerminal(); }
            else if (d.nom !== nom) dire("Commande non écrite : autre onglet en vue");
            else if (o.erreur === "a_confirmer") { aConfirmer = { jeton: ++_jeton, cible: cible, nom: d.nom, texte: o.texte || d.texte, etape: d.etape, chemin: d.chemin || "", retour: droite === "confirmer" ? "machine" : droite }; droite = "confirmer"; }
            else dire(Regles.phrase(o.erreur), d.texte);
        });
    }
    function confirmer() { var c = aConfirmer; if (!c) return; droite = c.retour; aConfirmer = null; if (c.cible === cible) _ecrire(c, true); else dire("Commande non écrite : autre onglet en vue"); }
    function renoncer() { if (droite === "confirmer") droite = aConfirmer ? aConfirmer.retour : "machine"; aConfirmer = null; }
    function instantaneEtEcrire() {
        var c = aConfirmer;
        if (!c || instantaneEnCours) return;
        instantaneEnCours = true;
        Igor.demande({ commande: "terminal", quoi: "instantane", machine: c.nom }, null, o => {
            instantaneEnCours = false;
            if (!o.ok) dire(o.erreur === "annule" ? "Annulé" : Regles.phrase(o.erreur));
            else if (Regles.memeDemande(c, aConfirmer, cible)) confirmer();
            else dire("Instantané créé, commande non écrite");
        }, 120000);
    }
    property var ecrites: ({})
    function faite(etape) { var r = ecrites[nom + "\n" + etape.commande]; return Regles.faite(etape, r === undefined ? -1 : r, actif ? actif.derniere : null); }

    // ----- Igor à côté : il lit ce qu'on lui montre, et propose -----
    property var conversations: ({})     // nom de machine -> [{moi, texte, sortie, etapes, erreur}]
    readonly property var tours: conversations[nom] || []
    property bool attend: false
    property var sortie: null            // la sortie jointe, telle qu'elle partira
    function _ajouter(n, tour) { conversations = Object.assign({}, conversations, { [n]: (conversations[n] || []).concat([tour]).slice(-40) }); }
    function joindre() { var n = nom; geste("sortie", { nom: n }, o => { if (n === nom) sortie = o; }); }
    function accorderSortie() { if (sortie) sortie = Object.assign({}, sortie, { accord: true }); }
    function demanderAIgor(question) {
        if (attend || question.trim() === "") return;
        var n = nom, s = Regles.joignable(sortie) ? sortie : null, avant = Regles.fil(tours);
        _ajouter(n, { moi: true, texte: question, sortie: s, etapes: [] });
        // Une sortie sans accord ne part pas : elle reste là, et cela se dit.
        if (s || !sortie || !sortie.inconnue) sortie = null; else dire("Question envoyée sans la sortie");
        attend = true;
        Igor.demande({ commande: "terminal", quoi: "aide", question: question.slice(0, 1000), machine: actif.titre, systeme: actif.systeme || (actif.genre === "freebsd" ? "FreeBSD" : "Linux"),
            sorties: s ? [{ commande: s.commande || "", texte: s.texte }] : [], fil: avant }, null, o => {
            attend = false;
            _ajouter(n, o.ok ? { moi: false, texte: o.texte || "", etapes: o.etapes || [] } : { moi: false, texte: Igor.phrase(o.erreur), etapes: [], erreur: true });
        }, 120000);
    }
    property var procedures: null
    function lireProcedures() { procedures = null; droite = "procedures"; Igor.demande({ commande: "terminal", quoi: "procedures" }, null, o => { if (o.ok) procedures = o.procedures || []; else { procedures = []; dire(Regles.phrase(o.erreur)); } }, 30000); }
    function garderProcedure(titre, etapes) {
        Igor.demande({ commande: "terminal", quoi: "procedure_ajouter", nom: titre.slice(0, 60), etapes: etapes.map(e => e.commande) }, null, o => { dire(o.ok ? "Procédure enregistrée" : Regles.phrase(o.erreur)); }, 30000);
    }
    function retirerProcedure(id) { Igor.demande({ commande: "terminal", quoi: "procedure_retirer", id: id }, null, o => { if (o.ok) lireProcedures(); else dire(Regles.phrase(o.erreur)); }, 30000); }

    // L'écran se verrouille : ce qu'on a dit à Igor et la sortie jointe s'effacent d'ici.
    readonly property bool verrouille: Igor.present && ["verrouille", "veille"].indexOf(Igor.etat.presence) >= 0
    onVerrouilleChanged: if (verrouille) { conversations = {}; sortie = null; apercu = null; }

    Component.onCompleted: if (vuDemo) Object.assign(poste, Demo.poste(Quickshell.env("IGOR_OUVRIR"))); else suivre()
}
