import QtQuick
import qs
import qs.composants
import qs.services
import "../services/poste.js" as Regles

// Une sortie du terminal, telle qu'elle part à Igor : la commande, le compte, et le texte exact, secrets déjà masqués.
Item {
    id: bloc
    property var sortie: null
    property bool retirable: false
    readonly property bool ouverte: retirable || deplie
    property bool deplie: false
    readonly property bool demande: retirable && sortie !== null && sortie.inconnue === true && !sortie.confidentielle && sortie.accord !== true
    height: tete.height + 24 + (texte.visible ? texte.height + 10 : 0) + (demande ? accord.height + 10 : 0)
    Matiere { anchors.fill: parent; genre: "zone"; rayon: 18 }
    MouseArea { anchors.fill: parent; enabled: !bloc.retirable; onClicked: bloc.deplie = !bloc.deplie }
    Icone { x: 14; y: 14; nom: "fichier"; taille: 18; couleur: Theme.doux }
    Column {
        id: tete
        x: 42; y: 12
        width: parent.width - x - (bloc.retirable ? 46 : 14)
        spacing: 3
        Texte { width: parent.width; text: bloc.sortie && bloc.sortie.commande ? bloc.sortie.commande : bloc.sortie && bloc.sortie.inconnue ? "Commande inconnue" : "Sortie du terminal"; font.family: Theme.mono; font.pixelSize: 13; maximumLineCount: 2; wrapMode: Text.Wrap }
        Texte { width: parent.width; text: Regles.sortieDite(bloc.sortie); color: Theme.doux; font.pixelSize: 13 }
    }
    // Sans la commande, rien ne dit si cette sortie peut contenir un secret : elle ne part qu'avec cet accord.
    Bouton { id: accord; visible: bloc.demande; x: 14; anchors.bottom: parent.bottom; anchors.bottomMargin: 12; petit: true; hauteur: 34; texte: "Autoriser l'envoi à Igor"; onActive: Poste.accorderSortie() }
    BoutonRond { visible: bloc.retirable; anchors.right: parent.right; anchors.rightMargin: 10; y: 10; width: 28; height: 28; icone: "croix"; onActive: Poste.sortie = null }
    Flickable {
        id: texte
        visible: bloc.ouverte && bloc.sortie !== null && bloc.sortie.texte !== ""
        x: 14; y: tete.y + tete.height + 8
        width: parent.width - 28; height: Math.min(150, contentHeight)
        contentHeight: brut.height
        boundsBehavior: Flickable.StopAtBounds
        Elan { vue: texte }
        Bords { vue: texte }
        Texte { id: brut; width: parent.width; text: bloc.sortie ? bloc.sortie.texte : ""; font.family: Theme.mono; font.pixelSize: 12; color: Theme.doux; wrapMode: Text.WrapAnywhere; elide: Text.ElideNone }
    }
}
