import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import {formatTimeSpan} from 'resource:///org/gnome/shell/misc/dateUtils.js';
import {Painel, botao, caixa, divisor, icone, texto} from './comum.js';

const SINO = () => new Gio.FileIcon({
    file: Gio.File.new_for_uri(import.meta.url).get_parent().get_child('sino-symbolic.svg')});

export function linhaAviso(n, menu) {
    const c = caixa('vd-linha-caixa', false, {x_expand: true});
    c.add_child(icone(n.gicon ?? n.source.icon ?? 'application-x-executable-symbolic'));
    const t = caixa('', true, {x_expand: true});
    const cab = caixa('vd-aviso-cabeca');
    cab.add_child(texto(n.title ?? '', 'vd-titulo vd-forte'));
    cab.add_child(texto(n.source.title ?? '', 'vd-sub', {x_expand: true}));
    cab.add_child(texto(formatTimeSpan(n.datetime), 'vd-sub'));
    t.add_child(cab);
    if (n.body) {
        // sempre como texto puro: o conteúdo vem de outros programas
        const limpo = n.useBodyMarkup ? n.body.replace(/<[^>]*>/g, '') : n.body;
        t.add_child(texto(limpo.replace(/\s+/g, ' ').slice(0, 200), 'vd-sub'));
    }
    c.add_child(t);
    const l = caixa('');
    const b = botao(c, 'vd-linha vd-clicavel', () => {
        menu.close();
        n.activate();
    }, n.title);
    b.x_expand = true;
    l.add_child(b);
    l.add_child(botao(icone('window-close-symbolic', 'vd-icone-peq'), 'vd-engrenagem',
        () => n.destroy(MessageTray.NotificationDestroyedReason.DISMISSED), 'Dispensar'));
    return l;
}

export const PainelAvisos = GObject.registerClass(
class VidroAvisos extends Painel {
    _init() {
        super._init('Notificações', 'notifications');
        this._icone = icone(SINO(), 'system-status-icon');
        this._ponto = new St.Widget({style_class: 'vd-ponto', visible: false,
            x_expand: true, y_expand: true,
            x_align: Clutter.ActorAlign.END, y_align: Clutter.ActorAlign.START});
        const b = new St.Widget({layout_manager: new Clutter.BinLayout(),
            y_align: Clutter.ActorAlign.CENTER});
        b.add_child(this._icone);
        b.add_child(this._ponto);
        this.add_child(b);

        this._filtro = null;
        this._abas = caixa('vd-abas');
        this._lista = caixa('', true, {x_expand: true});
        this._rolagem = new St.ScrollView({child: this._lista, style_class: 'vd-rolagem',
            overlay_scrollbars: true, x_expand: true});
        this._rodape = caixa('');
        this._rodape.add_child(botao(texto('Limpar tudo'), 'vd-link', () => this._limpar()));
        this._linhaRodape = divisor();
        [this._abas, this._rolagem, this._linhaRodape, this._rodape]
            .forEach(a => this.conteudo.add_child(a));

        Main.messageTray.connectObject(
            'source-added', (_t, s) => this._ligar(s),
            'source-removed', (_t, s) => {
                s.disconnectObject(this);
                if (this._filtro === s)
                    this._filtro = null;
                this._atualizar();
            }, this);
        Main.messageTray.getSources().forEach(s => this._ligar(s));
        this._atualizar();
    }

    aoAbrir() {
        this._filtro = null;
        this._atualizar();
        for (const s of Main.messageTray.getSources())
            s.notifications.forEach(n => (n.acknowledged = true));
        this._ponto.visible = false;
    }

    _ligar(s) {
        s.connectObject(
            'notification-added', () => this._atualizar(),
            'notification-removed', () => this._atualizar(),
            'notify::count', () => this._atualizar(), this);
        this._atualizar();
    }

    _limpar() {
        for (const s of Main.messageTray.getSources()) {
            if (!this._filtro || this._filtro === s) {
                [...s.notifications].forEach(n =>
                    n.destroy(MessageTray.NotificationDestroyedReason.DISMISSED));
            }
        }
    }

    _aba(filho, fonte, nome) {
        const b = botao(filho, 'vd-aba', () => {
            this._filtro = fonte;
            this._atualizar();
        }, nome);
        if (this._filtro === fonte)
            b.add_style_class_name('escolhida');
        this._abas.add_child(b);
    }

    _atualizar() {
        const fontes = Main.messageTray.getSources().filter(s => s.notifications.length);
        const avisos = fontes.flatMap(s => s.notifications);
        this._ponto.visible = avisos.some(n => !n.acknowledged);
        if (!this.menu.isOpen)
            return;
        this._abas.destroy_all_children();
        this._lista.destroy_all_children();
        const tem = avisos.length > 0;
        this._abas.visible = this._rodape.visible = this._linhaRodape.visible = tem;
        if (!tem) {
            this._lista.add_child(texto('Nenhuma notificação', 'vd-vazio',
                {x_align: Clutter.ActorAlign.CENTER, x_expand: true}));
            return;
        }
        this._aba(icone(SINO()), null, 'Todas');
        fontes.slice(0, 6).forEach(s => this._aba(
            icone(s.icon ?? 'application-x-executable-symbolic'), s, s.title));
        avisos.filter(n => !this._filtro || n.source === this._filtro)
            .sort((a, b) => b.datetime.compare(a.datetime))
            .forEach(n => this._lista.add_child(linhaAviso(n, this.menu)));
    }
});
