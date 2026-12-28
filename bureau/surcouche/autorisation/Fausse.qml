import QtQuick
import Quickshell

// Une fausse demande, pour le banc (IGOR_DEMO=1) : doigt, doigt-rate, passe, passe-rate, usb, commande.
Item {
    id: fausse
    readonly property string scene: Quickshell.env("IGOR_AUTORISATION") || "doigt"
    readonly property bool passe: scene !== "doigt" && scene !== "doigt-rate"
    property bool actif: true
    property string recu: ""
    readonly property string moi: "moi"
    readonly property QtObject flux: QtObject {
        id: flux
        signal authenticationFailed()
        readonly property string actionId: fausse.scene === "usb" || fausse.scene === "commande" ? "org.freedesktop.policykit.exec" : "org.freedesktop.systemd1.manage-units"
        readonly property string message: fausse.scene === "usb" ? "Authentication is needed to run `/exemple/usbguard allow-device 12' as the super user"
            : fausse.scene === "commande" ? "Authentication is needed to run `/run/current-system/sw/bin/exemple --option' as the super user"
            : "Authentication is required to start 'igor-tunnel-pause.service'."
        property string supplementaryMessage: fausse.scene === "doigt" ? "Place your finger on the fingerprint reader" : fausse.scene === "doigt-rate" ? "Failed to match fingerprint" : ""
        property bool supplementaryIsError: fausse.scene === "doigt-rate"
        property bool isResponseRequired: fausse.passe
        readonly property string inputPrompt: "Password: "
        readonly property bool responseVisible: false
        readonly property var selectedIdentity: ({ string: "moi" })
        function submit(texte) { isResponseRequired = false; retour.restart(); }
        function cancelAuthenticationRequest() { fausse.actif = false; }
    }
    Timer { id: retour; interval: 400; onTriggered: { flux.authenticationFailed(); flux.isResponseRequired = true; } }
}
