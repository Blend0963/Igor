pragma Singleton
import QtQuick
import Quickshell
import qs

// La session : la surcouche demande, le système fait. Le verrouillage reste celui du système (logind prévient
// le gardien de veille, qui lance l'écran de verrouillage) ; un mot de passe éventuel est demandé par polkit.
Singleton {
    function lancer(arguments_) { if (Theme.demo) return; Quickshell.execDetached(arguments_); }
    function verrouiller() { lancer(["loginctl", "lock-session"]); }
    function veille() { lancer(["systemctl", "suspend"]); }
    function redemarrer() { lancer(["systemctl", "reboot"]); }
    function eteindre() { lancer(["systemctl", "poweroff"]); }
}
