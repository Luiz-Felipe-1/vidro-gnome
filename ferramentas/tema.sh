#!/bin/bash
# Barra e dock transparentes, menus em vidro cinza.   ./tema.sh [--desfazer]
set -e
AQUI=$(cd "$(dirname "$0")" && pwd); . "$AQUI/comum.sh"
UT=user-theme@gnome-shell-extensions.gcampax.github.com
T=$HOME/.themes/Vidro
D=/$EXT/dash-to-dock; B=/$EXT/blur-my-shell
if [ "$1" = --desfazer ]; then
    devolver /$EXT/user-theme $D $B/panel $B/dash-to-dock $B/popup
    if [ -f "$VD/ligou-user-themes" ]; then
        lista_extensoes desligar $UT
        rm -f "$VD/ligou-user-themes"
        sleep 2
    fi
    rm -rf "$T"
    echo "Tema da barra removido."
    exit 0
fi
mkdir -p "$T/gnome-shell"
AG=$HOME/.themes/Aura-Glass/gnome-shell
if [ -f "$AG/gnome-shell.css" ]; then
    cp -r "$AG/." "$T/gnome-shell/"
    cat "$AQUI/../tema/shell.css" >> "$T/gnome-shell/gnome-shell.css"
else
    { echo '@import url("resource:///org/gnome/shell/theme/gnome-shell-dark.css");'
      cat "$AQUI/../tema/shell.css"; } > "$T/gnome-shell/gnome-shell.css"
fi
if tem_extensao dash-to-dock@micxgx.gmail.com || tem_extensao ubuntu-dock@ubuntu.com; then
    mudar $D/dock-position "'BOTTOM'"
    mudar $D/custom-background-color true
    mudar $D/background-color "'#ffffff'"
    mudar $D/transparency-mode "'FIXED'"
    mudar $D/background-opacity 0.10
    mudar $D/dash-max-icon-size 40
else
    aviso "Sem a extensão Dash to Dock, não há dock para ampliar."
fi
if tem_extensao blur-my-shell@aunetx; then
    mudar $B/panel/blur false
    mudar $B/dash-to-dock/blur false
    mudar $B/popup/blur false
fi
if tem_extensao $UT; then
    if ! gsettings get org.gnome.shell enabled-extensions | grep -qF "$UT"; then
        lista_extensoes ligar $UT
        mkdir -p "$VD"; touch "$VD/ligou-user-themes"
    fi
    mudar /$EXT/user-theme/name "'Vidro'"
else
    aviso "Sem a extensão User Themes, a barra fica com as cores normais do GNOME."
fi
echo "Tema da barra aplicado."
