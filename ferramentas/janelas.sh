#!/bin/bash
# Transparência, contorno e botões das janelas GTK 4.
#   ./janelas.sh [40 a 95] [--simples]     número maior = menos transparente
#   ./janelas.sh --desfazer
set -e
AQUI=$(cd "$(dirname "$0")" && pwd); . "$AQUI/comum.sh"
D=$CFG/gtk-4.0; B=/$EXT/blur-my-shell/applications; AURA=aura-glass-adaptive.service
A='/* >>> vidro janelas */'; Z='/* <<< vidro janelas */'
N=; SIMPLES=; DESFAZER=
for a in "$@"; do
    case "$a" in
        --simples) SIMPLES=1 ;;
        --desfazer) DESFAZER=1 ;;
        *) [[ "$a" =~ ^[0-9]{2}$ ]] && [ "$a" -ge 40 ] && [ "$a" -le 95 ] || { echo "Use um número de 40 a 95" >&2; exit 1; }
           N=$a ;;
    esac
done
for f in "$D/gtk.css" "$D/gtk-dark.css"; do
    [ -f "$f" ] || continue
    sed -i '\#^/\* >>> vidro janelas \*/$#,\#^/\* <<< vidro janelas \*/$#d' "$f"
    # arquivo que só existia por nossa causa
    [ -n "$DESFAZER" ] && [ ! -s "$f" ] && rm -f "$f"
done
if [ -n "$DESFAZER" ]; then
    devolver $B
    if [ -f "$VD/aura-ligado" ]; then
        systemctl --user enable --now $AURA 2>/dev/null || true
        rm -f "$VD/aura-ligado"
    fi
    echo "Janelas opacas de novo. Feche e abra os aplicativos."
    exit 0
fi

if tem_extensao blur-my-shell@aunetx; then
    N=${N:-72}
    mudar $B/blur true
    mudar $B/enable-all true
    mudar $B/opacity 255
else
    N=${N:-92}
    aviso "Sem a extensão Blur my Shell não há desfoque; usando $N% de cor para o texto continuar legível."
fi
# o ajuste automático do Aura Glass deixa tudo opaco ao sair da tomada
if systemctl --user is-enabled -q $AURA 2>/dev/null; then
    mkdir -p "$VD"; touch "$VD/aura-ligado"
    systemctl --user disable --now $AURA 2>/dev/null || true
fi

mkdir -p "$D"
FUNDO='var(--window-bg-color)'
grep -qs -- '--tg-tint-window' "$D/gtk.css" && FUNDO='var(--tg-tint-window)'
for f in "$D/gtk.css" "$D/gtk-dark.css"; do
    # gtk-dark.css só recebe o bloco se já existir
    [ "$f" = "$D/gtk.css" ] || [ -f "$f" ] || continue
    { echo "$A"
      sed "s/@FUNDO@/$FUNDO/; s/@N@/$N/" "$AQUI/../tema/janelas.css"
      [ -n "$SIMPLES" ] || cat "$AQUI/../tema/contorno.css"
      echo "$Z"; } >> "$f"
done
echo "Janelas a $N%. Feche e abra os aplicativos para ver."
