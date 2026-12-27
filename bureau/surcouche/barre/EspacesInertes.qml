import QtQuick
import qs
import qs.composants
import qs.services

// Le repli hors de Hyprland : rien à montrer (ou les points fictifs du croquis, en démonstration).
Points {
    visible: Theme.demo
    etats: {
        var r = {};
        if (Theme.demo) for (var i = 0; i < Demo.espaces.length; i++) r[i + 1] = { actif: Demo.espaces[i], urgent: false };
        return r;
    }
}
