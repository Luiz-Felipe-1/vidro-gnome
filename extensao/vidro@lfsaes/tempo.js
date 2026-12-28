import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Soup from 'gi://Soup?version=3.0';
import {campoTexto, ler, salvar} from './cidades.js';
import {Painel, botao, caixa, icone, linha, texto} from './comum.js';

const PADRAO = {nome: 'São Paulo', detalhe: 'SP', lat: -23.55, lon: -46.63};
const MAX_LUGARES = 6;
const VALIDADE = 30 * 60; // segundos
const DIAS = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];

const CONDICOES = [
    [/thunder/, 'Trovoadas', 'weather-storm'],
    [/snow|sleet/, 'Neve', 'weather-snow'],
    [/heavyrain/, 'Chuva forte', 'weather-showers'],
    [/lightrain/, 'Chuva fraca', 'weather-showers-scattered'],
    [/rain/, 'Chuva', 'weather-showers'],
    [/fog/, 'Neblina', 'weather-fog'],
    [/partlycloudy/, 'Parcialmente nublado', 'weather-few-clouds'],
    [/cloudy/, 'Nublado', 'weather-overcast'],
    [/fair/, 'Poucas nuvens', 'weather-few-clouds'],
    [/clearsky/, 'Céu limpo', 'weather-clear'],
];

function condicao(codigo = '') {
    const c = CONDICOES.find(([re]) => re.test(codigo));
    const noite = codigo.endsWith('_night');
    const base = c?.[2] ?? 'weather-overcast';
    const temNoite = base === 'weather-clear' || base === 'weather-few-clouds';
    return {nome: c?.[1] ?? 'Sem dados', noite, sol: temNoite && !noite,
        icone: `${base}${temNoite && noite ? '-night' : ''}-symbolic`};
}

const graus = v => `${Math.round(v) || 0}°`;
const hora = d => `${String(d.getHours()).padStart(2, '0')}:00`;
const mesmoDia = (a, b) => a.toDateString() === b.toDateString();

// Temperatura aparente (fórmula do serviço meteorológico australiano)
function sensacao({air_temperature: t, relative_humidity: u, wind_speed: v}) {
    const e = u / 100 * 6.105 * Math.exp(17.27 * t / (237.7 + t));
    return t + 0.33 * e - 0.7 * v - 4;
}

