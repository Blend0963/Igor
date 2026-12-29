import QtQuick
import qs
import qs.composants
import qs.services

// Sous le terminal : les gestes du dossier (ils écrivent la commande, sans l'envoyer), un transfert, ou ce qu'il y a à dire.
Item {
    id: barre
    Row {
        id: gestes
        x: 14
        anchors.verticalCenter: parent.verticalCenter
        spacing: 10
        visible: Poste.avis === "" && Poste.proposition === "" && !Poste.transfert
        // Ceux qui tiennent, en entier.
        Repeater {
            model: Poste.gestes
            Bouton {
                required property var modelData
                petit: true; hauteur: 34
                texte: modelData.nom
                actif: Poste.actif !== null && Poste.actif.etat === "invite"
                visible: x + width <= barre.width - 28 && implicitVisible
                property bool implicitVisible: true
                onActive: Poste.ecrire(modelData.commande, false)
            }
        }
    }
    Row {
        x: 18
        anchors.verticalCenter: parent.verticalCenter
        spacing: 14
        visible: Poste.avis !== "" && !Poste.transfert
        Texte { anchors.verticalCenter: parent.verticalCenter; width: Math.min(implicitWidth, barre.width - 36 - (copie.visible ? copie.width + 14 : 0)); text: Poste.avis }
        Bouton { id: copie; visible: Poste.aCopier !== ""; petit: true; hauteur: 34; texte: "Copier la commande"; onActive: Poste.copier() }
    }
    // Une page demande une machine alors que le terminal est déjà en vue.
    Row {
        x: 18
        anchors.verticalCenter: parent.verticalCenter
        spacing: 14
        visible: Poste.proposition !== "" && Poste.avis === "" && !Poste.transfert
        Texte { anchors.verticalCenter: parent.verticalCenter; width: Math.min(implicitWidth, barre.width - 240); text: "Terminal demandé : " + Poste.proposition }
        Bouton { petit: true; hauteur: 34; texte: "Ouvrir"; onActive: Poste.accepterProposition() }
        Bouton { petit: true; hauteur: 34; texte: "Annuler"; onActive: Poste.proposition = "" }
    }
    Item {
        anchors.fill: parent; anchors.leftMargin: 18; anchors.rightMargin: 14
        visible: Poste.transfert !== null
        Texte { id: quoi; anchors.verticalCenter: parent.verticalCenter; width: Math.min(implicitWidth, 260); text: Poste.transfert ? (Poste.transfert.sens === "recevoir" ? "Téléchargement de " + Poste.transfert.nom : "Envoi d'un fichier") : "" }
        Jauge { anchors.left: quoi.right; anchors.leftMargin: 16; anchors.right: arret.left; anchors.rightMargin: 16; anchors.verticalCenter: parent.verticalCenter; part: Poste.transfert ? Math.max(0, Poste.transfert.part) : 0 }
        Bouton { id: arret; anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter; petit: true; hauteur: 34; texte: "Annuler"; onActive: Poste.annuler() }
    }
}
