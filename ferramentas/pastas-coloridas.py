#!/usr/bin/env python3
"""Cria os temas Vidro-Kora-<cor>: pastas do Kora na cor de realce do GNOME.

Uso: pastas-coloridas.py PASTA_DO_KORA PASTA_DE_SAIDA
"""
import colorsys
import os
import re
import shutil
import sys

CORES = {'blue': None, 'teal': '#2190a4', 'green': '#3a944a', 'yellow': '#e0a100', 'orange': '#ed5b00',
         'red': '#e62d42', 'pink': '#d56199', 'purple': '#9141ac', 'slate': '#6f8396'}
APPS = ['org.gnome.Nautilus', 'system-file-manager', 'nautilus']
kora, saida = sys.argv[1:3]


def hls(r, g, b):
    return colorsys.rgb_to_hls(r / 255, g / 255, b / 255)


def trocar(svg, cor):
    ah, _al, sat = hls(*(int(cor[i:i + 2], 16) for i in (1, 3, 5)))

    def nova(r, g, b):
        h, l, s = hls(r, g, b)
        # só os azuis da pasta; os desenhos de outras cores ficam como estão
        if not (0.50 <= h <= 0.66 and s > 0.35):
            return None
        # o ciano claro do degradê vira um tom mais claro da mesma cor
        l = min(0.72, max(0.12, l + (0.04 if h < 0.56 else 0)))
        s = min(1, sat * 1.25) if sat > 0.3 else sat * 1.1
        return tuple(round(c * 255) for c in colorsys.hls_to_rgb(ah, l, s))

    def rgb(m):
        n = nova(*(int(x) for x in m.groups()))
        return 'rgb(%d,%d,%d)' % n if n else m.group(0)

    def hexa(m):
        t = m.group(1)
        if len(t) == 3:
            t = ''.join(c * 2 for c in t)
        n = nova(*(int(t[i:i + 2], 16) for i in (0, 2, 4)))
        return '#%02x%02x%02x' % n if n else m.group(0)

    svg = re.sub(r'rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)', rgb, svg)
    return re.sub(r'#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b(?!\w)', hexa, svg)


def alvos():
    p = f'{kora}/places/scalable'
    for n in sorted(os.listdir(p)):
        # folder-red, folder-green etc. têm cor própria de propósito
        if n.startswith(('folder', 'user-home', 'user-desktop', 'user-bookmarks', 'inode-directory')) \
                and not re.search(r'-(black|blue|brown|cyan|green|grey|magenta|orange|red|violet|yellow)\.', n):
            yield 'places/scalable', f'{p}/{n}', n
    for a in APPS:
        f = f'{kora}/apps/scalable/{a}.svg'
        if os.path.exists(f):
            yield 'apps/scalable', f, f'{a}.svg'


for cor, valor in CORES.items():
    d = f'{saida}/Vidro-Kora-{cor}'
    pastas = []
    if valor:
        for sub, origem, nome in alvos():
            os.makedirs(f'{d}/{sub}', exist_ok=True)
            with open(origem, encoding='utf-8') as f:
                novo = trocar(f.read(), valor)
            with open(f'{d}/{sub}/{nome}', 'w', encoding='utf-8') as f:
                f.write(novo)
            if sub not in pastas:
                pastas.append(sub)
            # a versão de linha vai junto, senão a colorida tomaria o lugar dela
            linha = nome.replace('.svg', '-symbolic.svg')
            for s in ('vidro', 'places', 'apps'):
                f = f'{kora}/{s}/symbolic/{linha}'
                if os.path.exists(f):
                    os.makedirs(f'{d}/linha/symbolic', exist_ok=True)
                    shutil.copyfile(f, f'{d}/linha/symbolic/{linha}')
                    if 'linha/symbolic' not in pastas:
                        pastas.append('linha/symbolic')
                    break
    else:
        # azul é a cor original do Kora: nada a trocar
        os.makedirs(f'{d}/places/scalable', exist_ok=True)
        pastas = ['places/scalable']
    with open(f'{d}/index.theme', 'w', encoding='utf-8') as f:
        f.write(f'[Icon Theme]\nName=Vidro-Kora-{cor}\nComment=Kora com pastas na cor do sistema\n'
                f'Inherits={os.path.basename(kora)},Adwaita,hicolor\nDirectories={",".join(pastas)}\n')
        for s in pastas:
            f.write(f'\n[{s}]\nContext={"Applications" if s.startswith("a") else "Places"}\n'
                    f'Size={16 if s[0] == "l" else 48}\n'
                    'MinSize=8\nMaxSize=512\nType=Scalable\n')
print(len(CORES), 'cores criadas')
