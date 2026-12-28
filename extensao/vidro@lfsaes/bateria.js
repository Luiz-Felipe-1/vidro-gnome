import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import {Interruptor, Painel, botao, caixa, divisor, icone, linha, texto} from './comum.js';

const UP = 'org.freedesktop.UPower';
const PP = 'org.freedesktop.UPower.PowerProfiles';
const PP_OBJ = '/org/freedesktop/UPower/PowerProfiles';
const ESTADOS = {1: 'Carregando', 2: 'Usando a bateria', 3: 'Vazia', 4: 'Carga completa',
    5: 'Na tomada, sem carregar', 6: 'Usando a bateria'};
const MODOS = [['power-saver', 'Eficiência'], ['balanced', 'Equilibrado'], ['performance', 'Desempenho']];
const num = (v, casas = 1) => v.toFixed(casas).replace('.', ',');

const Pilha = GObject.registerClass(
class VidroPilha extends St.DrawingArea {
    _init(verde) {
        super._init({style_class: 'vd-pilha', x_align: Clutter.ActorAlign.CENTER});
        this._verde = verde;
        this._nivel = 0;
    }

    set nivel(v) {
        this._nivel = Math.min(1, Math.max(0, v));
        this.queue_repaint();
    }

    set raio(v) {
        this._raio = v;
        this.queue_repaint();
    }

    vfunc_repaint() {
        const cr = this.get_context();
        const [w, h] = this.get_surface_size();
        const ret = (x, y, l, a, r) => {
            cr.newSubPath();
            cr.arc(x + l - r, y + r, r, -Math.PI / 2, 0);
            cr.arc(x + l - r, y + a - r, r, 0, Math.PI / 2);
            cr.arc(x + r, y + a - r, r, Math.PI / 2, Math.PI);
            cr.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI);
            cr.closePath();
        };
        const k = h / 100;
        cr.setSourceRGBA(0.08, 0.09, 0.1, 1);
        ret(w * 0.3, 0, w * 0.4, 9 * k, 3 * k);
        cr.fill();
        ret(0, 11 * k, w, 89 * k, 11 * k);
        cr.fill();
        const b = 5 * k;
        ret(b, 11 * k + b, w - 2 * b, 89 * k - 2 * b, 7 * k);
        cr.clip();
        cr.setSourceRGBA(1, 1, 1, 0.85);
        cr.paint();
        const area = 89 * k - 2 * b;
        const baixo = this._nivel <= 0.15 && this._verde;
        if (baixo)
            cr.setSourceRGBA(0.85, 0.27, 0.24, 1);
        else if (this._verde)
            cr.setSourceRGBA(0.36, 0.62, 0.42, 1);
        else
            cr.setSourceRGBA(0.45, 0.5, 0.56, 1);
        cr.rectangle(b, 11 * k + b + area * (1 - this._nivel), w - 2 * b, area * this._nivel);
        cr.fill();
        if (this._raio) {
            cr.setSourceRGBA(0.08, 0.09, 0.1, 1);
            const pontos = [[4, -16], [-10, 3], [-1, 3], [-4, 16], [10, -3], [1, -3]];
            pontos.forEach(([x, y], i) =>
                cr[i ? 'lineTo' : 'moveTo'](w / 2 + x * k, 56 * k + y * k));
            cr.closePath();
            cr.fill();
        }
        cr.$dispose();
    }
});

