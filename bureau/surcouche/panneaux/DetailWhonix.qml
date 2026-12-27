import QtQuick
import qs
import qs.composants
import qs.services

// Le détail de la passerelle Whonix : de la machine jusqu'à Tor, chaque maillon et son état. On l'y allume et on l'y éteint.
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
        width: colonne.width; height: 42
        Icone { x: 12; anchors.verticalCenter: parent.verticalCenter; taille: 20; nom: maillon.icone; couleur: Theme.texte }
        Texte { x: 44; anchors.verticalCenter: parent.verticalCenter; text: maillon.nom; font.pixelSize: 14 }
        Texte {
            anchors.right: parent.right; anchors.rightMargin: 12; anchors.verticalCenter: parent.verticalCenter
            text: maillon.etat; font.pixelSize: 13
            color: maillon.ton === "vert" ? Theme.vert : maillon.ton === "ambre" ? Theme.ambreClair : maillon.ton === "rouge" ? Theme.rougeClair : Theme.doux
        }
    }

    Column {
        id: colonne
        width: parent.width
        spacing: 2
        Item {
            width: parent.width; height: 40
            Item {
                width: 36; height: 36; anchors.verticalCenter: parent.verticalCenter
                Icone { anchors.centerIn: parent; nom: "retour"; taille: 20; couleur: Theme.texte }
                MouseArea { anchors.fill: parent; onClicked: detail.retour() }
            }
            Texte { x: 44; anchors.verticalCenter: parent.verticalCenter; text: "Whonix"; font.pixelSize: 17; font.weight: Font.DemiBold }
            Texte {                     // ce que dit sa couleur dans la barre
                anchors.right: parent.right; anchors.rightMargin: 12; anchors.verticalCenter: parent.verticalCenter
                text: Whonix.vue.mot; font.pixelSize: 13; color: Whonix.vue.ton === "rouge" ? Theme.rougeClair : Theme.ambreClair
            }
        }
        Maillon {
            icone: "passerelle"; nom: "Passerelle"
            etat: !detail.marche ? "éteinte" : Whonix.lu.passerelle === "demarre" ? "démarre…" : Whonix.lu.passerelle === "fin" ? "s'éteint…" : "en marche"
            ton: !detail.marche ? "" : Whonix.lu.passerelle === "marche" ? "vert" : "ambre"
        }
        Maillon {
            icone: "pont"; nom: "Pont interne"
            etat: !detail.marche ? "au repos" : Whonix.lu.pont ? "branché" : "débranché"
            ton: !detail.marche ? "" : Whonix.lu.pont ? "vert" : "ambre"
        }
        Maillon {
            icone: Whonix.tunnel ? "cadenas" : "cadenasOuvert"; nom: "Tunnel de la maison"
            etat: Igor.horsTunnel ? "coupé" : Whonix.tunnel ? "monté" : "connexion…"
            ton: Igor.horsTunnel ? "rouge" : Whonix.tunnel ? "vert" : "ambre"
        }
        Maillon {
            icone: "calme"; nom: "Tor"
            etat: !detail.marche ? "au repos" : !Whonix.tunnel ? "ne sort pas" : Whonix.lu.liaisons === 0 ? "se connecte…" : Whonix.lu.liaisons === 1 ? "relié, 1 liaison" : "relié, " + Whonix.lu.liaisons + " liaisons"
            ton: !detail.marche ? "" : Whonix.tunnel && Whonix.lu.liaisons > 0 ? "vert" : "ambre"
        }
        Maillon {
            icone: "horloge"; nom: "Heure"
            etat: !detail.marche ? "au repos" : Whonix.lu.veille === "remis" ? "à recaler" : Whonix.etat === "recale" && Whonix.lu.veille === "horloge" ? "recalage…" : "surveillée"
            ton: detail.marche && (Whonix.lu.veille === "remis" || Whonix.etat === "recale") ? "ambre" : ""
        }
        Maillon {
            icone: "web"; nom: "Navigateurs jetables"
            etat: Whonix.lu.postes === 0 ? "aucun" : Whonix.lu.postes === 1 ? "1 ouvert" : Whonix.lu.postes + " ouverts"
        }
        // Les mises à jour : le bouton ouvre la bonne fenêtre, où l'on
        // tape « updatecheck » (rien n'entre dans une machine Whonix depuis le portable, exprès).
        Repeater {
            model: [{ quoi: "passerelle", nom: "Mises à jour, passerelle" }, { quoi: "poste", nom: "Mises à jour, client" }]
            Item {
                id: maj
                required property var modelData
                width: colonne.width; height: 48
                Icone { x: 12; anchors.verticalCenter: parent.verticalCenter; taille: 20; nom: "relancer"; couleur: Theme.texte }
                Texte { x: 44; y: 6; text: maj.modelData.nom; font.pixelSize: 14 }
                Texte {
                    x: 44; y: 26; font.pixelSize: 12
                    text: "commande : updatecheck"; color: Theme.doux
                }
                Bouton {
                    anchors.right: parent.right; anchors.rightMargin: 12; anchors.verticalCenter: parent.verticalCenter
                    visible: Machines.la; texte: "Vérifier"; hauteur: 30
                    onActive: { Bureau.fermer(); Machines.ouvrir("tor-maj-" + maj.modelData.quoi); }
                }
            }
        }
        Item {
            width: parent.width; height: 46
            visible: Machines.la
            Row {
                x: 12; spacing: 8; anchors.verticalCenter: parent.verticalCenter
                Bouton { texte: "Ouvrir Tor"; ton: "or"; actif: Whonix.lu.postes === 0; onActive: { Machines.ouvrir("tor"); Bureau.fermer(); } }
                Bouton { texte: !detail.marche ? "Allumer" : "Éteindre"; actif: Whonix.etat !== "fin" && Whonix.etat !== "recale"; onActive: { Machines.ouvrir(detail.marche ? "tor-arreter" : "tor-allumer"); Whonix.rafraichir(); } }
                Bouton { visible: detail.marche; texte: "Redémarrer"; actif: Whonix.etat !== "fin" && Whonix.etat !== "recale"; onActive: { Machines.ouvrir("tor-redemarrer"); Whonix.rafraichir(); } }
            }
        }
        Texte {
            width: parent.width; leftPadding: 12; rightPadding: 12; topPadding: 8; bottomPadding: 4
            wrapMode: Text.WordWrap; color: Theme.doux; font.pixelSize: 12
            readonly property string ferme: Whonix.lu.postes > 0 && detail.marche ? "Éteindre ou redémarrer ferme aussi le navigateur Tor ouvert." : ""
            text: (ferme !== "" ? ferme + "\n" : "") + (Whonix.lu.veille === "remis" && detail.marche ? "Elle redémarrera seule pour se remettre à l'heure, deux minutes après la fermeture de sa fenêtre." : Whonix.etat === "bloquee" ? "Tor ne se relie pas, même après deux redémarrages. Ouvrez sa fenêtre pour voir pourquoi : igor-whonix ecran." : ferme !== "" ? "" : detail.marche ? "Vu de l'extérieur : un bon signe, pas une preuve. Pour en être sûr : la page de vérification de Tor, dans le navigateur jetable." : "Elle s'allume avec le portable, ou avec le navigateur Tor jetable.").trim()
        }
    }
}
