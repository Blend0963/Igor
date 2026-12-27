import QtQuick
import qs

// La pile de la barre, au trait comme les autres pictogrammes (croquis 220, dessin A) : un contour, une borne, et le
// niveau en trait épais à l'intérieur. En charge, le niveau est vert et un petit éclair se pose à sa gauche. Ambre sous 20 %, rouge d'Igor sous 10 %.
Image {
    id: pile
    property int niveau: 0              // 0 à 100
    property bool enCharge: false
    readonly property real part: Math.max(0, Math.min(1, niveau / 100))
    readonly property color ton: niveau < 10 ? Theme.rouge : niveau < 20 ? Theme.ambre : enCharge ? Theme.vert : Theme.texte
    readonly property color trait: niveau < 10 ? Theme.rougeClair : niveau < 20 ? Theme.ambreClair : Theme.texte
    function rvb(c) { return "rgb(" + Math.round(c.r * 255) + "," + Math.round(c.g * 255) + "," + Math.round(c.b * 255) + ")"; }

    readonly property int avance: enCharge ? 9 : 0     // la place de l'éclair
    width: 24 + avance
    height: 24
    sourceSize: Qt.size(width * 3, 72)
    smooth: true
    // au moins un trait visible, pour qu'une pile presque vide ne paraisse pas absente
    source: "data:image/svg+xml;utf8," + encodeURIComponent(
        "<svg xmlns='http://www.w3.org/2000/svg' viewBox='" + (-avance) + " 0 " + (24 + avance) + " 24' fill='none' stroke-linecap='round' stroke-linejoin='round'>"
        + "<g stroke='" + rvb(trait) + "' stroke-width='1.6'><rect x='3' y='8' width='16' height='8' rx='2.5'/><path d='M21.5 10.8v2.4'/></g>"
        + "<path d='M6.3 12h" + Math.max(0.6, 9.4 * part).toFixed(2) + "' stroke='" + rvb(ton) + "' stroke-width='3.4'/>"
        + (enCharge ? "<path d='M-3 7.4l-3.4 5.2h3.2l-.9 4' stroke='" + rvb(ton) + "' stroke-width='1.6'/>" : "")
        + "</svg>")
}
