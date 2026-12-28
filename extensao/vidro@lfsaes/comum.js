// Peças usadas por todos os painéis
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

const V = Clutter.Orientation.VERTICAL;
const MEIO = Clutter.ActorAlign.CENTER;

export function caixa(classe = '', vertical = false, extra = {}) {
    const p = {style_class: classe, ...extra};
    if (vertical)
        p.orientation = V;
    return new St.BoxLayout(p);
}

export function texto(t, classe = '', extra = {}) {
    const l = new St.Label({text: t, style_class: classe, y_align: MEIO, ...extra});
    l.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return l;
}

export function icone(nome, classe = 'vd-icone', extra = {}) {
    const p = {style_class: classe, y_align: MEIO, ...extra};
    if (typeof nome === 'string')
        p.icon_name = nome;
    else
        p.gicon = nome;
    return new St.Icon(p);
}

// Nome da função, mostrado ao parar o mouse em cima
export function dica(ator, nome, menu = null) {
    let espera = 0, balao = null;
    const sumir = () => {
        if (espera)
            GLib.source_remove(espera);
        espera = 0;
        balao?.destroy();
        balao = null;
    };
    const mostrar = () => {
        espera = 0;
        if (!ator.mapped || menu?.isOpen)
            return GLib.SOURCE_REMOVE;
        balao = new St.Label({style_class: 'vd-dica', text: nome});
        Main.layoutManager.addTopChrome(balao);
        const [x, y] = ator.get_transformed_position();
        const [w, h] = ator.get_transformed_size();
        const [, larg] = balao.get_preferred_width(-1);
        const [, alt] = balao.get_preferred_height(-1);
        const m = Main.layoutManager.monitors.find(o =>
            x >= o.x && x < o.x + o.width && y >= o.y && y < o.y + o.height) ??
            Main.layoutManager.primaryMonitor;
        const px = Math.max(m.x + 4, Math.min(m.x + m.width - larg - 4, x + w / 2 - larg / 2));
        const cabe = y + h + 6 + alt <= m.y + m.height;
        balao.set_position(Math.round(px), Math.round(cabe ? y + h + 6 : y - alt - 6));
        return GLib.SOURCE_REMOVE;
    };
    ator.connect('notify::hover', () => {
        sumir();
        if (ator.hover)
            espera = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 450, mostrar);
    });
    ator.connect('button-press-event', () => {
        sumir();
        return Clutter.EVENT_PROPAGATE;
    });
    ator.connect('notify::mapped', () => {
        if (!ator.mapped)
            sumir();
    });
    ator.connect('destroy', sumir);
    menu?.connect('open-state-changed', sumir);
}

export function botao(filho, classe, aoClicar, nome = null) {
    const b = new St.Button({
        style_class: classe, child: filho, can_focus: true, y_align: MEIO,
        accessible_name: nome,
    });
    b.connect('clicked', aoClicar);
    // botões só com ícone dizem o que fazem
    if (nome && filho instanceof St.Icon)
        dica(b, nome);
    return b;
}

export function divisor() {
    return new St.Widget({style_class: 'vd-divisor', x_expand: true, height: 1});
}

// Linha: ícone, título com subtítulo e um elemento à direita
export function linha({icone: ic, titulo, sub, direita, aoClicar}) {
    const c = caixa('vd-linha-caixa', false, {x_expand: true});
    if (ic)
        c.add_child(icone(ic));
    const t = caixa('', true, {x_expand: true, y_align: MEIO});
    t.add_child(texto(titulo, 'vd-titulo'));
    if (sub)
        t.add_child(texto(sub, 'vd-sub'));
    c.add_child(t);
    if (direita)
        c.add_child(direita);
    if (!aoClicar) {
        c.add_style_class_name('vd-linha');
        return c;
    }
    const b = botao(c, 'vd-linha vd-clicavel', aoClicar, titulo);
    b.x_expand = true;
    return b;
}

export function abrirAjustes(painel) {
    Main.overview.hide();
    try {
        Gio.Subprocess.new(['gnome-control-center', painel], Gio.SubprocessFlags.NONE);
    } catch (e) {
        Main.notifyError('Vidro', e.message);
    }
}

