// Vidro: painéis próprios na barra do GNOME (tempo, Wi-Fi, som, bateria e notificações)
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import {PainelAvisos} from './avisos.js';
import {CentralEscondida} from './central.js';
import {PainelBateria} from './bateria.js';
import {dica, icone, texto} from './comum.js';
import {PainelControles} from './controles.js';
import {LenteDock} from './dock.js';
import {Hoje} from './hoje.js';
import {PastasColoridas} from './pastas.js';
import {BandejaEscondida} from './segundo.js';
import {PainelSom} from './som.js';
import {PainelTempo} from './tempo.js';
import {PainelWifi} from './wifi.js';

// ícones da central do GNOME que os painéis substituem
const REPETIDOS = ['_network', '_volumeOutput', '_system'];

export default class Vidro extends Extension {
    enable() {
        this._botoes = [];
        this._paineis = {};
        this._escondidos = [];
        const direita = Main.panel._rightBox;
        const central = Main.panel.statusArea.quickSettings;

        const por = (nome, rotulo, criar, pos, lado = 'right') => {
            // se um painel falhar, os outros continuam funcionando
            try {
                const b = criar();
                Main.panel.addToStatusArea(`vidro-${nome}`, b, pos, lado);
                this._botoes.push(b);
                dica(b, rotulo, b.menu);
                this._paineis[nome] = b;
            } catch (e) {
                console.error(`Vidro: painel ${nome}: ${e.message}\n${e.stack}`);
            }
        };
        const fim = () => direita.get_n_children();
        por('controles', 'Controles', () => new PainelControles(() => this._paineis), fim());
        por('wifi', 'Wi-Fi', () => new PainelWifi(), fim());
        por('som', 'Som', () => new PainelSom(), fim());
        por('bateria', 'Bateria', () => new PainelBateria(), fim());
        por('busca', 'Buscar aplicativos e arquivos', () => {
            const b = new PanelMenu.Button(0.5, 'Buscar', true);
            b.add_style_class_name('vd-botao-barra');
            b.add_child(icone('system-search-symbolic', 'system-status-icon'));
            b.connect('button-press-event', () => Main.overview.toggle());
            return b;
        }, fim());

        const relogio = Main.panel.statusArea.dateMenu;
        if (relogio) {
            this._trocarCalendario(relogio.menu);
            this._dataCompleta(relogio);
        }
        // no centro: notificações, data e tempo
        por('avisos', 'Notificações', () => new PainelAvisos(), 0, 'center');
        // o tempo é mais largo que o sino; a folga mantém a data no meio da tela
        if (this._paineis.avisos)
            this._paineis.avisos.container.style = 'margin-left: 29px;';
        por('tempo', 'Previsão do tempo', () => new PainelTempo(), Main.panel._centerBox.get_n_children(), 'center');

        this._pastas = new PastasColoridas();

        // os aplicativos em segundo plano passam a ficar nos Controles
        try {
            if (this._paineis.controles)
                this._bandeja = new BandejaEscondida();
        } catch (e) {
            console.error(`Vidro: ícones de aplicativos: ${e.message}`);
        }

        try {
            this._lente = new LenteDock();
        } catch (e) {
            console.error(`Vidro: ampliação do dock: ${e.message}`);
        }

        // a central carrega aos poucos depois do login
        let tentativas = 0;
        const preparar = () => {
            if (!central?._system)
                return ++tentativas < 100 ? GLib.SOURCE_CONTINUE : this._fimEspera();
            this._simplificarCentral(central);
            // o que havia no menu do sistema agora está nos Controles
            if (this._paineis.controles)
                this._central = new CentralEscondida(central, this._paineis.controles);
            return this._fimEspera();
        };
        if (preparar() === GLib.SOURCE_CONTINUE)
            this._espera = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, preparar);
    }

    // "segunda-feira, 28 de dezembro de 2026 · 10:33" no lugar da data curta do GNOME
    _dataCompleta(relogio) {
        const original = relogio._clockDisplay;
        const caixaData = original?.get_parent();
        if (!caixaData || !relogio._clock)
            return;
        this._data = texto('', 'clock');
        this._data.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        this._cfgRelogio = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        const mostrar = () => {
            const agora = GLib.DateTime.new_now_local();
            const hora = this._cfgRelogio.get_string('clock-format') === '12h' ? '%-I:%M %p' : '%H:%M';
            const t = agora.format(`%A, %-d de %B de %Y  ·  ${hora}`);
            this._data.text = t[0].toUpperCase() + t.slice(1);
        };
        // o relógio do GNOME avisa a cada minuto e quando o fuso muda
        relogio._clock.connectObject('notify::clock', mostrar, this._data);
        this._cfgRelogio.connectObject('changed::clock-format', mostrar, this._data);
        mostrar();
        caixaData.insert_child_above(this._data, original);
        original.hide();
        this._dataOriginal = original;
    }

    // esconde o conteúdo padrão do menu do relógio e põe o nosso
    _trocarCalendario(menu) {
        try {
            const nosso = new Hoje(menu);
            this._padrao = menu.box.get_children();
            this._padrao.forEach(a => a.hide());
            menu.box.add_child(nosso);
            menu.box.add_style_class_name('vd-hoje-caixa');
            this._hoje = nosso;
            this._menuRelogio = menu;
        } catch (e) {
            console.error(`Vidro: painel hoje: ${e.message}\n${e.stack}`);
        }
    }

    _fimEspera() {
        this._espera = 0;
        return GLib.SOURCE_REMOVE;
    }

    _simplificarCentral(central) {
        for (const nome of REPETIDOS) {
            const ind = central[nome];
            if (!ind)
                continue;
            ind.connectObject('notify::visible', () => {
                if (ind.visible)
                    ind.hide();
            }, this);
            ind.hide();
            this._escondidos.push(ind);
        }
    }

    disable() {
        if (this._espera)
            GLib.source_remove(this._espera);
        this._espera = 0;
        this._central?.destroy();
        this._central = null;
        for (const ind of this._escondidos) {
            ind.disconnectObject(this);
            ind.visible = ind.get_children().some(c => c.visible);
        }
        this._escondidos = [];
        this._pastas?.destroy();
        this._pastas = null;
        this._bandeja?.destroy();
        this._bandeja = null;
        this._data?.destroy();
        this._dataOriginal?.show();
        this._data = this._dataOriginal = this._cfgRelogio = null;
        this._lente?.destroy();
        this._lente = null;
        if (this._hoje) {
            this._hoje.destroy();
            this._menuRelogio.box.remove_style_class_name('vd-hoje-caixa');
            this._padrao.forEach(a => a.show());
        }
        this._hoje = this._menuRelogio = this._padrao = null;
        this._botoes.forEach(b => b.destroy());
        this._botoes = [];
        this._paineis = {};
    }
}
