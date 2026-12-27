pragma Singleton
import QtQuick
import Quickshell
import qs

Singleton {
    readonly property var fr: Qt.locale("fr_FR")
    readonly property date date: Theme.demo ? new Date(2026, 11, 26, 21, 14) : horloge.date
    readonly property string heure: Qt.formatTime(date, "HH:mm")
    readonly property string texte: Theme.demo ? Demo.heure
        : Qt.formatTime(horloge.date, "HH:mm") + " • " + horloge.date.toLocaleDateString(fr, "ddd d MMM")
    SystemClock { id: horloge; precision: SystemClock.Minutes; enabled: !Theme.demo }
}
