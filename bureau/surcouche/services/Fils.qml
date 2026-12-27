pragma Singleton
import QtQuick
import Quickshell
import qs

// Les fils de discussion avec Igor : les mêmes que sur le téléphone (le service d'Igor parle au site, jamais la
// surcouche). Une question part dans un vrai fil ; sa réponse arrive au fur et à mesure (texte, étapes, état), et
// on peut l'arrêter. Le fil courant du PC est créé au premier message, puis réutilisé jusqu'à « Nouveau fil »
// (ou jusqu'au redémarrage de la surcouche : il reste alors dans la liste, comme les autres).
//
// Rien de ce qui vient d'un fil n'est exécuté ni interprété : ce sont des textes, affichés en texte brut. Un fil
// d'Igor Code travaille sur le serveur d'Igor ; ici on ne voit que ce qu'il écrit.
Singleton {
    id: fils

    // ----- ce que le volet montre : "" (l'accueil), "fil" (une conversation), "liste" (vos fils) -----
    property string vue: Theme.demo ? ({ "conversation": "fil", "volet-fil": "fil", "volet-fils": "liste" })[Bureau.demande] || "" : ""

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
    // réponse : les questions partent alors par le chemin simple (« parler » : une question, une réponse, rien dans
    // la liste des fils), et ni le volet ni le lanceur ne proposent plus les fils. Oublié quand le lien avec Igor
    // change (le rôle de ce PC a pu changer sur le site).
    property bool sansFils: false
    readonly property bool _relie: Igor.relie
    on_RelieChanged: sansFils = false
    readonly property string phraseSansFils: "Sur ce PC, Igor répond aux questions simples. Les fils de discussion restent sur le téléphone et le site."
    // Les messages : { moi: bool, texte: string, erreur: bool, etapes: string (une étape par ligne) }
    readonly property ListModel messages: ListModel {}

    function dire(texte) { avis = texte; oubli.restart(); }
    Timer { id: oubli; interval: 6000; onTriggered: fils.avis = "" }
    function borne(texte, maxi) { return typeof texte === "string" ? texte.slice(0, maxi) : ""; }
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

    // Une question : elle part dans le fil courant (créé s'il n'existe pas encore).
    function demander(texte) {
        texte = String(texte).trim().slice(0, 2000);
        if (texte === "" || occupe || charge) return;
        vue = "fil";
        occupe = true; etat = ""; avis = "";
        messages.append({ moi: true, texte: texte, erreur: false, etapes: "" });
        messages.append({ moi: false, texte: "", erreur: false, etapes: "" });
        var rang = messages.count - 1;
        if (Theme.demo) { faux.reste = Demo.reponse; faux.rang = rang; faux.start(); return; }
        if (sansFils) { parler(rang, texte); return; }
        if (courant !== "") { envoyer(rang, texte); return; }
        Igor.demande({ commande: "fil_nouveau" }, null, function (o) {
            // Les fils sont fermés à ce PC : la même question part par le chemin simple, sans rien redemander.
            if (!o.ok && o.erreur === "pas_le_droit") { sansFils = true; fermerLesFils(); parler(rang, texte); return; }
            if (!o.ok || !uuid(o.id)) { finir(rang, Igor.phrase(o.ok ? "erreur" : o.erreur), true); return; }
            courant = o.id; titre = ""; code = false; avant = 0;
            envoyer(rang, texte);
        });
    }
    function envoyer(rang, texte) {
        var pour = courant;
        // 10 minutes et un peu plus : le service cesse lui-même d'écouter à 10 minutes.
        _enCours = Igor.demande({ commande: "fil_message", id: pour, texte: texte },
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
                    if (o.interrompu === true) ajouterEtape(rang, "Réponse arrêtée");
                    finir(rang, "", false);
                } else {
                    if (o.erreur === "introuvable") courant = "";          // supprimé depuis un autre appareil : le prochain message en ouvre un neuf
                    // Ce qu'Igor dit lui-même est montré tel quel (texte brut) ; sinon la phrase de l'erreur.
                    finir(rang, o.erreur === "igor_a_refuse" && typeof o.message === "string" && o.message !== "" ? borne(o.message, 200) : Igor.phrase(o.erreur), true);
                }
            }, 630000);
    }
    // Le chemin simple d'un PC borné : la question, la réponse au fur et à mesure, rien d'autre.
    function parler(rang, texte) {
        _enCours = Igor.demande({ commande: "parler", texte: texte },
            function (o) {
                if (rang < messages.count && typeof o.texte === "string") messages.setProperty(rang, "texte", (messages.get(rang).texte + o.texte).slice(0, 32000));
            },
            function (o) {
                _enCours = null;
                if (o.ok) {
                    if (typeof o.reponse === "string" && o.reponse !== "" && rang < messages.count) messages.setProperty(rang, "texte", o.reponse.slice(0, 32000));
                    finir(rang, "", false);
                } else finir(rang, o.erreur === "pas_le_droit" ? "Ce PC n'a pas le droit de parler à Igor." : Igor.phrase(o.erreur), true);
            }, 630000);
    }
    function fermerLesFils() {
        courant = ""; titre = ""; code = false; avant = 0;
        liste = []; resultats = []; pour = "";
        attenteListe.stop(); attenteRecherche.stop();
        if (vue === "liste") vue = "";
    }
    signal repondu()                       // une réponse est arrivée jusqu'au bout
    function finir(rang, texte, erreur) {
        if (!erreur) repondu();
        occupe = false; etat = "";
        if (rang >= messages.count) return;
        if (erreur) {
            // Ce qui est déjà arrivé reste lisible ; l'erreur est dite dessous.
            var deja = messages.get(rang).texte;
            if (deja === "") { messages.setProperty(rang, "texte", texte); messages.setProperty(rang, "erreur", true); }
            else dire(texte);
        }
    }
    // Arrêter la réponse en cours : Igor s'arrête et garde ce qu'il a déjà écrit.
    function arreter() {
        if (!occupe) return;
        if (Theme.demo) { faux.stop(); occupe = false; etat = ""; return; }
        // Le chemin simple n'a pas d'arrêt côté site : on cesse d'écouter (le service aussi).
        if (sansFils) { if (_enCours) { _enCours.abandonner(); _enCours = null; } ajouterEtape(messages.count - 1, "Réponse arrêtée"); occupe = false; etat = ""; return; }
        if (courant !== "") Igor.demande({ commande: "fil_arreter", id: courant }, null, function (o) { if (!o.ok) fils.dire(Igor.phrase(o.erreur)); });
    }
    // Un fil neuf : le courant reste dans la liste (et sur le téléphone).
    function nouveau() {
        if (occupe || charge) return;
        courant = ""; titre = ""; code = false; avant = 0; etat = ""; avis = "";
        messages.clear();
        vue = "fil";
    }
    function revenir() { vue = ""; }
    function montrer() { if (messages.count > 0 || courant !== "") vue = "fil"; }

    // Ouvrir un fil de la liste, pour le lire et y continuer.
    function ouvrir(id) {
        if (occupe || charge || sansFils || !uuid(id)) return;
        if (id === courant && messages.count > 0) { vue = "fil"; return; }
        if (Theme.demo) { poser(Demo.fil); vue = "fil"; return; }
        charge = true; avis = "";
        Igor.demande({ commande: "fil", id: id }, null, function (o) {
            charge = false;
            if (!o.ok || !o.fil || typeof o.fil !== "object" || o.fil.id !== id) { dire(Igor.phrase(o.ok ? "erreur" : o.erreur)); return; }
            poser(o.fil);
            vue = "fil";
        });
    }
    function poser(f) {
        courant = f.id; titre = borne(f.titre, 120); code = f.code === true; avant = typeof f.avant === "number" && f.avant > 0 ? Math.round(f.avant) : 0;
        etat = "";
        messages.clear();
        var liste = Array.isArray(f.messages) ? f.messages.slice(-30) : [];
        for (var i = 0; i < liste.length; i++) {
            var m = liste[i];
            if (!m || typeof m !== "object" || typeof m.texte !== "string") continue;
            var etapes = [];
            if (Array.isArray(m.etapes)) for (var j = 0; j < m.etapes.length && j < 6; j++) { var l = ligneEtape(m.etapes[j]); if (l !== "") etapes.push(l); }
            messages.append({ moi: m.moi === true, texte: m.texte.slice(0, 32000), erreur: false, etapes: etapes.join("\n") });
        }
        // Une réponse encore en cours, lancée d'un autre appareil : on montre ce qui est déjà écrit, sans la suivre.
        if (f.enCours === true) {
            messages.append({ moi: false, texte: borne(f.partiel, 32000), erreur: false, etapes: "" });
            dire("Igor répond encore à ce fil depuis un autre appareil : rouvrez-le dans un instant.");
        }
    }

    // ----- la liste de vos fils (le volet) et leur recherche (le lanceur) -----
    // Une seule demande à la fois par usage, 0,3 seconde après la dernière touche ; la demande d'avant est abandonnée.
    // « Trop de demandes » ne vide rien : le dernier résultat reste.
    function resume(f) {
        if (!f || typeof f !== "object" || !uuid(f.id)) return null;
        return { id: f.id, titre: borne(f.titre, 120) || "Nouveau fil", extrait: borne(f.extrait, 140), maj: typeof f.maj === "number" ? f.maj : null,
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
        else if (Bureau.demande === "volet-fil") {
            // Une réponse en train d'arriver : l'étape faite, l'état, le début du texte, le bouton « Arrêter ».
            poser(Demo.fil);
            messages.append({ moi: true, texte: Demo.question, erreur: false, etapes: "" });
            messages.append({ moi: false, texte: Demo.reponse.slice(0, 63), erreur: false, etapes: Demo.etape });
            occupe = true; etat = Demo.etatIgor;
        }
    }
}
