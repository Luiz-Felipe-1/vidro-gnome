// Amplia os ícones do Dash to Dock perto do mouse.
// O dock original não é alterado: enquanto o mouse está nele, os ícones ficam invisíveis (mas
// recebendo os cliques) e uma cópia ampliada é desenhada por cima do mesmo fundo.
import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Previa} from './previa.js';

const AUMENTO = 1.7;
const ALCANCE = 2.6; // em larguras de ícone, para cada lado
const NOME = 'dashtodockContainer';

class Lente {
    constructor(dock) {
        this._dock = dock;
        this._dash = dock.dash;
        this._x = 0;
        this._pecas = null;
        this._previa = new Previa(dock.monitorIndex, () => this._posicionar());
        this._forca = new St.Adjustment({actor: dock, lower: 0, upper: 1, value: 0});
        this._forca.connectObject('notify::value', () => this._posicionar(), this);
        dock._box.connectObject(
            'notify::hover', () => this._hover(),
            'captured-event', (_a, ev) => {
                if (ev.type() === Clutter.EventType.MOTION)
                    this._mover(ev.get_coords()[0]);
                else if (ev.type() === Clutter.EventType.BUTTON_PRESS)
                    this._previa.fechar();
                return Clutter.EVENT_PROPAGATE;
            }, this);
        this._dash.connectObject('menu-opened', () => this._encerrar(), this);
        Main.overview.connectObject('item-drag-begin', () => this._encerrar(), this);
        Shell.AppSystem.get_default().connectObject('app-state-changed', () => {
            if (this._pecas)
                this._montar();
        }, this);
    }

    destroy(dockVivo = true) {
        this._previa.destroy();
        Main.overview.disconnectObject(this);
        Shell.AppSystem.get_default().disconnectObject(this);
        this._forca.disconnectObject(this);
        if (dockVivo) {
            this._forca.remove_transition('value');
            this._dock._box.disconnectObject(this);
            this._dash.disconnectObject(this);
            this._desmontar();
        } else {
            this._camada?.destroy();
            this._camada = this._pecas = null;
        }
    }

    _hover() {
        if (this._dock._box.hover)
            return; // começa no primeiro movimento, quando a posição é conhecida
        this._ativo = false;
        this._previa.saiu();
        if (this._pecas) {
            this._forca.ease(0, {duration: 140, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                onComplete: () => {
                    if (!this._ativo)
                        this._desmontar();
                }});
        }
    }

