#!/bin/bash
# Ícones Kora, com as pastas na cor de realce do GNOME.   ./icones.sh [--desfazer]
set -e
AQUI=$(cd "$(dirname "$0")" && pwd); . "$AQUI/comum.sh"
I=$HOME/.local/share/icons
K=$I/Vidro-Kora
# versão fixa: o git confere que o conteúdo é exatamente o deste commit
C=c2aee1d5145bccb324660bfd0932425ac8816ed5
CHAVE=/org/gnome/desktop/interface/icon-theme
if [ "$1" = --desfazer ]; then
    devolver $CHAVE
    rm -rf "$K" "$K"-{blue,teal,green,yellow,orange,red,pink,purple,slate}
    echo "Ícones removidos."
    exit 0
fi
precisa git; precisa python3
if [ ! -f "$K/index.theme" ]; then
    echo "Baixando os ícones Kora..."
    T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
    git init -q "$T"
    git -C "$T" fetch -q --depth 1 "${KORA_URL:-https://github.com/bikass/kora}" $C
    git -C "$T" -c advice.detachedHead=false checkout -q $C
    rm -f "$T"/kora/*.sh "$T"/kora/icon-theme.cache
    cp "$T/LICENSE" "$T/kora/"
    sed -i 's/^Name=.*/Name=Vidro-Kora/' "$T/kora/index.theme"
    mkdir -p "$I"; rm -rf "$K"; cp -a "$T/kora" "$K"
fi

# os ícones de linha da barra e dos menus continuam os de antes. Ficam dentro
# do próprio Kora: num tema separado, passariam na frente dos coloridos.
if [ ! -f "$K/.simbolos-vidro" ]; then
    N=$K/vidro/symbolic
    mkdir -p "$N"
    # sem o Colloid do Aura Glass, valem os do próprio GNOME
    [ -d "$I/Colloid-Purple-Dark" ] ||
        for d in /usr/share/icons/Adwaita/symbolic/*/; do
            find -L "$d" -maxdepth 1 -type f -name '*-symbolic*.svg' -exec cp -L -t "$N" {} +
        done
    for k in actions apps categories devices emblems emotes places status; do
        [ -d "$I/Colloid-Purple-Dark/$k/symbolic" ] || continue
        find -L "$I/Colloid-Purple-Dark/$k/symbolic" -maxdepth 1 -type f -name '*-symbolic*.svg' -exec cp -L -t "$N" {} +
    done
    L=$I/Aura-Lucide--Colloid-Purple-Dark/status/symbolic
    [ ! -d "$L" ] || find -L "$L" -maxdepth 1 -type f -name '*.svg' -exec cp -L -t "$N" {} +
    # onde há os dois, vale o de antes
    python3 -I - "$K" <<'P'
import os, sys
k = sys.argv[1]
nossos = set(os.listdir(f'{k}/vidro/symbolic'))
sair, atalhos = [], {}
for raiz, pastas, nomes in os.walk(k):
    if raiz.startswith(f'{k}/vidro'):
        continue
    for n in nomes:
        p = f'{raiz}/{n}'
        if n in nossos:
            sair.append(p)
        elif os.path.islink(p) and os.path.isfile(p):
            atalhos[p] = os.path.realpath(p)
conteudo = {p: open(r, 'rb').read() for p, r in atalhos.items()
            if r.endswith('.svg')}
for p in sair:
    os.remove(p)
# atalho que ficou sem destino vira cópia
for p, dados in conteudo.items():
    if not os.path.exists(p):
        os.remove(p)
        open(p, 'wb').write(dados)
P
    sed -i 's|^Directories=|Directories=vidro/symbolic,|' "$K/index.theme"
    printf '\n[vidro/symbolic]\nContext=Status\nSize=16\nMinSize=8\nMaxSize=512\nType=Scalable\n' >> "$K/index.theme"
    touch "$K/.simbolos-vidro"
fi

python3 -I "$AQUI/pastas-coloridas.py" "$K" "$I"
for t in "$K" "$K"-*; do gtk-update-icon-cache -qf "$t" 2>/dev/null || true; done
COR=$(gsettings get org.gnome.desktop.interface accent-color 2>/dev/null | tr -d "'")
[ -d "$K-$COR" ] || COR=blue
mudar $CHAVE "'Vidro-Kora-$COR'"
echo "Ícones aplicados, pastas na cor: $COR."
