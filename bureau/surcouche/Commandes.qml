import QtQuick
import Quickshell
import Quickshell.Io
import qs.services

// Les gestes que le reste du bureau peut demander à la surcouche (raccourcis de Hyprland, par la commande
// « igor-surcouche <geste> », c'est-à-dire « quickshell ipc call igor <geste> ») :
//   parler, volet, lanceur, machines, maison, terminal, concentration, telephone, reglages, aide, ecran, heure
// et, pour des touches qui voudraient l'indicateur : sonPlus, sonMoins, muet, lumierePlus, lumiereMoins ;
// voixDebut et voixFin : la touche d'Igor enfoncée, puis relâchée (il écoute entre les deux, 30 s au plus).
// Aucun geste ne prend de texte : rien ici ne peut faire exécuter quoi que ce soit.
IpcHandler {
    target: "igor"
    // « Écrire à Igor » : le volet s'ouvre, le champ prêt à écrire.
    function parler(): void { Bureau.ouvrir("volet"); }
    // « Parler à Igor » : touche tenue, il écoute (témoin de micro dans la barre) ; relâchée, la question part.
    // Un simple appui ouvre le volet pour écrire. Voir services/Voix.qml : ni écran verrouillé, ni sans Igor.
    function voixDebut(): void { Voix.debut(); }
    function voixFin(): void { Voix.fin(); }
    // La touche d'Igor (F12) : un appui ouvre le micro, un second envoie ; tenue, elle envoie au relâchement.
    function microAppui(): void { Voix.touche(); }
    function microRelache(): void { Voix.toucheRelachee(); }
    function volet(): void { Bureau.basculer("volet"); }
    function lanceur(): void { Bureau.basculer("lanceur"); }
    // La fenêtre « Maison » : toute la maison, par la commande fixe ; déjà ouverte, elle revient devant.
    function maison(): void { Fenetre.ouvrir(0); }
    function reglages(): void { Bureau.basculer("rapide"); }
    // Le panneau de l'heure : le mois, la journée, les rappels, la météo.
    function heure(): void { Bureau.basculer("heure"); }
    function aide(): void { Bureau.basculer("aide"); }
    // Les écrans : leur page dans les réglages rapides (sans igor-ecrans, les réglages seuls).
    function ecran(): void { Bureau.ouvrir("rapide"); if (Ecrans.la) Bureau.page = "ecrans"; }
    // Les machines virtuelles : leur panneau, s'il y en a une d'installée.
    function machines(): void { Bureau.basculer("machines"); }
    // Le terminal des machines de la maison : son espace de travail, avec les fichiers et Igor autour.
    function terminal(): void { Poste.montrer(); }
    // L'écran se verrouille : « Éveil » s'éteint (demandé par la commande de verrouillage).
    function finEveil(): void { Session.eveil = false; }
    function fermer(): void { Bureau.fermer(); }
    // Trois doigts sur le pavé tactile. Vers le haut : les applications ; les réglages rapides, s'ils sont ouverts, se
    // referment (on les repousse). Vers le bas : ce qui est ouvert se referme ; rien d'ouvert, on tire les réglages rapides.
    function gesteHaut(): void { if (Bureau.panneau === "rapide") Bureau.fermer(); else Bureau.ouvrir("lanceur"); }
    function gesteBas(): void { if (Bureau.panneau !== "") Bureau.fermer(); else Bureau.ouvrir("rapide"); }
    function concentration(): void { if (Igor.present) Igor.concentrer(!Igor.concentration); }
    // « Retrouver le téléphone » : le volet s'ouvre et le téléphone sonne (ou se tait s'il sonnait).
    function telephone(): void {
        if (!Igor.telephone) return;
        Bureau.ouvrir("volet");
        if (Igor.telephone.sonne) Igor.silence(); else Igor.sonner();
    }
    function sonPlus(): void { Audio.pas(0.05); Bureau.montrer("volume"); }
    function sonMoins(): void { Audio.pas(-0.05); Bureau.montrer("volume"); }
    function muet(): void { Audio.basculerMuet(); Bureau.montrer("volume"); }
    function lumierePlus(): void { Ecran.pasLuminosite(0.05); }
    function lumiereMoins(): void { Ecran.pasLuminosite(-0.05); }
}
