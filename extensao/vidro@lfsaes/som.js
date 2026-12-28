import GObject from 'gi://GObject';
import Gvc from 'gi://Gvc';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Volume from 'resource:///org/gnome/shell/ui/status/volume.js';
import {Painel, Tracos, caixa, icone, linha, texto} from './comum.js';

export const PainelSom = GObject.registerClass({
    Signals: {'volume-mudou': {}},
}, class VidroSom extends Painel {
    _init() {
        super._init('Som', 'sound');
        this._ctl = Volume.getMixerControl();
        this._icone = icone('audio-volume-muted-symbolic', 'system-status-icon');
        this.add_child(this._icone);

        const topo = caixa('vd-linha');
        this._iconeGrande = icone('audio-volume-high-symbolic');
        this._nome = texto('', 'vd-titulo', {x_expand: true});
        this._pct = texto('', 'vd-numero');
        [this._iconeGrande, this._nome, this._pct].forEach(a => topo.add_child(a));
        this._barra = new Tracos();
        this._barra.connect('mudou', (_b, v) => this._aplicar(this._saida, v));
        this._listas = caixa('', true);
        [topo, this._barra, this._listas].forEach(a => this.conteudo.add_child(a));

        this._ctl.connectObject(
            'state-changed', () => {
                this._trocarSaida();
                this._trocarMic();
            },
            'default-sink-changed', () => this._trocarSaida(),
            'default-source-changed', () => this._trocarMic(),
            'active-output-update', () => this._redesenhar(),
            'output-added', () => this._redesenhar(),
            'output-removed', () => this._redesenhar(),
            'stream-added', () => this._redesenhar(),
            'stream-removed', () => this._redesenhar(), this);
        this._trocarSaida();
        this._trocarMic();
    }

    aoAbrir() {
        this._redesenhar();
    }

    vfunc_scroll_event(event) {
        return this._barra.vfunc_scroll_event(event);
    }

    _volume(s) {
        return s.is_muted ? 0 : s.volume / this._ctl.get_vol_max_norm();
    }

    _aplicar(s, v) {
        if (!s)
            return;
        s.volume = v * this._ctl.get_vol_max_norm();
        if (s.is_muted !== v <= 0)
            s.change_is_muted(v <= 0);
        s.push_volume();
    }

    _trocarSaida() {
        this._saida?.disconnectObject(this);
        this._saida = this._ctl.get_state() === Gvc.MixerControlState.READY
            ? this._ctl.get_default_sink() : null;
        this._saida?.connectObject(
            'notify::volume', () => this._sincronizar(),
            'notify::is-muted', () => this._sincronizar(), this);
        this._sincronizar();
        this._redesenhar();
    }

    _sincronizar() {
        const v = this._saida ? this._volume(this._saida) : 0;
        const nome = v <= 0 ? 'muted' : v < 0.34 ? 'low' : v < 0.67 ? 'medium' : 'high';
        this._icone.icon_name = this._iconeGrande.icon_name = `audio-volume-${nome}-symbolic`;
        this._pct.text = this._saida ? `${Math.round(v * 100)}%` : '–';
        this._barra.valor = v;
        this.emit('volume-mudou');
    }

    estado() {
        return {
            icone: this._icone.icon_name,
            valor: this._barra.valor,
            nome: this._saida ? this._ctl.lookup_device_from_stream(this._saida)?.get_description() ??
                this._saida.get_description() ?? '' : 'Nenhuma saída',
        };
    }

    _trocarMic() {
        const avisar = () => this.emit('volume-mudou');
        this._mic?.disconnectObject(this);
        this._mic = this._ctl.get_state() === Gvc.MixerControlState.READY
            ? this._ctl.get_default_source() : null;
        this._mic?.connectObject('notify::volume', avisar, 'notify::is-muted', avisar, this);
        avisar();
        this._redesenhar();
    }

    estadoMic() {
        if (!this._mic)
            return null;
        const valor = this._volume(this._mic);
        return {
            valor,
            icone: `microphone-sensitivity-${valor <= 0 ? 'muted' : valor < 0.34 ? 'low'
                : valor < 0.67 ? 'medium' : 'high'}-symbolic`,
            nome: this._ctl.lookup_device_from_stream(this._mic)?.get_description() ??
                this._mic.get_description() ?? '',
        };
    }

    definir(v, mic = false) {
        this._aplicar(mic ? this._mic : this._saida, v);
    }

    silenciar(mic = false) {
        const s = mic ? this._mic : this._saida;
        if (!s)
            return;
        const mudo = s.is_muted;
        // reativar com o volume em zero continuaria sem som
        if (mudo && s.volume === 0) {
            s.volume = 0.25 * this._ctl.get_vol_max_norm();
            s.push_volume();
        }
        s.change_is_muted(!mudo);
    }

    _linhaVolume(ic, nome, stream) {
        const l = caixa('vd-linha');
        const pct = texto('', 'vd-pct');
        const barra = new Tracos({style_class: 'vd-tracos vd-tracos-peq'});
        const mostrar = () => {
            const v = this._volume(stream);
            barra.valor = v;
            pct.text = `${Math.round(v * 100)}%`;
        };
        barra.connect('mudou', (_b, v) => this._aplicar(stream, v));
        stream.connectObject('notify::volume', mostrar, 'notify::is-muted', mostrar, barra);
        mostrar();
        [icone(ic), texto(nome, 'vd-titulo vd-nome-app'), barra, pct].forEach(a => l.add_child(a));
        return l;
    }

    _redesenhar() {
        if (!this.menu.isOpen)
            return;
        this._listas.destroy_all_children();
        if (!this._saida) {
            this._nome.text = 'Nenhuma saída de som';
            return;
        }
        // O GNOME já mantém a lista de saídas; a biblioteca não tem como enumerá-las
        const itens = Main.panel.statusArea.quickSettings._volumeOutput?._output?._deviceItems;
        const ativo = this._ctl.lookup_device_from_stream(this._saida);
        this._nome.text = ativo?.get_description() ?? this._saida.get_description() ?? '';
        const saidas = [...itens?.keys() ?? []]
            .map(id => this._ctl.lookup_output_id(id)).filter(d => d);
        if (saidas.length) {
            this._listas.add_child(texto('Saída', 'vd-secao'));
            for (const d of saidas) {
                this._listas.add_child(linha({
                    icone: 'audio-speakers-symbolic',
                    titulo: d.get_description(), sub: d.get_origin(),
                    direita: ativo && d.get_id() === ativo.get_id()
                        ? icone('object-select-symbolic', 'vd-icone-peq') : null,
                    aoClicar: () => this._ctl.change_output(d),
                }));
            }
        }
        const mic = this._ctl.get_default_source();
        if (mic) {
            this._listas.add_child(texto('Microfone', 'vd-secao'));
            this._listas.add_child(this._linhaVolume('audio-input-microphone-symbolic',
                mic.get_description() ?? 'Microfone', mic));
        }
        const apps = this._ctl.get_sink_inputs().filter(s =>
            !s.is_event_stream && s.get_application_id() !== 'org.gnome.VolumeControl');
        if (apps.length) {
            this._listas.add_child(texto('Aplicativos', 'vd-secao'));
            for (const s of apps) {
                this._listas.add_child(this._linhaVolume(
                    s.get_icon_name() || 'audio-x-generic-symbolic',
                    s.get_name() || s.get_description() || 'Aplicativo', s));
            }
        }
    }
});
