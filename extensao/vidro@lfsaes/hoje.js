// Painel do relógio: relógios mundiais, agenda, tarefas, temporizador, calendário e avisos.
// Fica dentro do menu do relógio do GNOME, para manter o atalho Super+V.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Calendar from 'resource:///org/gnome/shell/ui/calendar.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import {linhaAviso} from './avisos.js';
import {buscaCidade, campoTexto, ler, salvar} from './cidades.js';
import {abrirAjustes, botao, caixa, divisor, icone, texto} from './comum.js';

const SEMANA = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira',
    'Sexta-feira', 'Sábado'];
const CURTO = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];
const RELOGIOS = [
    {nome: 'Nova York', fuso: 'America/New_York'},
    {nome: 'Tóquio', fuso: 'Asia/Tokyo'},
];
const MAX_RELOGIOS = 4;
const DIA = 24 * 3600e3;

const inicioDia = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const somarDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const hhmm = d => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export const Hoje = GObject.registerClass(
class VidroHoje extends St.BoxLayout {
    _init(menu) {
        super._init({style_class: 'vd-corpo vd-hoje', orientation: Clutter.Orientation.VERTICAL});
        this._menu = menu;
        this._dia = inicioDia(new Date());
        this._modo = null;
        this._relogios = ler('relogios') ?? RELOGIOS;
        this._tarefas = ler('tarefas') ?? [];
        this._fim = ler('temporizador')?.fim ?? 0;

        const cab = caixa('vd-cabeca');
        cab.add_child(botao(texto('Controles'), 'vd-aba-texto', () => {
            menu.close();
            (Main.panel.statusArea['vidro-controles'] ??
                Main.panel.statusArea.quickSettings)?.menu.open();
        }));
        cab.add_child(texto('Hoje', 'vd-cabeca-titulo'));
        cab.add_child(botao(icone('emblem-system-symbolic', 'vd-icone-peq'), 'vd-engrenagem', () => {
            menu.close();
            abrirAjustes('system');
        }, 'Configurações'));
        this.add_child(cab);

        this._mundo = caixa('vd-conteudo', true);
        this.add_child(this._mundo);
        this.add_child(divisor());

        const colunas = caixa('vd-colunas');
        this._esq = caixa('vd-coluna-esq', true);
        const dir = caixa('vd-coluna-dir', true);
        colunas.add_child(this._esq);
        colunas.add_child(dir);
        this.add_child(colunas);

        this._fonte = new Calendar.DBusEventSource();
        this._fonte.connectObject('changed', () => this._agenda(), this);
        this._cal = new Calendar.Calendar();
        this._cal.x_expand = true;
        this._cal.x_align = Clutter.ActorAlign.CENTER;
        this._cal.setEventSource(this._fonte);
        this._cal.connect('selected-date-changed', (_c, d) => {
            this._dia = inicioDia(new Date(d.to_unix() * 1000));
            this._agenda();
        });
        dir.add_child(this._cal);
        const cabAvisos = caixa('');
        cabAvisos.add_child(texto('Notificações', 'vd-titulo vd-forte', {x_expand: true}));
        this._limpar = botao(texto('Limpar tudo'), 'vd-link', () => {
            for (const s of Main.messageTray.getSources()) {
                [...s.notifications].forEach(n =>
                    n.destroy(MessageTray.NotificationDestroyedReason.DISMISSED));
            }
        });
        cabAvisos.add_child(this._limpar);
        dir.add_child(cabAvisos);
        this._avisos = caixa('', true, {x_expand: true});
        dir.add_child(new St.ScrollView({child: this._avisos, style_class: 'vd-rolagem-hoje',
            overlay_scrollbars: true, x_expand: true}));

        Main.messageTray.connectObject(
            'source-added', (_t, s) => this._ligarFonte(s),
            'source-removed', (_t, s) => {
                s.disconnectObject(this);
                this._mostrarAvisos();
            }, this);
        Main.messageTray.getSources().forEach(s => this._ligarFonte(s));

        menu.connectObject('open-state-changed', (_m, aberto) => {
            this._pararRelogio();
            if (aberto)
                this._abrir();
        }, this);
        this.connect('destroy', () => {
            this._pararRelogio();
            this._pararAlarme();
            this._fonte.destroy();
            // o calendário do GNOME não solta este sinal sozinho
            this._cal._settings?.run_dispose();
        });
        this._armarAlarme();
    }

    _abrir() {
        const agora = new Date();
        this._modo = null;
        this._dia = inicioDia(agora);
        this._cal.setDate(agora);
        this._mostrarMundo();
        this._agenda();
        this._mostrarAvisos();
        for (const s of Main.messageTray.getSources())
            s.notifications.forEach(n => (n.acknowledged = true));
        this._tique = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            this._atualizarHoras();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _pararRelogio() {
        if (this._tique)
            GLib.source_remove(this._tique);
        this._tique = 0;
    }

    _ligarFonte(s) {
        s.connectObject(
            'notification-added', () => this._mostrarAvisos(),
            'notification-removed', () => this._mostrarAvisos(), this);
        this._mostrarAvisos();
    }

    // --- relógios mundiais ---
    _mostrarMundo() {
        this._mundo.destroy_all_children();
        this._horas = [];
        const cab = caixa('');
        cab.add_child(texto('Relógios mundiais', 'vd-titulo vd-forte', {x_expand: true}));
        const editando = this._modo === 'relogios';
        cab.add_child(botao(icone(editando ? 'object-select-symbolic' : 'list-add-symbolic',
            'vd-icone-peq'), 'vd-engrenagem', () => {
            this._modo = editando ? null : 'relogios';
            this._mostrarMundo();
        }, editando ? 'Concluir' : 'Editar relógios'));
        this._mundo.add_child(cab);

        const fila = caixa('vd-relogios');
        this._relogios.forEach((r, i) => {
            const c = caixa('', true, {x_expand: true});
            const hora = texto('', 'vd-hora');
            const dif = texto('', 'vd-sub');
            this._horas.push({r, hora, dif});
            [hora, texto(r.nome, 'vd-sub'), dif].forEach(a => c.add_child(a));
            if (editando) {
                const tirar = botao(texto('Remover'), 'vd-link', () => {
                    this._relogios = this._relogios.filter((_x, j) => j !== i);
                    this._salvarRelogios();
                });
                tirar.x_align = Clutter.ActorAlign.START;
                c.add_child(tirar);
            }
            fila.add_child(c);
        });
        if (this._relogios.length)
            this._mundo.add_child(fila);
        if (editando && this._relogios.length < MAX_RELOGIOS) {
            const b = buscaCidade(c => {
                this._relogios = [...this._relogios, {nome: c.nome, fuso: c.fuso}];
                this._modo = null;
                this._salvarRelogios();
            });
            this._mundo.add_child(b);
            b.campo.grab_key_focus();
        }
        this._atualizarHoras();
    }

    _salvarRelogios() {
        salvar('relogios', this._relogios);
        this._mostrarMundo();
    }

    _atualizarHoras() {
        const aqui = GLib.DateTime.new_now_local();
        for (const {r, hora, dif} of this._horas ?? []) {
            const fuso = GLib.TimeZone.new_identifier(r.fuso);
            const la = fuso ? GLib.DateTime.new_now(fuso) : null;
            if (!la) {
                hora.text = '–';
                continue;
            }
            hora.text = la.format('%-H:%M');
            const min = (la.get_utc_offset() - aqui.get_utc_offset()) / 60e6;
            const a = Math.abs(min);
            const dias = GLib.Date.new_dmy(la.get_day_of_month(), la.get_month(), la.get_year())
                .get_julian() - GLib.Date.new_dmy(aqui.get_day_of_month(), aqui.get_month(),
                aqui.get_year()).get_julian();
            dif.text = `${min < 0 ? '−' : '+'}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}${
                dias > 0 ? ' · amanhã' : dias < 0 ? ' · ontem' : ''}`;
        }
        if (this._rotuloTempo)
            this._rotuloTempo.text = this._textoTempo();
    }

    // --- agenda, tarefas e temporizador ---
    _linhaResumo(ic, rotulo, aoMais, nomeMais) {
        const l = caixa('vd-linha-caixa', false, {x_expand: true});
        l.add_child(icone(ic, 'vd-icone-peq'));
        rotulo.x_expand = true;
        l.add_child(rotulo);
        if (aoMais)
            l.add_child(botao(icone('list-add-symbolic', 'vd-icone-peq'), 'vd-engrenagem', aoMais, nomeMais));
        this._esq.add_child(l);
    }

    _agenda() {
        if (!this._menu.isOpen)
            return;
        const e = this._esq;
        this._rotuloTempo = null;
        e.destroy_all_children();
        const nome = texto(SEMANA[this._dia.getDay()].toUpperCase(), 'vd-semana');
        nome.clutter_text.line_wrap = true;
        e.add_child(nome);

        const doDia = this._fonte.getEvents(this._dia, somarDias(this._dia, 1));
        const abertas = this._tarefas.filter(t => !t.feita).length;
        const alternar = m => () => {
            this._modo = this._modo === m ? null : m;
            this._agenda();
        };
        this._linhaResumo('x-office-calendar-symbolic',
            texto(doDia.length ? plural(doDia.length, 'evento', 'eventos') : 'Nenhum evento', 'vd-sub'), () => {
                this._menu.close();
                Shell.AppSystem.get_default().lookup_app('org.gnome.Calendar.desktop')?.activate();
            }, 'Abrir a agenda');
        this._linhaResumo('checkbox-checked-symbolic',
            texto(abertas ? plural(abertas, 'tarefa', 'tarefas') : 'Nenhuma tarefa', 'vd-sub'),
            alternar('tarefa'), 'Nova tarefa');
        if (this._modo === 'tarefa') {
            const campo = campoTexto('Nova tarefa e Enter', t => {
                if (!t)
                    return;
                this._tarefas = [...this._tarefas, {texto: t.slice(0, 200), feita: false}];
                this._salvarTarefas();
            });
            e.add_child(campo);
            campo.grab_key_focus();
        }
        this._rotuloTempo = texto(this._textoTempo(), 'vd-sub');
        this._linhaResumo('alarm-symbolic', this._rotuloTempo, alternar('tempo'), 'Temporizador');
        if (this._modo === 'tempo') {
            const f = caixa('vd-modos', false, {x_expand: true});
            for (const m of [5, 15, 25, 60]) {
                const b = botao(texto(`${m} min`), 'vd-modo', () => this._iniciarTempo(m));
                b.x_expand = true;
                f.add_child(b);
            }
            e.add_child(f);
            if (this._fim) {
                const p = botao(texto('Parar'), 'vd-link', () => this._iniciarTempo(0));
                p.x_align = Clutter.ActorAlign.START;
                e.add_child(p);
            }
        }

        doDia.slice(0, 4).forEach(ev => this._evento(ev));
        this._tarefas.slice(0, 6).forEach(t => this._tarefa(t));
        let dias = 0;
        for (let i = 1; i <= 7 && dias < 2; i++) {
            const d = somarDias(this._dia, i);
            const evs = this._fonte.getEvents(d, somarDias(d, 1));
            if (!evs.length)
                continue;
            dias++;
            e.add_child(texto(`${CURTO[d.getDay()]} ${d.getDate()}`, 'vd-dia-futuro'));
            evs.slice(0, 3).forEach(ev => this._evento(ev));
        }
    }

    _evento(ev) {
        const l = caixa('vd-linha-caixa');
        l.add_child(icone('x-office-calendar-symbolic', 'vd-icone-peq', {y_align: Clutter.ActorAlign.START}));
        const t = caixa('', true, {x_expand: true});
        t.add_child(texto(ev.summary || 'Sem título', 'vd-titulo'));
        t.add_child(texto(ev.end - ev.date >= DIA ? 'Dia inteiro'
            : `${hhmm(ev.date)}–${hhmm(ev.end)}`, 'vd-sub'));
        l.add_child(t);
        this._esq.add_child(l);
    }

    _tarefa(t) {
        const c = caixa('vd-linha-caixa', false, {x_expand: true});
        c.add_child(icone(t.feita ? 'checkbox-checked-symbolic' : 'checkbox-symbolic', 'vd-icone-peq'));
        c.add_child(texto(t.texto, t.feita ? 'vd-sub' : 'vd-titulo', {x_expand: true}));
        const l = caixa('');
        const b = botao(c, 'vd-tarefa vd-clicavel', () => {
            t.feita = !t.feita;
            this._salvarTarefas();
        }, t.texto);
        b.x_expand = true;
        l.add_child(b);
        if (t.feita) {
            l.add_child(botao(icone('window-close-symbolic', 'vd-icone-peq'), 'vd-engrenagem', () => {
                this._tarefas = this._tarefas.filter(x => x !== t);
                this._salvarTarefas();
            }, 'Apagar tarefa'));
        }
        this._esq.add_child(l);
    }

    _salvarTarefas() {
        salvar('tarefas', this._tarefas);
        this._modo = null;
        this._agenda();
    }

    _textoTempo() {
        const s = Math.ceil((this._fim - Date.now()) / 1000);
        return this._fim && s > 0
            ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} restantes` : 'Temporizador';
    }

    _iniciarTempo(min) {
        this._fim = min ? Date.now() + min * 60e3 : 0;
        salvar('temporizador', {fim: this._fim});
        this._modo = null;
        this._armarAlarme();
        this._agenda();
    }

    _pararAlarme() {
        if (this._alarme)
            GLib.source_remove(this._alarme);
        this._alarme = 0;
    }

    _armarAlarme() {
        this._pararAlarme();
        if (!this._fim)
            return;
        // confere a cada segundo: continua certo mesmo se o notebook suspender
        this._alarme = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            if (Date.now() < this._fim)
                return GLib.SOURCE_CONTINUE;
            this._alarme = 0;
            this._fim = 0;
            salvar('temporizador', {fim: 0});
            Main.notify('Temporizador', 'O tempo acabou.');
            global.display.get_sound_player().play_from_theme('complete', 'Temporizador', null);
            this._agenda();
            return GLib.SOURCE_REMOVE;
        });
    }

    // --- notificações ---
    _mostrarAvisos() {
        if (!this._menu.isOpen)
            return;
        this._avisos.destroy_all_children();
        const todos = Main.messageTray.getSources().flatMap(s => s.notifications)
            .sort((a, b) => b.datetime.compare(a.datetime));
        this._limpar.visible = todos.length > 0;
        todos.forEach(n => this._avisos.add_child(linhaAviso(n, this._menu)));
        if (!todos.length)
            this._avisos.add_child(texto('Nenhuma notificação', 'vd-sub'));
    }
});