    _mover(x) {
        // só para o dock deitado embaixo, sem botão do mouse apertado nem menu aberto
        const [, , mods] = global.get_pointer();
        if (this._dash._position !== St.Side.BOTTOM || !this._dock._box.hover ||
            mods & Clutter.ModifierType.BUTTON1_MASK || Main.actionMode === Shell.ActionMode.POPUP)
            return;
        this._x = x;
        if (!this._ativo) {
            this._ativo = true;
            this._montar();
            this._forca.ease(1, {duration: 120, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        }
        const sob = this._sobMouse();
        if (sob) {
            const [bx, by] = sob.item.get_transformed_position();
            const [bw] = sob.item.get_transformed_size();
            const [, h] = sob.original?.get_transformed_size() ?? [0, 0];
            this._previa.sobre(sob.item, bx + bw / 2, by - h * (AUMENTO - 1) - 4);
        }
        this._posicionar();
    }

    _sobMouse() {
        return this._pecas?.find(({item}) => {
            const [bx] = item.get_transformed_position();
            const [bw] = item.get_transformed_size();
            return this._x >= bx && this._x < bx + bw;
        });
    }

    _encerrar() {
        this._previa.fechar();
        this._ativo = false;
        this._forca.remove_transition('value');
        this._forca.value = 0;
        this._desmontar();
    }

    _itens() {
        return [...this._dash._box.get_children(), this._dash._showAppsIcon]
            .filter(i => i.mapped && i.width > 0);
    }

    _montar() {
        this._camada?.destroy();
        this._camada = new Clutter.Actor({reactive: false});
        // acima do dock, abaixo de menus e etiquetas
        Main.layoutManager.uiGroup.insert_child_above(this._camada, this._dock);
        this._camada.connect('destroy', () => {
            this._camada = null;
        });

        this._pecas = [];
        for (const item of this._itens()) {
            const base = item.child?.icon ?? item.icon;
            const original = base?.icon;
            if (original instanceof St.Icon && item.child?.app) {
                // desenhado já no tamanho máximo, para não ficar borrado
                const ic = new St.Icon({gicon: original.gicon,
                    fallback_gicon: original.fallback_gicon,
                    style_class: original.style_class ?? '',
                    icon_size: Math.round(original.icon_size * AUMENTO)});
                this._camada.add_child(ic);
                let ponto = null;
                if (item.child?.app?.state === Shell.AppState.RUNNING) {
                    ponto = new St.Widget({style_class: 'vd-dock-ponto'});
                    this._camada.add_child(ponto);
                }
                let aviso = null;
                const n = item.child?._indicator?.notificationsCount ?? 0;
                if (n > 0) {
                    aviso = new St.Label({style_class: 'vd-dock-aviso', text: n > 99 ? '99+' : `${n}`});
                    this._camada.add_child(aviso);
                }
                this._pecas.push({item, original, ic, ponto, aviso});
            } else if (original) {
                // lixeira, botão de aplicativos: cópia fiel do que o dock mostra
                const copia = new Clutter.Clone({source: original});
                this._camada.add_child(copia);
                this._pecas.push({item, original, copia});
            } else {
                const traco = new St.Widget({style_class: 'vd-dock-traco'});
                this._camada.add_child(traco);
                this._pecas.push({item, traco});
            }
        }
        this._dash._dashContainer.opacity = 0;
        this._posicionar();
    }

    _desmontar() {
        this._pecas?.forEach(({item}) => {
            if (item.label)
                item.label.translation_x = item.label.translation_y = 0;
        });
        this._pecas = null;
        this._camada?.destroy();
        this._camada = null;
        this._dash._dashContainer.opacity = 255;
    }

    _posicionar() {
        if (!this._pecas)
            return;
        const lado = this._pecas.find(p => p.original)?.original.get_transformed_size()[0] ?? 32;
        const r = lado * ALCANCE;
        const ganho = (AUMENTO - 1) * this._forca.value;
        const [fx, fy] = this._dash._background.get_transformed_position();
        const [fw, fh] = this._dash._background.get_transformed_size();
        // Aumento em forma de sino. A posição é a integral dele a partir do mouse: por isso o ícone
        // desenhado sob o mouse é sempre o mesmo que recebe o clique. Cada lado é ajustado para
        // terminar na ponta do dock, que não muda de tamanho.
        const escala = x => {
            const u = Math.abs(x - this._x);
            return u >= r ? 1 : 1 + ganho * (1 + Math.cos(Math.PI * u / r)) / 2;
        };
        const aberto = d => {
            const u = Math.min(r, d);
            return d + ganho * (u + r / Math.PI * Math.sin(Math.PI * u / r)) / 2;
        };
        const antes = Math.max(1, this._x - fx), depois = Math.max(1, fx + fw - this._x);
        const kAntes = antes / aberto(antes), kDepois = depois / aberto(depois);
        const lugar = x => x < this._x
            ? this._x - kAntes * aberto(this._x - x) : this._x + kDepois * aberto(x - this._x);

        for (const {item, original, ic, ponto, aviso, copia, traco} of this._pecas) {
            const alvo = original ?? item;
            const [x, y] = alvo.get_transformed_position();
            const [w, h] = alvo.get_transformed_size();
            const meio = x + w / 2;
            const s = escala(meio);
            if (traco) {
                traco.set_position(Math.round(lugar(meio)), Math.round(y));
                traco.set_size(1, h);
                continue;
            }
            // o espaço do item, deformado, é o limite do ícone: nunca invade o vizinho
            const [ix] = item.get_transformed_position();
            const [iw] = item.get_transformed_size();
            const de = lugar(ix), ate = lugar(ix + iw);
            const t = Math.min(w * s, ate - de - 1);
            const centro = (de + ate) / 2;
            const desenho = ic ?? copia;
            const k = ic ? t / (w * AUMENTO) : t / w;
            desenho.set_scale(k, k);
            desenho.set_position(centro - t / 2, y + h - t);
            ponto?.set_position(Math.round(centro - 2), Math.round(fy + fh - 6));
            aviso?.set_position(Math.round(centro + t / 2 - 11), Math.round(y + h - t - 5));
            if (item.label) {
                item.label.translation_y = -(t - h);
                // a prévia já mostra o nome
                item.label.translation_x = this._previa.item === item ? -99999 : 0;
            }
        }
    }
}

export class LenteDock {
    constructor() {
        this._lentes = new Map();
        const grupo = Main.layoutManager.uiGroup;
        grupo.connectObject('child-added', (_g, a) => this._ver(a), this);
        grupo.get_children().forEach(a => this._ver(a));
    }

    _ver(a) {
        if (a.name !== NOME || !a.dash || this._lentes.has(a))
            return;
        try {
            this._lentes.set(a, new Lente(a));
        } catch (e) {
            console.error(`Vidro: ampliação do dock: ${e.message}`);
            return;
        }
        a.connectObject('destroy', () => {
            this._lentes.get(a)?.destroy(false);
            this._lentes.delete(a);
        }, this);
    }

    destroy() {
        Main.layoutManager.uiGroup.disconnectObject(this);
        for (const [a, l] of this._lentes) {
            a.disconnectObject(this);
            l.destroy();
        }
        this._lentes.clear();
    }
}
