// Leva para os Controles tudo o que fica no menu do sistema do GNOME.
// Os botões originais continuam existindo, escondidos, e fazem o trabalho.
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';
import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Tracos, botao, caixa, divisor, icone, linha, texto} from './comum.js';

const primeiroTexto = a => {
    if (a instanceof St.Label)
        return a.text;
    for (const f of a.get_children()) {
        const t = primeiroTexto(f);
        if (t)
            return t;
    }
    return '';
};

// As opções de um menu do GNOME, em lista simples
function entradas(menu) {
    const lista = [];
    const ver = caixaMenu => {
        for (const a of caixaMenu.get_children()) {
            const d = a._delegate ?? a;
            if (!a.visible)
                continue;
            if (d instanceof PopupMenu.PopupMenuSection) {
                ver(d.box);
            } else if (d instanceof PopupMenu.PopupSeparatorMenuItem) {
                if (lista.length && !lista.at(-1).risco)
                    lista.push({risco: true});
            } else if (d instanceof PopupMenu.PopupSubMenuMenuItem) {
                lista.push({nome: d.label.text, fixo: true});
                ver(d.menu.box);
            } else if (d instanceof PopupMenu.PopupBaseMenuItem) {
                if (d._slider) {
                    lista.push({item: d, barra: d._slider});
                    continue;
                }
                const nome = d.label?.text || d._label?.text || primeiroTexto(d);
                if (nome) {
                    lista.push({item: d, nome, icone: d._icon?.gicon ?? d._icon?.icon_name ?? null,
                        sub: d._subtitle?.text ?? '', fixo: !d.reactive,
                        marcado: [PopupMenu.Ornament.CHECK, PopupMenu.Ornament.DOT].includes(d._ornament)});
                }
            }
        }
    };
    ver(menu.box);
    if (lista.at(-1)?.risco)
        lista.pop();
    return lista;
}

// Opções que abrem logo abaixo de um item dos Controles
export class Gaveta {
    // menu: o painel; item: botão do GNOME; aoAbrir: recolhe as outras
    constructor(menu, item, aoAbrir, comutar = false) {
        this._menu = menu;
        this._item = item;
        this._aoAbrir = aoAbrir;
        this._comutar = comutar;
        this.ator = caixa('vd-opcoes', true, {x_expand: true, visible: false});
    }

    alternar() {
        if (this.ator.visible) {
            this.recolher();
            return;
        }
        this._aoAbrir(this);
        this._marca = null;
        this.ator.visible = true;
        this.atualizar();
    }

    recolher() {
        this.ator.visible = false;
        this.ator.destroy_all_children();
    }

    atualizar() {
        if (!this.ator.visible)
            return;
        const lista = entradas(this._item.menu);
        if (this._comutar) {
            lista.unshift({nome: this._item.checked ? 'Desligar' : 'Ligar',
                acao: () => this._item.emit('clicked', 1)});
        }
        const marca = JSON.stringify(lista.map(e => [e.nome, e.sub, e.marcado, e.fixo, e.risco]));
        const iguais = marca === this._marca && lista.every((e, i) => e.item === this._itens[i]);
        if (iguais)
            return;
        this._marca = marca;
        this._itens = lista.map(e => e.item);
        this.ator.destroy_all_children();
        lista.forEach(e => this.ator.add_child(this._linha(e)));
    }

    _linha(e) {
        if (e.risco)
            return divisor();
        if (e.barra) {
            const t = new Tracos();
            t.valor = e.barra.value;
            t.connect('mudou', (_t, v) => (e.barra.value = v));
            return t;
        }
        const c = caixa('vd-linha-caixa', false, {x_expand: true});
        if (e.icone)
            c.add_child(icone(e.icone, 'vd-icone-peq'));
        const t = texto(e.nome, e.fixo ? 'vd-sub' : 'vd-titulo', {x_expand: true});
        c.add_child(t);
        if (e.fixo) {
            t.clutter_text.set({ellipsize: Pango.EllipsizeMode.NONE, line_wrap: true});
            c.add_style_class_name('vd-opcao');
            return c;
        }
        if (e.sub)
            c.add_child(texto(e.sub, 'vd-sub'));
        if (e.marcado)
            c.add_child(icone('object-select-symbolic', 'vd-icone-peq'));
        const b = botao(c, 'vd-opcao vd-clicavel', () => {
            if (e.acao) {
                e.acao();
                return;
            }
            // "Configurações de …" abre outra janela
            const ajuste = Object.values(this._item.menu._settingsActions ?? {}).includes(e.item);
            e.item.activate(Clutter.get_current_event());
            if (ajuste)
                this._menu.close();
        }, e.nome);
        b.x_expand = true;
        return b;
    }
}

