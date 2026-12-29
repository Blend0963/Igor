pragma Singleton
import QtQuick
import Quickshell
import qs
import "echanges.js" as Echanges

// Parler à Igor (le service d'Igor parle au site, jamais la surcouche). Deux endroits, jamais mélangés :
// - la conversation générale : ce que l'on écrit sous l'œil, ce que l'on dit au micro (F12). La même que celle de
//   l'assistant vocal du téléphone, avec la même mémoire ; elle ne crée aucun fil. C'est l'endroit par défaut. Le volet
//   ouvert, elle est relue : ce qui s'est dit au téléphone, au mur et à la voix y est aussi (`relire`).
// - un fil de discussion : seulement si l'on en a ouvert un (ou demandé un nouveau) dans « Conversations ». Le volet
//   refermé, on revient à la conversation générale ; le fil reste dans la liste, sur tous les appareils.
//
// Rien de ce qui vient d'un fil n'est exécuté ni interprété : ce sont des textes ; leur mise en page (Riche.qml) ne connaît ni lien, ni image, ni balise venue d'eux. Un fil
// d'Igor Code travaille sur le serveur d'Igor ; ici on ne voit que ce qu'il écrit.
Singleton {
    id: fils

    // ----- ce que le volet montre : "" (l'accueil), "fil" (une conversation), "liste" (vos fils) -----
    property string vue: Theme.demo ? ({ "conversation": "fil", "volet-fil": "fil", "volet-fils": "liste", "volet-parle": "fil", "volet-compose": "fil", "volet-compose-haut": "fil" })[Bureau.demande] || "" : ""

    property bool general: true            // la conversation générale ; faux : un fil ouvert depuis la liste
    readonly property string nom: general ? "Conversation générale" : titre

    // ----- le fil courant -----
    property string courant: ""            // son identifiant (opaque, jamais montré) ; "" : pas encore créé
    property string titre: ""
    property bool code: false              // un fil d'Igor Code
    property int avant: 0                  // messages plus anciens, non montrés ici
    property bool occupe: false            // une réponse arrive
    property bool charge: false            // un fil s'ouvre
    property string etat: ""               // ce qu'Igor est en train de faire, en une ligne
    property string avis: ""
    property var _enCours: null            // la demande dont on lit le flux
    // Un PC borné : le site lui ferme les fils (le service répond « pas_le_droit »). On le retient à la première
    // réponse : ni le volet ni le lanceur ne proposent plus les fils. Oublié quand le lien avec Igor
    // change (le rôle de ce PC a pu changer sur le site).
    property bool sansFils: false
    readonly property bool _relie: Igor.relie
    on_RelieChanged: { sansFils = false; _sansHistorique = false; _sansRoute = false; }
    readonly property string phraseSansFils: "Questions simples uniquement. Conversations disponibles sur le téléphone et le site."
    // Les messages : { moi: bool, texte: string, erreur: bool, etapes: string (une étape par ligne), compo: string }
    readonly property ListModel messages: general ? _commune : _duFil
    readonly property bool aGeneral: _commune.count > 0      // la conversation générale a déjà des messages, ici
    readonly property ListModel _commune: ListModel {}
    readonly property ListModel _duFil: ListModel {}

    function dire(texte) { avis = texte; oubli.restart(); }
    Timer { id: oubli; interval: 6000; onTriggered: fils.avis = "" }
    function borne(texte, maxi) { return typeof texte === "string" ? texte.slice(0, maxi) : ""; }
    // Ce qu'Igor a composé (tableau, graphe, liste, boutons), déjà réduit par le service ; gardé en texte dans la liste.
    function composition(c) {
        if (!c || typeof c !== "object" || !Array.isArray(c.blocs)) return "";
        var t = JSON.stringify(c);
        return t.length <= 40000 ? t : "";
    }
    // Un bouton d'une réponse : une phrase renvoyée à Igor, là où l'on est, ou une action que le site a préparée (il la
    // revérifie ; une action lourde se confirme ailleurs, jamais d'ici).
    function repondre(texte) { if (occupe) dire("Réponse en cours"); else demander(texte); }
    property bool _agit: false
    function agir(jeton) {
        if (_agit || Theme.demo) return;
        _agit = true;
        Igor.demande({ commande: "piece_agir", jeton: jeton }, null, function (o) { fils._agit = false; dire(o.ok ? borne(o.message, 160) || "Fait" : Igor.phrase(o.erreur)); }, 30000);
    }
    function uuid(v) { return typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v); }
    function ligneEtape(e) {
        if (!e || typeof e !== "object") return "";
        var outil = borne(e.outil, 60), resume = borne(e.resume, 160);
        return outil !== "" && resume !== "" ? outil + " · " + resume : outil + resume;
    }
    function ajouterEtape(rang, ligne) {
        if (ligne === "" || rang >= messages.count) return;
        var lignes = messages.get(rang).etapes === "" ? [] : messages.get(rang).etapes.split("\n");
        lignes.push(ligne);
        messages.setProperty(rang, "etapes", lignes.slice(-6).join("\n"));       // les six dernières suffisent à suivre
    }

    // Les fichiers à joindre au prochain message d'un fil : nom, taille, jeton. Le choix est une fenêtre du système.
    property var joints: []
    property bool _choisit: false
    readonly property bool joignable: vue === "fil" && !general && !sansFils
    function joindre() {
        if (_choisit || occupe || Theme.demo) return;
        _choisit = true;
        var pour = courant;
        Igor.demande({ commande: "fil_joindre" }, null, function (o) {
            fils._choisit = false;
            if (!o.ok) { if (o.erreur !== "annule") dire(Igor.phrase(o.erreur)); return; }
            var tous = pour === courant && !general ? joints.concat(Array.isArray(o.joints) ? o.joints : []) : [];
            if (tous.length > 4) dire(Igor.phrase("trop_de_pieces"));
            joints = tous.slice(0, 4).map(j => ({ jeton: String(j.jeton), nom: borne(j.nom, 120), image: j.image === true }));
        }, 320000);
    }
    function oter(rang) { Igor.demande({ commande: "fil_oter", jeton: joints[rang].jeton }, null, null); joints = joints.filter((j, i) => i !== rang); }
    onCourantChanged: if (!occupe) abandonner()
    function abandonner() { joints.forEach(j => Igor.demande({ commande: "fil_oter", jeton: j.jeton }, null, null)); joints = []; }

    // Une question : dans le fil ouvert sous les yeux (créé s'il est neuf), sinon dans la conversation générale.
    // `vocale` : la question a été dite au micro ; sa réponse sera dite aussi (Voix.qml).
    // `vers` : l'endroit choisi quand on a commencé à parler (`endroit()`). S'il n'est plus sous les yeux, ou si Igor répond
    // déjà, rien ne part : le texte revient dans le champ, à relire et à envoyer soi-même.
    property bool vocale: false
    signal aReprendre(string texte)
    function endroit() { return vue === "fil" && !general && !sansFils ? "fil:" + courant : "general"; }
    function demander(texte, voix, vers) {
        texte = String(texte).trim().slice(0, 2000);
        if (texte === "") return;
        if (occupe || charge || (vers !== undefined && vers !== endroit())) { if (vers !== undefined) { aReprendre(texte); dire("Question non envoyée, à relire dans le champ"); } return; }
        if (vue !== "fil" || sansFils) general = true;
        vue = "fil";
        occupe = true; etat = ""; avis = ""; vocale = voix === true; aDemande();
        var repere = "";
        if (general) {
            var d = { moi: true, texte: texte, a: Date.now(), ou: null };
            repere = Echanges.lignes(_dernier ? [_dernier, d] : [d], d.a).pop().repere;
            _dernier = d;
        }
        var pieces = general ? [] : joints;
        joints = [];
        messages.append({ moi: true, a: 0, texte: texte + pieces.map(j => "\n📄 " + j.nom).join(""), erreur: false, etapes: "", repere: repere, compo: "" });
        messages.append({ moi: false, a: 0, texte: "", erreur: false, etapes: "", repere: "", compo: "" });
        var rang = messages.count - 1;
        if (Theme.demo) { faux.reste = Demo.reponse; faux.rang = rang; faux.start(); return; }
        if (general) { parler(rang, texte); return; }
        if (courant !== "") { envoyer(rang, texte, pieces); return; }
        Igor.demande({ commande: "fil_nouveau" }, null, function (o) {
            // Les fils sont fermés à ce PC : la même question part dans la conversation générale.
            if (!o.ok && o.erreur === "pas_le_droit") { sansFils = true; occupe = false; joints = pieces; abandonner(); fermerLesFils(); if (pieces.length > 0) { aReprendre(texte); dire(phraseSansFils); } else demander(texte, vocale); return; }
            if (!o.ok || !uuid(o.id)) { joints = pieces; finir(rang, Igor.phrase(o.ok ? "erreur" : o.erreur), true); return; }
            courant = o.id; titre = ""; code = false; avant = 0;
            envoyer(rang, texte, pieces);
        });
    }
    function envoyer(rang, texte, pieces) {
        var pour = courant;
        // 10 minutes et un peu plus : le service cesse lui-même d'écouter à 10 minutes.
        _enCours = Igor.demande(Object.assign({ commande: "fil_message", id: pour, texte: texte }, pieces.length > 0 ? { joints: pieces.map(j => j.jeton) } : {}),
            function (o) {
                if (pour !== courant || rang >= messages.count) return;
                if (typeof o.texte === "string") messages.setProperty(rang, "texte", (messages.get(rang).texte + o.texte).slice(0, 32000));
                else if (o.etape) ajouterEtape(rang, ligneEtape(o.etape));
                else if (typeof o.etat === "string") etat = borne(o.etat, 120);
                else if (typeof o.titre === "string") titre = borne(o.titre, 120);
            },
            function (o) {
                _enCours = null;
                if (pour !== courant) return;
                if (o.ok) {
                    if (typeof o.reponse === "string" && o.reponse !== "") messages.setProperty(rang, "texte", o.reponse.slice(0, 32000));
                    messages.setProperty(rang, "compo", composition(o.composition));
                    if (o.interrompu === true) ajouterEtape(rang, "Réponse arrêtée");
                    finir(rang, "", false);
                } else {
                    if (o.erreur !== "piece_oubliee") joints = pieces.concat(joints).slice(0, 4);          // rien n'est parti : les fichiers restent à joindre
                    if (o.erreur === "introuvable") courant = "";          // supprimé depuis un autre appareil : le prochain message en ouvre un neuf
                    // Ce qu'Igor dit lui-même est montré tel quel (texte brut) ; sinon la phrase de l'erreur.
                    finir(rang, o.erreur === "igor_a_refuse" && typeof o.message === "string" && o.message !== "" ? borne(o.message, 200) : Igor.phrase(o.erreur), true);
                }
            }, 630000);
    }
    // ----- la conversation générale, relue d'Igor (`conversation`) : à l'ouverture du volet, puis toutes les 20 secondes -----
    // Refusée à un PC borné, qui garde alors ce qui s'est dit ici. En mémoire seulement, oubliée quand l'écran se verrouille.
    property bool _sansHistorique: false   // ce PC n'y a pas droit
    property bool _sansRoute: false        // le cœur d'Igor n'est pas encore à jour : on ne redemande qu'au prochain lien
    property bool _relu: false             // l'écran montre des messages relus d'Igor
    property bool _dejaOuvert: false       // déjà relue depuis l'ouverture du volet
    property bool _relit: false
    property var _dernier: null            // le dernier message connu (son heure, son lieu), pour le repère du suivant
    readonly property bool _regarde: Bureau.panneau === "volet" && Igor.relie && !Journee.verrouille && !Theme.demo
    readonly property bool _ouvert: Bureau.panneau === "volet"
    on_OuvertChanged: if (!_ouvert) _dejaOuvert = false
    on_RegardeChanged: if (_regarde) { relire(!_dejaOuvert); _dejaOuvert = true; }
    Timer { interval: 20000; repeat: true; running: fils._regarde && fils.general && fils.vue === "fil" && !fils._sansHistorique && !fils._sansRoute; onTriggered: fils.relire(false) }
    // `neuve` : le volet vient de s'ouvrir. Sinon, une question restée sans réponse à cause d'une panne reste sous les yeux.
    function relire(neuve) {
        if (!_regarde || _sansHistorique || _sansRoute || _relit || (occupe && general)) return;
        if (!neuve && _commune.count > 0 && _commune.get(_commune.count - 1).erreur) return;
        var tour = _tour;
        _relit = true;
        Igor.demande({ commande: "conversation" }, null, function (o) {
            fils._relit = false;
            if (!o.ok || !Array.isArray(o.messages)) {
                if (o.erreur === "pas_le_droit") { fils._sansHistorique = true; fils.oublier(); }
                else if (o.erreur === "introuvable") fils._sansRoute = true;
                return;
            }
            if (!fils._regarde || tour !== fils._tour || (fils.occupe && fils.general)) return;       // une question est partie entre-temps
            var ecran = [];
            for (var i = 0; i < fils._commune.count; i++) ecran.push(fils._commune.get(i));
            var lus = Echanges.lignes(o.messages, Date.now()), plus = Echanges.suite(ecran, lus);
            fils._dernier = o.messages.length > 0 ? o.messages[o.messages.length - 1] : null;
            if (plus === null) { fils._commune.clear(); plus = lus; }
            // Ceux d'ici prennent l'heure d'Igor : la relecture suivante les reconnaît sans se tromper.
            for (var k = 0, n = lus.length - plus.length; k < n; k++) fils._commune.setProperty(fils._commune.count - n + k, "a", lus[k].a);
            fils._relu = true;
            for (var j = 0; j < plus.length; j++) fils._commune.append(plus[j]);
        }, 30000);
    }
    // Écran verrouillé, ou droit retiré à ce PC : rien de relu ne reste. Une réponse en cours finit d'abord.
    function oublier() {
        if (Theme.demo || (occupe && general) || !(_sansHistorique ? _relu : Journee.verrouille)) return;
        _commune.clear(); _dernier = null; _relu = false;
    }
    Connections { target: Journee; function onVerrouilleChanged() { fils.oublier(); } }

    // La conversation générale : la question, la réponse au fur et à mesure. Dite au micro, Igor répond comme on parle.
    property int _tour: 0                  // avance quand une réponse commence et quand elle finit
    property bool _arret: false            // « Arrêter » est parti, on attend sa réponse
    function parler(rang, texte) {
        ++_tour; _arret = false;
        _enCours = Igor.demande({ commande: "parler", texte: texte, voix: vocale },
            function (o) {
                if (rang < messages.count && typeof o.texte === "string") messages.setProperty(rang, "texte", (messages.get(rang).texte + o.texte).slice(0, 32000));
            },
            function (o) {
                _enCours = null;
                if (o.ok) {
                    if (typeof o.reponse === "string" && o.reponse !== "" && rang < messages.count) messages.setProperty(rang, "texte", o.reponse.slice(0, 32000));
                    if (rang < messages.count) messages.setProperty(rang, "compo", composition(o.composition));
                    if (o.interrompu === true) { vocale = false; ajouterEtape(rang, "Réponse arrêtée"); }
                    finir(rang, "", false);
                } else finir(rang, o.erreur === "pas_le_droit" ? "Accès à Igor non autorisé" : Igor.phrase(o.erreur), true);
            }, 630000);
    }
    function fermerLesFils() {
        if (!occupe) { courant = ""; titre = ""; code = false; avant = 0; }      // une réponse en cours finit d'abord, dans son fil
        liste = []; resultats = []; pour = "";
        attenteListe.stop(); attenteRecherche.stop();
        if (!occupe) { general = true; _duFil.clear(); }
        if (vue === "liste") vue = "";
    }
    signal aDemande()                      // une question part : la réponse d'avant n'est plus à dire
    signal aDire(string texte)             // la réponse à une question dite au micro
    signal repondu()                       // une réponse est arrivée jusqu'au bout
    function finir(rang, texte, erreur) {
        if (!erreur) repondu();
        _tour++; occupe = false; etat = "";
        if (rang >= messages.count) return;
        if (!erreur && vocale) aDire(messages.get(rang).texte);
        vocale = false;
        Qt.callLater(quitter);
        Qt.callLater(oublier);
        if (!erreur && general) Qt.callLater(relire, false);
        if (erreur) {
            // Ce qui est déjà arrivé reste lisible ; l'erreur est dite dessous.
            var deja = messages.get(rang).texte;
            if (deja === "") { messages.setProperty(rang, "texte", texte); messages.setProperty(rang, "erreur", true); }
            else dire(texte);
        }
    }
    // Arrêter la réponse en cours : Igor s'arrête (sur le site aussi), et ce qu'il a déjà écrit reste.
    function arreter() {
        if (!occupe) return;
        vocale = false;
        if (Theme.demo) { faux.stop(); occupe = false; etat = ""; return; }
        // La conversation générale : la fin arrive par la réponse elle-même (« interrompu »). Si le site n'a pas pu l'arrêter,
        // on cesse de l'écouter, et on le dit : une action demandée peut encore aboutir.
        if (general) {
            if (_arret) return;
            _arret = true;
            var tour = _tour;
            Igor.demande({ commande: "parler_arreter" }, null, function (o) {
                if (o.ok || tour !== fils._tour || !fils.occupe) return;
                if (fils._enCours) { fils._enCours.abandonner(); fils._enCours = null; }
                fils.ajouterEtape(fils.messages.count - 1, "Réponse masquée, Igor peut terminer l'action");
                fils._tour++; fils.occupe = false; fils.etat = ""; Qt.callLater(fils.quitter); Qt.callLater(fils.oublier);
            }, 15000);
            return;
        }
        if (courant !== "") Igor.demande({ commande: "fil_arreter", id: courant }, null, function (o) { if (!o.ok) fils.dire(Igor.phrase(o.erreur)); });
    }
    // Un fil neuf : le courant reste dans la liste (et sur le téléphone).
    function nouveau() {
        if (occupe || charge) return;
        courant = ""; titre = ""; code = false; avant = 0; etat = ""; avis = "";
        general = false;
        messages.clear();
        vue = "fil";
    }
    function revenir() { vue = ""; }
    // Sans un geste, le volet revient à son accueil (la conversation reste, à un clic). La règle est dans echanges.js.
    property bool brouillon: false         // un message commencé dans le volet
    function activite() { if (retour.running) retour.restart(); }
    Timer {
        id: retour
        readonly property int delai: Theme.demo ? 0 : Echanges.retour(fils.vue, fils._ouvert, fils.occupe || fils.charge || Voix.etat !== "" || Voix.parle, fils.brouillon)
        interval: Math.max(1, delai)
        running: delai > 0
        onTriggered: fils.revenir()
    }
    // La conversation générale (ou la réponse encore en cours, où qu'elle soit).
    function montrer() { if (!occupe) general = true; vue = "fil"; }
    // Le volet est refermé : on ne reste pas dans un fil sans le voir ; la prochaine question ira dans la conversation générale.
    function quitter() {
        if (Theme.demo || Bureau.panneau === "volet" || occupe || charge) return;
        if (!general || vue === "liste") { general = true; vue = ""; }
    }
    Connections { target: Bureau; function onPanneauChanged() { fils.quitter(); } }

    // Ouvrir un fil de la liste, pour le lire et y continuer.
    function ouvrir(id) {
        if (occupe || charge || sansFils || !uuid(id)) return;
        if (Theme.demo) { poser(Demo.fil); vue = "fil"; return; }
        charge = true; avis = "";
        Igor.demande({ commande: "fil", id: id }, null, function (o) {
            charge = false;
            if (!o.ok || !o.fil || typeof o.fil !== "object" || o.fil.id !== id) { dire(Igor.phrase(o.ok ? "erreur" : o.erreur)); return; }
            poser(o.fil);
            vue = "fil";
            quitter();
        });
    }
    function poser(f) {
        courant = f.id; titre = borne(f.titre, 120); code = f.code === true; avant = typeof f.avant === "number" && f.avant > 0 ? Math.round(f.avant) : 0;
        etat = ""; general = false;
        messages.clear();
        var liste = Array.isArray(f.messages) ? f.messages.slice(-30) : [];
        for (var i = 0; i < liste.length; i++) {
            var m = liste[i];
            if (!m || typeof m !== "object" || typeof m.texte !== "string") continue;
            var etapes = [];
            if (Array.isArray(m.etapes)) for (var j = 0; j < m.etapes.length && j < 6; j++) { var l = ligneEtape(m.etapes[j]); if (l !== "") etapes.push(l); }
            messages.append({ moi: m.moi === true, a: 0, texte: m.texte.slice(0, 32000), erreur: false, etapes: etapes.join("\n"), repere: "", compo: composition(m.composition) });
        }
        // Une réponse encore en cours, lancée d'un autre appareil : on montre ce qui est déjà écrit, sans la suivre.
        if (f.enCours === true) {
            messages.append({ moi: false, a: 0, texte: borne(f.partiel, 32000), erreur: false, etapes: "", repere: "", compo: "" });
            dire("Réponse en cours depuis un autre appareil");
        }
    }

    // ----- la liste de vos fils (le volet) et leur recherche (le lanceur) -----
    // Une seule demande à la fois par usage, 0,3 seconde après la dernière touche ; la demande d'avant est abandonnée.
    // « Trop de demandes » ne vide rien : le dernier résultat reste.
    function resume(f) {
        if (!f || typeof f !== "object" || !uuid(f.id)) return null;
        return { id: f.id, titre: borne(f.titre, 120) || "Nouvelle conversation", extrait: borne(f.extrait, 140), maj: typeof f.maj === "number" ? f.maj : null,
                 enCours: f.enCours === true, epingle: f.epingle === true, code: f.code === true };
    }
    function resumes(brut, combien) {
        var propres = [];
        if (!Array.isArray(brut)) return propres;
        for (var i = 0; i < brut.length && propres.length < combien; i++) { var f = resume(brut[i]); if (f) propres.push(f); }
        return propres;
    }

    property var liste: Theme.demo ? Demo.fils : []
    property bool listeDemandee: false
    property string _listeQ: ""
    property var _listeEnCours: null
    function lister(q) {
        q = String(q).trim().slice(0, 200);
        if (Theme.demo) { liste = Demo.fils.filter(f => q === "" || Applis.net(f.titre + " " + f.extrait).indexOf(Applis.net(q)) >= 0); return; }
        if (!Igor.relie || sansFils) { liste = []; return; }
        _listeQ = q;
        attenteListe.restart();
    }
    Timer {
        id: attenteListe
        interval: 300
        onTriggered: {
            var q = fils._listeQ;
            if (fils._listeEnCours) fils._listeEnCours.abandonner();
            fils._listeEnCours = Igor.demande({ commande: "fils", q: q }, null, function (o) {
                fils._listeEnCours = null;
                fils.listeDemandee = true;
                if (o.ok) fils.liste = fils.resumes(o.fils, 50);
                else if (o.erreur === "pas_le_droit") { fils.sansFils = true; fils.fermerLesFils(); }
                else if (o.erreur !== "trop_de_demandes") { fils.liste = []; fils.dire(Igor.phrase(o.erreur)); }
            });
        }
    }
    function voirListe() { if (occupe || sansFils) return; vue = "liste"; lister(""); }

    property var resultats: []             // pour le lanceur, 4 au plus
    property string pour: ""
    property string _q: ""
    property var _rechercheEnCours: null
    function chercher(q) {
        q = String(q).trim().slice(0, 200);
        if (q === pour && !attenteRecherche.running && _rechercheEnCours === null) return;
        attenteRecherche.stop();
        if (_rechercheEnCours) { _rechercheEnCours.abandonner(); _rechercheEnCours = null; }
        if (q.length < 2 || sansFils || (!Theme.demo && !Igor.relie)) { resultats = []; pour = ""; return; }
        if (Theme.demo) { resultats = Demo.fils.filter(f => Applis.net(f.titre + " " + f.extrait).indexOf(Applis.net(q)) >= 0).slice(0, 4); pour = q; return; }
        _q = q;
        attenteRecherche.restart();
    }
    Timer {
        id: attenteRecherche
        interval: 300
        onTriggered: {
            var q = fils._q;
            fils._rechercheEnCours = Igor.demande({ commande: "fils", q: q }, null, function (o) {
                fils._rechercheEnCours = null;
                if (o.ok) fils.resultats = fils.resumes(o.fils, 4);
                else if (o.erreur === "pas_le_droit") { fils.sansFils = true; fils.fermerLesFils(); }
                else if (o.erreur !== "trop_de_demandes") fils.resultats = [];      // un refus : la section s'efface ; trop de demandes : le dernier résultat reste
                fils.pour = q;
            });
        }
    }

    // ----- démonstration : une réponse qui s'écrit -----
    Timer {
        id: faux
        property string reste: ""
        property int rang: 0
        interval: 40; repeat: true
        onTriggered: {
            fils.messages.setProperty(rang, "texte", fils.messages.get(rang).texte + reste.slice(0, 6));
            reste = reste.slice(6);
            if (reste === "") { stop(); fils.occupe = false; }
        }
    }
    Component.onCompleted: {
        if (!Theme.demo) return;
        if (Bureau.demande === "conversation") poser(Demo.fil);
        else if (Bureau.demande === "volet-compose") poser(Demo.filCompose);
        else if (Bureau.demande === "volet-compose-haut") poser(Object.assign({}, Demo.filCompose, { messages: Demo.filCompose.messages.slice(0, 2) }));
        else if (Bureau.demande === "volet-parle") {
            Echanges.lignes(Demo.echanges.map(m => ({ moi: m.moi, texte: m.texte, ou: m.ou, a: Horloge.date.getTime() - m.il })), Horloge.date.getTime()).forEach(m => messages.append(m));
            messages.append({ moi: true, a: 0, texte: Demo.question, erreur: false, etapes: "", repere: "", compo: "" });
            messages.append({ moi: false, a: 0, texte: Demo.reponse, erreur: false, etapes: "", repere: "", compo: "" });
        } else if (Bureau.demande === "volet-fil") {
            // Une réponse en train d'arriver : l'étape faite, l'état, le début du texte, le bouton « Arrêter ».
            poser(Demo.fil);
            messages.append({ moi: true, a: 0, texte: Demo.question, erreur: false, etapes: "", repere: "", compo: "" });
            messages.append({ moi: false, a: 0, texte: Demo.reponse.slice(0, 63), erreur: false, etapes: Demo.etape, repere: "", compo: "" });
            occupe = true; etat = Demo.etatIgor;
        }
    }
}
