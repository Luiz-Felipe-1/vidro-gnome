// Aplicativos em segundo plano, dentro dos Controles.
// Quem conversa com os aplicativos continua sendo a extensão Status Tray; aqui só mudam de lugar.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {botao, caixa, icone, texto} from './comum.js';

const bandeja = () =>
    Main.extensionManager.lookup('status-tray@keithvassallo.com')?.stateObj ?? null;
const abertos = () => [...bandeja()?._items?.values() ?? []].filter(i => !i._isPassive);
const limpo = t => (t ?? '').toLowerCase().replace(/_status_icon_\d+$/, '')
    .replace(/[^a-z0-9]/g, '').replace(/(icon|indicator)$/, '');

// O aplicativo instalado que corresponde ao ícone da bandeja (null se não achar)
function appDe(item) {
    const id = item._proxy?.get_cached_property('Id')?.deep_unpack();
    const nomes = [id, item._computeDisplayName(), item._appId].map(limpo).filter(n => n.length > 2);
    const sistema = Shell.AppSystem.get_default();
    for (const info of sistema.get_installed()) {
        if (!info.should_show())
            continue;
        const dele = info.get_id().replace(/\.desktop$/, '');
        if ([dele, dele.split('.').at(-1), info.get_name(), info.get_startup_wm_class?.()]
            .some(n => nomes.includes(limpo(n))))
            return sistema.lookup_app(info.get_id());
    }
    return null;
}

const nomeDe = (i, app = appDe(i)) =>
    app?.get_name() || i._computeDisplayName() || i._appId || 'Aplicativo';

export class SegundoPlano {
    constructor(menu, aoAbrir) {
        this._menu = menu;
        this._aoAbrir = aoAbrir;
        this._itens = null;
        this._icones = new Map();
        this._aberto = null;
        this.ator = caixa('vd-segundo', true, {x_expand: true});
        this.atualizar();
    }

    // chamado de tempos em tempos com o painel aberto
    atualizar() {
        const itens = abertos();
        if (itens.length !== this._itens?.length || itens.some((x, i) => x !== this._itens[i]))
            this._montar(itens);
        for (const [item, ic] of this._icones)
            this._copiarIcone(item, ic);
    }

    _montar(itens) {
        this._itens = itens;
        this._aberto = this._marcado = null;
        this._icones.clear();
        this.ator.destroy_all_children();
        this.ator.visible = itens.length > 0;
        if (!itens.length)
            return;
        this.ator.add_child(texto('Em segundo plano', 'vd-sub'));
        for (let i = 0; i < itens.length; i += 7) {
            const fila = caixa('vd-pe');
            for (const item of itens.slice(i, i + 7)) {
                // o ícone colorido do aplicativo; sem ele, o da bandeja com as cores originais
                const app = appDe(item);
                const ic = icone(app?.get_icon() ?? 'application-x-executable-symbolic', 'vd-icone-app');
                const b = botao(ic, 'vd-app', () => this._alternar(item, b), nomeDe(item, app));
                this._icones.set(item, ic);
                ic._doApp = !!app?.get_icon();
                fila.add_child(b);
            }
            this.ator.add_child(fila);
        }
        this._opcoes = caixa('vd-opcoes', true, {x_expand: true, visible: false});
        this.ator.add_child(this._opcoes);
    }

    _copiarIcone(item, ic) {
        if (ic._doApp)
            return;
        const de = item._icon;
        const gicon = de?.get_gicon() ?? null;
        if (!de || ic._origem === (gicon ?? de.icon_name))
            return;
        ic._origem = gicon ?? de.icon_name;
        if (gicon)
            ic.set_gicon(gicon);
        else if (de.icon_name)
            ic.icon_name = de.icon_name;
        item._applySymbolicStyle(ic, 28, 'original');
    }

    recolher() {
        if (this._aberto)
            this._alternar(this._aberto);
    }

