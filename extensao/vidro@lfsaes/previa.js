// Prévia das janelas abertas ao parar o mouse num ícone do dock
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {botao, caixa, icone, texto} from './comum.js';

const ESPERA = 350;   // parado no ícone até abrir
const FOLGA = 280;    // tempo para levar o mouse do ícone até a prévia
const LARG = 210, ALT = 126;
const MAXIMO = 5;

export class Previa {
    constructor(monitor, aoAbrir) {
        this._monitor = monitor;
        this._aoAbrir = aoAbrir;
        this._item = null;
        this._cartao = null;
        this._abrirId = 0;
        this._fecharId = 0;
        Main.overview.connectObject('showing', () => this.fechar(), this);
    }

    get item() {
        return this._cartao ? this._item : null;
    }

    _cancelar(qual) {
        if (this[qual])
            GLib.source_remove(this[qual]);
        this[qual] = 0;
    }

    _depois(qual, ms, fn) {
        this._cancelar(qual);
        this[qual] = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this[qual] = 0;
            fn();
            return GLib.SOURCE_REMOVE;
        });
    }

    _janelas(app) {
        return app.get_windows().filter(w => !w.skip_taskbar);
    }

    // chamado a cada movimento, com o ícone que está sob o mouse
    sobre(item, x, base) {
        this._cancelar('_fecharId');
        if (item === this._item)
            return;
        const estavaAberta = !!this._cartao;
        this.fechar();
        this._item = item;
        const app = item?.child?.app;
        if (!app || !this._janelas(app).length)
            return;
        this._depois('_abrirId', estavaAberta ? 60 : ESPERA, () => this._abrir(app, x, base));
    }

    saiu() {
        this._cancelar('_abrirId');
        if (!this._cartao) {
            this._item = null;
            return;
        }
        this._depois('_fecharId', FOLGA, () => {
            if (this._cartao?.hover)
                return; // o mouse está na prévia; fecha quando sair dela
            this.fechar();
        });
    }

    fechar() {
        this._cancelar('_abrirId');
        this._cancelar('_fecharId');
        const c = this._cartao;
        this._cartao = null;
        this._item = null;
        c?.destroy();
    }

    _abrir(app, x, base) {
        const janelas = this._janelas(app).slice(0, MAXIMO);
        if (!janelas.length)
            return;
        const cartao = caixa('vd-previa', false, {reactive: true, track_hover: true});
        this._cartao = cartao;
        for (const j of janelas)
            cartao.add_child(this._janela(app, j, x));
        Main.layoutManager.addTopChrome(cartao);
        const [, larg] = cartao.get_preferred_width(-1);
        const [, alt] = cartao.get_preferred_height(larg);
        const m = Main.layoutManager.monitors[this._monitor] ?? Main.layoutManager.primaryMonitor;
        const px = Math.max(m.x + 8, Math.min(m.x + m.width - larg - 8, x - larg / 2));
        cartao.set_position(Math.round(px), Math.round(base - alt));
        this._aoAbrir();
        cartao.opacity = 0;
        cartao.ease({opacity: 255, duration: 120, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        cartao.connect('notify::hover', () => {
            if (cartao.hover)
                this._cancelar('_fecharId');
            else
                this.saiu();
        });
    }

    _janela(app, j, x) {
        const c = caixa('vd-previa-janela', true);
        const cab = caixa('vd-aviso-cabeca');
        const titulo = texto(j.title || app.get_name(), 'vd-previa-titulo', {x_expand: true});
        titulo.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        cab.add_child(titulo);
        cab.add_child(botao(icone('window-close-symbolic', 'vd-icone-peq'), 'vd-engrenagem',
            () => j.delete(global.get_current_time()), 'Fechar janela'));
        c.add_child(cab);

        const quadro = new St.Widget({layout_manager: new Clutter.BinLayout(),
            width: LARG, height: ALT, clip_to_allocation: true});
        const ator = j.get_compositor_private();
        const [w, h] = ator?.get_size() ?? [0, 0];
        if (w > 0 && h > 0) {
            const k = Math.min(LARG / w, ALT / h);
            quadro.add_child(new Clutter.Clone({source: ator, width: w * k, height: h * k,
                x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER,
                x_expand: true, y_expand: true}));
        } else {
            const ic = app.create_icon_texture(64);
            ic.set({x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER,
                x_expand: true, y_expand: true});
            quadro.add_child(ic);
        }
        c.add_child(botao(quadro, 'vd-previa-quadro', () => {
            this.fechar();
            Main.activateWindow(j);
        }, j.title));
        // a janela pode ser fechada com a prévia aberta
        j.connectObject('unmanaging', () => {
            const item = this._item;
            const cartao = this._cartao;
            c.destroy();
            if (!cartao?.get_n_children()) {
                this.fechar();
                return;
            }
            const [, larg] = cartao.get_preferred_width(-1);
            cartao.x = Math.round(x - larg / 2);
            this._item = item;
        }, c);
        return c;
    }

    destroy() {
        this.fechar();
        Main.overview.disconnectObject(this);
    }
}
