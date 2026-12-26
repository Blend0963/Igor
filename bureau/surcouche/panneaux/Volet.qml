import QtQuick
import qs
import qs.composants
import qs.services

// Le volet d'Igor, sous l'œil : lui parler, la pièce, le téléphone, cette machine, les notifications gardées.
// Tout texte venu d'Igor ou d'une notification est affiché tel quel, en texte brut.
Panneau {
    id: volet
    readonly property bool conversation: Igor.fil.count > 0
    readonly property real hauteurVoulue: tete.height + 12 + colonne.height + 2 * bord + 8

    onOuvertChanged: {
        if (!ouvert) return;
        Reseau.rafraichir();
        Maison.rafraichir();
        if (Bureau.amorce !== "") { var t = Bureau.amorce; Bureau.amorce = ""; Igor.demander(t); }
        (conversation ? reponse : question).prendre();
    }
    onConversationChanged: if (ouvert) (conversation ? reponse : question).prendre()

    function depuis(ms) {
        if (ms === null || ms === undefined) return "";
        var s = Math.max(0, Math.round((Igor.maintenant - ms) / 1000));
        if (s < 90) return "à l'instant";
        if (s < 3600) return "il y a " + Math.round(s / 60) + " min";
        if (s < 86400) return "il y a " + Math.round(s / 3600) + " h";
        return "il y a " + Math.round(s / 86400) + " j";
    }
    readonly property var sonneries: ({ normal: "sonnerie", vibreur: "vibreur", silencieux: "silencieux" })

    // ----- l'en-tête -----
    Item {
        id: tete
        width: parent.width; height: 38
        Oeil { id: oeil; x: 2; anchors.verticalCenter: parent.verticalCenter; taille: 22; pense: Igor.occupe; ecoute: Voix.ecoute; couleur: Igor.present && !Igor.relie ? Theme.doux : Theme.rouge }
        Texte { anchors.left: oeil.right; anchors.leftMargin: 12; anchors.verticalCenter: parent.verticalCenter; text: "Igor"; font.pixelSize: 26; font.weight: Font.Light }
        Row {
            visible: Igor.present
            anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
            spacing: 12
            Texte { text: "Concentration"; color: Theme.doux; font.pixelSize: 13; anchors.verticalCenter: parent.verticalCenter }
            Interrupteur { allume: Igor.concentration; onBascule: Igor.concentrer(!Igor.concentration); anchors.verticalCenter: parent.verticalCenter }
        }
    }

    // ----- l'accueil -----
    Flickable {
        id: accueil
        anchors.top: tete.bottom; anchors.topMargin: 12
        anchors.bottom: parent.bottom
        anchors.left: parent.left; anchors.right: parent.right
        anchors.leftMargin: -volet.bord; anchors.rightMargin: -volet.bord      // la place des reliefs
        contentHeight: colonne.height + 8
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        opacity: volet.conversation ? 0 : 1
        visible: opacity > 0.001
        Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }

        Column {
            id: colonne
            x: volet.bord
            width: accueil.width - 2 * volet.bord
            spacing: 16

            Champ {
                id: question
                width: parent.width
                invite: Voix.ecoute ? "Igor écoute…" : Igor.present ? "Demandez à Igor…" : "Igor n'est pas là"
                actif: Igor.present
                micro: Voix.possible || Voix.etat !== ""
                ecoute: Voix.ecoute
                onValide: t => { vider(); Igor.demander(t); }
                onVoixDebut: Voix.debut()
                onVoixFin: { Voix.fin(); prendre(); }
            }
            Texte {
                visible: !Igor.present
                width: parent.width
                wrapMode: Text.WordWrap
                color: Theme.doux; font.pixelSize: 13
                text: "Le service d'Igor ne tourne pas sur cette machine. Le reste du bureau marche sans lui."
            }
            Texte {
                visible: Igor.present && !Igor.relie
                width: parent.width
                wrapMode: Text.WordWrap
                color: Theme.doux; font.pixelSize: 13
                text: Igor.present ? Igor.etat.ligne || "" : ""
            }

            // la pièce : un appui bascule ; pour une lampe ou un volet, la glissière vient dessous
            // (un appui maintenu ou un clic droit la montre sans rien basculer)
            Etiquette { visible: Maison.grille.length > 0; text: "La pièce" + (Maison.nom !== "" ? " · " + Maison.nom : ""); topPadding: 4; x: 2 }
            Grid {
                id: piece
                visible: Maison.grille.length > 0
                width: parent.width
                columns: 3
                spacing: 12
                readonly property real pas: (width - 24) / 3
                readonly property bool longs: Maison.grille.some(t => t.nom.length > 11)
                Repeater {
                    model: Maison.grille
                    Tuile {
                        required property var modelData
                        width: piece.pas
                        grande: piece.longs
                        icone: Maison.pictos[modelData.type] || ""
                        nom: modelData.nom
                        detail: modelData.texte
                        allumee: modelData.actif
                        inerte: !modelData.commandable
                        attend: Maison.occupee === modelData.id
                        choisie: Maison.reglee === modelData.id
                        onActive: { Maison.basculer(modelData.id); if (Maison.reglable(modelData)) Maison.reglee = modelData.id; }
                        onAppuiLong: if (Maison.reglable(modelData)) Maison.reglee = Maison.reglee === modelData.id ? "" : modelData.id
                    }
                }
            }
            Item {
                id: reglage
                readonly property var tuile: Maison.reglee === "" ? null : Maison.trouver(Maison.reglee)
                visible: Maison.grille.length > 0 && Maison.reglable(tuile)
                width: parent.width; height: 34
                Texte {
                    id: nomRegle
                    x: 4; width: 104
                    anchors.verticalCenter: parent.verticalCenter
                    text: reglage.tuile ? reglage.tuile.nom : ""
                    color: Theme.doux; font.pixelSize: 13
                }
                Glissiere {
                    anchors.left: nomRegle.right; anchors.leftMargin: 10
                    anchors.right: parent.right; anchors.rightMargin: 2
                    icone: reglage.tuile ? (Maison.pictos[reglage.tuile.type] || "") : ""
                    valeur: reglage.tuile && reglage.tuile.valeur !== null ? reglage.tuile.valeur / 100 : 0
                    onRegle: v => { if (reglage.tuile) Maison.regler(reglage.tuile.id, v * 100); }
                }
            }
            Texte { visible: Maison.avis !== "" && Maison.grille.length > 0; width: parent.width; wrapMode: Text.WordWrap; elide: Text.ElideNone; text: Maison.avis; color: Theme.ambreClair; font.pixelSize: 13; x: 2 }

            // le téléphone
            Etiquette { visible: Igor.telephone !== null; text: "Téléphone"; topPadding: 4; x: 2 }
            Carte {
                visible: Igor.telephone !== null
                width: parent.width
                ecart: 4
                Ligne {
                    width: parent.width
                    filet: false
                    point: Igor.telephone && Igor.telephone.joignable ? "vert" : "eteint"
                    titre: !Igor.telephone ? "" : Igor.telephone.sonne ? "Il sonne" : Igor.telephone.joignable ? "Joignable" : "Injoignable"
                    detail: {
                        var t = Igor.telephone;
                        if (!t) return "";
                        var morceaux = [];
                        if (t.vuA !== null) morceaux.push("vu " + volet.depuis(t.vuA));
                        if (t.sonnerie && volet.sonneries[t.sonnerie]) morceaux.push(volet.sonneries[t.sonnerie]);
                        if (t.attente) morceaux.push("sonnera à son retour");
                        return morceaux.join(" · ");
                    }
                    droite: Igor.telephone && Igor.telephone.batterie !== null ? Igor.telephone.batterie + " %" + (Igor.telephone.enCharge ? ", en charge" : "") : ""
                }
                Row {
                    spacing: 8
                    Bouton {
                        texte: Igor.telephone && Igor.telephone.sonne ? "Arrêter la sonnerie" : "Faire sonner"
                        ton: Igor.telephone && Igor.telephone.sonne ? "or" : ""
                        actif: !Igor.sonnerieEnCours
                        onActive: Igor.telephone && Igor.telephone.sonne ? Igor.silence() : Igor.sonner()
                    }
                }
                Texte { visible: Igor.avis !== ""; width: parent.width; wrapMode: Text.WordWrap; text: Igor.avis; color: Theme.ambreClair; font.pixelSize: 13; topPadding: 6 }
            }

            // cette machine
            Etiquette { visible: machine.visible; text: "Cette machine"; topPadding: 4; x: 2 }
            Carte {
                id: machine
                readonly property bool disque: Igor.machine !== null && typeof Igor.machine.disqueTotal === "number" && Igor.machine.disqueTotal > 0 && typeof Igor.machine.disqueLibre === "number"
                readonly property real plein: disque ? 1 - Igor.machine.disqueLibre / Igor.machine.disqueTotal : 0
                visible: Energie.batterie || disque || Systeme.courante >= 0
                width: parent.width
                ecart: 8
                Row {
                    visible: Energie.batterie || machine.disque
                    width: parent.width
                    spacing: 24
                    Column {
                        visible: Energie.batterie
                        width: machine.disque ? (parent.width - 24) / 2 : parent.width
                        Texte { text: "Batterie · " + Energie.pourcent + " %" + (Energie.enCharge ? " · en charge" : ""); color: Theme.doux; font.pixelSize: 13 }
                        Item { width: 1; height: 7 }
                        Jauge { width: parent.width; part: Energie.pourcent / 100 }
                    }
                    Column {
                        visible: machine.disque
                        width: Energie.batterie ? (parent.width - 24) / 2 : parent.width
                        Texte { text: "Disque · " + Math.round(machine.plein * 100) + " %"; color: Theme.doux; font.pixelSize: 13 }
                        Item { width: 1; height: 7 }
                        Jauge { width: parent.width; part: machine.plein }
                    }
                }
                // La version du système qui tourne, et combien sont gardées (on y revient au démarrage).
                Ligne {
                    visible: Systeme.courante >= 0
                    width: parent.width
                    filet: false
                    titre: "Version " + Systeme.courante + " du système"
                    detail: Systeme.quand === "" ? "" : "mise en place " + Systeme.quand
                    Etiquette { text: "En service"; color: Theme.vertClair; font.pixelSize: 11; font.letterSpacing: 1.5; anchors.verticalCenter: parent.verticalCenter }
                }
                Texte {
                    visible: Systeme.courante >= 0 && Systeme.gardees > 1
                    width: parent.width
                    wrapMode: Text.WordWrap; elide: Text.ElideNone
                    color: Theme.muet; font.pixelSize: 12
                    text: Systeme.gardees + " versions gardées. Pour revenir en arrière : au démarrage, choisir une version d'avant."
                }
            }

            // les notifications gardées
            Item {
                visible: Notifs.toutes.length > 0
                width: parent.width; height: 22
                Etiquette { text: "Notifications"; x: 2; anchors.bottom: parent.bottom }
                Texte {
                    anchors.right: parent.right; anchors.rightMargin: 2; anchors.bottom: parent.bottom
                    text: "Tout effacer"; font.pixelSize: 13
                    color: zoneEffacer.containsMouse ? Theme.texte : Theme.doux
                    MouseArea { id: zoneEffacer; anchors.fill: parent; anchors.margins: -6; hoverEnabled: true; onClicked: Notifs.toutFermer() }
                }
            }
            Carte {
                visible: Notifs.toutes.length > 0
                width: parent.width
                bordV: 6
                Repeater {
                    model: Notifs.toutes
                    Ligne {
                        required property var modelData
                        required property int index
                        width: parent.width
                        filet: index > 0
                        titre: modelData.summary || modelData.body || modelData.appName
                        detail: modelData.summary ? (modelData.appName || "") : ""
                    }
                }
            }
        }
    }

    // ----- l'indice de défilement : quand le contenu dépasse l'écran, un fondu en bas tant qu'il reste à lire,
    // et une barre fine à droite qui dit où l'on en est. Ni l'un ni l'autre ne prend les clics.
    Item {
        id: indice
        readonly property real cache: Math.max(0, accueil.contentHeight - accueil.height)      // ce qui ne tient pas
        readonly property bool utile: cache > 1 && !volet.conversation
        anchors.fill: accueil
        visible: accueil.visible && utile
        Rectangle {
            anchors.bottom: parent.bottom
            x: volet.bord - 4; width: parent.width - 2 * volet.bord + 8
            height: 44
            opacity: accueil.contentY < indice.cache - 4 ? 1 : 0
            Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }
            gradient: Gradient {
                GradientStop { position: 0; color: Qt.rgba(Theme.fond.r, Theme.fond.g, Theme.fond.b, 0) }
                GradientStop { position: 1; color: Qt.rgba(Theme.fond.r, Theme.fond.g, Theme.fond.b, 0.96) }
            }
        }
        Rectangle {
            x: parent.width - 9; width: 3; radius: 1.5
            height: Math.max(28, parent.height * parent.height / Math.max(1, accueil.contentHeight))
            y: indice.cache > 0 ? (parent.height - height) * Math.min(1, Math.max(0, accueil.contentY / indice.cache)) : 0
            color: Theme.doux
            opacity: 0.55
        }
    }

    // ----- la conversation -----
    Item {
        id: echange
        anchors.top: tete.bottom; anchors.topMargin: 12
        anchors.bottom: parent.bottom
        anchors.left: parent.left; anchors.right: parent.right
        opacity: volet.conversation ? 1 : 0
        visible: opacity > 0.001
        Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }

        Item {
            id: revenir
            width: rangRevenir.width; height: rangRevenir.height
            opacity: Igor.occupe ? 0.4 : zoneRevenir.containsMouse ? 1 : 0.75
            Row {
                id: rangRevenir
                spacing: 6
                Icone { nom: "retour"; taille: 16; couleur: Theme.doux; anchors.verticalCenter: parent.verticalCenter }
                Texte { text: "Revenir au volet"; color: Theme.doux; font.pixelSize: 13 }
            }
            MouseArea { id: zoneRevenir; anchors.fill: parent; anchors.margins: -6; hoverEnabled: true; onClicked: Igor.oublier() }
        }
        ListView {
            id: fil
            anchors.top: revenir.bottom; anchors.topMargin: 10
            anchors.bottom: reponse.top; anchors.bottomMargin: 16
            width: parent.width
            clip: true
            spacing: 14
            verticalLayoutDirection: ListView.BottomToTop
            boundsBehavior: Flickable.StopAtBounds
            model: Igor.fil
            // le plus récent en bas : la liste est lue à l'envers
            delegate: Item {
                id: bulle
                required property int index
                readonly property var message: Igor.fil.get(Igor.fil.count - 1 - index)
                readonly property bool moi: message ? message.moi : false
                readonly property string texte: message ? message.texte : ""
                width: fil.width
                height: moi ? dit.height : Math.max(22, recu.height)

                // ce que l'on a demandé : une bulle en gorge, à droite
                Item {
                    id: dit
                    visible: bulle.moi
                    anchors.right: parent.right
                    width: Math.min(texteDit.implicitWidth + 32, bulle.width * 0.86)
                    height: texteDit.height + 22
                    Matiere { anchors.fill: parent; genre: "creux"; rayon: 20 }
                    Texte { id: texteDit; x: 16; y: 11; width: parent.width - 32; text: bulle.moi ? bulle.texte : ""; wrapMode: Text.Wrap; elide: Text.ElideNone; font.pixelSize: 14 }
                }
                // ce qu'Igor répond : l'œil et le texte, brut
                Oeil { visible: !bulle.moi; y: 2; taille: 18; pense: Igor.occupe && bulle.index === 0 }
                Texte {
                    id: recu
                    visible: !bulle.moi
                    x: 32
                    width: parent.width - 32
                    text: bulle.moi ? "" : (bulle.texte === "" ? "…" : bulle.texte)
                    wrapMode: Text.Wrap; elide: Text.ElideNone
                    font.pixelSize: 14
                    lineHeight: 1.3
                    color: message && message.erreur ? Theme.ambreClair : Theme.texte
                }
            }
        }
        Champ {
            id: reponse
            anchors.bottom: parent.bottom
            width: parent.width
            invite: Voix.ecoute ? "Igor écoute…" : Igor.occupe ? "Igor répond…" : "Répondre…"
            actif: !Igor.occupe && Igor.present
            micro: Voix.possible || Voix.etat !== ""
            ecoute: Voix.ecoute
            onValide: t => { vider(); Igor.demander(t); }
            onVoixDebut: Voix.debut()
            onVoixFin: { Voix.fin(); prendre(); }
        }
    }
}
