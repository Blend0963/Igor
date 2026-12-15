// Extension GNOME Shell (45 et plus, module ESM) : les fenêtres de classe « igor-page » du mur d'Igor.
//  - coins arrondis de 32 px (effet Clutter à shader GLSL) ;
//  - double toucher ou double clic sur la barre : plein mur au-dessus de la barre d'Igor, puis retour à la taille d'avant ;
//  - jet vers un coin : la fenêtre rétrécit vers ce coin, puis se ferme ; un déplacement lent ne fait rien de plus ;
//  - toujours entière à l'écran, toujours au-dessus des autres.
// Rien d'autre n'est touché. À ESSAYER SUR LE MUR : jamais lancé hors d'un GNOME réel.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const CLASSE = 'igor-page';
const RAYON = 32;               // px
const BARRE_BAS = 170;          // px laissés libres en bas en plein mur (la barre d'Igor)
const DOUBLE_MS = 400;          // deux touchers de la barre à moins de 400 ms
const BARRE_HAUT = 56;          // hauteur de la barre de titre de la fenêtre (zone du double toucher), px
const VITESSE_JET = 1.2;        // px/ms : au-dessus, c'est un jet
const FENETRE_VITESSE_MS = 120; // on juge la vitesse sur les derniers 120 ms du déplacement
const ANIM_MS = 260;

const SHADER = `
uniform sampler2D tex;
uniform float rayon;
uniform float largeur;
uniform float hauteur;
void main() {
    vec4 c = texture2D(tex, cogl_tex_coord_in[0].xy);
    vec2 p = cogl_tex_coord_in[0].xy * vec2(largeur, hauteur);
    vec2 q = min(p, vec2(largeur, hauteur) - p);   // distance au coin le plus proche
    float a = 1.0;
    if (q.x < rayon && q.y < rayon) {
        float d = distance(q, vec2(rayon, rayon));
        a = clamp(rayon - d + 0.5, 0.0, 1.0);
    }
    cogl_color_out = c * a;
}`;

const EffetArrondi = GObject.registerClass(class EffetArrondi extends Clutter.ShaderEffect {
    constructor() {
        super({shader_type: Clutter.ShaderType.FRAGMENT_SHADER});
        this.set_shader_source(SHADER);
        this.set_uniform_value('tex', 0);
        this.set_uniform_value('rayon', RAYON);
        this.set_uniform_value('largeur', 1.0);
        this.set_uniform_value('hauteur', 1.0);
    }

    vfunc_paint_target(node, paintContext) {
        const acteur = this.get_actor();
        if (acteur) {
            this.set_uniform_value('largeur', acteur.width);
            this.set_uniform_value('hauteur', acteur.height);
        }
        super.vfunc_paint_target(node, paintContext);
    }
});

export default class IgorFenetres extends Extension {
    enable() {
        this._suivies = new Map();   // fenêtre -> {ids, effet, ...}
        this._creation = global.display.connect('window-created', (_d, w) => this._voir(w));
        this._debut = global.display.connect('grab-op-begin', (_d, w, op) => this._debutGrab(w, op));
        this._fin = global.display.connect('grab-op-end', (_d, w, op) => this._finGrab(w, op));
        for (const a of global.get_window_actors())
            this._voir(a.meta_window);
    }

    disable() {
        global.display.disconnect(this._creation);
        global.display.disconnect(this._debut);
        global.display.disconnect(this._fin);
        for (const w of [...this._suivies.keys()])
            this._oublier(w);
        this._suivies = null;
    }

    _estPage(w) {
        return w && w.get_wm_class() === CLASSE;
    }

    _voir(w) {
        if (this._suivies.has(w))
            return;
        // La classe peut n'être connue qu'un instant après la création.
        const essayer = () => {
            if (!this._suivies || !this._estPage(w))
                return false;
            this._suivre(w);
            return true;
        };
        if (!essayer()) {
            const id = w.connect('notify::wm-class', () => {
                if (essayer())
                    w.disconnect(id);
            });
        }
    }

    _suivre(w) {
        if (this._suivies.has(w))
            return;
        const acteur = w.get_compositor_private();
        if (!acteur)
            return;
        const etat = {acteur, ids: [], avant: null, dernierToucher: 0, trace: [], suivi: null};
        etat.effet = new EffetArrondi();
        acteur.add_effect_with_name('igor-arrondi', etat.effet);
        w.make_above();
        etat.ids.push(w.connect('unmanaged', () => this._oublier(w)));
        etat.ids.push(w.connect('position-changed', () => this._garder(w)));
        etat.ids.push(w.connect('size-changed', () => this._garder(w)));
        // Double toucher / double clic sur la barre (le haut de la fenêtre).
        etat.ids.push(acteur.connect('button-press-event', (_a, ev) => this._clic(w, ev)));
        etat.ids.push(acteur.connect('touch-event', (_a, ev) =>
            ev.type() === Clutter.EventType.TOUCH_BEGIN ? this._clic(w, ev) : Clutter.EVENT_PROPAGATE));
        this._suivies.set(w, etat);
        this._garder(w);
    }