export const PainelTempo = GObject.registerClass(
class VidroTempo extends Painel {
    _init() {
        super._init('');
        this.menu.box.add_style_class_name('vd-ceu');
        const b = caixa('vd-tempo-barra');
        this._icone = icone('weather-overcast-symbolic', 'system-status-icon');
        this._temp = texto('–');
        b.add_child(this._icone);
        b.add_child(this._temp);
        this.add_child(b);

        this._aba = 'agora';
        this._abaAgora = botao(texto('Agora'), 'vd-aba-texto', () => this._trocar('agora'));
        this._abaPrev = botao(texto('Previsão'), 'vd-aba-texto', () => this._trocar('previsao'));
        this.cabeca.add_child(this._abaAgora);
        this.cabeca.add_child(this._abaPrev);
        this.cabeca.add_child(botao(icone('find-location-symbolic', 'vd-icone-peq'), 'vd-engrenagem',
            () => this._trocar('cidade'), 'Meus lugares'));

        this._guardados = new WeakMap(); // previsão já baixada de cada lugar
        this._lerLugares();
        this._cancelar = new Gio.Cancellable();
        this._sessao = new Soup.Session({user_agent: 'vidro-painel/1.0', timeout: 20});
        this._relogio = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, VALIDADE, () => {
            this._buscar();
            return GLib.SOURCE_CONTINUE;
        });
        this.connect('destroy', () => {
            this._cancelar.cancel();
            GLib.source_remove(this._relogio);
            if (this._repetir)
                GLib.source_remove(this._repetir);
        });
        this._buscar();
    }

    aoAbrir() {
        if (this._vencido())
            this._buscar();
        this._trocar('agora');
    }

    _trocar(aba) {
        this._aba = aba;
        this._mostrar();
    }

    _lerLugares() {
        const ok = c => typeof c?.nome === 'string' && Number.isFinite(c.lat) && Number.isFinite(c.lon);
        const g = ler('lugares');
        const lista = (Array.isArray(g?.lista) ? g.lista : [ler('cidade')]).filter(ok);
        this._lugares = lista.length ? lista : [PADRAO];
        this._cidade = this._lugares[g?.atual] ?? this._lugares[0];
    }

    _salvarLugares() {
        salvar('lugares', {atual: this._lugares.indexOf(this._cidade), lista: this._lugares});
    }

    _escolher(c) {
        if (c !== this._cidade) {
            this._cidade = c;
            const g = this._guardados.get(c);
            this._dados = g?.dados ?? null;
            this._quando = g?.quando ?? null;
            this._erro = null;
        }
        this._salvarLugares();
        this._trocar('agora');
        if (this._vencido())
            this._buscar();
    }

    _adicionar(c) {
        const igual = this._lugares.find(l => l.nome === c.nome && l.detalhe === c.detalhe);
        if (!igual)
            this._lugares = [...this._lugares, c].slice(-MAX_LUGARES);
        this._escolher(igual ?? c);
    }

    _remover(c) {
        this._lugares = this._lugares.filter(l => l !== c);
        if (c === this._cidade)
            this._escolher(this._lugares[0]);
        this._salvarLugares();
        this._trocar('cidade');
    }

    _vencido() {
        return !this._quando || (Date.now() - this._quando) / 1000 > VALIDADE;
    }

    _buscar() {
        const cidade = this._cidade;
        const msg = Soup.Message.new('GET', 'https://api.met.no/weatherapi/locationforecast/2.0/compact' +
            `?lat=${cidade.lat.toFixed(2)}&lon=${cidade.lon.toFixed(2)}`);
        this._sessao.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, this._cancelar, (s, r) => {
            try {
                const bytes = s.send_and_read_finish(r);
                if (msg.status_code !== 200 && msg.status_code !== 203)
                    throw new Error(`resposta ${msg.status_code}`);
                const j = JSON.parse(new TextDecoder().decode(bytes.get_data()));
                const dados = j.properties.timeseries.map(t => ({
                    quando: new Date(t.time),
                    ...t.data.instant.details,
                    codigo: (t.data.next_1_hours ?? t.data.next_6_hours ?? t.data.next_12_hours)
                        ?.summary?.symbol_code,
                    chuva: t.data.next_1_hours?.details?.precipitation_amount ??
                        t.data.next_6_hours?.details?.precipitation_amount ?? 0,
                }));
                this._guardados.set(cidade, {dados, quando: Date.now()});
                if (cidade !== this._cidade)
                    return;
                this._dados = dados;
                this._quando = Date.now();
                this._erro = null;
            } catch (e) {
                if (this._cancelar.is_cancelled() || cidade !== this._cidade)
                    return;
                console.warn(`Vidro: tempo: ${e.message}`);
                this._erro = 'Não consegui buscar a previsão. Verifique a internet.';
                // logo após o login a rede pode ainda não ter subido
                if (!this._repetir) {
                    this._repetir = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 60, () => {
                        this._repetir = 0;
                        this._buscar();
                        return GLib.SOURCE_REMOVE;
                    });
                }
            }
            this._mostrar();
        });
    }

    // Só as medições da hora atual em diante
    _serie() {
        const agora = Date.now();
        return (this._dados ?? []).filter(t => t.quando.getTime() > agora - 3600e3);
    }

    _mostrar() {
        const serie = this._serie();
        const atual = serie[0];
        const cond = condicao(atual?.codigo);
        this._icone.icon_name = cond.icone;
        this._temp.text = atual ? graus(atual.air_temperature) : '–';
        for (const [b, a] of [[this._abaAgora, 'agora'], [this._abaPrev, 'previsao']]) {
            if (this._aba === a)
                b.add_style_class_name('escolhida');
            else
                b.remove_style_class_name('escolhida');
        }
        if (cond.noite)
            this.menu.box.add_style_class_name('noite');
        else
            this.menu.box.remove_style_class_name('noite');
        if (!this.menu.isOpen)
            return;
        this.conteudo.destroy_all_children();
        if (this._aba === 'cidade') {
            this._mostrarBusca();
            return;
        }
        // troca rápida entre os lugares salvos
        if (this._lugares.length > 1) {
            for (let i = 0; i < this._lugares.length; i += 4) {
                const f = caixa('vd-modos', false, {x_expand: true});
                for (const c of this._lugares.slice(i, i + 4)) {
                    const b = botao(texto(c.nome), 'vd-modo vd-lugar', () => {
                        const aba = this._aba;
                        this._escolher(c);
                        this._trocar(aba);
                    }, `${c.nome}, ${c.detalhe ?? ''}`);
                    b.x_expand = true;
                    if (c === this._cidade)
                        b.add_style_class_name('escolhido');
                    f.add_child(b);
                }
                this.conteudo.add_child(f);
            }
        }
        if (!atual) {
            this.conteudo.add_child(texto(this._erro ?? 'Buscando a previsão…', 'vd-vazio'));
            return;
        }
        if (this._aba === 'agora')
            this._mostrarAgora(serie, cond);
        else
            this._mostrarPrevisao(serie);
        const q = new Date(this._quando);
        this.conteudo.add_child(texto(`Atualizado às ${String(q.getHours()).padStart(2, '0')}:${
            String(q.getMinutes()).padStart(2, '0')} · MET Norway`, 'vd-sub vd-rodape'));
    }

    _mostrarAgora(serie, cond) {
        const a = serie[0];
        const topo = caixa('vd-linha');
        topo.add_child(texto(graus(a.air_temperature), 'vd-temperatura'));
        const t = caixa('', true, {x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        t.add_child(texto(cond.nome, 'vd-destaque'));
        t.add_child(texto([this._cidade.nome, this._cidade.detalhe].filter(p => p).join(', '), 'vd-sub'));
        t.add_child(texto(`Sensação de ${graus(sensacao(a))}`, 'vd-sub'));
        topo.add_child(t);
        topo.add_child(icone(cond.icone, `vd-icone-tempo${cond.sol ? ' sol' : ''}`));
        this.conteudo.add_child(topo);

        const hoje = new Date();
        const quando = d => `${mesmoDia(d, hoje) ? 'hoje' : 'amanhã'} por volta das ${hora(d)}`;
        const dia = serie.filter(x => x.quando - hoje < 24 * 3600e3);
        const temps = dia.map(x => x.air_temperature);
        const add = (ic, titulo, sub) => this.conteudo.add_child(linha({icone: ic, titulo, sub}));

        const chove = dia.find(x => x.chuva >= 0.2);
        if (chove)
            add('weather-showers-symbolic', 'Chuva prevista', quando(chove.quando));
        else
            add('weather-clear-symbolic', 'Tempo seco', 'nas próximas 24 horas');
        const muda = dia.find(x => x.codigo && condicao(x.codigo).nome !== cond.nome);
        if (muda)
            add(condicao(muda.codigo).icone, condicao(muda.codigo).nome, quando(muda.quando));
        add('go-up-symbolic', `Máxima de ${graus(Math.max(...temps))}`,
            `com mínima de ${graus(Math.min(...temps))} nas próximas 24 horas`);
        add('weather-windy-symbolic', `Vento de ${Math.round(a.wind_speed * 3.6)} km/h`, null);
        add('weather-fog-symbolic', `Umidade de ${Math.round(a.relative_humidity)}%`, null);
    }

    _mostrarPrevisao(serie) {
        const dias = new Map();
        for (const x of serie) {
            const k = x.quando.toDateString();
            if (!dias.has(k))
                dias.set(k, []);
            dias.get(k).push(x);
        }
        const hoje = new Date();
        for (const xs of [...dias.values()].slice(0, 7)) {
            const d = xs[0].quando;
            const temps = xs.map(x => x.air_temperature);
            // condição mais próxima das 13 h representa o dia
            const meio = xs.reduce((m, x) =>
                Math.abs(x.quando.getHours() - 13) < Math.abs(m.quando.getHours() - 13) ? x : m);
            const c = condicao(meio.codigo);
            const l = caixa('vd-linha');
            l.add_child(texto(mesmoDia(d, hoje) ? 'Hoje' : `${DIAS[d.getDay()]} ${d.getDate()}`,
                'vd-titulo vd-dia'));
            l.add_child(icone(c.icone));
            l.add_child(texto(c.nome, 'vd-sub', {x_expand: true}));
            l.add_child(texto(`${graus(Math.min(...temps))} / ${graus(Math.max(...temps))}`, 'vd-titulo'));
            this.conteudo.add_child(l);
        }
    }

    _mostrarBusca() {
        this.conteudo.add_child(texto('Meus lugares', 'vd-secao'));
        for (const c of this._lugares) {
            const l = caixa('');
            const b = linha({icone: c === this._cidade ? 'object-select-symbolic' : 'find-location-symbolic',
                titulo: c.nome, sub: c.detalhe, aoClicar: () => this._escolher(c)});
            l.add_child(b);
            if (this._lugares.length > 1) {
                l.add_child(botao(icone('window-close-symbolic', 'vd-icone-peq'), 'vd-engrenagem',
                    () => this._remover(c), `Remover ${c.nome}`));
            }
            this.conteudo.add_child(l);
        }
        if (this._lugares.length >= MAX_LUGARES) {
            this.conteudo.add_child(texto('Remova um lugar para adicionar outro', 'vd-sub'));
            return;
        }
        const lista = caixa('', true);
        const campo = campoTexto('Bairro, cidade e Enter', t => this._procurar(t, lista));
        this.conteudo.add_child(campo);
        this.conteudo.add_child(lista);
        this.conteudo.add_child(texto('Busca: © OpenStreetMap', 'vd-sub vd-rodape'));
        campo.grab_key_focus();
    }

    // Só roda ao teclar Enter: o texto digitado vai para o OpenStreetMap
    _procurar(termo, lista) {
        if (termo.length < 3)
            return;
        const pedido = this._pedido = {};
        const dizer = t => {
            lista.destroy_all_children();
            lista.add_child(texto(t, 'vd-sub'));
        };
        dizer('Procurando…');
        const msg = Soup.Message.new('GET', 'https://nominatim.openstreetmap.org/search?format=jsonv2' +
            `&addressdetails=1&limit=10&accept-language=pt-BR&q=${encodeURIComponent(termo)}`);
        this._sessao.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, this._cancelar, (s, r) => {
            // a resposta pode chegar com o painel já fechado ou em outra aba
            const valido = () => this._pedido === pedido && !this._cancelar.is_cancelled() &&
                this.menu.isOpen && this._aba === 'cidade';
            try {
                const bytes = s.send_and_read_finish(r);
                if (!valido())
                    return;
                if (msg.status_code !== 200)
                    throw new Error(`resposta ${msg.status_code}`);
                const achados = new Map();
                for (const x of JSON.parse(new TextDecoder().decode(bytes.get_data()))) {
                    const e = x.address ?? {};
                    const cidade = e.city ?? e.municipality ?? e.town ?? e.village ?? '';
                    const uf = e['ISO3166-2-lvl4']?.split('-')[1] ?? e.country ?? '';
                    const c = {nome: x.name || cidade || termo,
                        detalhe: [cidade, uf].filter(p => p).join(', '),
                        lat: Number(x.lat), lon: Number(x.lon)};
                    const chave = `${c.nome}|${c.detalhe}`;
                    if (Number.isFinite(c.lat) && Number.isFinite(c.lon) && !achados.has(chave))
                        achados.set(chave, c);
                }
                if (!achados.size) {
                    dizer('Nada encontrado. Tente "bairro, cidade".');
                    return;
                }
                lista.destroy_all_children();
                for (const c of [...achados.values()].slice(0, 5)) {
                    lista.add_child(linha({icone: 'list-add-symbolic', titulo: c.nome, sub: c.detalhe,
                        aoClicar: () => this._adicionar(c)}));
                }
            } catch (e) {
                if (valido())
                    dizer('A busca falhou. Verifique a internet.');
                console.warn(`Vidro: busca de lugar: ${e.message}`);
            }
        });
    }
});