// Tudo o que está visível no menu do GNOME e não tem lugar próprio nos Controles:
// modo de energia, modo de exibição, VPN, rede com fio, rotação da tela etc.
export class Extras {
    constructor(menu, central, aoAbrir) {
        this._menu = menu;
        this._central = central;
        this._aoAbrir = aoAbrir;
        this._itens = [];
        this._gavetas = [];
        this.ator = caixa('vd-extras', true, {x_expand: true});
        this.atualizar();
    }

    _visiveis() {
        const c = this._central;
        const proprios = new Set([c._system, c._volumeOutput, c._volumeInput, c._brightness,
            c._bluetooth, c._rfkill, c._nightLight, c._darkMode]
            .flatMap(i => i?.quickSettingsItems ?? []));
        proprios.add(c._network?._wirelessToggle);
        return (c.menu._grid?.get_children() ?? []).filter(i =>
            i.visible && !proprios.has(i) && (i.title || i.slider));
    }

    atualizar() {
        const itens = this._visiveis();
        if (itens.length !== this._itens.length || itens.some((x, i) => x !== this._itens[i])) {
            this._itens = itens;
            this._gavetas = [];
            this.ator.destroy_all_children();
            this.ator.visible = itens.length > 0;
            itens.forEach(i => (i.slider ? this._barra(i) : this._item(i)));
        }
        this._gavetas.forEach(g => g.atualizar());
    }

    _barra(item) {
        const l = caixa('vd-linha');
        const t = new Tracos();
        t.valor = item.slider.value;
        t.connect('mudou', (_t, v) => (item.slider.value = v));
        item.slider.connectObject('notify::value', () => (t.valor = item.slider.value), t);
        l.add_child(icone(item.gicon ?? item.icon_name ?? 'audio-volume-high-symbolic'));
        l.add_child(t);
        this.ator.add_child(l);
    }

    _item(item) {
        const temMenu = !!item.menu && item.menuEnabled !== false;
        const estado = texto('', 'vd-sub');
        const direita = caixa('vd-cabeca');
        direita.add_child(estado);
        // energia e exibição se escolhem na lista; nos outros, a lista começa por ligar/desligar
        const soLista = item === this._central._powerProfiles?.quickSettingsItems[0] ||
            item === this._central._backgroundApps?.quickSettingsItems[0] || !!item._extensionApp;
        const gaveta = temMenu ? new Gaveta(this._menu, item, this._aoAbrir, !soLista) : null;
        if (gaveta)
            direita.add_child(icone('go-next-symbolic', 'vd-icone-peq'));
        const l = linha({icone: item.gicon ?? item.icon_name ?? 'emblem-system-symbolic',
            titulo: item.title, direita, aoClicar: () => {
                if (gaveta)
                    gaveta.alternar();
                else if (item.toggle_mode)
                    item.checked = !item.checked;
                else
                    item.emit('clicked', 1);
            }});
        const ic = l.child.get_first_child();
        const sinc = () => {
            estado.text = item.subtitle || (soLista ? '' : item.checked ? 'Ligado' : 'Desl.');
            if (item.icon_name)
                ic.icon_name = item.icon_name;
            gaveta?.atualizar();
        };
        item.connectObject('notify::checked', sinc, 'notify::subtitle', sinc,
            'notify::icon-name', sinc, l);
        sinc();
        this.ator.add_child(l);
        if (gaveta) {
            this.ator.add_child(gaveta.ator);
            this._gavetas.push(gaveta);
        }
    }
}

// Tira o botão do sistema da barra. Ele só volta enquanto tiver um aviso para mostrar
// (microfone em uso, tela sendo gravada, luz noturna…), e o clique abre os Controles.
export class CentralEscondida {
    constructor(central, controles) {
        this._central = central;
        this._injecoes = new InjectionManager();
        this._injecoes.overrideMethod(central.menu, 'open', () => animar => controles.menu.open(animar));
        this._injecoes.overrideMethod(central.menu, 'toggle', () => () => controles.menu.toggle());
        // Super+S
        this._injecoes.overrideMethod(Main.panel, 'toggleQuickSettings', () => () => controles.menu.toggle());
        const caixaInd = central._indicators;
        const sinc = () => {
            const v = caixaInd.get_children().some(i => i.visible);
            if (central.container.visible !== v)
                central.container.visible = v;
        };
        const vigiar = i => i.connectObject('notify::visible', sinc, this);
        caixaInd.get_children().forEach(vigiar);
        caixaInd.connectObject('child-added', (_c, i) => {
            vigiar(i);
            sinc();
        }, 'child-removed', sinc, this);
        central.container.connectObject('notify::visible', sinc, this);
        sinc();
    }

    destroy() {
        this._injecoes.clear();
        const c = this._central;
        c._indicators.get_children().forEach(i => i.disconnectObject(this));
        c._indicators.disconnectObject(this);
        c.container.disconnectObject(this);
        c.container.visible = c.visible;
    }
}
