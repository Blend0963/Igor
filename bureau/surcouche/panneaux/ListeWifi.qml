import QtQuick
import qs
import qs.composants
import qs.services

// La liste des réseaux Wi-Fi (croquis 220) : celui qui est relié, ceux à portée, ceux déjà connus. Un réseau fermé
// et inconnu ouvre un champ pour son mot de passe, qui part tout droit à NetworkManager.
FocusScope {
    id: liste
    signal retour()
    property bool posee: false          // rien ne glisse avant que la page soit en place
    Timer { running: true; interval: 400; onTriggered: liste.posee = true }
    property string choisi: ""          // le réseau dont on tape le mot de passe
    property string avis: ""
    height: colonne.height
    Keys.onEscapePressed: { if (choisi !== "") choisi = ""; else retour(); }
    Component.onCompleted: if (Bureau.demande === "rapide-wifi-cle") choisi = "Reseau-4F2A"
    readonly property var relie: Reseau.wifiReseaux.filter(r => r.relie)
    readonly property var aPortee: Reseau.wifiReseaux.filter(r => !r.relie && r.force > 0)
    readonly property var connus: Reseau.wifiReseaux.filter(r => !r.relie && r.force === 0 && r.connu)
    function picto(force) { return force >= 4 ? "wifi" : force === 3 ? "wifi3" : force === 2 ? "wifi2" : "wifi1"; }
    function toucher(r) {
        if (r.relie) return;
        if (r.entreprise && !r.connu) { choisi = ""; avis = "« " + r.nom + " » demande un identifiant : à configurer avec « nmtui »."; return; }
        avis = "";
        if ((r.connu && Reseau.wifiEchec !== r.nom) || !r.ferme) { choisi = ""; Reseau.wifiRelier(r.nom, ""); return; }
        choisi = choisi === r.nom ? "" : r.nom;
    }

    Column {
        id: colonne
        width: parent.width
        spacing: 4
        move: Transition { enabled: liste.posee; NumberAnimation { property: "y"; duration: Theme.long_; easing.type: Theme.courbe } }
        EnTete {
            width: parent.width; titre: "Wi-Fi"; onRetour: liste.retour()
            Interrupteur { anchors.verticalCenter: parent.verticalCenter; allume: Reseau.wifi; onBascule: Reseau.basculerWifi() }
        }
        Texte { visible: !Reseau.wifi; width: parent.width; text: "Wi-Fi désactivé"; color: Theme.doux; font.pixelSize: 13; leftPadding: 12; topPadding: 6; bottomPadding: 6 }
        Texte { visible: text !== ""; width: parent.width; text: liste.avis !== "" ? liste.avis : Reseau.wifiErreur; textFormat: Text.PlainText; wrapMode: Text.WordWrap; color: Theme.rougeClair; font.pixelSize: 13; leftPadding: 12; rightPadding: 12; bottomPadding: 4 }
        Repeater {
            model: liste.relie
            LigneListe { width: colonne.width; choisie: true; icone: liste.picto(modelData.force); fond: "wifi"; nom: modelData.nom; etat: "Connecté"; iconeDroite: modelData.ferme ? "cadenas" : "" }
        }
        // Le mot de passe, hors de la liste : celle-ci se redessine quand le signal change, la saisie y serait perdue.
        Loader {
            width: parent.width
            active: liste.choisi !== ""
            visible: active
            sourceComponent: Column {
                spacing: 4
                NumberAnimation on opacity { from: 0; to: 1; duration: Theme.long_ }
                Item { width: 1; height: 4 }
                Champ {
                    width: parent.width
                    secret: true
                    invite: "Mot de passe de " + liste.choisi
                    icone: "coche"
                    Component.onCompleted: prendre()
                    onValide: t => { Reseau.wifiRelier(liste.choisi, t); vider(); liste.choisi = ""; }
                }
            }
        }
        Flickable {
            id: defilant
            Elan { vue: defilant }
            Bords { vue: defilant }
            width: parent.width
            height: Math.min(contentHeight, 330)
            contentHeight: suite.height
            boundsBehavior: Flickable.StopAtBounds
            Column {
                id: suite
                width: parent.width
                spacing: 2
                Etiquette { visible: liste.aPortee.length > 0; text: "Réseaux disponibles"; leftPadding: 12; topPadding: 8; bottomPadding: 2 }
                Repeater {
                    model: liste.aPortee
                    LigneListe {
                        width: suite.width
                        icone: liste.picto(modelData.force); fond: "wifi"; nom: modelData.nom
                        etat: modelData.enCours ? "Connexion…" : !modelData.ferme ? "Ouvert" : modelData.connu ? "Enregistré" : ""
                        iconeDroite: modelData.ferme ? "cadenas" : ""
                        attend: modelData.enCours
                        onActive: liste.toucher(modelData)
                    }
                }
                Etiquette { visible: liste.connus.length > 0; text: "Réseaux enregistrés"; leftPadding: 12; topPadding: 8; bottomPadding: 2 }
                Repeater {
                    model: liste.connus
                    LigneListe { width: suite.width; icone: "wifi1"; fond: "wifi"; nom: modelData.nom; etat: "Hors de portée"; iconeDroite: modelData.ferme ? "cadenas" : "" }
                }
            }
        }
        Texte { visible: Reseau.wifi && Reseau.wifiReseaux.length === 0; width: parent.width; text: "Recherche…"; color: Theme.doux; font.pixelSize: 13; leftPadding: 12; topPadding: 6; bottomPadding: 6 }
        Row {
            visible: liste.relie.length > 0
            topPadding: 8; leftPadding: 4
            spacing: 8
            Bouton { id: couper; texte: "Déconnecter"; onActive: Reseau.wifiCouper(liste.relie[0].nom) }
            Bouton { largeurMax: colonne.width - 8 - couper.width - 8; texte: "Supprimer"; nom: (liste.relie.length > 0 ? liste.relie[0].nom : ""); onActive: Reseau.wifiOublier(liste.relie[0].nom) }
        }
    }
}
