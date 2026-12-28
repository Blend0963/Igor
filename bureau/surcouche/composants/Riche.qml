import QtQuick
import Quickshell
import qs
import "../services/riche.js" as Mise
import "../services/graphe.js" as Trait

// Une réponse d'Igor mise en page : son texte (services/riche.js), puis ce qu'il a composé. Rien n'y est un lien ni une
// image ; ce qui se presse renvoie une phrase à Igor, ou un jeton que le site a préparé et revérifie.
Column {
    id: riche
    property string texte: ""
    property string compo: ""
    property bool enCours: false
    property color couleur: Theme.texte
    signal phrase(string texte)
    signal geste(string jeton)
    spacing: 9

    component Mots: Texte {           // du texte passé par ligneSure : la seule mise en forme possible est la nôtre
        textFormat: Text.StyledText
        wrapMode: Text.Wrap; elide: Text.ElideNone
        font.pixelSize: 14; lineHeight: 1.3
        color: riche.couleur
    }
    component Boutons: Column {
        id: boutons
        property var liste: []
        property string dit: ""       // sous la souris : la phrase envoyée, ou ce que le site fera (le libellé vient du modèle)
        signal choisi(var bouton)
        spacing: 6
        Flow {
            width: parent.width; spacing: 8
            Repeater {
                model: boutons.liste
                Bouton { required property var modelData; petit: true; texte: modelData.libelle; onActive: boutons.choisi(modelData); onSurvoleChanged: boutons.dit = survole ? modelData.texte || "" : "" }
            }
        }
        Texte { visible: boutons.liste.some(b => b.texte && b.texte !== b.libelle); width: parent.width; text: boutons.dit; font.pixelSize: 12; color: Theme.doux; maximumLineCount: 1 }
    }

    Repeater {
        model: ScriptModel { values: Mise.ranges(Mise.blocs(riche.texte, Trait, riche.enCours).concat(riche.compo === "" ? [] : Mise.composes(riche.compo, Trait))) }
        Loader {
            id: place
            required property string modelData
            readonly property var bloc: Mise.rendre(modelData)
            width: riche.width
            sourceComponent: ({ p: mots, titre: mots, liste: liste, code: code, tableau: tableau, graphe: graphe, question: question, lignes: lignes, suite: suite })[bloc.t] || null

            Component { id: mots; Mots { width: place.width; text: place.bloc.html; font.pixelSize: place.bloc.t === "titre" ? 15 : 14; font.weight: place.bloc.t === "titre" ? Font.Medium : Font.Normal } }
            Component {
                id: liste
                Column {
                    width: place.width; spacing: 4
                    Repeater {
                        model: place.bloc.rangs
                        Item {
                            required property var modelData
                            width: place.width; height: corps.height
                            Texte { visible: modelData.coche === null; text: modelData.marque; font.pixelSize: 14; lineHeight: 1.3; color: Theme.doux }
                            Rectangle {
                                visible: modelData.coche !== null
                                y: 2; width: 14; height: 14; radius: 4; antialiasing: true
                                color: modelData.coche ? Theme.ambre : "transparent"; border.width: modelData.coche ? 0 : 1.5; border.color: Theme.muet
                            }
                            Mots { id: corps; x: 22; width: parent.width - 22; text: modelData.html; color: modelData.coche === true ? Theme.doux : riche.couleur }
                        }
                    }
                }
            }
            Component {
                id: code
                Rectangle {
                    width: place.width; height: contenu.height + 20; radius: 12; color: Theme.verreSombre
                    Texte { id: contenu; x: 12; y: 10; width: parent.width - 24; text: place.bloc.corps; font.family: "monospace"; font.pixelSize: 12; wrapMode: Text.WrapAnywhere; elide: Text.ElideNone }
                }
            }
            Component {
                id: tableau
                Column {
                    id: table
                    readonly property real somme: place.bloc.poids.reduce((a, b) => a + b, 0)
                    readonly property real offerte: width - 10 * (place.bloc.poids.length - 1)
                    width: place.width
                    Texte { visible: text !== ""; width: parent.width; bottomPadding: 4; textFormat: Text.StyledText; text: Mise.sur(place.bloc.titre); font.pixelSize: 15; font.weight: Font.Medium }
                    Repeater {
                        model: [place.bloc.colonnes].concat(place.bloc.lignes)
                        Item {
                            id: rang
                            required property int index
                            required property var modelData
                            width: table.width; height: cases.height + 10
                            Rectangle { visible: rang.index > 0; width: parent.width; height: 1; color: Theme.ligne }
                            Row {
                                id: cases
                                y: 5; spacing: 10
                                Repeater {
                                    model: rang.modelData
                                    Mots {
                                        required property int index
                                        required property string modelData
                                        width: table.offerte * place.bloc.poids[index] / table.somme
                                        horizontalAlignment: place.bloc.droite[index] ? Text.AlignRight : Text.AlignLeft
                                        text: modelData; font.pixelSize: 13; lineHeight: 1.2
                                        color: rang.index === 0 ? Theme.doux : riche.couleur
                                    }
                                }
                            }
                        }
                    }
                }
            }
            Component { id: graphe; Graphe { width: place.width; donnees: place.bloc } }
            Component {
                id: question
                Column {
                    id: demande
                    property var choisis: []
                    width: place.width; spacing: 8
                    Texte { width: parent.width; text: place.bloc.question; font.pixelSize: 15; font.weight: Font.Medium; wrapMode: Text.Wrap; elide: Text.ElideNone }
                    Flow {
                        width: parent.width; spacing: 8
                        Repeater {
                            model: place.bloc.choix
                            Bouton {
                                required property var modelData
                                petit: true
                                ton: demande.choisis.indexOf(modelData.texte) >= 0 ? "or" : ""
                                texte: modelData.texte + (modelData.detail ? " · " + modelData.detail : "")
                                onActive: {
                                    if (!place.bloc.multiple) { riche.phrase(modelData.texte); return; }
                                    demande.choisis = demande.choisis.indexOf(modelData.texte) >= 0 ? demande.choisis.filter(x => x !== modelData.texte) : demande.choisis.concat([modelData.texte]);
                                }
                            }
                        }
                    }
                    Bouton { visible: place.bloc.multiple; petit: true; actif: demande.choisis.length > 0; texte: "Répondre"; onActive: riche.phrase(demande.choisis.join(", ")) }
                }
            }
            Component {
                id: lignes
                Column {
                    width: place.width; spacing: 2
                    Texte { visible: text !== ""; width: parent.width; text: place.bloc.titre; font.pixelSize: 15; font.weight: Font.Medium }
                    Texte { visible: text !== ""; text: place.bloc.grand; font.pixelSize: 30; font.weight: Font.Medium }
                    Texte { visible: text !== ""; width: parent.width; text: place.bloc.sous; font.pixelSize: 13; color: Theme.doux; wrapMode: Text.Wrap; elide: Text.ElideNone }
                    Repeater {
                        model: place.bloc.lignes
                        Item {
                            id: une
                            required property var modelData
                            width: place.width; height: dits.height + 12
                            Rectangle { anchors.fill: parent; anchors.margins: -6; anchors.topMargin: 0; anchors.bottomMargin: 0; radius: 12; color: "white"; opacity: une.modelData.jeton !== "" && dessus.containsMouse ? 0.06 : 0; Behavior on opacity { NumberAnimation { duration: Theme.court } } }
                            Column {
                                id: dits
                                y: 6; width: parent.width - etat.width - 12
                                Texte { width: parent.width; text: une.modelData.nom; font.pixelSize: 14 }
                                Texte { visible: text !== ""; width: parent.width; text: une.modelData.detail; font.pixelSize: 12; color: Theme.doux }
                            }
                            Texte { id: etat; anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter; text: une.modelData.etat; font.pixelSize: 13; color: une.modelData.actif === true ? Theme.ambreClair : Theme.doux }
                            MouseArea { id: dessus; anchors.fill: parent; hoverEnabled: true; enabled: une.modelData.jeton !== ""; onClicked: riche.geste(une.modelData.jeton) }
                        }
                    }
                }
            }
            Component { id: suite; Boutons { width: place.width; liste: place.bloc.boutons; onChoisi: b => b.jeton ? riche.geste(b.jeton) : riche.phrase(b.texte) } }
        }
    }
}
