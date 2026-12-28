import QtQuick
import qs
import "../services/graphe.js" as Trait

// Un graphe d'Igor : sa légende (qui donne les valeurs sous la souris) et le dessin, le même que dans la fenêtre.
Column {
    id: graphe
    property var donnees: ({ genre: "line", titre: "", unite: "", reperes: [], series: [] })
    property int montre: -1
    readonly property bool rond: donnees.genre === "pie"
    spacing: 8
    Texte { visible: text !== ""; width: parent.width; text: graphe.donnees.titre; font.pixelSize: 15; font.weight: Font.Medium; wrapMode: Text.Wrap; elide: Text.ElideNone }
    Flow {
        width: parent.width
        spacing: 12
        Texte { visible: text !== ""; text: graphe.montre >= 0 ? graphe.donnees.reperes[graphe.montre] : graphe.rond ? "" : graphe.donnees.unite; font.pixelSize: 13; color: Theme.doux }
        Repeater {
            model: Trait.legende(graphe.donnees, graphe.montre)
            Row {
                required property var modelData
                spacing: 6
                visible: modelData.nom !== "" || modelData.valeur !== ""
                Rectangle { visible: graphe.rond || graphe.donnees.series.length > 1; width: 10; height: 10; radius: 3; color: modelData.teinte; anchors.verticalCenter: parent.verticalCenter }
                Texte { visible: text !== ""; text: modelData.nom; font.pixelSize: 13; color: Theme.doux }
                Texte { visible: text !== ""; text: modelData.valeur; font.pixelSize: 13; font.weight: Font.Medium }
            }
        }
    }
    Canvas {
        id: toile
        width: parent.width; height: graphe.rond ? 150 : 170
        onPaint: Trait.dessiner(getContext("2d"), width, height, graphe.donnees, { texte: String(Theme.doux), grille: "#565550", police: Theme.police }, graphe.montre)
        onWidthChanged: requestPaint()
        Connections { target: graphe; function onMontreChanged() { toile.requestPaint(); } function onDonneesChanged() { toile.requestPaint(); } }
        MouseArea {
            anchors.fill: parent; hoverEnabled: true; acceptedButtons: Qt.NoButton
            onPositionChanged: function (e) { graphe.montre = Trait.sous(graphe.donnees, toile.width, toile.height, e.x); }
            onExited: graphe.montre = -1
        }
    }
}