export const Interruptor = GObject.registerClass({
    Signals: {'mudou': {param_types: [GObject.TYPE_BOOLEAN]}},
}, class VidroInterruptor extends St.Button {
    _init(nome) {
        super._init({style_class: 'vd-chave', can_focus: true, y_align: MEIO, x_expand: false,
            accessible_name: nome});
        this._bola = new St.Widget({style_class: 'vd-chave-bola', y_align: MEIO});
        this.child = this._bola;
        this.ligado = false;
        this.connect('clicked', () => {
            this.definir(!this.ligado);
            this.emit('mudou', this.ligado);
        });
        this.definir(false);
    }

    definir(v) {
        this.ligado = v;
        this._bola.x_align = v ? Clutter.ActorAlign.END : Clutter.ActorAlign.START;
        this._bola.x_expand = true;
        if (v)
            this.add_style_class_name('ligada');
        else
            this.remove_style_class_name('ligada');
    }
});

// Barra de volume em tracinhos: clique, arraste e rolagem
export const Tracos = GObject.registerClass({
    Signals: {'mudou': {param_types: [GObject.TYPE_DOUBLE]}},
}, class VidroTracos extends St.DrawingArea {
    _init(params = {}) {
        super._init({style_class: 'vd-tracos', reactive: true, x_expand: true,
            y_align: MEIO, ...params});
        this._valor = 0;
        this._grab = null;
        this.connect('destroy', () => this._soltar());
    }

    set valor(v) {
        this._valor = Math.min(1, Math.max(0, v));
        this.queue_repaint();
    }

    get valor() {
        return this._valor;
    }

    vfunc_repaint() {
        const cr = this.get_context();
        const [w, h] = this.get_surface_size();
        const cor = this.get_theme_node().get_foreground_color();
        const n = Math.max(1, Math.floor(w / 7));
        const passo = w / n;
        for (let i = 0; i < n; i++) {
            const a = i < Math.round(this._valor * n) ? 1 : 0.28;
            cr.setSourceRGBA(cor.red / 255, cor.green / 255, cor.blue / 255, a);
            cr.rectangle(i * passo, 0, 3, h);
            cr.fill();
        }
        cr.$dispose();
    }

    _doEvento(event) {
        const [x] = event.get_coords();
        const [x0] = this.get_transformed_position();
        const [w] = this.get_transformed_size();
        if (w > 0)
            this._mudar((x - x0) / w);
    }

    _mudar(v) {
        this.valor = v;
        this.emit('mudou', this._valor);
    }

    _soltar() {
        this._grab?.dismiss();
        this._grab = null;
    }

    vfunc_button_press_event(event) {
        if (event.get_button() !== 1)
            return Clutter.EVENT_PROPAGATE;
        this._soltar();
        this._grab = global.stage.grab(this);
        this._doEvento(event);
        return Clutter.EVENT_STOP;
    }

    vfunc_motion_event(event) {
        if (!this._grab)
            return Clutter.EVENT_PROPAGATE;
        this._doEvento(event);
        return Clutter.EVENT_STOP;
    }

    vfunc_button_release_event() {
        this._soltar();
        return Clutter.EVENT_STOP;
    }

    vfunc_scroll_event(event) {
        const d = event.get_scroll_direction();
        if (d === Clutter.ScrollDirection.UP)
            this._mudar(this._valor + 0.05);
        else if (d === Clutter.ScrollDirection.DOWN)
            this._mudar(this._valor - 0.05);
        else
            return Clutter.EVENT_PROPAGATE;
        return Clutter.EVENT_STOP;
    }
});

// Botão da barra com o painel de vidro
export const Painel = GObject.registerClass(
class VidroPainel extends PanelMenu.Button {
    _init(titulo, ajustes = null) {
        super._init(0.5, titulo);
        this.add_style_class_name('vd-botao-barra');
        this.menu.box.add_style_class_name('vd-painel');
        this.corpo = caixa('vd-corpo', true);
        this.menu.box.add_child(this.corpo);

        this.cabeca = caixa('vd-cabeca');
        this.corpo.add_child(this.cabeca);
        if (titulo)
            this.cabeca.add_child(texto(titulo, 'vd-cabeca-titulo'));
        if (ajustes) {
            this.cabeca.add_child(botao(icone('emblem-system-symbolic', 'vd-icone-peq'),
                'vd-engrenagem', () => {
                    this.menu.close();
                    abrirAjustes(ajustes);
                }, 'Configurações'));
        }
        this.conteudo = caixa('vd-conteudo', true, {x_expand: true});
        this.corpo.add_child(this.conteudo);

        this.menu.connect('open-state-changed', (_m, aberto) => {
            if (aberto)
                this.aoAbrir();
        });
    }

    aoAbrir() {}
});
