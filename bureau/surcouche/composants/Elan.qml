import QtQuick

// L'élan : au pavé tactile, une liste continue sur sa lancée quand les doigts se lèvent, puis ralentit. Sous Wayland le
// système ne le fait pas : c'est à chaque programme de créer cet élan. À poser dans tout ce qui défile :
//     ListView { id: liste; Elan { vue: liste } }
// La molette d'une souris n'est pas concernée. Poser les doigts, cliquer ou défiler à nouveau arrête la lancée.
WheelHandler {
    id: elan
    required property Flickable vue
    acceptedDevices: PointerDevice.TouchPad
    target: null
    blocking: false                    // Flickable suit les doigts lui-même ; ici, on ne fait que regarder
    property var _pas: []              // les derniers mouvements : [heure, pixels]
    onWheel: e => {
        var t = Date.now();
        if (e.phase === Qt.ScrollEnd) { lacher(t); return; }
        if (vue.flicking) vue.cancelFlick();
        if (e.phase === Qt.ScrollBegin) _pas = [];
        _pas = _pas.filter(p => t - p[0] < 90).concat([[t, e.pixelDelta.y !== 0 ? e.pixelDelta.y : e.angleDelta.y / 2]]);
    }
    onActiveChanged: if (!active && _pas.length > 0) lacher(Date.now())
    function lacher(t) {
        var p = _pas;
        _pas = [];
        // Les doigts se sont arrêtés avant de se lever : rien ne part.
        if (p.length < 2 || t - p[p.length - 1][0] > 60 || vue.contentHeight <= vue.height) return;
        var somme = 0;
        for (var i = 1; i < p.length; i++) somme += p[i][1];
        var v = somme * 1000 / Math.max(8, p[p.length - 1][0] - p[0][0]);
        if (Math.abs(v) > 150) Qt.callLater(() => vue.flick(0, Math.max(-6000, Math.min(6000, v))));
    }
    Component.onCompleted: { vue.maximumFlickVelocity = 6000; vue.flickDeceleration = 2600; }
}
