import QtQuick
import qs
import qs.composants
import qs.services

// Le volet d'Igor, sous l'œil : lui parler (dans un fil de discussion, le même que sur le téléphone), vos fils,
// la pièce, le téléphone, cette machine, les notifications gardées.
// Tout texte venu d'Igor, d'un fil ou d'une notification est affiché tel quel, en texte brut (composant Texte).
Panneau {
    id: volet
    readonly property bool conversation: Fils.vue !== ""      // un fil ou la liste des fils : toute la hauteur
    readonly property bool enFil: Fils.vue === "fil"
    readonly property bool enListe: Fils.vue === "liste"
    readonly property real hauteurVoulue: tete.height + 12 + colonne.height + 2 * bord + 8

    onOuvertChanged: {
        if (!ouvert) return;
        Reseau.rafraichir();
        Maison.rafraichir();
        if (Bureau.amorce !== "") { var t = Bureau.amorce; Bureau.amorce = ""; Fils.demander(t); }
        champVoulu().prendre();
    }
    function champVoulu() { return enFil ? reponse : enListe ? recherche : question; }
    readonly property string vue: Fils.vue
    onVueChanged: { if (enListe) recherche.vider(); if (ouvert) champVoulu().prendre(); }

    function depuis(ms) {
        if (ms === null || ms === undefined) return "";
        // En démonstration, les heures sont des écarts (négatifs) par rapport à « maintenant ».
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
        Oeil { id: oeil; x: 2; anchors.verticalCenter: parent.verticalCenter; taille: 22; pense: Fils.occupe; ecoute: Voix.ecoute; couleur: Igor.present && !Igor.relie ? Theme.doux : Theme.rouge }
        Texte { anchors.left: oeil.right; anchors.leftMargin: 12; anchors.verticalCenter: parent.verticalCenter; text: Theme.marque; color: Theme.marqueCouleur; font.family: Theme.marquePolice; font.pixelSize: 22; font.weight: Theme.marqueGraisse; font.letterSpacing: 22 * Theme.marqueInterlettrage }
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
                onValide: t => { vider(); Fils.demander(t); }
                onVoixDebut: Voix.debut()
                onVoixFin: { Voix.fin(); prendre(); }
            }
            // Les fils de discussion : reprendre celui en cours, ou les voir tous (les mêmes que sur le téléphone).
            Row {
                visible: Igor.relie
                x: 4
                spacing: 18
                // Un PC borné n'a pas les fils : il reste la conversation en cours, sans liste.
                Lien { visible: Fils.messages.count > 0; texte: Fils.sansFils ? "Reprendre la conversation" : "Reprendre le fil"; onActive: Fils.montrer() }
                Lien { visible: !Fils.sansFils; texte: "Vos fils"; onActive: Fils.voirListe() }
                Lien { visible: Fils.messages.count > 0; texte: Fils.sansFils ? "Vider l'écran" : "Nouveau fil"; onActive: Fils.nouveau() }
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
            // (à droite du titre : « Toute la maison », qui ouvre la fenêtre Maison si elle est installée)
            Item {
                visible: Maison.grille.length > 0
                width: parent.width; height: titrePiece.height
                Etiquette { id: titrePiece; text: "La pièce" + (Maison.nom !== "" ? " · " + Maison.nom : ""); topPadding: 4; x: 2; width: Math.min(implicitWidth, parent.width - (toute.visible ? toute.width + 12 : 0) - 2) }
                Item {
                    id: toute
                    visible: Fenetre.presente
                    anchors.right: parent.right; anchors.rightMargin: 2
                    anchors.verticalCenter: titrePiece.verticalCenter; anchors.verticalCenterOffset: 2
                    width: motToute.implicitWidth + 20; height: 22
                    opacity: zoneToute.pressed ? 0.6 : 1
                    Texte { id: motToute; anchors.verticalCenter: parent.verticalCenter; text: "Toute la maison"; font.pixelSize: 13; color: zoneToute.containsMouse ? Theme.texte : Theme.doux }
                    Icone { anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter; taille: 13; nom: "chevron"; couleur: zoneToute.containsMouse ? Theme.texte : Theme.doux }
                    MouseArea { id: zoneToute; anchors.fill: parent; anchors.margins: -6; hoverEnabled: true; onClicked: { Bureau.fermer(); Fenetre.ouvrir(0); } }
                }
            }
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
                visible: Energie.batterie || disque || Systeme.courante >= 0 || Systeme.majActive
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
                // Les mises à jour : ce que dit le relevé quotidien, et le bouton qui ouvre un terminal sur « igor-maj »
                // (rien ne s'installe d'ici : la commande montre ce qui change, puis le système demande le mot de passe).
                Ligne {
                    visible: Systeme.majActive
                    width: parent.width
                    point: Systeme.majDisponibles ? "ambre" : ""
                    titre: Systeme.majTitre
                    detail: Systeme.majDetail
                    Bouton {
                        texte: "Mettre à jour"
                        ton: Systeme.majDisponibles ? "or" : ""
                        anchors.verticalCenter: parent.verticalCenter
                        onActive: { Systeme.mettreAJour(); if (!Theme.demo) Bureau.fermer(); }
                    }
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

    // ----- un fil de discussion -----
    Item {
        id: echange
        anchors.top: tete.bottom; anchors.topMargin: 12
        anchors.bottom: parent.bottom
        anchors.left: parent.left; anchors.right: parent.right
        opacity: volet.enFil ? 1 : 0
        visible: opacity > 0.001
        Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }

        Item {
            id: enTete
            width: parent.width; height: 20
            Lien { icone: "retour"; texte: "Le volet"; onActive: Fils.revenir() }
            Row {
                anchors.right: parent.right
                spacing: 18
                Lien { visible: !Fils.sansFils; texte: "Vos fils"; inerte: Fils.occupe; onActive: Fils.voirListe() }
                Lien { texte: Fils.sansFils ? "Vider l'écran" : "Nouveau fil"; inerte: Fils.occupe || Fils.charge; onActive: Fils.nouveau() }
            }
        }
        Column {
            id: surLeFil
            anchors.top: enTete.bottom; anchors.topMargin: 12
            width: parent.width
            spacing: 4
            Texte { visible: Fils.titre !== ""; width: parent.width; text: Fils.titre; font.pixelSize: 16; font.weight: Font.Medium }
            Texte {
                visible: Fils.code
                width: parent.width; wrapMode: Text.WordWrap; elide: Text.ElideNone
                color: Theme.muet; font.pixelSize: 12
                text: "Fil d'Igor Code : il travaille sur son serveur. Rien ne s'exécute sur cette machine."
            }
            Texte {
                visible: Fils.avant > 0
                width: parent.width; wrapMode: Text.WordWrap; elide: Text.ElideNone
                color: Theme.muet; font.pixelSize: 12
                text: Fils.avant + (Fils.avant > 1 ? " messages plus anciens sont" : " message plus ancien est") + " à lire sur le téléphone ou le site."
            }
            Texte {
                visible: Fils.sansFils
                width: parent.width; wrapMode: Text.WordWrap; elide: Text.ElideNone
                color: Theme.muet; font.pixelSize: 12
                text: Fils.phraseSansFils
            }
            Texte {
                visible: Fils.messages.count === 0 && !Fils.charge && !Fils.sansFils
                width: parent.width; wrapMode: Text.WordWrap; elide: Text.ElideNone
                color: Theme.doux; font.pixelSize: 13
                text: "Un nouveau fil. Vous le retrouverez sur le téléphone."
            }
        }
        ListView {
            id: fil
            anchors.top: surLeFil.bottom; anchors.topMargin: 10
            anchors.bottom: pied.top; anchors.bottomMargin: 12
            width: parent.width
            clip: true
            spacing: 14
            verticalLayoutDirection: ListView.BottomToTop
            boundsBehavior: Flickable.StopAtBounds
            model: Fils.messages
            // le plus récent en bas : la liste est lue à l'envers
            delegate: Item {
                id: bulle
                required property int index
                readonly property var message: Fils.messages.get(Fils.messages.count - 1 - index)
                readonly property bool moi: message ? message.moi : false
                readonly property string texte: message ? message.texte : ""
                readonly property string etapes: message ? message.etapes : ""
                readonly property bool enCours: Fils.occupe && index === 0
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
                // ce qu'Igor répond : l'œil, les étapes (ce qu'il a fait), puis le texte, brut
                Oeil { visible: !bulle.moi; y: 2; taille: 18; pense: bulle.enCours }
                Column {
                    id: recu
                    visible: !bulle.moi
                    x: 32
                    width: parent.width - 32
                    spacing: 6
                    Texte {
                        visible: bulle.etapes !== ""
                        width: parent.width
                        text: bulle.etapes
                        wrapMode: Text.Wrap; elide: Text.ElideNone
                        color: Theme.muet; font.pixelSize: 12; lineHeight: 1.25
                    }
                    Texte {
                        width: parent.width
                        visible: !(bulle.moi || (bulle.texte === "" && bulle.etapes !== "" && !bulle.enCours))
                        text: bulle.moi ? "" : (bulle.texte === "" ? "…" : bulle.texte)
                        wrapMode: Text.Wrap; elide: Text.ElideNone
                        font.pixelSize: 14
                        lineHeight: 1.3
                        color: bulle.message && bulle.message.erreur ? Theme.ambreClair : Theme.texte
                    }
                }
            }
        }
        Column {
            id: pied
            anchors.bottom: parent.bottom
            width: parent.width
            spacing: 10
            Texte { visible: Fils.avis !== "" && volet.enFil; width: parent.width; wrapMode: Text.WordWrap; elide: Text.ElideNone; text: Fils.avis; color: Theme.ambreClair; font.pixelSize: 13; x: 2 }
            // pendant qu'Igor répond : ce qu'il fait, et le bouton pour l'arrêter
            Item {
                visible: Fils.occupe
                width: parent.width; height: 32
                Texte {
                    x: 2
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - arret.width - 14
                    text: Fils.etat !== "" ? Fils.etat : "Igor répond…"
                    color: Theme.doux; font.pixelSize: 13
                }
                Bouton { id: arret; anchors.right: parent.right; texte: "Arrêter"; ton: "rouge"; onActive: Fils.arreter() }
            }
            Champ {
                id: reponse
                width: parent.width
                invite: Voix.ecoute ? "Igor écoute…" : Fils.charge ? "Un instant…" : Fils.occupe ? "Igor répond…" : Fils.messages.count === 0 ? "Écrivez à Igor…" : "Répondre…"
                actif: !Fils.occupe && !Fils.charge && Igor.present
                micro: Voix.possible || Voix.etat !== ""
                ecoute: Voix.ecoute
                onValide: t => { vider(); Fils.demander(t); }
                onVoixDebut: Voix.debut()
                onVoixFin: { Voix.fin(); prendre(); }
            }
        }
    }

    // ----- vos fils : les plus récents, ou ceux qui répondent à la recherche -----
    Item {
        id: liste
        anchors.top: tete.bottom; anchors.topMargin: 12
        anchors.bottom: parent.bottom
        anchors.left: parent.left; anchors.right: parent.right
        opacity: volet.enListe ? 1 : 0
        visible: opacity > 0.001
        Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }

        Item {
            id: enTeteListe
            width: parent.width; height: 20
            Lien { icone: "retour"; texte: "Le volet"; onActive: Fils.revenir() }
            Lien { anchors.right: parent.right; texte: "Nouveau fil"; onActive: Fils.nouveau() }
        }
        Champ {
            id: recherche
            anchors.top: enTeteListe.bottom; anchors.topMargin: 12
            width: parent.width
            invite: "Chercher dans vos fils…"
            icone: "chevron"
            actif: Igor.present
            onTexteChanged: if (volet.enListe) Fils.lister(texte)
            onValide: t => { if (Fils.liste.length > 0) Fils.ouvrir(Fils.liste[0].id); }
        }
        Etiquette {
            id: titreListe
            anchors.top: recherche.bottom; anchors.topMargin: 16
            x: 2
            text: recherche.vide ? "Vos fils" : "Trouvés"
        }
        Texte {
            anchors.top: titreListe.bottom; anchors.topMargin: 12
            visible: Fils.liste.length === 0
            width: parent.width; wrapMode: Text.WordWrap; elide: Text.ElideNone
            color: Theme.doux; font.pixelSize: 13; x: 2
            text: Fils.avis !== "" ? Fils.avis : !Theme.demo && !Fils.listeDemandee ? "Un instant…" : recherche.vide ? "Aucun fil pour l'instant. Écrivez à Igor : le premier message en ouvre un." : "Aucun fil ne répond à cette recherche."
        }
        ListView {
            anchors.top: titreListe.bottom; anchors.topMargin: 8
            anchors.bottom: parent.bottom
            width: parent.width
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            model: Fils.liste
            delegate: Item {
                id: rangFil
                required property var modelData
                required property int index
                width: ListView.view.width
                height: 58
                Rectangle { anchors.fill: parent; radius: 16; color: "white"; opacity: zoneFil.containsMouse ? 0.06 : 0; Behavior on opacity { NumberAnimation { duration: Theme.court } } }
                Rectangle { visible: rangFil.index > 0; x: 12; width: parent.width - 24; height: 1; color: Theme.ligne }
                Texte {
                    id: quand
                    width: Math.ceil(implicitWidth) + 1
                    x: Math.round(parent.width - width - 12)
                    y: 11
                    horizontalAlignment: Text.AlignRight
                    elide: Text.ElideNone
                    text: rangFil.modelData.enCours ? "en cours" : volet.depuis(rangFil.modelData.maj)
                    color: rangFil.modelData.enCours ? Theme.ambreClair : Theme.muet
                    font.pixelSize: 12
                }
                Texte {
                    x: 12; y: 9
                    width: parent.width - 24 - quand.width - 10
                    text: (rangFil.modelData.epingle ? "• " : "") + rangFil.modelData.titre
                    font.weight: Font.Medium
                }
                Texte {
                    x: 12; y: 31
                    width: parent.width - 24
                    text: rangFil.modelData.code ? "Igor Code" + (rangFil.modelData.extrait !== "" ? " · " + rangFil.modelData.extrait : "") : rangFil.modelData.extrait
                    color: Theme.doux; font.pixelSize: 13
                }
                MouseArea { id: zoneFil; anchors.fill: parent; hoverEnabled: true; onClicked: Fils.ouvrir(rangFil.modelData.id) }
            }
        }
    }

    // Un petit lien en texte (« Vos fils », « Nouveau fil »), avec un pictogramme éventuel.
    component Lien: Item {
        id: lien
        property string texte: ""
        property string icone: ""
        property bool inerte: false
        signal active()
        width: rangLien.width; height: rangLien.height
        opacity: inerte ? 0.4 : zoneLien.containsMouse ? 1 : 0.75
        Row {
            id: rangLien
            spacing: 6
            Icone { visible: lien.icone !== ""; nom: lien.icone; taille: 16; couleur: Theme.doux; anchors.verticalCenter: parent.verticalCenter }
            Texte { text: lien.texte; color: Theme.doux; font.pixelSize: 13 }
        }
        MouseArea { id: zoneLien; anchors.fill: parent; anchors.margins: -6; hoverEnabled: true; enabled: !lien.inerte; onClicked: lien.active() }
    }
}