    _oublier(w) {
        const etat = this._suivies?.get(w);
        if (!etat)
            return;
        this._suivies.delete(w);
        if (etat.suivi) {
            GLib.source_remove(etat.suivi);
            etat.suivi = null;
        }
        for (const id of etat.ids) {
            try { w.disconnect(id); } catch (_e) { /* fenêtre déjà détruite */ }
        }
        try {
            etat.acteur.remove_effect(etat.effet);
        } catch (_e) { /* acteur déjà détruit */ }
    }

    // --- toujours entière à l'écran -----------------------------------------------------------------

    _garder(w) {
        if (!w || w.is_fullscreen() || this._animation)
            return;
        const zone = w.get_work_area_current_monitor();
        const r = w.get_frame_rect();
        const x = Math.min(Math.max(r.x, zone.x), Math.max(zone.x, zone.x + zone.width - r.width));
        const y = Math.min(Math.max(r.y, zone.y), Math.max(zone.y, zone.y + zone.height - r.height));
        if (x !== r.x || y !== r.y)
            w.move_frame(true, x, y);
    }

    // --- double toucher : plein mur au-dessus de la barre d'Igor, puis retour -----------------------------

    _clic(w, ev) {
        const etat = this._suivies.get(w);
        const [, y] = ev.get_coords();
        const r = w.get_frame_rect();
        if (!etat || y - r.y > BARRE_HAUT || y < r.y)
            return Clutter.EVENT_PROPAGATE;
        const maintenant = ev.get_time();
        const double = maintenant - etat.dernierToucher <= DOUBLE_MS;
        etat.dernierToucher = double ? 0 : maintenant;
        if (!double)
            return Clutter.EVENT_PROPAGATE;
        this._basculer(w, etat);
        return Clutter.EVENT_STOP;
    }

    _basculer(w, etat) {
        const zone = w.get_work_area_current_monitor();
        if (etat.avant) {
            const a = etat.avant;
            etat.avant = null;
            w.move_resize_frame(true, a.x, a.y, a.width, a.height);
            return;
        }
        const r = w.get_frame_rect();
        etat.avant = {x: r.x, y: r.y, width: r.width, height: r.height};
        const haut = zone.height - BARRE_BAS;
        w.move_resize_frame(true, zone.x, zone.y, zone.width, Math.max(200, haut));
    }

    // --- jet vers un coin ----------------------------------------------------------------------------

    _debutGrab(w, op) {
        const etat = this._suivies?.get(w);
        if (!etat || (op & ~Meta.GrabOp.WINDOW_FLAG_UNCONSTRAINED) !== Meta.GrabOp.MOVING)
            return;
        etat.trace = [];
        etat.suivi = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
            const r = w.get_frame_rect();
            const t = GLib.get_monotonic_time() / 1000;
            etat.trace.push({t, x: r.x + r.width / 2, y: r.y + r.height / 2});
            while (etat.trace.length > 2 && t - etat.trace[0].t > FENETRE_VITESSE_MS)
                etat.trace.shift();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _finGrab(w, op) {
        const etat = this._suivies?.get(w);
        if (!etat)
            return;
        if (etat.suivi) {
            GLib.source_remove(etat.suivi);
            etat.suivi = null;
        }
        const trace = etat.trace;
        etat.trace = [];
        if (trace.length < 2)
            return;
        const a = trace[0], b = trace[trace.length - 1];
        const dt = Math.max(1, b.t - a.t);
        const vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt;   // px/ms
        if (Math.hypot(vx, vy) < VITESSE_JET)
            return;   // un déplacement lent ne fait rien de plus
        const zone = w.get_work_area_current_monitor();
        // Le coin visé : le côté vers lequel va chaque composante de la vitesse. Il faut aller vers les deux
        // (un jet franchement horizontal ou vertical n'est pas un jet vers un coin).
        if (Math.min(Math.abs(vx), Math.abs(vy)) < 0.25 * Math.max(Math.abs(vx), Math.abs(vy)))
            return;
        const cx = vx > 0 ? zone.x + zone.width : zone.x;
        const cy = vy > 0 ? zone.y + zone.height : zone.y;
        this._envoyerAuCoin(w, etat, cx, cy);
    }

    _envoyerAuCoin(w, etat, cx, cy) {
        const acteur = etat.acteur;
        this._animation = true;
        // Le pivot au coin visé : la fenêtre rétrécit en y filant.
        const r = w.get_frame_rect();
        acteur.set_pivot_point((cx - r.x) / Math.max(1, r.width), (cy - r.y) / Math.max(1, r.height));
        acteur.ease({
            scale_x: 0.05,
            scale_y: 0.05,
            opacity: 0,
            duration: ANIM_MS,
            mode: Clutter.AnimationMode.EASE_IN_QUAD,
            onComplete: () => {
                this._animation = false;
                w.delete(global.get_current_time());
            },
        });
    }
}
