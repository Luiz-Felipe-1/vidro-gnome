// Aba Controles: conexões, som, atalhos, uso da máquina e energia
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import {Extras, Gaveta} from './central.js';
import {Interruptor, Painel, Tracos, abrirAjustes, botao, caixa, divisor, icone, linha, texto} from './comum.js';
import {SegundoPlano} from './segundo.js';

const PONTOS = 10;

function lerTexto(arquivo) {
    try {
        return new TextDecoder().decode(GLib.file_get_contents(arquivo)[1]);
    } catch {
        return null;
    }
}

export const PainelControles = GObject.registerClass(
class VidroControles extends Painel {
    // paineis: função que devolve os outros painéis pelo nome
    _init(paineis) {
        super._init('');
        this._paineis = paineis;
        this.add_style_class_name('vd-botao-controles');
        const rotulo = caixa('vd-rotulo-controles');
        const desenho = Gio.File.new_for_uri(import.meta.url).get_parent()
            .get_child('controles-symbolic.svg');
        rotulo.add_child(icone(new Gio.FileIcon({file: desenho}), 'system-status-icon'));
        rotulo.add_child(texto('Controles'));
        this.add_child(rotulo);
        this.accessible_name = 'Controles';

        this.cabeca.add_child(texto('Controles', 'vd-cabeca-titulo'));
        this.cabeca.add_child(botao(texto('Hoje'), 'vd-aba-texto', () =>
            this._ir(Main.panel.statusArea.dateMenu)));
        this.cabeca.add_child(new St.Widget({x_expand: true}));
        this._iconeCarga = icone('battery-missing-symbolic', 'vd-icone-peq');
        this._textoCarga = texto('', 'vd-titulo');
        const carga = caixa('vd-cabeca');
        carga.add_child(this._iconeCarga);
        carga.add_child(this._textoCarga);
        this._carga = botao(carga, 'vd-carga', () => this._ir(this._paineis().bateria), 'Bateria');
        this.cabeca.add_child(this._carga);
        this.cabeca.add_child(botao(icone('screenshooter-symbolic', 'vd-icone-peq'), 'vd-engrenagem',
            () => this._capturar(), 'Capturar a tela'));
        this.cabeca.add_child(botao(icone('emblem-system-symbolic', 'vd-icone-peq'), 'vd-engrenagem',
            () => {
                this.menu.close();
                abrirAjustes('system');
            }, 'Configurações'));
        this._gpu = [0, 1, 2, 3].map(n => `/sys/class/drm/card${n}/device/gpu_busy_percent`)
            .find(f => GLib.file_test(f, GLib.FileTest.EXISTS)) ?? null;
        this._avisosCfg = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
        this._acoes = SystemActions.getDefault();
        this.connect('destroy', () => this._parar());
        this.menu.connectObject('open-state-changed', (_m, aberto) => {
            if (!aberto)
                this._limpar();
        }, this);
    }

    _ir(outro) {
        this.menu.close();
        outro?.menu.open();
    }

    _parar() {
        if (this._tique)
            GLib.source_remove(this._tique);
        this._tique = 0;
    }

    // o conteúdo só existe com o painel aberto: fechado, ele não gasta nada
    _limpar() {
        this._parar();
        this._segundo = this._extras = this._gavetaBt = null;
        this._abertas = [];
        this.conteudo.destroy_all_children();
    }

    aoAbrir() {
        this._limpar();
        const c = this.conteudo;
        const {wifi, som, bateria} = this._paineis();
        const central = Main.panel.statusArea.quickSettings;

        const redes = caixa('vd-dupla', false, {x_expand: true});
        if (wifi)
            redes.add_child(this._conexao(wifi));
        const bt = central?._bluetooth?.quickSettingsItems[0];
        if (bt)
            redes.add_child(this._bluetooth(bt));
        c.add_child(redes);
        if (this._gavetaBt)
            c.add_child(this._gavetaBt.ator);
        c.add_child(divisor());

        this._niveis(c, som, central?._brightness?.quickSettingsItems[0]);
        c.add_child(divisor());

        const itens = [this._naoPerturbe(),
            this._espelho(central?._darkMode, 'dark-mode-symbolic', 'Modo escuro')];
        if (bateria)
            itens.push(this._manterAtivo(bateria._ativo));
        itens.push(this._espelho(central?._rfkill, 'airplane-mode-symbolic', 'Modo avião'),
            this._atalho('network-wireless-hotspot-symbolic', 'Ponto de acesso', 'Abrir', () => {
                this.menu.close();
                abrirAjustes('wifi');
            }).b,
            this._espelho(central?._nightLight, 'night-light-symbolic', 'Luz noturna'));
        const validos = itens.filter(i => i);
        for (let i = 0; i < validos.length; i += 2) {
            const l = caixa('vd-dupla', false, {x_expand: true});
            l.add_child(validos[i]);
            l.add_child(validos[i + 1] ?? new St.Widget({style_class: 'vd-meia'}));
            c.add_child(l);
        }
        try {
            if (central?.menu)
                this._extras = new Extras(this.menu, central, g => this._umaSo(g));
            if (this._extras)
                c.add_child(this._extras.ator);
        } catch (e) {
            this._extras = null;
            console.error(`Vidro: itens do sistema: ${e.message}`);
        }
        c.add_child(divisor());

        this._medidas = {};
        const usos = caixa('vd-usos', false, {x_align: Clutter.ActorAlign.CENTER});
        for (const [id, nome] of [['cpu', 'Processador'], ['mem', 'Memória'],
            ...this._gpu ? [['gpu', 'Gráficos']] : []]) {
            const col = caixa('vd-uso', true);
            const meio = {x_align: Clutter.ActorAlign.CENTER};
            const valor = texto('–', 'vd-titulo vd-forte', meio);
            const bolinhas = caixa('vd-bolinhas', false, meio);
            for (let i = 0; i < PONTOS; i++)
                bolinhas.add_child(new St.Widget({style_class: 'vd-bolinha'}));
            [valor, bolinhas, texto(nome, 'vd-sub', meio)].forEach(a => col.add_child(a));
            usos.add_child(col);
            this._medidas[id] = {valor, bolinhas};
        }
        c.add_child(usos);
        c.add_child(divisor());

        try {
            this._segundo = new SegundoPlano(this.menu, g => this._umaSo(g));
            const risco = divisor();
            this._segundo.ator.bind_property('visible', risco, 'visible',
                GObject.BindingFlags.SYNC_CREATE);
            c.add_child(this._segundo.ator);
            c.add_child(risco);
        } catch (e) {
            this._segundo = null;
            console.error(`Vidro: segundo plano: ${e.message}`);
        }

        if (bateria?.visible) {
            c.add_child(linha({icone: 'input-gaming-symbolic', titulo: 'Dispositivos',
                direita: icone('go-next-symbolic', 'vd-icone-peq'), aoClicar: () => {
                    this._ir(bateria);
                    bateria._dispositivos.visible = true;
                }}));
        }
        const pe = caixa('vd-pe', false, {x_expand: true});
        const acao = (ic, nome, fn) => {
            const b = botao(icone(ic), 'vd-redondo', () => {
                this.menu.close();
                fn();
            }, nome);
            pe.add_child(b);
        };
        if (this._acoes.canLockScreen)
            acao('system-lock-screen-symbolic', 'Bloquear', () => this._acoes.activateLockScreen());
        if (this._acoes.canSuspend)
            acao('weather-clear-night-symbolic', 'Suspender', () => this._acoes.activateSuspend());
        // o GNOME esconde esta opção quando só há um usuário; a confirmação continua sendo a dele
        acao('system-log-out-symbolic', 'Encerrar sessão', () => this._encerrarSessao());
        if (this._acoes.canRestart)
            acao('system-reboot-symbolic', 'Reiniciar', () => this._acoes.activateRestart());
        if (this._acoes.canPowerOff)
            acao('system-shutdown-symbolic', 'Desligar', () => this._acoes.activatePowerOff());
        c.add_child(pe);

        this._cpu = null;
        this._medir();
        this._mostrarCarga();
        // a primeira medida da CPU precisa de duas leituras
        this._tique = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
            this._medir();
            this._mostrarCarga();
            this._segundo?.atualizar();
            this._extras?.atualizar();
            this._gavetaBt?.atualizar();
            return GLib.SOURCE_CONTINUE;
        });
    }

    // só uma lista aberta por vez, para o painel não passar da altura da tela
    _umaSo(gaveta) {
        if (this._gaveta !== gaveta && this._abertas.includes(this._gaveta))
            this._gaveta.recolher();
        this._gaveta = gaveta;
        this._abertas = [gaveta];
    }

    _mostrarCarga() {
        const {bateria} = this._paineis();
        this._carga.visible = !!bateria?.visible;
        if (!bateria?.visible)
            return;
        this._iconeCarga.icon_name = bateria._icone.icon_name;
        this._textoCarga.text = bateria._carga.n.text;
    }

    _capturar() {
        this.menu.close(0);
        // no próximo quadro, para o painel não sair na foto
        global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            Main.screenshotUI.open().catch(logError);
            return GLib.SOURCE_REMOVE;
        });
    }

    // som, microfone e brilho, com o mesmo desenho
    _niveis(c, som, brilho) {
        const fazer = (ic, titulo, dicaIcone, aoIcone, aoNome, aoMudar) => {
            const l = caixa('vd-linha vd-nivel');
            const desenho = icone(ic);
            const t = caixa('', true, {y_align: Clutter.ActorAlign.CENTER, style_class: 'vd-nome-som'});
            const sub = texto('', 'vd-sub');
            t.add_child(texto(titulo, 'vd-titulo vd-forte'));
            t.add_child(sub);
            const barra = new Tracos();
            const pct = texto('', 'vd-pct');
            barra.connect('mudou', (_b, v) => aoMudar(v));
            l.add_child(aoIcone ? botao(desenho, 'vd-engrenagem', aoIcone, dicaIcone)
                : new St.Bin({style_class: 'vd-engrenagem', child: desenho}));
            l.add_child(aoNome ? botao(t, 'vd-clicavel vd-nome-nivel', aoNome, titulo) : t);
            l.add_child(barra);
            l.add_child(pct);
            c.add_child(l);
            return {l, barra, por: (v, nome, novo) => {
                barra.valor = v;
                pct.text = `${Math.round(v * 100)}%`;
                sub.text = nome;
                sub.visible = !!nome;
                if (novo)
                    desenho.icon_name = novo;
            }};
        };
        if (som) {
            const s = fazer('audio-volume-high-symbolic', 'Som', 'Silenciar ou reativar o som',
                () => som.silenciar(), () => this._ir(som), v => som.definir(v));
            const m = fazer('audio-input-microphone-symbolic', 'Microfone', 'Silenciar ou reativar o microfone',
                () => som.silenciar(true), () => this._ir(som), v => som.definir(v, true));
            const sinc = () => {
                const e = som.estado();
                s.por(e.valor, e.nome, e.icone);
                const mic = som.estadoMic();
                m.l.visible = !!mic;
                if (mic)
                    m.por(mic.valor, mic.nome, mic.icone);
            };
            som.connectObject('volume-mudou', sinc, s.barra);
            sinc();
        }
        if (brilho?.slider) {
            const b = fazer('display-brightness-symbolic', 'Brilho', null, null, null,
                v => (brilho.slider.value = v));
            const sinc = () => {
                b.l.visible = brilho.visible;
                b.por(brilho.slider.value, '');
            };
            brilho.slider.connectObject('notify::value', sinc, b.l);
            brilho.connectObject('notify::visible', sinc, b.l);
            sinc();
        }
    }

    _encerrarSessao() {
        Main.overview.hide();
        Gio.DBus.session.call('org.gnome.SessionManager', '/org/gnome/SessionManager',
            'org.gnome.SessionManager', 'Logout', new GLib.Variant('(u)', [0]), null,
            Gio.DBusCallFlags.NONE, -1, null, (c, r) => {
                try {
                    c.call_finish(r);
                } catch (e) {
                    // cancelar na janela de confirmação também cai aqui
                    console.log(`Vidro: encerrar sessão: ${e.message}`);
                }
            });
    }

    _meia(ic, nome, sub, direita, aoClicar) {
        const l = caixa('vd-meia vd-linha-caixa');
        l.add_child(icone(ic));
        const t = caixa('', true, {x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        t.add_child(nome);
        t.add_child(sub);
        const b = botao(t, 'vd-clicavel', aoClicar);
        b.x_expand = true;
        b.x_align = Clutter.ActorAlign.FILL;
        t.x_align = Clutter.ActorAlign.START;
        l.add_child(b);
        l.add_child(direita);
        return l;
    }

    _conexao(wifi) {
        const nome = texto('', 'vd-titulo vd-forte');
        const sub = texto('', 'vd-sub');
        const chave = new Interruptor('Wi-Fi');
        const l = this._meia('network-wireless-symbolic', nome, sub, chave, () => this._ir(wifi));
        const sinc = () => {
            const e = wifi.estado();
            l.get_first_child().icon_name = e.icone;
            nome.text = e.cabo ? 'Rede com fio' : 'Wi-Fi';
            sub.text = e.cabo ? 'Conectada' : e.rede;
            chave.definir(e.ligado);
            chave.visible = e.temWifi;
        };
        chave.connect('mudou', (_c, v) => wifi.ligar(v));
        wifi.connectObject('rede-mudou', sinc, l);
        sinc();
        return l;
    }

    _bluetooth(item) {
        this._gavetaBt = new Gaveta(this.menu, item, g => this._umaSo(g));
        const sub = texto('', 'vd-sub');
        const chave = new Interruptor('Bluetooth');
        const l = this._meia('bluetooth-active-symbolic', texto('Bluetooth', 'vd-titulo vd-forte'),
            sub, chave, () => this._gavetaBt.alternar());
        const sinc = () => {
            sub.text = !item.visible ? 'Indisponível'
                : item.subtitle || (item.checked ? 'Ligado' : 'Desligado');
            chave.definir(item.checked);
            chave.reactive = item.visible;
            chave.opacity = item.visible ? 255 : 110;
        };
        chave.connect('mudou', () => item.emit('clicked', 1));
        item.connectObject('notify::checked', sinc, 'notify::subtitle', sinc,
            'notify::visible', sinc, l);
        sinc();
        return l;
    }

    _atalho(ic, nome, estado, aoClicar) {
        const l = caixa('vd-linha-caixa', false, {x_expand: true});
        const e = texto(estado, 'vd-sub');
        [icone(ic), texto(nome, 'vd-titulo', {x_expand: true}), e].forEach(a => l.add_child(a));
        const b = botao(l, 'vd-meia vd-atalho vd-clicavel', aoClicar, nome);
        const definir = v => {
            e.text = v ? 'Ligado' : 'Desl.';
            if (v)
                b.add_style_class_name('ligado');
            else
                b.remove_style_class_name('ligado');
        };
        return {b, definir};
    }

    // acompanha um botão da central do GNOME, que continua fazendo o trabalho
    _espelho(indicador, ic, nome) {
        const item = indicador?.quickSettingsItems[0];
        if (!item)
            return null;
        const {b, definir} = this._atalho(ic, nome, '', () => {
            if (item.toggle_mode)
                item.checked = !item.checked;
            else
                item.emit('clicked', 1);
        });
        const sinc = () => {
            definir(item.checked);
            b.reactive = item.visible;
            b.opacity = item.visible ? 255 : 110;
        };
        item.connectObject('notify::checked', sinc, 'notify::visible', sinc, b);
        sinc();
        return b;
    }

    _naoPerturbe() {
        const cfg = this._avisosCfg;
        const {b, definir} = this._atalho('notifications-disabled-symbolic', 'Não perturbe', '', () =>
            cfg.set_boolean('show-banners', !cfg.get_boolean('show-banners')));
        const sinc = () => definir(!cfg.get_boolean('show-banners'));
        cfg.connectObject('changed::show-banners', sinc, b);
        sinc();
        return b;
    }

    _manterAtivo(chave) {
        const {b, definir} = this._atalho('preferences-desktop-screensaver-symbolic', 'Manter ativo', '',
            () => {
                chave.emit('clicked', 1);
                definir(chave.ligado);
            });
        definir(chave.ligado);
        return b;
    }

    _medir() {
        const por = (id, txt, fracao) => {
            const m = this._medidas[id];
            if (!m)
                return;
            m.valor.text = txt;
            const acesas = Math.ceil(fracao * PONTOS);
            m.bolinhas.get_children().forEach((b, i) => (b.opacity = i < acesas ? 255 : 70));
        };
        const n = lerTexto('/proc/stat')?.split('\n')[0].trim().split(/\s+/).slice(1, 9).map(Number);
        if (n) {
            const agora = {total: n.reduce((a, b) => a + b, 0), parado: n[3] + n[4]};
            if (this._cpu && agora.total > this._cpu.total) {
                const f = 1 - (agora.parado - this._cpu.parado) / (agora.total - this._cpu.total);
                por('cpu', `${Math.round(f * 100)}%`, f);
            }
            this._cpu = agora;
        }
        const mem = lerTexto('/proc/meminfo');
        const kb = k => Number(mem?.match(new RegExp(`^${k}:\\s+(\\d+)`, 'm'))?.[1] ?? 0);
        if (kb('MemTotal')) {
            const usada = kb('MemTotal') - kb('MemAvailable');
            por('mem', `${(usada / 1048576).toFixed(1).replace('.', ',')} GB`, usada / kb('MemTotal'));
        }
        if (this._gpu) {
            const g = parseInt(lerTexto(this._gpu) ?? '');
            if (Number.isFinite(g))
                por('gpu', `${g}%`, g / 100);
        }
    }
});
