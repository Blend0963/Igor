import QtQuick
import Quickshell
import Quickshell.Services.Notifications
import qs.services

Item {
    readonly property var toutes: serveur.trackedNotifications.values
    NotificationServer {
        id: serveur
        bodySupported: true
        bodyMarkupSupported: false       // on ne promet aucun balisage : tout est montré en texte brut
        bodyHyperlinksSupported: false
        bodyImagesSupported: false
        imageSupported: false
        actionsSupported: true
        actionIconsSupported: false
        persistenceSupported: true
        onNotification: n => {
            n.tracked = true;
            n.closed.connect(() => Notifs.retirer(n));
            // Pendant la concentration, seules les urgentes surgissent ; les autres attendent dans le volet.
            if (!Igor.concentration || n.urgency === NotificationUrgency.Critical) Notifs.surgir(n);
        }
    }
}
