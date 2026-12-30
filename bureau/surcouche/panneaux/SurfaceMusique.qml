import QtQuick
import qs
import qs.composants
import qs.services
import "../services/musique.js" as Regles

// La surface de la musique (croquis 239), née de la pastille de la barre : ce qui joue, le spectre, les commandes, l'avancement, quatre
// enceintes où déplacer la musique, et les trois titres suivants. La pochette ouvre la page « Musique ».
Panneau {
    id: surface
    bord: 28
    readonly property var rangs: Musique.vue ? Regles.quatre(Musique.vue.enceintes, Musique.vue.joue) : []
    readonly property real lignes: Musique.suite.length * 52
    height: 26 + 204 + 22 + 58 + (Musique.avis !== "" ? 34 : 0) + (lignes > 0 ? 10 + lignes + 18 : 26)
    Behavior on height { enabled: surface.ouverture === 1; NumberAnimation { duration: Theme.moyen; easing.type: Easing.OutCubic } }
    onOuvertChanged: if (ouvert) foyer.forceActiveFocus()
    readonly property bool sansMusique: !Musique.present
    onSansMusiqueChanged: if (sansMusique && ouvert) Bureau.fermer()
    function page() { Bureau.fermer(); Fenetre.pages("musique", null); }

    Item {
        id: foyer
        focus: true
        Keys.onSpacePressed: Musique.basculer()
        Keys.onLeftPressed: Musique.agir("precedent")
        Keys.onRightPressed: Musique.agir("suivant")
    }

    component Nu: Item {
        id: nu
        property string icone: ""
        property bool allume: false
        signal active()
        width: 38; height: 38
        scale: zoneNu.pressed ? 0.92 : 1
        Behavior on scale { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }
        Matiere { anchors.fill: parent; genre: "rien"; rayon: 19; survol: zoneNu.containsMouse }
        Icone { anchors.centerIn: parent; taille: 20; nom: nu.icone; couleur: nu.allume ? Theme.violet : Theme.doux }
        MouseArea { id: zoneNu; anchors.fill: parent; hoverEnabled: true; onClicked: nu.active() }
    }
    component Bosse: Item {
        id: bosse
        property string icone: ""
        property bool plein: false
        signal active()
        width: plein ? 62 : 46; height: width
        scale: zoneBosse.pressed ? 0.94 : 1
        Behavior on scale { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }
        Matiere { anchors.fill: parent; genre: bosse.plein ? "violet" : ""; rayon: width / 2; survol: zoneBosse.containsMouse; presse: zoneBosse.pressed }
        Icone { anchors.centerIn: parent; taille: bosse.plein ? 28 : 21; nom: bosse.icone; couleur: bosse.plein ? Theme.surViolet : Theme.texte }
        MouseArea { id: zoneBosse; anchors.fill: parent; hoverEnabled: true; onClicked: bosse.active() }
    }

    // ----- la tête -----
    Barres { x: -surface.bord; y: -surface.bord; width: surface.width; height: 236; nombre: 56; large: true; opacity: surface.ouverture > 0.55 ? 0.2 : 0; bas: Theme.violetSombre; haut: "#22ffffff" }
    Item {
        id: tete
        y: -2
        width: parent.width; height: 204
        Pochette {
            id: disque
            width: 204; height: 204; rayon: 24; ombre: true
            source: Musique.pochette
            scale: zoneDisque.pressed ? 0.98 : 1
            Behavior on scale { NumberAnimation { duration: Theme.court } }
            MouseArea { id: zoneDisque; anchors.fill: parent; onClicked: surface.page() }
        }
        Column {
            x: 204 + 26
            width: parent.width - x
            Texte { width: parent.width; text: Musique.titre; font.pixelSize: 31; font.weight: Font.Light }
            Item { width: 1; height: 3 }
            Texte { width: parent.width; text: Musique.artiste; color: Theme.doux; font.pixelSize: 16 }
            Item { width: 1; height: 13 }
            // L'avancement : une gorge fine que l'on tire. Une radio n'a pas de durée : rien à tirer.
            Item {
                id: avancee
                width: parent.width; height: 18
                readonly property real part: Musique.duree > 0 ? Math.max(0, Math.min(1, tire.pressed ? tire.part : Musique.position / Musique.duree)) : 0
                opacity: Musique.duree > 0 ? 1 : 0.4
                Matiere { y: 5.5; width: parent.width; height: 7; rayon: 3.5; genre: "creux"; petit: true }
                Rectangle { y: 5.5; width: Math.max(7, avancee.part * parent.width); height: 7; radius: 3.5; visible: avancee.part > 0
                    gradient: Gradient { orientation: Gradient.Horizontal; GradientStop { position: 0; color: Theme.violetRelief[1] } GradientStop { position: 1; color: Theme.violetRelief[0] } } }
                Matiere { visible: Musique.duree > 0; x: avancee.part * (parent.width - 18); width: 18; height: 18; rayon: 9; genre: "plein"; petit: true }
                MouseArea {
                    id: tire
                    property real part: 0
                    anchors.fill: parent; anchors.topMargin: -6; anchors.bottomMargin: -6
                    enabled: Musique.duree > 0
                    preventStealing: true
                    onPressed: mouse => part = mouse.x / width
                    onPositionChanged: mouse => part = Math.max(0, Math.min(1, mouse.x / width))
                    onReleased: Musique.aller(part * Musique.duree)
                }
            }
            Item {
                width: parent.width; height: 20
                Texte { y: 3; text: Regles.temps(tire.pressed ? tire.part * Musique.duree : Musique.position); color: Theme.doux; font.family: Theme.chiffres; font.pixelSize: 13 }
                Texte { y: 3; anchors.right: parent.right; visible: Musique.duree > 0; text: Regles.temps(Musique.duree); color: Theme.doux; font.family: Theme.chiffres; font.pixelSize: 13 }
            }
        }
        Row {
            x: 204 + 26; anchors.bottom: parent.bottom
            spacing: 15
            Nu { icone: "aleatoire"; allume: Musique.aleatoire; onActive: Musique.melanger(); anchors.verticalCenter: parent.verticalCenter }
            Bosse { icone: "precedent"; onActive: Musique.agir("precedent"); anchors.verticalCenter: parent.verticalCenter }
            Bosse { icone: Musique.joue ? "pause" : "lire"; plein: true; onActive: Musique.basculer() }
            Bosse { icone: "suivant"; onActive: Musique.agir("suivant"); anchors.verticalCenter: parent.verticalCenter }
            Nu {
                icone: "repeter"; allume: Musique.repetition !== "off"; onActive: Musique.repeter(); anchors.verticalCenter: parent.verticalCenter
                Texte { visible: Musique.repetition === "one"; x: 27; y: 4; text: "1"; color: Theme.violet; font.family: Theme.chiffres; font.pixelSize: 11 }
            }
        }
        // Le bureau animé, en un appui.
        Nu { anchors.right: parent.right; anchors.bottom: parent.bottom; anchors.bottomMargin: 12; icone: "spectre"; allume: Musique.anime; onActive: Musique.basculerAnime() }
    }

    // ----- où elle joue -----
    Row {
        id: lieux
        y: tete.y + tete.height + 22
        width: parent.width
        spacing: 10
        Repeater {
            model: surface.rangs
            Item {
                id: lieu
                required property int modelData
                readonly property var e: Musique.vue && Musique.vue.enceintes[modelData] || null
                readonly property bool ici: Musique.vue !== null && Musique.vue.joue === modelData
                readonly property bool la: e !== null && e.present && e.etat !== "indisponible"
                readonly property bool enRoute: e !== null && Musique.enRoute !== "" && Musique.enRoute === Regles.cle(e)
                readonly property string mot: ici ? (Musique.joue ? "En lecture" : "En pause") : enRoute ? "En route" : ""
                width: (lieux.width - 10 * (surface.rangs.length - 1)) / Math.max(1, surface.rangs.length)
                height: 58
                opacity: la || ici ? 1 : 0.45
                scale: zoneLieu.pressed && !ici ? 0.97 : 1
                Behavior on scale { NumberAnimation { duration: Theme.court; easing.type: Theme.courbe } }
                Matiere { anchors.fill: parent; rayon: 20; genre: lieu.ici ? "violet" : ""; survol: zoneLieu.containsMouse; presse: zoneLieu.pressed && !lieu.ici }
                Icone { x: 16; anchors.verticalCenter: parent.verticalCenter; taille: 21; nom: lieu.e ? Regles.ICONES[lieu.e.genre] : ""; couleur: lieu.ici ? Theme.surViolet : Theme.texte }
                Column {
                    x: 48; width: parent.width - x - 10; anchors.verticalCenter: parent.verticalCenter
                    Texte { width: parent.width; text: lieu.e ? lieu.e.nom : ""; font.pixelSize: 15; font.weight: Font.Medium; color: lieu.ici ? Theme.surViolet : Theme.texte }
                    Texte { visible: text !== ""; width: parent.width; text: lieu.mot; font.pixelSize: 13; color: lieu.ici ? Theme.surViolet : Theme.doux }
                }
                MouseArea { id: zoneLieu; anchors.fill: parent; hoverEnabled: true; enabled: lieu.la && !lieu.ici; onClicked: Musique.deplacer(lieu.modelData) }
            }
        }
    }
    Texte { id: avis; y: lieux.y + 58 + 12; width: parent.width; visible: Musique.avis !== ""; text: Musique.avis; color: Theme.doux; font.pixelSize: 14; horizontalAlignment: Text.AlignHCenter }

    // ----- la suite -----
    Column {
        y: lieux.y + 58 + 10 + (avis.visible ? 34 : 0)
        width: parent.width
        Repeater {
            model: Musique.suite
            Item {
                id: titreSuivant
                required property var modelData
                property string image: ""
                Component.onCompleted: {
                    if (Theme.demo) image = Demo._pochette(modelData.image);
                    else if (modelData.image) Musique.image({ image: modelData.image }, source => { if (titreSuivant) titreSuivant.image = source; });
                }
                width: parent.width; height: 52
                Pochette { width: 38; height: 38; rayon: 10; source: titreSuivant.image; anchors.verticalCenter: parent.verticalCenter }
                Column {
                    x: 52; width: parent.width - x - 60; anchors.verticalCenter: parent.verticalCenter
                    Texte { width: parent.width; text: titreSuivant.modelData.nom; font.pixelSize: 15 }
                    Texte { width: parent.width; text: titreSuivant.modelData.artiste; color: Theme.doux; font.pixelSize: 13 }
                }
                Texte { anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter; text: titreSuivant.modelData.duree ? Regles.temps(titreSuivant.modelData.duree) : ""; color: Theme.doux; font.family: Theme.chiffres; font.pixelSize: 13 }
            }
        }
    }
}
