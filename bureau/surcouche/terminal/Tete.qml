import QtQuick
import qs
import qs.composants

// Le haut d'une colonne : un titre, une précision dessous, et à droite ce qui la referme.
Item {
    id: tete
    property string titre: ""
    property string sous: ""
    property bool oeil: false
    property bool fermable: false
    signal ferme()
    height: 44
    Oeil { id: marque; visible: tete.oeil; y: 3; taille: 18 }
    Texte { x: tete.oeil ? 28 : 0; width: parent.width - x - (tete.fermable ? 44 : 0); text: tete.titre; font.pixelSize: 18; font.weight: Font.Medium }
    Texte { y: 25; width: parent.width - (tete.fermable ? 44 : 0); text: tete.sous; color: Theme.doux; font.pixelSize: 13 }
    BoutonRond { visible: tete.fermable; anchors.right: parent.right; y: 0; width: 34; height: 34; icone: "croix"; onActive: tete.ferme() }
}
