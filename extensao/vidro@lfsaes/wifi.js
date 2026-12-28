import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import NM from 'gi://NM';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Interruptor, Painel, abrirAjustes, botao, caixa, icone, linha, texto} from './comum.js';

const MAX_REDES = 8;

const sinal = f => `network-wireless-signal-${
    f < 20 ? 'none' : f < 40 ? 'weak' : f < 50 ? 'ok' : f < 80 ? 'good' : 'excellent'}-symbolic`;
const nomeDe = ap => ap?.get_ssid() ? NM.utils_ssid_to_utf8(ap.get_ssid().get_data()) : null;
const protegida = ap => !!((ap.flags & NM['80211ApFlags'].PRIVACY) || ap.wpa_flags || ap.rsn_flags);
const empresarial = ap => !!((ap.wpa_flags | ap.rsn_flags) & NM['80211ApSecurityFlags'].KEY_MGMT_802_1X);

export const PainelWifi = GObject.registerClass({
    Signals: {'rede-mudou': {}},
}, class VidroWifi extends Painel {
    _init() {
        super._init('Wi-Fi', 'wifi');
        this._icone = icone('network-wireless-offline-symbolic', 'system-status-icon');
        this.add_child(this._icone);
        this._morto = false;
        this.connect('destroy', () => {
            this._morto = true;
        });

        const topo = caixa('vd-linha');
        this._grande = icone('network-wireless-offline-symbolic', 'vd-icone-grande');
        const t = caixa('', true, {x_expand: true});
        this._rede = texto('', 'vd-destaque');
        this._estado = texto('', 'vd-sub');
        t.add_child(this._rede);
        t.add_child(this._estado);
        this._desconectar = botao(texto('Desconectar'), 'vd-link', () => {
            this._wifi?.disconnect_async(null, (d, r) => {
                try {
                    d.disconnect_finish(r);
                } catch (e) {
                    Main.notifyError('Wi-Fi', e.message);
                }
            });
        });
        this._desconectar.x_align = Clutter.ActorAlign.START;
        t.add_child(this._desconectar);
        this._chave = new Interruptor('Wi-Fi');
        this._chave.connect('mudou', (_c, v) => this.ligar(v));
        [this._grande, t, this._chave].forEach(a => topo.add_child(a));

        const cab = caixa('');
        cab.add_child(texto('Outras redes', 'vd-secao', {x_expand: true}));
        cab.add_child(botao(icone('view-refresh-symbolic', 'vd-icone-peq'), 'vd-engrenagem',
            () => this._procurar(), 'Procurar redes'));
        this._lista = caixa('', true);
        [topo, cab, this._lista].forEach(a => this.conteudo.add_child(a));

        NM.Client.new_async(null, (_o, r) => {
            try {
                const nm = NM.Client.new_finish(r);
                if (this._morto)
                    return;
                this._nm = nm;
                nm.connectObject(
                    'notify::wireless-enabled', () => this._sincronizar(),
                    'notify::primary-connection', () => this._sincronizar(),
                    'device-added', () => this._acharPlaca(),
                    'device-removed', () => this._acharPlaca(), this);
                this._acharPlaca();
            } catch (e) {
                console.warn(`Vidro: NetworkManager indisponível: ${e.message}`);
                if (!this._morto)
                    this._sincronizar();
            }
        });
    }

    aoAbrir() {
        this._sincronizar();
        this._procurar();
    }

    _acharPlaca() {
        this._wifi?.disconnectObject(this);
        this._wifi = this._nm.get_devices().find(d => d instanceof NM.DeviceWifi) ?? null;
        this._wifi?.connectObject(
            'notify::active-access-point', () => this._sincronizar(),
            'state-changed', () => this._sincronizar(),
            'access-point-added', () => this._listar(),
            'access-point-removed', () => this._listar(), this);
        this._sincronizar();
    }

    _procurar() {
        if (this._wifi && this._nm.wireless_enabled) {
            this._wifi.request_scan_async(null, (d, r) => {
                try {
                    d.request_scan_finish(r);
                } catch {
                    // o NetworkManager recusa buscas muito seguidas
                }
            });
        }
    }

    _sincronizar() {
        const ligado = this._nm?.wireless_enabled ?? false;
        const ap = this._wifi?.active_access_point ?? null;
        this._ap?.disconnectObject(this);
        this._ap = ap;
        ap?.connectObject('notify::strength', () => this._icones(), this);
        const cabo = this._nm?.primary_connection?.type === '802-3-ethernet';
        this._cabo = cabo;
        this._chave.definir(ligado);
        this._chave.visible = !!this._wifi;
        this._desconectar.visible = !!ap;
        if (ap) {
            this._rede.text = nomeDe(ap) ?? 'Rede oculta';
            this._estado.text = protegida(ap) ? 'Conectado, seguro' : 'Conectado, rede aberta';
        } else {
            this._rede.text = cabo ? 'Rede com fio' : !this._wifi ? 'Sem Wi-Fi'
                : ligado ? 'Não conectado' : 'Wi-Fi desligado';
            this._estado.text = cabo ? 'Conectado pelo cabo' : '';
        }
        this._icones();
        this._listar();
        this.emit('rede-mudou');
    }

    ligar(v) {
        if (this._nm)
            this._nm.wireless_enabled = v;
    }

    estado() {
        return {ligado: this._chave.ligado, temWifi: !!this._wifi, cabo: !!this._cabo,
            rede: this._rede.text, icone: this._icone.icon_name};
    }

    _icones() {
        const n = this._ap ? sinal(this._ap.strength)
            : this._cabo ? 'network-wired-symbolic' : 'network-wireless-offline-symbolic';
        this._icone.icon_name = this._grande.icon_name = n;
    }

    _listar() {
        if (!this.menu.isOpen)
            return;
        this._lista.destroy_all_children();
        if (!this._wifi || !this._nm.wireless_enabled)
            return;
        const atual = nomeDe(this._ap);
        const redes = new Map();
        for (const ap of this._wifi.get_access_points()) {
            const nome = nomeDe(ap);
            if (nome && nome !== atual && (redes.get(nome)?.strength ?? -1) < ap.strength)
                redes.set(nome, ap);
        }
        // filter_connections() derruba o Shell (memória inválida); connection_valid() é o que o GNOME usa
        const perfis = this._nm.get_connections().filter(c => this._wifi.connection_valid(c));
        const lista = [...redes].map(([nome, ap]) => ({
            nome, ap, perfil: perfis.find(c => ap.connection_valid(c)) ?? null,
        })).sort((a, b) => !!b.perfil - !!a.perfil || b.ap.strength - a.ap.strength);
        for (const {nome, ap, perfil} of lista.slice(0, MAX_REDES)) {
            const segura = protegida(ap);
            this._lista.add_child(linha({
                icone: sinal(ap.strength), titulo: nome,
                sub: `${perfil ? 'Salvo, ' : ''}${segura ? 'seguro' : 'aberta'}`,
                direita: segura ? icone('network-wireless-encrypted-symbolic', 'vd-icone-peq') : null,
                aoClicar: () => this._conectar(ap, perfil),
            }));
        }
        if (!lista.length)
            this._lista.add_child(texto('Nenhuma outra rede encontrada', 'vd-sub'));
    }

    _conectar(ap, perfil) {
        this.menu.close();
        const fim = metodo => (c, r) => {
            try {
                c[metodo](r);
            } catch (e) {
                Main.notifyError('Wi-Fi', e.message);
            }
        };
        if (perfil) {
            this._nm.activate_connection_async(perfil, this._wifi, ap.get_path(), null,
                fim('activate_connection_finish'));
        } else if (empresarial(ap)) {
            abrirAjustes('wifi');
        } else {
            // o próprio GNOME pergunta a senha
            this._nm.add_and_activate_connection_async(null, this._wifi, ap.get_path(), null,
                fim('add_and_activate_connection_finish'));
        }
    }
});
