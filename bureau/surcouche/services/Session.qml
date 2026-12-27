pragma Singleton
import QtQuick
import Quickshell
import qs

// La session : la surcouche demande, le système fait. Le verrouillage reste celui du système (logind prévient
// le gardien de veille, qui lance l'écran de verrouillage) ; un mot de passe éventuel est demandé par polkit.
Singleton {
    // Rester éveillé : ni verrouillage, ni écran éteint, ni veille d'eux-mêmes (la barre retient le compositeur). Super + L, le
    // capot et la veille demandée marchent toujours, et verrouiller l'éteint (nixos/verrou.nix) : sinon l'écran verrouillé
    // resterait allumé, sans veille. Jamais gardé d'une session à l'autre : l'oublier ne dure pas.
    property bool eveil: Theme.demo && Quickshell.env("IGOR_DEMO_EVEIL") === "1"
    function basculerEveil() { eveil = !eveil; }
    function lancer(arguments_) { if (Theme.demo) return; Quickshell.execDetached(arguments_); }
    function verrouiller() { lancer(["loginctl", "lock-session"]); }
    function veille() { lancer(["systemctl", "suspend"]); }
    // « zone » (à choisir à la souris) ou « ecran » : le panneau est déjà refermé, on lui laisse le temps de sortir de l'image.
    function capturer(quoi) { if (quoi !== "zone" && quoi !== "ecran") return; _capture = quoi; attente.restart(); }
    property string _capture: ""
    property Timer _attente: Timer { id: attente; interval: 500; onTriggered: lancer(["igor-capture", _capture]) }
    function redemarrer() { lancer(["systemctl", "reboot"]); }
    function eteindre() { lancer(["systemctl", "poweroff"]); }
}
