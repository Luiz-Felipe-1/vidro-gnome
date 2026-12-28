# Funções usadas pelos scripts. Os valores de antes ficam guardados para desfazer.
VD=${XDG_DATA_HOME:-$HOME/.local/share}/vidro
ANTES=$VD/antes.tsv
CFG=${XDG_CONFIG_HOME:-$HOME/.config}
EXT=org/gnome/shell/extensions

aviso() { echo "  ! $*" >&2; }
precisa() { command -v "$1" >/dev/null || { echo "Falta o programa '$1'. $2" >&2; exit 1; }; }

# muda uma chave do dconf e guarda o valor que estava lá (só na primeira vez)
mudar() { # chave valor
    mkdir -p "$VD"; touch "$ANTES"
    cut -f1 "$ANTES" | grep -qxF "$1" || printf '%s\t%s\n' "$1" "$(dconf read "$1")" >> "$ANTES"
    dconf write "$1" "$2"
}

# devolve as chaves que começam com um dos textos dados
devolver() {
    [ -f "$ANTES" ] || return 0
    local p chave valor
    for p in "$@"; do
        while IFS=$'\t' read -r chave valor; do
            case "$chave" in "$p"*)
                if [ -n "$valor" ]; then dconf write "$chave" "$valor"; else dconf reset "$chave"; fi ;;
            esac
        done < "$ANTES"
        awk -F'\t' -v p="$p" 'index($1, p) != 1' "$ANTES" > "$ANTES.novo"
        mv "$ANTES.novo" "$ANTES"
    done
}

tem_extensao() {
    [ -d "$HOME/.local/share/gnome-shell/extensions/$1" ] || [ -d "/usr/share/gnome-shell/extensions/$1" ]
}

# liga ou desliga na lista do GNOME; funciona mesmo com a extensão recém-copiada
lista_extensoes() { # ligar|desligar id
    python3 -I - "$1" "$2" <<'P'
import ast, subprocess, sys
acao, uid = sys.argv[1:3]
def ler(k):
    v = subprocess.check_output(['gsettings', 'get', 'org.gnome.shell', k], text=True).strip()
    return ast.literal_eval(v.removeprefix('@as '))
def gravar(k, l):
    subprocess.check_call(['gsettings', 'set', 'org.gnome.shell', k, str(l)])
on, off = ler('enabled-extensions'), ler('disabled-extensions')
if acao == 'ligar':
    if uid not in on: gravar('enabled-extensions', on + [uid])
    if uid in off: gravar('disabled-extensions', [x for x in off if x != uid])
elif uid in on:
    gravar('enabled-extensions', [x for x in on if x != uid])
P
}
