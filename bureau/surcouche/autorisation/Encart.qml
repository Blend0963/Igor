import QtQuick
import Quickshell
import Quickshell.Wayland
import qs
import qs.composants
import qs.verre
import "../services/autorisation.js" as Regles

// L'encart d'autorisation : le système demande l'empreinte ou le mot de passe avant une action d'administrateur.
// `flux` est la demande de polkit (ou une fausse, au banc). Ce fichier ne décide rien : il montre ce que le système
// demande et lui rend ce qui est tapé, une seule fois. Rien n'est gardé, écrit ni journalisé.
PanelWindow {
    id: encart
    property var flux: null
    property bool ouvert: false
    property string moi: ""
    property var connus: ({ tunnel: false, usbguard: "" })

    // Ce qui est montré est figé pendant la sortie : une demande finie ne vide pas l'encart sous les yeux.
    property var sujet: ({ titre: "", detail: "", picto: "cadenas", message: "" })
    property string erreur: ""
    property bool envoye: false            // une réponse vient de partir, le système la vérifie
    property bool repondu: false           // au moins une réponse pour l'essai en cours
    property int vains: 0                  // essais finis sans avoir rien demandé : le système ne sait pas vérifier
    property int rates: 0
    readonly property var lecteur: Regles.lecteur(flux ? flux.supplementaryMessage : "", flux ? flux.supplementaryIsError : false)
    readonly property bool saisie: flux !== null && flux.isResponseRequired
    readonly property bool doigt: !saisie && !envoye && lecteur.doigt
    readonly property string autre: flux && flux.selectedIdentity && flux.selectedIdentity.string !== moi ? flux.selectedIdentity.string : ""

    function commencer() {
        erreur = ""; envoye = false; repondu = false; vains = 0; rates = 0; champ.vider();
        sujet = Regles.sujet(flux.actionId, flux.message, connus);
        entree.forceActiveFocus();
    }
    function envoyer(texte) { if (!saisie) return; envoye = true; repondu = true; erreur = ""; champ.vider(); flux.submit(texte); }
    function annuler() { champ.vider(); if (flux) flux.cancelAuthenticationRequest(); }
    onFluxChanged: if (flux) commencer(); else champ.vider()
    onSaisieChanged: if (saisie) { envoye = false; champ.prendre(); }
    onLecteurChanged: if (lecteur.erreur) erreur = lecteur.texte; else if (lecteur.doigt && !repondu && rates === 0) erreur = ""
    Connections {
        target: encart.flux
        function onAuthenticationFailed() {
            champ.vider();
            encart.erreur = encart.repondu ? "Mot de passe incorrect" : "Vérification impossible";
            if (encart.repondu) encart.rates++; else encart.vains++;
            encart.envoye = false; encart.repondu = false;
            if (encart.rates >= 5 || encart.vains >= 3) Qt.callLater(encart.annuler);       // jamais de boucle sans fin
        }
    }

    anchors { top: true; bottom: true; left: true; right: true }
    exclusionMode: ExclusionMode.Ignore
    color: "transparent"
    visible: ouvert || panneau.visible
    WlrLayershell.namespace: "igor-autorisation"
    WlrLayershell.layer: WlrLayer.Overlay
    // Ce qui est tapé ici ne va à aucune autre fenêtre.
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive

    Rectangle { anchors.fill: parent; color: "black"; opacity: panneau.ouverture * 0.38 }
    MouseArea { anchors.fill: parent; acceptedButtons: Qt.AllButtons }          // un clic à côté ne ferme rien

    FocusScope {
        id: entree
        anchors.fill: parent
        focus: true
        Keys.onEscapePressed: encart.annuler()

        Panneau {
            id: panneau
            ouvert: encart.ouvert
            anchors.centerIn: parent
            width: Math.min(440, parent.width - 40)
            height: colonne.height + 2 * bord
            bord: 26

            Column {
                id: colonne
                width: parent.width
                spacing: 18

                Item {
                    width: parent.width
                    height: Math.max(48, mots.height)
                    Matiere {
                        id: rond
                        width: 48; height: 48; rayon: 24; genre: "ambreDoux"
                        anchors.verticalCenter: parent.verticalCenter
                        Icone { anchors.centerIn: parent; taille: 24; nom: encart.sujet.picto; couleur: Theme.ambreClair }
                    }
                    Column {
                        id: mots
                        anchors.left: rond.right; anchors.leftMargin: 16; anchors.right: parent.right
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 3
                        Texte { width: parent.width; text: encart.sujet.titre; font.pixelSize: 20; font.weight: Font.Medium; wrapMode: Text.WordWrap }
                        Texte { width: parent.width; visible: text !== ""; text: encart.sujet.detail; color: Theme.doux; wrapMode: Text.WordWrap }
                    }
                }

                // Ce que dit le système, tel quel : c'est ce qui fait foi.
                Item {
                    width: parent.width
                    height: brut.height + 24
                    visible: encart.sujet.message !== ""
                    Matiere { anchors.fill: parent; genre: "zone"; rayon: 16 }
                    Texte {
                        id: brut
                        x: 16; y: 12; width: parent.width - 32
                        text: encart.sujet.message
                        color: Theme.doux; font.pixelSize: 13
                        wrapMode: Text.WrapAtWordBoundaryOrAnywhere
                    }
                }

                // Le doigt ou le mot de passe, à la même place : l'encart ne change pas de taille.
                Item {
                    width: parent.width
                    height: 64
                    Row {
                        anchors.centerIn: parent
                        spacing: 16
                        opacity: encart.doigt ? 1 : 0
                        visible: opacity > 0
                        Behavior on opacity { NumberAnimation { duration: Theme.court } }
                        Matiere {
                            width: 64; height: 64; rayon: 32; genre: "creux"
                            Icone { anchors.centerIn: parent; taille: 34; trait: 1.4; nom: "empreinte"; couleur: encart.erreur !== "" ? Theme.rougeClair : Theme.ambreClair }
                        }
                        Column {
                            anchors.verticalCenter: parent.verticalCenter
                            spacing: 3
                            Texte { text: "Posez votre doigt sur le lecteur"; font.pixelSize: 16 }
                            Texte { text: "Sinon, patientez pour le mot de passe"; color: Theme.doux; font.pixelSize: 13 }
                        }
                    }
                    Champ {
                        id: champ
                        width: parent.width
                        anchors.verticalCenter: parent.verticalCenter
                        separe: true
                        secret: true
                        montre: encart.saisie && encart.flux.responseVisible
                        actif: encart.saisie
                        icone: "envoi"
                        invite: encart.saisie ? Regles.invite(encart.flux.inputPrompt) : "Vérification…"
                        opacity: encart.doigt ? 0 : 1
                        visible: opacity > 0
                        Behavior on opacity { NumberAnimation { duration: Theme.court } }
                        onValide: texte => encart.envoyer(texte)
                    }
                }

                Item {
                    width: parent.width
                    height: 40
                    Texte {
                        anchors.left: parent.left; anchors.leftMargin: 4
                        anchors.right: non.left; anchors.rightMargin: 14
                        anchors.verticalCenter: parent.verticalCenter
                        // Une phrase inconnue du système (un compte bloqué, par exemple) est dite telle quelle.
                        readonly property string info: !encart.lecteur.doigt ? encart.lecteur.texte : ""
                        text: encart.erreur !== "" ? encart.erreur : info !== "" ? info : encart.autre !== "" ? "Compte : " + encart.autre : ""
                        color: encart.erreur !== "" ? Theme.rougeClair : Theme.doux
                        font.pixelSize: 14
                    }
                    Bouton { id: non; anchors.right: parent.right; texte: "Annuler"; onActive: encart.annuler() }
                }
            }
        }
    }
}
