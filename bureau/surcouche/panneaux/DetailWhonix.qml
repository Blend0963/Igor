import QtQuick
import qs
import qs.composants
import qs.services

// Le détail de Whonix (croquis 227) : la passerelle, le tunnel, Tor et l'heure, puis les mises à jour. On l'y allume et on
// l'y éteint.
FocusScope {
    id: detail
    signal retour()
    height: colonne.height
    Keys.onEscapePressed: retour()
    readonly property bool marche: Whonix.etat !== "arret" && Whonix.etat !== "absent"
    Component.onCompleted: Whonix.suivi = true
    Component.onDestruction: Whonix.suivi = false

    component Maillon: Item {
        id: maillon
        property string icone: ""
        property string nom: ""
        property string etat: ""
        property string ton: ""        // "vert", "ambre", "rouge" ou "" (rien à dire)
        width: colonne.width; height: 48
        Matiere { x: 10; anchors.verticalCenter: parent.verticalCenter; width: 34; height: 34; rayon: 11; petit: true }
        Icone { x: 17; anchors.verticalCenter: parent.verticalCenter; taille: 20; nom: maillon.icone; couleur: Theme.texte }
        Texte { x: 58; anchors.verticalCenter: parent.verticalCenter; text: maillon.nom; font.pixelSize: 15; font.weight: Font.Medium }
        Texte {
            anchors.right: parent.right; anchors.rightMargin: 16; anchors.verticalCenter: parent.verticalCenter
            text: maillon.etat; font.pixelSize: 14
            color: maillon.ton === "vert" ? Theme.vert : maillon.ton === "ambre" ? Theme.ambreClair : maillon.ton === "rouge" ? Theme.rougeClair : Theme.doux
        }
    }

    Column {
        id: colonne
        width: parent.width
        spacing: 2
        EnTete { width: parent.width; titre: "Whonix"; onRetour: detail.retour() }
        Maillon {
            icone: "passerelle"; nom: "Passerelle"
            etat: !detail.marche ? "Arrêtée" : Whonix.lu.passerelle === "demarre" ? "Démarrage…" : Whonix.lu.passerelle === "fin" ? "Arrêt…" : "En marche"
            ton: !detail.marche ? "" : Whonix.lu.passerelle === "marche" ? "vert" : "ambre"
        }
        Maillon {
            icone: "pont"; nom: "Pont"
            etat: !detail.marche ? "Arrêté" : Whonix.lu.pont ? "Connecté" : "Déconnecté"
            ton: !detail.marche ? "" : Whonix.lu.pont ? "vert" : "ambre"
        }
        Maillon {
            icone: Whonix.tunnel ? "cadenas" : "cadenasOuvert"; nom: "Tunnel"
            etat: Igor.horsTunnel ? "Désactivé" : Whonix.tunnel ? "Connecté" : "Connexion…"
            ton: Igor.horsTunnel ? "rouge" : Whonix.tunnel ? "vert" : "ambre"
        }
        Maillon {
            icone: "calme"; nom: "Tor"
            etat: !detail.marche ? "Arrêté" : !Whonix.tunnel ? "Bloqué par le tunnel" : Whonix.etat === "bloquee" ? "Bloqué" : Whonix.lu.liaisons === 0 ? "Connexion…" : "Connecté"
            ton: !detail.marche ? "" : Whonix.tunnel && Whonix.lu.liaisons > 0 ? "vert" : Whonix.etat === "bloquee" ? "rouge" : "ambre"
        }
        Maillon {
            icone: "horloge"; nom: "Heure"
            etat: !detail.marche ? "Arrêtée" : Whonix.lu.veille === "remis" ? "À corriger" : Whonix.etat === "recale" && Whonix.lu.veille === "horloge" ? "Correction…" : "Correcte"
            ton: detail.marche && (Whonix.lu.veille === "remis" || Whonix.etat === "recale") ? "ambre" : ""
        }
        Maillon { icone: "web"; nom: "Navigateur Tor"; etat: Whonix.lu.postes === 0 ? "Fermé" : "Ouvert" }

        // Les mises à jour : le bouton ouvre la bonne fenêtre, où l'on tape « updatecheck » (rien n'entre dans une machine
        // Whonix depuis l'ordinateur, exprès).
        Etiquette { visible: Machines.la; text: "Mises à jour"; leftPadding: 12; topPadding: 14; bottomPadding: 4 }
        Repeater {
            model: Machines.la ? [{ quoi: "passerelle", nom: "Passerelle", icone: "passerelle" }, { quoi: "poste", nom: "Navigateur Tor", icone: "web" }] : []
            Maillon {
                id: maj
                required property var modelData
                icone: modelData.icone; nom: modelData.nom
                height: 52
                Bouton {
                    anchors.right: parent.right; anchors.rightMargin: 10; anchors.verticalCenter: parent.verticalCenter
                    texte: "Vérifier"; petit: true
                    onActive: { Bureau.fermer(); Machines.ouvrir("tor-maj-" + maj.modelData.quoi); }
                }
            }
        }
        Row {
            visible: Machines.la
            topPadding: 14
            spacing: 10
            readonly property bool bouge: Whonix.etat === "fin" || Whonix.etat === "recale"
            Bouton { texte: "Ouvrir Tor"; ton: "or"; actif: Whonix.lu.postes === 0; onActive: { Machines.ouvrir("tor"); Bureau.fermer(); } }
            Bouton { texte: detail.marche ? "Éteindre" : "Allumer"; actif: !parent.bouge; onActive: { Machines.ouvrir(detail.marche ? "tor-arreter" : "tor-allumer"); Whonix.rafraichir(); } }
            Bouton { visible: detail.marche; texte: "Redémarrer"; actif: !parent.bouge; onActive: { Machines.ouvrir("tor-redemarrer"); Whonix.rafraichir(); } }
        }
        // Les seules phrases de la page : ce qu'il faut savoir avant de cliquer, ou de se croire caché.
        Texte {
            visible: text !== ""
            width: parent.width; leftPadding: 4; rightPadding: 4; topPadding: 12
            wrapMode: Text.WordWrap; elide: Text.ElideNone; color: Theme.doux; font.pixelSize: 13
            text: !detail.marche ? "" : [
                Whonix.lu.postes > 0 ? "Éteindre ou redémarrer ferme aussi le navigateur Tor ouvert." : "",
                Whonix.lu.veille === "remis" ? "Redémarrage automatique deux minutes après la fermeture de la fenêtre de la passerelle." : Whonix.etat === "bloquee" ? "Tor reste bloqué après deux redémarrages. Détail dans la fenêtre de la passerelle." : "« Connecté » est un état vu de l'extérieur. Seule la page de vérification de Tor, dans le navigateur, le prouve."
            ].filter(x => x !== "").join("\n")
        }
    }
}