export const PainelBateria = GObject.registerClass(
class VidroBateria extends Painel {
    _init() {
        super._init('Bateria', 'power');
        this._icone = icone('battery-missing-symbolic', 'system-status-icon');
        this.add_child(this._icone);
        this._cancelar = new Gio.Cancellable();
        this._disp = new Map();
        this._cookie = 0;
        this.connect('destroy', () => {
            this._cancelar.cancel();
            this._manterAtivo(false);
        });

        const par = caixa('vd-pilhas', false, {x_align: Clutter.ActorAlign.CENTER});
        const coluna = (verde, ic, rotulo) => {
            const c = caixa('vd-pilha-coluna', true);
            const pilha = new Pilha(verde);
            const sobre = new St.Widget({layout_manager: new Clutter.BinLayout(),
                x_align: Clutter.ActorAlign.CENTER});
            sobre.add_child(pilha);
            if (ic) {
                sobre.add_child(icone(ic, 'vd-pilha-icone', {x_expand: true, y_expand: true,
                    x_align: Clutter.ActorAlign.CENTER}));
            }
            const n = texto('–', 'vd-numero', {x_align: Clutter.ActorAlign.CENTER});
            [sobre, n, texto(rotulo, 'vd-sub', {x_align: Clutter.ActorAlign.CENTER})]
                .forEach(a => c.add_child(a));
            par.add_child(c);
            return {pilha, n};
        };
        this._carga = coluna(true, null, 'Carga');
        this._saude = coluna(false, 'emblem-favorite-symbolic', 'Saúde');
        this._estado = texto('', 'vd-estado', {x_align: Clutter.ActorAlign.CENTER});

        this._modos = caixa('vd-modos', false, {x_expand: true});
        this._botoesModo = new Map();
        for (const [id, nome] of MODOS) {
            const b = botao(texto(nome), 'vd-modo', () => this._definirModo(id));
            b.x_expand = true;
            this._modos.add_child(b);
            this._botoesModo.set(id, b);
        }
        this._tituloModos = texto('Modo de energia', 'vd-secao');

        this._ativo = new Interruptor('Manter ativo');
        this._ativo.connect('mudou', (_c, v) => this._manterAtivo(v));
        this._cfg = new Gio.Settings({schema_id: 'org.gnome.settings-daemon.plugins.power'});
        const eco = new Interruptor('Economia automática');
        eco.definir(this._cfg.get_boolean('power-saver-profile-on-low-battery'));
        eco.connect('mudou', (_c, v) => this._cfg.set_boolean('power-saver-profile-on-low-battery', v));
        this._cfg.connectObject('changed::power-saver-profile-on-low-battery', () =>
            eco.definir(this._cfg.get_boolean('power-saver-profile-on-low-battery')), this);

        this._relatorio = caixa('vd-relatorio', true, {visible: false});
        this._dispositivos = caixa('vd-relatorio', true, {visible: false});
        const seta = () => icone('go-next-symbolic', 'vd-icone-peq');
        [par, this._estado, divisor(), this._tituloModos, this._modos, divisor(),
            linha({icone: 'preferences-desktop-screensaver-symbolic', titulo: 'Manter ativo',
                sub: 'A tela fica ligada e o PC não suspende', direita: this._ativo}),
            linha({icone: 'power-profile-power-saver-symbolic', titulo: 'Economia automática',
                sub: 'Liga quando a bateria está baixa', direita: eco}),
            linha({icone: 'view-list-symbolic', titulo: 'Relatório da bateria', direita: seta(),
                aoClicar: () => this._alternar(this._relatorio)}),
            this._relatorio,
            linha({icone: 'input-gaming-symbolic', titulo: 'Dispositivos', direita: seta(),
                aoClicar: () => this._alternar(this._dispositivos)}),
            this._dispositivos,
        ].forEach(a => this.conteudo.add_child(a));

        this._iniciar().catch(e => {
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                console.warn(`Vidro: bateria: ${e.message}`);
        });
    }

    _alternar(a) {
        a.visible = !a.visible;
    }

    _proxy(nome, obj, iface) {
        return new Promise((ok, erro) => {
            Gio.DBusProxy.new_for_bus(Gio.BusType.SYSTEM, Gio.DBusProxyFlags.NONE, null,
                nome, obj, iface, this._cancelar, (_o, r) => {
                    try {
                        ok(Gio.DBusProxy.new_for_bus_finish(r));
                    } catch (e) {
                        erro(e);
                    }
                });
        });
    }

    async _iniciar() {
        this._modo = await this._proxy(PP, PP_OBJ, PP);
        this._modo.connectObject('g-properties-changed', () => this._mostrarModo(), this);
        this._mostrarModo();

        this._up = await this._proxy(UP, '/org/freedesktop/UPower', UP);
        this._up.connectObject('g-signal', (_p, _s, sinal, args) => {
            const [obj] = args.deepUnpack();
            if (sinal === 'DeviceAdded') {
                this._adicionar(obj).catch(() => {});
            } else if (sinal === 'DeviceRemoved') {
                this._disp.get(obj)?.disconnectObject(this);
                this._disp.delete(obj);
                this._mostrar();
            }
        }, this);
        const objs = await new Promise((ok, erro) => {
            this._up.call('EnumerateDevices', null, Gio.DBusCallFlags.NONE, -1, this._cancelar,
                (p, r) => {
                    try {
                        ok(p.call_finish(r).deepUnpack()[0]);
                    } catch (e) {
                        erro(e);
                    }
                });
        });
        for (const o of objs)
            await this._adicionar(o);
        this._mostrar();
    }

    async _adicionar(obj) {
        const p = await this._proxy(UP, obj, `${UP}.Device`);
        this._disp.set(obj, p);
        p.connectObject('g-properties-changed', () => this._mostrar(), this);
        this._mostrar();
    }

    _val(p, nome) {
        return p?.get_cached_property(nome)?.deepUnpack();
    }

    _mostrarModo() {
        const atual = this._val(this._modo, 'ActiveProfile');
        const tem = (this._val(this._modo, 'Profiles') ?? [])
            .map(m => m.Profile?.deepUnpack?.() ?? m.Profile);
        this._modos.visible = this._tituloModos.visible = !!atual;
        for (const [id, b] of this._botoesModo) {
            b.visible = tem.includes(id);
            if (id === atual)
                b.add_style_class_name('escolhido');
            else
                b.remove_style_class_name('escolhido');
        }
    }

    _definirModo(id) {
        this._modo?.call('org.freedesktop.DBus.Properties.Set',
            new GLib.Variant('(ssv)', [PP, 'ActiveProfile', new GLib.Variant('s', id)]),
            Gio.DBusCallFlags.NONE, -1, null, (p, r) => {
                try {
                    p.call_finish(r);
                } catch (e) {
                    console.warn(`Vidro: modo de energia: ${e.message}`);
                }
            });
    }

    _manterAtivo(v) {
        const sm = (metodo, args, tipo, feito) => Gio.DBus.session.call(
            'org.gnome.SessionManager', '/org/gnome/SessionManager', 'org.gnome.SessionManager',
            metodo, args, tipo, Gio.DBusCallFlags.NONE, -1, null, (c, r) => {
                try {
                    feito?.(c.call_finish(r));
                } catch (e) {
                    console.warn(`Vidro: manter ativo: ${e.message}`);
                    if (metodo === 'Inhibit' && !this._cancelar.is_cancelled())
                        this._ativo.definir(false);
                }
            });
        const soltar = c => sm('Uninhibit', new GLib.Variant('(u)', [c]), null);
        this._querAtivo = v;
        if (!v) {
            if (this._cookie)
                soltar(this._cookie);
            this._cookie = 0;
            return;
        }
        // 4 = não suspender, 8 = não considerar ocioso
        sm('Inhibit', new GLib.Variant('(susu)', ['vidro', 0, 'Manter ativo', 12]),
            new GLib.VariantType('(u)'), r => {
                const [c] = r.deepUnpack();
                if (!this._querAtivo || this._cookie)
                    soltar(c);
                else
                    this._cookie = c;
            });
    }

    _mostrar() {
        const todos = [...this._disp.values()];
        const bat = todos.find(p => this._val(p, 'Type') === 2 && this._val(p, 'PowerSupply'));
        this.visible = !!bat;
        if (!bat)
            return;
        const v = n => this._val(bat, n) ?? 0;
        const pct = v('Percentage'), est = v('State');
        const carregando = est === 1;
        const cheio = est === 4;
        this._icone.icon_name = `battery-level-${Math.floor(pct / 10) * 10}${
            cheio && pct >= 100 ? '-charged' : carregando || est === 5 || cheio ? '-charging' : ''}-symbolic`;
        this._carga.pilha.nivel = pct / 100;
        this._carga.n.text = `${Math.round(pct)}%`;
        this._carga.pilha.raio = carregando;
        const s = v('Capacity');
        this._saude.pilha.nivel = s / 100;
        this._saude.n.text = s ? `${Math.round(s)}%` : '–';
        const seg = carregando ? v('TimeToFull') : v('TimeToEmpty');
        const h = Math.floor(seg / 3600), m = Math.floor(seg % 3600 / 60);
        this._estado.text = (ESTADOS[est] ?? 'Estado desconhecido') +
            (seg > 0 ? ` · ${h ? `${h} h ` : ''}${m} min ${carregando ? 'para completar' : 'restantes'}` : '');

        this._relatorio.destroy_all_children();
        const item = (a, b) => {
            const l = caixa('');
            l.add_child(texto(a, 'vd-sub', {x_expand: true}));
            l.add_child(texto(b, 'vd-sub'));
            this._relatorio.add_child(l);
        };
        item('Capacidade atual', `${num(v('EnergyFull'))} Wh`);
        item('Capacidade de fábrica', `${num(v('EnergyFullDesign'))} Wh`);
        item(carregando ? 'Entrando agora' : 'Consumo agora', `${num(v('EnergyRate'))} W`);
        if (v('ChargeCycles') > 0)
            item('Ciclos de carga', `${v('ChargeCycles')}`);

        this._dispositivos.destroy_all_children();
        const outros = todos.filter(p => p !== bat && this._val(p, 'Type') > 2);
        for (const p of outros) {
            this._dispositivos.add_child(linha({
                icone: this._val(p, 'IconName') || 'input-mouse-symbolic',
                titulo: this._val(p, 'Model') || 'Dispositivo',
                direita: texto(`${Math.round(this._val(p, 'Percentage') ?? 0)}%`, 'vd-pct'),
            }));
        }
        if (!outros.length)
            this._dispositivos.add_child(texto('Nenhum dispositivo com bateria conectado', 'vd-sub'));
    }
});
