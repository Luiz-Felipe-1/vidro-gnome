#!/bin/bash
# Instala o Vidro. Não usa sudo e guarda as configurações de antes.
#   ./instalar.sh                 tudo
#   ./instalar.sh paineis tema    só as partes escolhidas (paineis, tema, icones, janelas)
set -e
AQUI=$(cd "$(dirname "$0")" && pwd); . "$AQUI/ferramentas/comum.sh"
precisa gnome-shell "O Vidro é para o GNOME."
precisa dconf "No Debian e no Ubuntu: sudo apt install dconf-cli"
precisa python3
V=$(gnome-shell --version | grep -oE '[0-9]+' | head -1)
[ "$V" = 48 ] || aviso "Testado só no GNOME 48; o seu é o $V. Os painéis podem não ligar."
[ $# -gt 0 ] || set -- paineis tema icones janelas
for p in "$@"; do
    case "$p" in paineis|tema|icones|janelas) ;; *) echo "Parte desconhecida: $p" >&2; exit 1 ;; esac
done
for p in "$@"; do "$AQUI/ferramentas/$p.sh"; done
echo; echo "Pronto. Saia da sessão e entre de novo. Para desfazer: ./desinstalar.sh"
