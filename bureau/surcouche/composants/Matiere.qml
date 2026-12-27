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
        // Une ombre floue peinte à la main : des aplats emboîtés, du plus large (à peine visible) au plus étroit, dont
        // les transparences s'additionnent jusqu'à la force voulue. Aucun trait, donc aucune rayure, quelle que soit
        // l'échelle de l'écran. Le flou du canevas coûterait plusieurs secondes à l'ouverture d'un panneau.
        //   dedans : l'ombre est celle d'un bord, portée vers l'intérieur (gorge).
        function halo(ctx, x, y, w, h, r, dx, dy, flou, rvb, alpha, dedans) {
            if (flou <= 0 || alpha <= 0) return;
            var demi = flou / 2, pas = Math.max(1, flou / 48), deja = 0;
            ctx.fillRule = dedans ? Qt.OddEvenFill : Qt.WindingFill;
            for (var e = demi; e >= -demi - 0.001; e -= pas) {
                var t = Math.max(0, (e + demi) / flou);         // 0 au cœur de l'ombre, 1 à sa lisière
                var voulu = alpha * (1 - t * t * (3 - 2 * t));
                var a = (voulu - deja) / (1 - deja);            // ce qu'il faut ajouter pour arriver à « voulu »
                if (a < 0.0015) continue;
                deja = voulu;
                ctx.fillStyle = "rgba(" + rvb + "," + a.toFixed(4) + ")";
                if (dedans) {
                    // tout ce qui est hors du contour rentré de « e » : un grand cadre percé
                    rond(ctx, x + dx + e, y + dy + e, w - 2 * e, h - 2 * e, r - e);
                    ctx.rect(x - 64, y - 64, w + 128, h + 128);
                } else {
                    rond(ctx, x + dx - e, y + dy - e, w + 2 * e, h + 2 * e, r + e);
                }
                ctx.fill();
            }
            ctx.fillRule = Qt.WindingFill;
        }

        // La lumière sur la tranche du verre : un éclat au bord du haut, un retour plus faible au bord du bas, et un
        // voile clair qui s'éteint dans l'épaisseur. C'est ce qui donne un bord poli et non une simple transparence.
        function lumiere(ctx, m, w, h, r) {
            ctx.save();
            rond(ctx, m, m, w, h, r); ctx.clip();
            var fond = Math.min(h * 0.5, 90);
            var d = ctx.createLinearGradient(0, m, 0, m + fond);
            d.addColorStop(0, "rgba(255,255,255,0.075)"); d.addColorStop(1, "rgba(255,255,255,0)");
            ctx.fillStyle = d; ctx.fillRect(m, m, w, fond);
            ctx.restore();
            d = ctx.createLinearGradient(m, m, m + w * 0.35, m + h);
            d.addColorStop(0, "rgba(255,255,255,0.42)"); d.addColorStop(0.35, "rgba(255,255,255,0.10)");
            d.addColorStop(0.7, "rgba(255,255,255,0.04)"); d.addColorStop(1, "rgba(255,255,255,0.20)");
            ctx.lineWidth = 1; ctx.strokeStyle = d;
            rond(ctx, m + 1.5, m + 1.5, w - 3, h - 3, r - 1.5); ctx.stroke();
        }

        onPaint: {
            var ctx = getContext("2d");
            ctx.reset();
            ctx.clearRect(0, 0, toile.width, toile.height);
            var m = matiere._marge, w = matiere.width, h = matiere.height, r = Math.min(matiere.rayon, matiere.width / 2, matiere.height / 2), g = matiere.genre;
            if (w <= 0 || h <= 0) return;
            var force = 1 - 0.7 * matiere.enfonce;
            var d;

            // ----- les ombres portées -----
            if (g !== "creux" && matiere.relief !== "aucun") {
                if (matiere.relief === "panneau") {
                    halo(ctx, m, m, w, h, r, 0, 22, 84, "0,0,0", 0.42, false);
                } else {
                    var fort = matiere.relief === "fort";
                    halo(ctx, m, m, w, h, r, (fort ? 8 : 5) * force, (fort ? 8 : 5) * force, (fort ? 18 : 12) * force + 6, "0,0,0", 0.36 * force, false);
                    halo(ctx, m, m, w, h, r, (fort ? -6 : -4) * force, (fort ? -6 : -4) * force, (fort ? 16 : 10) * force + 4, "255,255,255", 0.05 * force, false);
                }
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
                halo(ctx, m, m, w, h, r, 5, 5, 12, "0,0,0", 0.52, true);
                halo(ctx, m, m, w, h, r, -4, -4, 10, "255,255,255", 0.055, true);
                ctx.restore();
            } else if (g === "verre" || g === "notif") {
                d = ctx.createLinearGradient(0, m, 0, m + h);
                // Verre fumé : sombre et translucide, le flou de Hyprland fait le reste. Jamais sous 0,64 : en dessous
                // de 0,6 Hyprland ne floute plus (« ignore_alpha », hyprland.nix).
                d.addColorStop(0, "rgba(40,40,40,0.68)");
                d.addColorStop(1, "rgba(16,16,16,0.80)");
                ctx.fillStyle = d; ctx.fill();
                lumiere(ctx, m, w, h, r);
            } else if (g === "barre") {
                ctx.fillStyle = "rgba(24,24,24,0.68)"; ctx.fill();
                d = ctx.createLinearGradient(m, m, m + w, m + h);
                d.addColorStop(0, "rgba(255,255,255,0.09)"); d.addColorStop(1, "rgba(255,255,255,0.03)");
                ctx.fillStyle = d; ctx.fill();
                lumiere(ctx, m, w, h, r);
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
