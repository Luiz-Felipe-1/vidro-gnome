// Busca na lista de cidades instalada no computador, sem internet, e arquivos de preferência
import GLib from 'gi://GLib';
import GWeather from 'gi://GWeather?version=4.0';
import St from 'gi://St';
import {caixa, linha, texto} from './comum.js';

const semAcento = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const caminho = nome => GLib.build_filenamev([GLib.get_user_config_dir(), 'vidro', `${nome}.json`]);

export function ler(nome) {
    try {
        const [, d] = GLib.file_get_contents(caminho(nome));
        return JSON.parse(new TextDecoder().decode(d));
    } catch {
        return null; // ainda não existe
    }
}

export function salvar(nome, valor) {
    try {
        GLib.mkdir_with_parents(GLib.path_get_dirname(caminho(nome)), 0o700);
        GLib.file_set_contents(caminho(nome), JSON.stringify(valor));
    } catch (e) {
        console.warn(`Vidro: não salvou ${nome}: ${e.message}`);
    }
}

export function procurarCidades(termo) {
    const q = semAcento(termo.trim());
    if (q.length < 2)
        return [];
    const achadas = [];
    const andar = l => {
        for (let f = l.next_child(null); f; f = l.next_child(f)) {
            if (f.get_level() === GWeather.LocationLevel.CITY) {
                const nome = f.get_name();
                if (f.has_coords() && semAcento(nome).includes(q)) {
                    const [lat, lon] = f.get_coords();
                    achadas.push({nome, lat, lon, pais: f.get_country_name() ?? '',
                        fuso: f.get_timezone_str()});
                }
            } else {
                andar(f);
            }
        }
    };
    andar(GWeather.Location.get_world());
    const nota = c => (semAcento(c.nome).startsWith(q) ? 0 : 2) + (c.pais === 'Brasil' ? 0 : 1);
    return achadas.sort((a, b) => nota(a) - nota(b)).slice(0, 6);
}

export function campoTexto(dica, aoConfirmar) {
    const campo = new St.Entry({hint_text: dica, style_class: 'vd-campo',
        can_focus: true, x_expand: true});
    campo.clutter_text.connect('activate', () => aoConfirmar(campo.text.trim(), campo));
    return campo;
}

export function buscaCidade(aoEscolher) {
    const c = caixa('vd-conteudo', true, {x_expand: true});
    const lista = caixa('', true);
    c.campo = campoTexto('Digite a cidade e tecle Enter', termo => {
        lista.destroy_all_children();
        const achadas = procurarCidades(termo);
        for (const a of achadas) {
            lista.add_child(linha({icone: 'find-location-symbolic', titulo: a.nome, sub: a.pais,
                aoClicar: () => aoEscolher(a)}));
        }
        if (!achadas.length)
            lista.add_child(texto('Nenhuma cidade encontrada. Tente uma maior, próxima.', 'vd-sub'));
    });
    c.add_child(c.campo);
    c.add_child(lista);
    return c;
}
