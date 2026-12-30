import QtQuick
import qs
import qs.composants
import qs.services

// Le volet d'Igor, sous l'œil : lui écrire ou lui parler, les conversations, la pièce, le
// téléphone, le système, les notifications gardées (croquis 227).
// Tout texte venu d'Igor, d'un fil ou d'une notification est affiché tel quel, en texte brut (composant Texte).
Panneau {
    id: volet
    readonly property bool conversation: Fils.vue !== ""      // un fil ou la liste des fils : toute la hauteur
    readonly property bool enFil: Fils.vue === "fil"
    readonly property bool enListe: Fils.vue === "liste"
    readonly property real hauteurVoulue: tete.height + 16 + colonne.height + 2 * bord

    onOuvertChanged: {
        if (!ouvert) return;
        Reseau.rafraichir();
        Maison.rafraichir();
        Systeme.rafraichir();
        if (Bureau.amorce !== "") { var t = Bureau.amorce; Bureau.amorce = ""; Fils.demander(t); }
        champVoulu().prendre();
    }
    function champVoulu() { return enFil ? reponse : enListe ? recherche : question; }
    readonly property string vue: Fils.vue
    onVueChanged: { if (enListe) recherche.vider(); if (ouvert) champVoulu().prendre(); }

    // Un geste dans le volet (souris, défilement, frappe) : il ne revient pas à son accueil tout de suite.
    // Qt répète le survol à chaque image redessinée (le curseur qui clignote suffit) : seule une souris qui a bougé compte.
    HoverHandler {
        property point avant: Qt.point(-1, -1)
        onPointChanged: { var p = point.scenePosition; if (p.x === avant.x && p.y === avant.y) return; avant = Qt.point(p.x, p.y); Fils.activite(); }
    }
    Component.onDestruction: Fils.brouillon = false      // un écran débranché emporte son message commencé
    Binding { target: Fils; property: "brouillon"; value: volet.enFil && !reponse.vide }

    function depuis(ms) {
        if (ms === null || ms === undefined) return "";
        // En démonstration, les heures sont des écarts (négatifs) par rapport à « maintenant ».
        var s = Math.max(0, Math.round((Igor.maintenant - ms) / 1000));
        if (s < 90) return "À l'instant";
        if (s < 3600) return "Il y a " + Math.round(s / 60) + " min";
        if (s < 86400) return "Il y a " + Math.round(s / 3600) + " h";
        return "Il y a " + Math.round(s / 86400) + " j";
    }
    readonly property var sonneries: ({ normal: "Sonnerie", vibreur: "Vibreur", silencieux: "Silencieux" })

    // ----- l'en-tête -----
    Item {
        id: tete
        width: parent.width; height: 38
        Oeil { id: oeil; x: 2; anchors.verticalCenter: parent.verticalCenter; taille: 24; pense: Fils.occupe; ecoute: Voix.ecoute; parle: Voix.sonne; couleur: Igor.present && !Igor.relie ? Theme.doux : Theme.rouge }
        Texte { anchors.left: oeil.right; anchors.leftMargin: 13; anchors.verticalCenter: parent.verticalCenter; text: "Igor"; font.pixelSize: 21; font.weight: Font.Medium }
        Row {
            visible: Igor.present
            anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
            spacing: 12
            Texte { text: "Concentration"; color: Theme.doux; font.pixelSize: 15; anchors.verticalCenter: parent.verticalCenter }
            Interrupteur { allume: Igor.concentration; onBascule: Igor.concentrer(!Igor.concentration); anchors.verticalCenter: parent.verticalCenter }
        }
    }

    // ----- l'accueil -----
    Flickable {
        id: accueil
        Elan { vue: accueil }
        Bords { vue: accueil }
        anchors.top: tete.bottom
        anchors.bottom: parent.bottom; anchors.bottomMargin: -volet.bord
        anchors.left: parent.left; anchors.right: parent.right
        anchors.leftMargin: -volet.bord; anchors.rightMargin: -volet.bord      // on défile d'un bord à l'autre du verre
        contentHeight: 12 + colonne.height + volet.bord
        boundsBehavior: Flickable.StopAtBounds
        opacity: volet.conversation ? 0 : 1
        visible: opacity > 0.001
        Behavior on opacity { NumberAnimation { duration: Theme.moyen; easing.type: Theme.courbe } }

        Column {
            id: colonne
            x: volet.bord; y: 12
            width: accueil.width - 2 * volet.bord
            spacing: 0
            // Ce qui apparaît ou s'en va pousse le reste en douceur (jamais pendant que le volet s'ouvre).
            move: Transition { enabled: volet.ouverture === 1; NumberAnimation { property: "y"; duration: Theme.long_; easing.type: Theme.courbe } }

            // Une question dite qui n'a pas pu partir revient ici, à relire.
            Connections { target: Fils; function onAReprendre(texte) { var c = volet.conversation ? reponse : question; c.poser(c.texte === "" ? texte : c.texte + " " + texte); } }
            Champ {
                id: question
                width: parent.width
                invite: Voix.ecoute ? "Écoute en cours" : Igor.present ? "Message" : "Igor est hors ligne"
                actif: Igor.present
                separe: true
                micro: Voix.possible || Voix.etat !== ""
                ecoute: Voix.ecoute
                onValide: t => { Voix.couper(""); vider(); Fils.demander(t); }
                onVoixDebut: Voix.appui()
                onVoixFin: { Voix.relache(); prendre(); }
            }
            Texte { visible: Fils.avis !== ""; width: parent.width; topPadding: 8; leftPadding: 2; wrapMode: Text.WordWrap; elide: Text.ElideNone; text: Fils.avis; color: Theme.ambreClair; font.pixelSize: 13 }
            Texte {
                visible: !Igor.relie && text !== ""
                width: parent.width; leftPadding: 16
                wrapMode: Text.WordWrap; elide: Text.ElideNone
                color: Theme.doux; font.pixelSize: 14
                text: !Igor.present ? "Service d'Igor arrêté" : Igor.etat.ligne || ""
            }
            Item { width: 1; height: 8 }
            // Les conversations : celle en cours, ou toutes (les mêmes que sur le téléphone). Un ordinateur borné n'en a pas la
            // liste : il ne garde que celle qui est à l'écran.
            LigneListe { visible: Igor.relie && (Fils.aGeneral || Fils.occupe); width: parent.width; icone: "bulle"; nom: Fils.occupe && Fils.nom !== "" ? Fils.nom : "Conversation générale"; iconeDroite: "chevron"; onActive: Fils.montrer() }
            LigneListe { visible: Igor.relie && !Fils.sansFils; width: parent.width; icone: "pages"; nom: "Conversations"; iconeDroite: "chevron"; onActive: Fils.voirListe() }

            // la pièce : un appui bascule ; pour une lampe ou un volet, la glissière vient dessous
            // (un appui maintenu ou un clic droit la montre sans rien basculer)
            Groupe { visible: Maison.grille.length > 0; titre: Maison.nom !== "" ? Maison.nom : "Pièce"; geste: Fenetre.presente ? "Maison" : ""; onActive: { Bureau.fermer(); Fenetre.ouvrir(0); } }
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
                width: parent.width; height: 34 + 18
                opacity: visible ? 1 : 0
                Behavior on opacity { NumberAnimation { duration: Theme.long_ } }
                Texte {
                    id: nomRegle
                    x: 16; width: 92
                    anchors.verticalCenter: glisse.verticalCenter
                    text: reglage.tuile ? reglage.tuile.nom : ""
                    color: Theme.doux; font.pixelSize: 14
                }
                Glissiere {
                    id: glisse
                    y: 14
                    anchors.left: nomRegle.right; anchors.leftMargin: 10
                    anchors.right: parent.right
                    icone: reglage.tuile ? (Maison.pictos[reglage.tuile.type] || "") : ""
                    valeur: reglage.tuile && reglage.tuile.valeur !== null ? reglage.tuile.valeur / 100 : 0
                    onRegle: v => { if (reglage.tuile) Maison.regler(reglage.tuile.id, v * 100); }
                }
            }
            Texte { visible: Maison.avis !== "" && Maison.grille.length > 0; width: parent.width; topPadding: 8; leftPadding: 16; wrapMode: Text.WordWrap; elide: Text.ElideNone; text: Maison.avis; color: Theme.ambreClair; font.pixelSize: 14 }

            // le téléphone
            Groupe { visible: Igor.telephone !== null; titre: "Téléphone" }
            LigneListe {
                readonly property var t: Igor.telephone
                visible: t !== null
                width: parent.width; inerte: true
                height: 58
                icone: "mobile"
                nom: !t ? "" : t.sonne ? "Sonnerie en cours" : t.attente ? "Sonnerie programmée" : t.joignable ? "Joignable" : "Injoignable"
                detail: !t ? "" : t.sonnerie && volet.sonneries[t.sonnerie] ? volet.sonneries[t.sonnerie] : t.vuA !== null ? volet.depuis(t.vuA) : ""
                etat: t && t.batterie !== null ? t.batterie + " %" : ""
                Bouton {
                    anchors.verticalCenter: parent.verticalCenter
                    petit: true
                    texte: Igor.telephone && Igor.telephone.sonne ? "Arrêter" : "Faire sonner"
                    ton: Igor.telephone && Igor.telephone.sonne ? "or" : ""
                    actif: !Igor.sonnerieEnCours
                    onActive: Igor.telephone && Igor.telephone.sonne ? Igor.silence() : Igor.sonner()
                }
            }
            Texte { visible: Igor.avis !== ""; width: parent.width; topPadding: 4; leftPadding: 16; wrapMode: Text.WordWrap; elide: Text.ElideNone; text: Igor.avis; color: Theme.ambreClair; font.pixelSize: 14 }

            // le système : le disque, NixOS et son noyau, puis les mises à jour. « Vérifier » fait refaire le relevé par le
            // système ; « Installer » ouvre un terminal sur « igor-maj » (rien ne s'installe d'ici : la commande montre ce
            // qui change, puis le système demande le mot de passe).
            Groupe { visible: disque.visible || serveur.visible || nixos.visible || versions.visible; titre: "Système" }
            LigneListe {
                id: disque
                readonly property bool la: Igor.machine !== null && typeof Igor.machine.disqueTotal === "number" && Igor.machine.disqueTotal > 0 && typeof Igor.machine.disqueLibre === "number"
                visible: la
                width: parent.width; inerte: true
                icone: "machine"; nom: "Disque"
                etat: la ? Math.round(100 - 100 * Igor.machine.disqueLibre / Igor.machine.disqueTotal) + " %" : ""
            }
            // le serveur d'Igor : le service pose la question dans sa fenêtre, le volet s'efface devant elle
            LigneListe {
                id: serveur
                visible: Systeme.serveurMontre
                width: parent.width; inerte: true
                height: 58
                icone: "machine"; nom: Systeme.serveurNom
                detail: Systeme.serveurDetail
                Bouton {
                    visible: Systeme.serveurBouton
                    anchors.verticalCenter: parent.verticalCenter
                    petit: true
                    texte: "Installer"; ton: "or"
                    actif: !Systeme.serveurDemande
                    onActive: { Systeme.installerServeur(); if (!Theme.demo) Bureau.fermer(); }
                }
            }
            LigneListe {
                id: nixos
                visible: Systeme.nixos !== ""
                width: parent.width; inerte: true
                height: 58
                icone: "reglages"; nom: "NixOS " + Systeme.nixos
                detail: Systeme.noyau === "" ? "" : "Noyau Linux " + Systeme.noyau
            }
            LigneListe {
                id: versions
                visible: Systeme.courante >= 0 || Systeme.majActive
                width: parent.width; inerte: true
                height: 58
                icone: "relancer"
                nom: Systeme.majActive ? (Systeme.majDisponibles ? "Mises à jour" : Systeme.majTitre) : "Version " + Systeme.courante
                detail: Systeme.majActive ? Systeme.majDetail : Systeme.quand === "" ? "" : "Installée " + Systeme.quand
                Bouton {
                    visible: Systeme.majActive
                    anchors.verticalCenter: parent.verticalCenter
                    petit: true
                    texte: Systeme.majDisponibles ? "Installer" : Systeme.majVerifiable ? "Vérifier" : "Mettre à jour"
                    ton: Systeme.majDisponibles ? "or" : ""
                    actif: !Systeme.majVerifie
                    onActive: {
                        if (!Systeme.majDisponibles && Systeme.majVerifiable) { Systeme.verifier(); return; }
                        Systeme.mettreAJour();
                        if (!Theme.demo) Bureau.fermer();
                    }
                }
            }
            LigneListe {
                visible: Systeme.majActive && Systeme.courante >= 0
                width: parent.width; inerte: true
                height: 58
                icone: "coche"; nom: "Version " + Systeme.courante
                detail: Systeme.quand === "" ? "" : "Installée " + Systeme.quand
                etat: Systeme.gardees > 1 ? Systeme.gardees + " disponibles" : ""
            }

            // les notifications gardées
            Groupe { visible: Notifs.toutes.length > 0; titre: "Notifications"; geste: "Tout effacer"; onActive: Notifs.toutFermer() }
            Repeater {
                model: Notifs.toutes
                LigneListe {
                    required property var modelData
                    width: colonne.width; inerte: true
                    icone: modelData.picto || "cloche"
                    nom: modelData.summary || modelData.body || modelData.appName
                    etat: Notifs.heureDe(modelData)
                }
            }
        }
    }

    // ----- l'indice de défilement : quand le contenu dépasse l'écran, une barre fine à droite dit où l'on en est.
    // Elle ne prend pas les clics.
    Item {
        id: indice
        readonly property real cache: Math.max(0, accueil.contentHeight - accueil.height)      // ce qui ne tient pas
        readonly property bool utile: cache > 1 && !volet.conversation
        anchors.fill: accueil; anchors.topMargin: 12; anchors.bottomMargin: volet.bord
        visible: accueil.visible && utile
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
            Lien { icone: "retour"; texte: "Retour"; onActive: Fils.revenir() }
            Row {
                anchors.right: parent.right
                spacing: 18
                Lien { visible: !Fils.sansFils; texte: "Conversations"; inerte: Fils.occupe; onActive: Fils.voirListe() }
                Lien { visible: !Fils.general; texte: "Nouvelle conversation"; inerte: Fils.occupe || Fils.charge; onActive: Fils.nouveau() }
            }
        }
        Column {
            id: surLeFil
            anchors.top: enTete.bottom; anchors.topMargin: 12
            width: parent.width
            spacing: 4
            Texte { visible: Fils.nom !== ""; width: parent.width; text: Fils.nom; font.pixelSize: 16; font.weight: Font.Medium }
            Texte {
                visible: Fils.code && !Fils.general
                width: parent.width; wrapMode: Text.WordWrap; elide: Text.ElideNone
                color: Theme.muet; font.pixelSize: 12
                text: "Exécuté sur le serveur d'Igor Code"
            }
            Texte {
                visible: Fils.avant > 0 && !Fils.general
                width: parent.width; wrapMode: Text.WordWrap; elide: Text.ElideNone
                color: Theme.muet; font.pixelSize: 12
                text: Fils.avant + (Fils.avant > 1 ? " messages précédents non affichés" : " message précédent non affiché")
            }
            Texte {
                visible: Fils.sansFils
                width: parent.width; wrapMode: Text.WordWrap; elide: Text.ElideNone
                color: Theme.muet; font.pixelSize: 12
                text: Fils.phraseSansFils
            }
        }
        ListView {
            id: fil
            Elan { vue: fil }
            Bords { vue: fil }
            anchors.top: surLeFil.bottom; anchors.topMargin: 10
            anchors.bottom: pied.top; anchors.bottomMargin: 12
            width: parent.width
            spacing: 14
            verticalLayoutDirection: ListView.BottomToTop
            boundsBehavior: Flickable.StopAtBounds
            model: Fils.messages
            onContentYChanged: Fils.activite()
            // le plus récent en bas : la liste est lue à l'envers
            delegate: Item {
                id: bulle
                required property int index
                readonly property var message: Fils.messages.get(Fils.messages.count - 1 - index)
                readonly property bool moi: message ? message.moi : false
                readonly property string texte: message ? message.texte : ""
                readonly property string etapes: message ? message.etapes : ""
                readonly property string compo: message ? message.compo || "" : ""
                readonly property bool enCours: Fils.occupe && index === 0
                width: fil.width
                readonly property string repere: message ? message.repere || "" : ""
                readonly property real haut: repere !== "" ? reperage.height + 12 : 0
                height: haut + (moi ? dit.height : Math.max(22, recu.height))

                // quand, et au mur ou à la maison : seulement après une pause, ou quand le lieu change
                Texte { id: reperage; visible: bulle.repere !== ""; width: parent.width; horizontalAlignment: Text.AlignHCenter; text: bulle.repere; color: Theme.muet; font.pixelSize: 12 }

                // ce que l'on a demandé : une bulle, à droite
                Item {
                    id: dit
                    visible: bulle.moi
                    y: bulle.haut
                    anchors.right: parent.right
                    width: Math.min(texteDit.implicitWidth + 32, bulle.width * 0.86)
                    height: texteDit.height + 22
                    Matiere { anchors.fill: parent; rayon: 20 }
                    Texte { id: texteDit; x: 16; y: 11; width: parent.width - 32; text: bulle.moi ? bulle.texte : ""; wrapMode: Text.Wrap; elide: Text.ElideNone; font.pixelSize: 14 }
                }
                // ce qu'Igor répond : l'œil, les étapes (ce qu'il a fait), puis sa réponse mise en page (Riche.qml)
                Oeil { visible: !bulle.moi; y: bulle.haut + 2; taille: 18; pense: bulle.enCours }
                Column {
                    id: recu
                    visible: !bulle.moi
                    x: 32; y: bulle.haut
                    width: parent.width - 32
                    spacing: 6
                    Texte {
                        visible: bulle.etapes !== ""
                        width: parent.width
                        text: bulle.etapes
                        wrapMode: Text.Wrap; elide: Text.ElideNone
                        color: Theme.muet; font.pixelSize: 12; lineHeight: 1.25
                    }
                    Riche {
                        width: parent.width
                        visible: !bulle.moi && (bulle.texte !== "" || bulle.compo !== "" || bulle.etapes === "" || bulle.enCours)
                        texte: bulle.moi ? "" : (bulle.texte === "" && bulle.compo === "" ? "…" : bulle.texte)
                        compo: bulle.moi ? "" : bulle.compo
                        enCours: bulle.enCours
                        couleur: bulle.message && bulle.message.erreur ? Theme.ambreClair : Theme.texte
                        onPhrase: t => Fils.repondre(t)
                        onGeste: j => Fils.agir(j)
                    }
                    Lien {
                        visible: !bulle.moi && !bulle.enCours && bulle.texte !== "" && !Voix.parle && Igor.relie && !(bulle.message && bulle.message.erreur)
                        icone: "son"; texte: "Lire"
                        onActive: Voix.lire(bulle.texte)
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
                visible: Fils.occupe || Voix.parle
                width: parent.width; height: arret.height
                Onde { id: onde; x: 2; anchors.verticalCenter: parent.verticalCenter; active: Voix.sonne }
                Texte {
                    x: 2 + (onde.width + 11) * onde.elan
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width - x - arret.width - 14
                    text: !Fils.occupe ? (Voix.sonne ? "Lecture de la réponse" : "Préparation de la voix") : Fils.etat !== "" ? Fils.etat : "Réponse en cours"
                    color: Theme.doux; font.pixelSize: 13
                }
                Bouton { id: arret; anchors.right: parent.right; texte: "Arrêter"; ton: "rouge"; onActive: if (Fils.occupe) Fils.arreter(); else Voix.taire() }
            }
            Flow {
                visible: Fils.joints.length > 0 && Fils.joignable
                width: parent.width
                spacing: 8
                Repeater {
                    model: Fils.joints
                    Item {
                        id: joint
                        required property var modelData
                        required property int index
                        width: Math.min(nomJoint.implicitWidth + 74, pied.width); height: 34
                        Matiere { anchors.fill: parent; rayon: 17; petit: true }
                        Icone { x: 12; anchors.verticalCenter: parent.verticalCenter; nom: joint.modelData.image ? "photo" : "notes"; taille: 16; couleur: Theme.doux }
                        Texte { id: nomJoint; x: 36; anchors.verticalCenter: parent.verticalCenter; width: parent.width - 72; text: joint.modelData.nom; font.pixelSize: 13 }
                        Lien { anchors.right: parent.right; anchors.rightMargin: 6; anchors.verticalCenter: parent.verticalCenter; icone: "croix"; texte: ""; onActive: Fils.oter(joint.index) }
                    }
                }
            }
            Champ {
                id: reponse
                width: parent.width - (Fils.joignable ? 54 : 0)
                x: Fils.joignable ? 54 : 0
                BoutonRond { visible: Fils.joignable; x: -54; anchors.verticalCenter: parent.verticalCenter; icone: "trombone"; actif: !Fils.occupe; onActive: Fils.joindre() }
                invite: Voix.ecoute ? "Écoute en cours" : Fils.charge ? "Chargement…" : Fils.occupe ? "Réponse en cours" : "Message"
                separe: true
                actif: !Fils.occupe && !Fils.charge && Igor.present
                micro: Voix.possible || Voix.etat !== ""
                ecoute: Voix.ecoute
                onTexteChanged: Fils.activite()
                onValide: t => { Voix.couper(""); vider(); Fils.demander(t); }
                onVoixDebut: Voix.appui()
                onVoixFin: { Voix.relache(); prendre(); }
            }
        }
    }

    // ----- les conversations : les plus récents, ou ceux qui répondent à la recherche -----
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
            Lien { icone: "retour"; texte: "Retour"; onActive: Fils.revenir() }
            Lien { anchors.right: parent.right; texte: "Nouvelle conversation"; onActive: Fils.nouveau() }
        }
        Champ {
            id: recherche
            anchors.top: enTeteListe.bottom; anchors.topMargin: 12
            width: parent.width
            invite: "Rechercher"
            icone: "chevron"
            actif: Igor.present
            onTexteChanged: { Fils.activite(); if (volet.enListe) Fils.lister(texte); }
            onValide: t => { if (Fils.liste.length > 0) Fils.ouvrir(Fils.liste[0].id); }
        }
        Etiquette {
            id: titreListe
            anchors.top: recherche.bottom; anchors.topMargin: 16
            x: 2
            text: recherche.vide ? "Conversations" : "Résultats"
        }
        Texte {
            anchors.top: titreListe.bottom; anchors.topMargin: 12
            visible: Fils.liste.length === 0
            width: parent.width; wrapMode: Text.WordWrap; elide: Text.ElideNone
            color: Theme.doux; font.pixelSize: 13; x: 2
            text: Fils.avis !== "" ? Fils.avis : !Theme.demo && !Fils.listeDemandee ? "Chargement…" : recherche.vide ? "Aucune conversation" : "Aucun résultat"
        }
        ListView {
            id: defilant
            Elan { vue: defilant }
            Bords { vue: defilant }
            anchors.top: titreListe.bottom; anchors.topMargin: 8
            anchors.bottom: parent.bottom; anchors.bottomMargin: -volet.bord        // jusqu'au bord du verre
            bottomMargin: volet.bord
            width: parent.width
            boundsBehavior: Flickable.StopAtBounds
            model: Fils.liste
            delegate: Item {
                id: rangFil
                required property var modelData
                required property int index
                width: ListView.view.width
                height: 58
                Rectangle { anchors.fill: parent; radius: 16; color: "white"; opacity: zoneFil.containsMouse ? 0.06 : 0; Behavior on opacity { NumberAnimation { duration: Theme.court } } }
                Texte {
                    id: quand
                    width: Math.ceil(implicitWidth) + 1
                    x: Math.round(parent.width - width - 12)
                    y: 11
                    horizontalAlignment: Text.AlignRight
                    elide: Text.ElideNone
                    text: rangFil.modelData.enCours ? "En cours" : volet.depuis(rangFil.modelData.maj)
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

    // Un petit lien en texte (« Retour », « Nouvelle conversation »), avec un pictogramme éventuel.
    component Lien: Item {
        id: lien
        property string texte: ""
        property string icone: ""
        property bool inerte: false
        signal active()
        width: rangLien.width; height: rangLien.height
        opacity: inerte ? 0.4 : zoneLien.pressed ? 0.5 : zoneLien.containsMouse ? 1 : 0.75
        Behavior on opacity { NumberAnimation { duration: Theme.court } }
        Row {
            id: rangLien
            spacing: 6
            Icone { visible: lien.icone !== ""; nom: lien.icone; taille: 16; couleur: Theme.doux; anchors.verticalCenter: parent.verticalCenter }
            Texte { text: lien.texte; color: Theme.doux; font.pixelSize: 14 }
        }
        MouseArea { id: zoneLien; anchors.fill: parent; anchors.margins: -6; hoverEnabled: true; enabled: !lien.inerte; onClicked: lien.active() }
    }

    // Le titre d'un groupe, avec un geste à droite s'il y en a un.
    component Groupe: Item {
        id: groupe
        property string titre: ""
        property string geste: ""
        signal active()
        width: parent ? parent.width : 0; height: 44
        Etiquette { x: 16; anchors.bottom: parent.bottom; anchors.bottomMargin: 6; text: groupe.titre }
        Lien { visible: groupe.geste !== ""; anchors.right: parent.right; anchors.rightMargin: 12; anchors.bottom: parent.bottom; anchors.bottomMargin: 6; texte: groupe.geste; onActive: groupe.active() }
    }
}
