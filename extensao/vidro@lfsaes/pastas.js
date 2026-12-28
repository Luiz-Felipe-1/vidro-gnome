// As pastas acompanham a cor de realce escolhida em Configurações > Aparência.
// Só age com os ícones Vidro-Kora em uso; com outro conjunto, não mexe em nada.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const PREFIXO = 'Vidro-Kora-';

export class PastasColoridas {
    constructor() {
        this._cfg = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._sinal = this._cfg.connect('changed::accent-color', () => this._sincronizar());
        this._sincronizar();
    }

    _sincronizar() {
        const atual = this._cfg.get_string('icon-theme');
        const novo = PREFIXO + this._cfg.get_string('accent-color');
        const pasta = GLib.build_filenamev([GLib.get_user_data_dir(), 'icons', novo]);
        if (atual.startsWith(PREFIXO) && atual !== novo && GLib.file_test(pasta, GLib.FileTest.IS_DIR))
            this._cfg.set_string('icon-theme', novo);
    }

    destroy() {
        this._cfg.disconnect(this._sinal);
        this._cfg = null;
    }
}
