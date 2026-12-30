import QtQuick
import qs
import qs.composants
import qs.services

// Une question avant d'agir : écrire une commande risquée, fermer un onglet occupé, retirer une machine de la liste.
Item {
    id: colonne
    readonly property string quoi: Poste.droite
    readonly property var c: Poste.aConfirmer
    Tete { x: 18; y: 16; width: parent.width - 36; titre: colonne.quoi === "confirmer" ? "Commande à confirmer" : colonne.quoi === "fermer" ? "Commande en cours" : "Retirer la machine"; sous: colonne.quoi === "fermer" ? Poste.aFermer : colonne.quoi === "confirmer" && colonne.c ? colonne.c.cible.split("\n").filter(n => n !== "").map(n => Poste.ongletDe(n) ? Poste.ongletDe(n).titre : n).join(" et ") : Poste.actif ? Poste.actif.titre : "" }
    Defile {
        y: 72; width: parent.width; height: parent.height - y
        Item {
            visible: colonne.quoi === "confirmer"
            width: parent.width; height: commande.height + 24
            Matiere { anchors.fill: parent; genre: "creux"; rayon: 18 }
            Texte { id: commande; x: 14; y: 12; width: parent.width - 28; text: colonne.c ? colonne.c.texte : ""; font.family: Theme.mono; font.pixelSize: 13; wrapMode: Text.Wrap; elide: Text.ElideNone }
        }
        Texte {
            width: parent.width; color: Theme.doux; wrapMode: Text.Wrap; elide: Text.ElideNone
            text: colonne.quoi === "confirmer" ? "Peut supprimer des données ou interrompre un service." : colonne.quoi === "fermer" ? "La fermeture de l'onglet l'interrompt." : "Aucun changement sur la machine elle-même."
        }
        Bouton { visible: colonne.quoi === "confirmer" && !Poste.local && Igor.present && !(Poste.etat && Poste.etat.ensemble); texte: Poste.instantaneEnCours ? "Instantané en cours" : "Créer un instantané et écrire"; ton: "or"; actif: !Poste.instantaneEnCours; onActive: Poste.instantaneEtEcrire() }
        Bouton { visible: colonne.quoi === "confirmer"; texte: "Écrire"; ton: "rouge"; actif: !Poste.instantaneEnCours; onActive: Poste.confirmer() }
        Bouton { visible: colonne.quoi === "fermer"; texte: "Fermer l'onglet"; ton: "rouge"; onActive: Poste.fermerQuandMeme() }
        Bouton { visible: colonne.quoi === "retirer"; texte: "Retirer"; ton: "rouge"; onActive: Poste.retirer() }
        Bouton { texte: "Annuler"; onActive: if (colonne.quoi === "confirmer") Poste.renoncer(); else Poste.droite = "machine" }
    }
}
