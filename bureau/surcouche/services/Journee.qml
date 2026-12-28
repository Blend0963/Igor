pragma Singleton
import QtQuick
import Quickshell
import qs
import "heure.js" as Regles

// Le panneau de l'heure (croquis 221) : le mois regardé, le jour choisi, et ce qu'Igor en dit. Tout est LU par la
// prise du service (« heure ») et gardé en mémoire seulement ; oublié quand l'écran se verrouille. Rien ne s'écrit
// d'ici : un événement se crée dans la page Agenda.
Singleton {
    id: journee
    readonly property bool ouvert: Bureau.panneau === "heure"
    readonly property string aujourdhui: Regles.cle(Horloge.date)
    readonly property string demain: Regles.jourVoisin(aujourdhui, 1)
    property int annee: 2026
    property int mois: 0
    property string choisi: ""
    readonly property var cases: Regles.grille(annee, mois)
    readonly property string titreMois: Regles.titreMois(annee, mois)

    property var occurrences: []
    property var rappels: []
    property var meteo: []
    property string erreur: ""             // pourquoi l'agenda manque, en clair ("" : il est là, ou il arrive)
    property bool attend: false
    readonly property var duJour: Regles.duJour(occurrences, choisi || aujourdhui)
    function nombre(cle) { return Regles.duJour(occurrences, cle).length; }

    function aller(cle) { var p = cle.split("-"); choisi = cle; annee = Number(p[0]); mois = Number(p[1]) - 1; }
    function changerMois(pas) { var m = Regles.moisVoisin(annee, mois, pas); aller(Regles.jourDuMois(m.annee, m.mois, aujourdhui)); }
    function changerJour(pas) { aller(Regles.jourVoisin(choisi || aujourdhui, pas)); }

    onOuvertChanged: {
        if (!ouvert) return;
        aller(aujourdhui);
        lire();
        if (Theme.demo) { rappels = Demo.rappels; meteo = Demo.meteo; return; }
        if (!Igor.present) return;
        // Une demande encore en route n'est pas doublée (le service n'a que quelques places).
        if (!_demRappels) _demRappels = Igor.demande({ commande: "heure", quoi: "rappels" }, null, o => { journee._demRappels = null; journee.rappels = o.ok && Array.isArray(o.rappels) ? o.rappels : []; }, 30000);
        if (!_demMeteo) _demMeteo = Igor.demande({ commande: "heure", quoi: "meteo" }, null, o => { journee._demMeteo = null; journee.meteo = o.ok && Array.isArray(o.jours) ? o.jours : []; }, 30000);
    }
    property var _demRappels: null
    property var _demMeteo: null
    readonly property bool rappelsAttend: _demRappels !== null
    readonly property bool meteoAttend: _demMeteo !== null
    // Le mois change (flèches, molette) : une seule demande part, une fois le mois posé.
    onCasesChanged: if (ouvert) { attend = !Theme.demo; pose.restart(); }
    Timer { id: pose; interval: 250; onTriggered: if (journee.ouvert) journee.lire() }

    property var _demande: null
    function lire() {
        pose.stop();
        if (Theme.demo) { occurrences = Demo.occurrences; return; }
        if (_demande) { _demande.abandonner(); _demande = null; }
        if (!Igor.present) { vider(); erreur = "Igor est hors ligne"; return; }
        attend = true;
        _demande = Igor.demande({ commande: "heure", quoi: "agenda", de: cases[0].cle, a: cases[cases.length - 1].cle }, null, o => {
            journee._demande = null;
            journee.attend = false;
            journee.occurrences = o.ok && Array.isArray(o.occurrences) ? o.occurrences : [];
            journee.erreur = o.ok ? "" : o.erreur === "pas_le_droit" ? "Accès à l'agenda non autorisé"
                : ["hors_ligne", "igor_indisponible"].indexOf(o.erreur) >= 0 ? "Igor est hors ligne" : Igor.phrase(o.erreur);
        }, 30000);
    }
    function vider() { occurrences = []; rappels = []; meteo = []; erreur = ""; attend = false; }

    readonly property bool verrouille: Igor.present && ["verrouille", "veille"].indexOf(Igor.etat.presence) >= 0
    onVerrouilleChanged: if (verrouille) { if (ouvert) Bureau.fermer(); oublier(); }
    // Tout ce qui est en route se tait aussi : une réponse tardive ne remplit rien derrière le verrou.
    function oublier() {
        pose.stop();
        [_demande, _demRappels, _demMeteo].forEach(d => { if (d) d.abandonner(); });
        _demande = _demRappels = _demMeteo = null;
        vider();
    }
}
