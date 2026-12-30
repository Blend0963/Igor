import QtQuick
import qs
import qs.composants
import qs.services

// Ajouter ou modifier une machine. Aucun mot de passe ici : s'il en faut un, c'est ssh qui le demande, dans le terminal.
Item {
    id: colonne
    readonly property bool neuve: Poste.ancien === ""
    function enregistrer() { Poste.enregistrer({ nom: nom.texte, adresse: adresse.texte, utilisateur: utilisateur.texte, port: port.texte, genre: systeme.courant === 1 ? "freebsd" : "linux" }); }
    function poser() {
        var f = Poste.formulaire;
        nom.texte = f.nom || ""; adresse.texte = f.adresse || ""; utilisateur.texte = f.utilisateur || ""; port.texte = f.port || "22";
        systeme.courant = f.genre === "freebsd" ? 1 : 0;
        if (nom.texte === "") nom.prendre(); else adresse.prendre();
    }
    Connections { target: Poste; function onFormulairePret() { colonne.poser(); } }
    Component.onCompleted: poser()
    Tete { x: 18; y: 16; width: parent.width - 36; titre: colonne.neuve ? "Ajouter une machine" : "Modifier la machine"; fermable: true; onFerme: Poste.droite = "machine" }
    Defile {
        y: 60; width: parent.width; height: parent.height - y
        Saisie { id: nom; width: parent.width; nom: "Nom"; faux: Poste.erreurChamp === "nom"; onValide: adresse.prendre() }
        Saisie { id: adresse; width: parent.width; nom: "Adresse"; faux: Poste.erreurChamp === "adresse"; onValide: utilisateur.prendre() }
        Saisie { id: utilisateur; width: parent.width; nom: "Utilisateur"; faux: Poste.erreurChamp === "utilisateur"; onValide: colonne.enregistrer() }
        Saisie { id: port; width: 110; nom: "Port"; faux: Poste.erreurChamp === "port"; onValide: colonne.enregistrer() }
        Etiquette { x: 4; text: "Système" }
        Segments { id: systeme; width: parent.width; choix: ["Linux", "FreeBSD, OPNsense"]; onChoisi: rang => { courant = rang; } }
        Texte { visible: text !== ""; width: parent.width; text: Poste.erreurFormulaire; color: Theme.rougeClair; font.pixelSize: 13; wrapMode: Text.Wrap }
        Row {
            spacing: 10; topPadding: 4
            Bouton { texte: "Enregistrer"; ton: "or"; onActive: colonne.enregistrer() }
            Bouton { texte: "Annuler"; onActive: Poste.droite = "machine" }
        }
    }
}