    _alternar(item, b) {
        this._marcado?.remove_style_class_name('escolhido');
        this._marcado = null;
        this._opcoes.destroy_all_children();
        const fechar = this._aberto === item;
        this._aberto = null;
        this._opcoes.visible = false;
        // o aplicativo pode ter fechado neste instante
        if (fechar || !abertos().includes(item))
            return;
        this._aoAbrir?.(this);
        this._aberto = item;
        this._marcado = b;
        b.add_style_class_name('escolhido');

        const topo = caixa('vd-linha');
        topo.add_child(texto(nomeDe(item), 'vd-titulo vd-forte', {x_expand: true}));
        const soMenu = item._proxy?.get_cached_property('ItemIsMenu')?.deep_unpack() ?? false;
        if (!soMenu) {
            const abrir = botao(texto('Abrir'), 'vd-link', () => this._abrir(item, abrir));
            topo.add_child(abrir);
        }
        this._opcoes.add_child(topo);

        if (item._menuPath) {
            const lista = new PopupMenu.PopupMenuSection();
            lista._setParent(this._menu);
            // só um submenu aberto por vez
            lista._setOpenedSubMenu = sub => {
                const antes = lista._subAberto;
                lista._subAberto = sub;
                if (sub && antes && antes !== sub)
                    antes.close(false);
            };
            // a resposta do aplicativo pode chegar com o painel já fechado
            lista.actor.connect('destroy', () => {
                lista.removeAll = () => {};
                lista.addMenuItem = i => i.destroy();
            });
            this._opcoes.add_child(lista.actor);
            item._loadMenu(lista);
        }
        this._opcoes.visible = true;
    }

    _abrir(item, botaoAbrir) {
        let vivo = true;
        botaoAbrir.connect('destroy', () => (vivo = false));
        const [x, y] = botaoAbrir.get_transformed_position().map(Math.round);
        Gio.DBus.session.call(item._busName, item._objectPath, 'org.kde.StatusNotifierItem',
            'Activate', new GLib.Variant('(ii)', [x, y]), null, Gio.DBusCallFlags.NONE, 3000, null,
            (c, r) => {
                try {
                    c.call_finish(r);
                    if (vivo)
                        this._menu.close();
                } catch {
                    // alguns aplicativos só têm as opções da lista
                    if (vivo) {
                        botaoAbrir.child.text = 'Use as opções abaixo';
                        botaoAbrir.reactive = false;
                    }
                }
            });
    }
}

// Tira os ícones da barra enquanto eles aparecem nos Controles
export class BandejaEscondida {
    constructor() {
        this._atores = new Set();
        for (const lado of [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox]) {
            // um ícone novo pode revelar que outro, já na barra, é repetido
            lado.connectObject('child-added', () => this._verTudo(), this);
        }
        this._verTudo();
    }

    _verTudo() {
        for (const lado of [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox])
            lado.get_children().forEach(a => this._ver(a));
    }

    // a extensão AppIndicators às vezes mostra na barra um aplicativo que a Status Tray já tem
    _repetido(k, botaoBarra) {
        const ind = k.startsWith('appindicator-') ? botaoBarra?._indicator : null;
        return !!ind && [...bandeja()?._items?.values() ?? []].some(i =>
            i._busName === ind.busName && i._objectPath === ind._proxy?.g_object_path);
    }

    _ver(a) {
        const area = Main.panel.statusArea;
        const dela = a === bandeja()?._iconStrip?.view ||
            Object.keys(area).some(k => area[k]?.container === a &&
                (k.startsWith('StatusTray') || this._repetido(k, area[k])));
        if (!dela)
            return;
        if (!this._atores.has(a)) {
            this._atores.add(a);
            a.connectObject('notify::visible', () => {
                if (a.visible)
                    a.hide();
            }, 'destroy', () => this._atores.delete(a), this);
        }
        a.hide();
    }

    destroy() {
        for (const lado of [Main.panel._leftBox, Main.panel._centerBox, Main.panel._rightBox])
            lado.disconnectObject(this);
        this._atores.forEach(a => {
            a.disconnectObject(this);
            if (a.child?._indicator)
                a.visible = a.child.visible;
        });
        this._atores.clear();
        const b = bandeja();
        if (!b?._items)
            return;
        b._iconStrip?.container.show();
        if (b._iconStrip)
            b._iconStrip.view.visible = b._iconStrip.expanded;
        b._overflowButton?.container.show();
        for (const i of b._items.values())
            i.container.visible = !i._isPassive;
        b._applyOverflow();
    }
}
