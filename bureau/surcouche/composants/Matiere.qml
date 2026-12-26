import QtQuick
import qs

// La matière d'Igor : une surface arrondie avec son relief. Tout est peint à la main (Canvas) pour que le rendu
// soit le même avec ou sans carte graphique : aucun effet de nuanceur.
//   genre : "bosse" (en relief), "creux" (en gorge), "verre" (panneau), "barre", "ambre" (tuile allumée),
//           "or" (bouton d'action), "voile" (survol), "notif"
//   relief : "fort", "doux", "panneau", "aucun"
Item {
    id: matiere
    property string genre: "bosse"
    property string relief: "doux"
    property real rayon: 18
    property color contour: "transparent"
    property real enfonce: 0          // 0 → 1 : la bosse s'aplatit sous le doigt

    readonly property int _marge: relief === "panneau" ? 96 : relief === "fort" ? 36 : relief === "doux" ? 24 : 2

    Canvas {
        id: toile
        x: -matiere._marge
        y: -matiere._marge
        width: matiere.width + 2 * matiere._marge
        height: matiere.height + 2 * matiere._marge
        renderStrategy: Canvas.Immediate

        function rond(ctx, x, y, w, h, r) {
            r = Math.max(0, Math.min(r, w / 2, h / 2));
            ctx.beginPath();
            ctx.moveTo(x + r, y);
            ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
            ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
            ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
            ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
            ctx.closePath();
        }
        function ombre(ctx, dx, dy, flou, couleur) {
            ctx.shadowOffsetX = dx; ctx.shadowOffsetY = dy; ctx.shadowBlur = flou; ctx.shadowColor = couleur;
        }
        function sansOmbre(ctx) { ombre(ctx, 0, 0, 0, "transparent"); }

        onPaint: {
            var ctx = getContext("2d");
            ctx.reset();
            ctx.clearRect(0, 0, toile.width, toile.height);
            var m = matiere._marge, w = matiere.width, h = matiere.height, r = matiere.rayon, g = matiere.genre;
            if (w <= 0 || h <= 0) return;
            var force = 1 - 0.7 * matiere.enfonce;
            var d;

            // ----- les ombres portées -----
            if (g !== "creux" && matiere.relief !== "aucun") {
                ctx.fillStyle = g === "or" ? "#c98f33" : "#2c2c2c";
                if (matiere.relief === "panneau") {
                    // La grande ombre d'un panneau : des anneaux de plus en plus pâles, peints à la main (un flou
                    // de cette taille coûterait trop cher sans carte graphique).
                    var pas = 3, tours = 30;
                    ctx.fillStyle = "rgba(0,0,0,0.42)"; rond(ctx, m + 4, m + 4 + 22, w - 8, h - 8, r); ctx.fill();
                    ctx.lineWidth = pas + 0.6;
                    for (var i = 0; i < tours; i++) {
                        var reste = 1 - i / tours;
                        ctx.strokeStyle = "rgba(0,0,0," + (0.42 * reste * reste).toFixed(3) + ")";
                        var e0 = i * pas + pas / 2 - 4;
                        rond(ctx, m - e0, m - e0 + 22, w + 2 * e0, h + 2 * e0, r + e0); ctx.stroke();
                    }
                } else {
                    var fort = matiere.relief === "fort";
                    ombre(ctx, (fort ? 8 : 5) * force, (fort ? 8 : 5) * force, (fort ? 18 : 12) * force, "rgba(0,0,0," + (0.52 * force) + ")");
                    rond(ctx, m, m, w, h, r); ctx.fill();
                    ombre(ctx, (fort ? -6 : -4) * force, (fort ? -6 : -4) * force, (fort ? 16 : 10) * force, "rgba(255,255,255," + (0.055 * force) + ")");
                    rond(ctx, m, m, w, h, r); ctx.fill();
                }
                sansOmbre(ctx);
                // on efface sous la surface : les matières translucides ne doivent pas montrer leur propre ombre
                ctx.globalCompositeOperation = "destination-out";
                ctx.fillStyle = "#000"; rond(ctx, m, m, w, h, r); ctx.fill();
                ctx.globalCompositeOperation = "source-over";
            }

            // ----- la surface -----
            rond(ctx, m, m, w, h, r);
            if (g === "bosse") {
                d = ctx.createLinearGradient(m, m, m + w * 0.7, m + h);
                d.addColorStop(0, "#343434"); d.addColorStop(1, "#292929");
                ctx.fillStyle = d; ctx.fill();
            } else if (g === "or") {
                d = ctx.createLinearGradient(m, m, m + w * 0.7, m + h);
                d.addColorStop(0, "#f0bd62"); d.addColorStop(1, "#c98f33");
                ctx.fillStyle = d; ctx.fill();
            } else if (g === "creux") {
                ctx.fillStyle = "#171717"; ctx.fill();
                ctx.save();
                rond(ctx, m, m, w, h, r); ctx.clip();
                var e = 14;
                ctx.lineWidth = 2 * e;
                ctx.strokeStyle = "#000";
                ombre(ctx, 5, 5, 12, "rgba(0,0,0,0.52)");
                rond(ctx, m - e, m - e, w + 2 * e, h + 2 * e, r + e); ctx.stroke();
                ombre(ctx, -4, -4, 10, "rgba(255,255,255,0.055)");
                rond(ctx, m - e, m - e, w + 2 * e, h + 2 * e, r + e); ctx.stroke();
                ctx.restore();
                sansOmbre(ctx);
            } else if (g === "verre" || g === "notif") {
                d = ctx.createLinearGradient(0, m, 0, m + h);
                d.addColorStop(0, g === "notif" ? "rgba(58,58,58,0.86)" : "rgba(54,54,54,0.84)");
                d.addColorStop(1, g === "notif" ? "rgba(26,26,26,0.94)" : "rgba(24,24,24,0.94)");
                ctx.fillStyle = d; ctx.fill();
            } else if (g === "barre") {
                ctx.fillStyle = "rgba(30,30,30,0.82)"; ctx.fill();
                d = ctx.createLinearGradient(m, m, m + w, m + h);
                d.addColorStop(0, "rgba(255,255,255,0.15)"); d.addColorStop(1, "rgba(255,255,255,0.04)");
                ctx.fillStyle = d; ctx.fill();
            } else if (g === "ambre") {
                ctx.fillStyle = "#202020"; ctx.fill();
                d = ctx.createLinearGradient(m, m, m + w * 0.6, m + h);
                d.addColorStop(0, "rgba(255,255,255,0.15)"); d.addColorStop(1, "rgba(255,255,255,0.04)");
                ctx.fillStyle = d; ctx.fill();
                d = ctx.createRadialGradient(m, m, 0, m, m, Math.max(w, h) * 1.3);
                d.addColorStop(0, "rgba(226,169,74,0.30)"); d.addColorStop(0.62, "rgba(226,169,74,0.05)"); d.addColorStop(1, "rgba(226,169,74,0.05)");
                ctx.fillStyle = d; ctx.fill();
            } else if (g === "voile") {
                ctx.fillStyle = "rgba(255,255,255,0.08)"; ctx.fill();
            }

            // ----- le liseré -----
            var c = matiere.contour;
            if (g === "ambre" && c.a === 0) c = Qt.rgba(226 / 255, 169 / 255, 74 / 255, 0.42);
            if (c.a > 0) {
                ctx.lineWidth = 1;
                ctx.strokeStyle = "rgba(" + Math.round(c.r * 255) + "," + Math.round(c.g * 255) + "," + Math.round(c.b * 255) + "," + c.a + ")";
                rond(ctx, m + 0.5, m + 0.5, w - 1, h - 1, r - 0.5); ctx.stroke();
            }
        }
        onWidthChanged: requestPaint()
        onHeightChanged: requestPaint()
        Connections {
            target: matiere
            function onGenreChanged() { toile.requestPaint(); }
            function onReliefChanged() { toile.requestPaint(); }
            function onRayonChanged() { toile.requestPaint(); }
            function onContourChanged() { toile.requestPaint(); }
            function onEnfonceChanged() { toile.requestPaint(); }
        }
    }
}
