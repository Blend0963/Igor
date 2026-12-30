import QtQuick
import qs
import qs.composants
import qs.services
import "../services/poste.js" as Regles

// La machine de l'onglet : sa charge, ses conteneurs, et ce qui empêche de s'y connecter. Une valeur inconnue n'est pas montrée.
Item {
    id: colonne
    readonly property var o: Poste.actif
    readonly property var r: o ? o.releve : null
    readonly property var lien: Regles.lien(o)
    Tete { x: 18; y: 16; width: parent.width - 36; titre: colonne.o ? colonne.o.titre : ""; sous: colonne.o ? colonne.o.systeme || (Poste.machine ? Poste.machine.utilisateur + "@" + Poste.machine.adresse : "") : "" }

    component Mesure: Item {
        id: mesure
        property string nom: ""
        property var valeur: null
        visible: typeof valeur === "number"
        width: parent ? parent.width : 0; height: 26
        Texte { anchors.verticalCenter: parent.verticalCenter; text: mesure.nom; color: Theme.doux; font.pixelSize: 14 }
        Jauge { x: 88; width: parent.width - 88 - 52; anchors.verticalCenter: parent.verticalCenter; epaisseur: 6; part: mesure.valeur / 100; couleur: mesure.valeur >= 90 ? Theme.ambre : Theme.plein }
        Texte { anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter; text: mesure.valeur + " %"; font.family: Theme.chiffres; font.pixelSize: 13 }
    }

    Defile {
        y: 66; width: parent.width; height: parent.height - y
        // ----- la connexion -----
        Carte {
            visible: colonne.o !== null && (colonne.o.lien !== "ouverte" || colonne.o.cleAbsente)
            width: parent.width; ecart: 10
            Texte { width: parent.width; visible: colonne.o !== null && colonne.o.lien !== "ouverte"; text: colonne.lien.mot; font.weight: Font.Medium; color: colonne.lien.ton === "rouge" ? Theme.rougeClair : Theme.texte }
            // Première connexion : l'empreinte se compare avec celle que la machine affiche chez elle.
            Texte { width: parent.width; visible: Poste.empreinte !== null; text: "Empreinte présentée par la machine"; color: Theme.doux; font.pixelSize: 13; wrapMode: Text.Wrap }
            Texte { width: parent.width; visible: Poste.empreinte !== null; text: Poste.empreinte ? Poste.empreinte.empreinte : ""; font.family: Theme.mono; font.pixelSize: 13; wrapMode: Text.WrapAnywhere }
            Texte { width: parent.width; visible: Poste.empreinte !== null; text: "À comparer avec celle affichée sur la machine elle-même"; color: Theme.doux; font.pixelSize: 13; wrapMode: Text.Wrap }
            Texte { width: parent.width; visible: colonne.o !== null && colonne.o.lien === "cle_changee"; text: "Connexion refusée. Machine réinstallée, ou connexion interceptée."; color: Theme.doux; font.pixelSize: 13; wrapMode: Text.Wrap }
            Texte { width: parent.width; visible: colonne.o !== null && colonne.o.cleAbsente; text: "Clé de l'ordinateur non installée sur la machine"; color: Theme.doux; font.pixelSize: 13; wrapMode: Text.Wrap }
            Bouton { visible: colonne.o !== null && colonne.o.lien === "cle_inconnue" && Poste.empreinte === null; texte: "Voir l'empreinte"; actif: !Poste.empreinteAttend; onActive: Poste.lireEmpreinte() }
            Bouton { visible: Poste.empreinte !== null; texte: "Accepter l'empreinte"; ton: "or"; onActive: Poste.accepterEmpreinte() }
            Bouton { visible: colonne.o !== null && colonne.o.cleAbsente; texte: "Installer la clé"; ton: "or"; onActive: Poste.installerCle() }
            Bouton { visible: colonne.o !== null && ["perdue", "refusee", "terminee", "cle_changee"].indexOf(colonne.o.lien) >= 0; texte: Poste.local ? "Rouvrir" : "Reconnecter"; onActive: Poste.reconnecter() }
        }
        Column {
            width: parent.width
            visible: colonne.r !== null
            Mesure { nom: "Processeur"; valeur: colonne.r ? colonne.r.cpu : null }
            Mesure { nom: "Mémoire"; valeur: colonne.r ? colonne.r.memoire : null }
            Mesure { nom: "Disque"; valeur: colonne.r ? colonne.r.disque : null }
        }
        Etiquette { visible: conteneurs.count > 0; text: "Conteneurs" }
        Repeater {
            id: conteneurs
            model: colonne.o ? colonne.o.conteneurs : []
            Item {
                id: un
                required property var modelData
                width: parent.width; height: 34
                Texte { anchors.verticalCenter: parent.verticalCenter; width: parent.width - 88; text: un.modelData.nom; color: un.modelData.marche ? Theme.texte : Theme.muet }
                BoutonRond { anchors.right: parent.right; anchors.rightMargin: 44; width: 34; height: 34; icone: "fichier"; onActive: Poste.ecrire("docker logs --tail 50 " + un.modelData.nom, false) }
                BoutonRond { anchors.right: parent.right; width: 34; height: 34; icone: un.modelData.marche ? "relancer" : "lire"; onActive: Poste.ecrire((un.modelData.marche ? "docker restart " : "docker start ") + un.modelData.nom, false) }
            }
        }
        Row {
            visible: Poste.machine !== null && !Poste.machine.fixe
            spacing: 10; topPadding: 6
            Bouton { petit: true; texte: "Modifier"; onActive: Poste.modifier() }
            Bouton { petit: true; texte: "Retirer"; onActive: Poste.droite = "retirer" }
        }
    }
}
