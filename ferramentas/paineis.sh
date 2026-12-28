#!/bin/bash
# Painéis na barra e ampliação do dock.   ./paineis.sh [--desfazer]
set -e
AQUI=$(cd "$(dirname "$0")" && pwd); . "$AQUI/comum.sh"
ID=vidro@lfsaes
DESTINO=$HOME/.local/share/gnome-shell/extensions/$ID
if [ "$1" = --desfazer ]; then
    lista_extensoes desligar $ID
    sleep 2 # o GNOME ainda usa os arquivos enquanto desliga
    rm -rf "$DESTINO"
    echo "Painéis removidos. As preferências continuam em $CFG/vidro."
    exit 0
fi
mkdir -p "$DESTINO"
cp "$AQUI/../extensao/$ID"/* "$DESTINO/"
lista_extensoes ligar $ID
tem_extensao status-tray@keithvassallo.com ||
    aviso "Sem a extensão Status Tray, os aplicativos em segundo plano não aparecem nos Controles."
echo "Painéis instalados."
