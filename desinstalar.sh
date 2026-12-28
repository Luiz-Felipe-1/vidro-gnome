#!/bin/bash
# Remove o Vidro e devolve as configurações de antes.
#   ./desinstalar.sh [paineis tema icones janelas]
set -e
AQUI=$(cd "$(dirname "$0")" && pwd); . "$AQUI/ferramentas/comum.sh"
[ $# -gt 0 ] || set -- janelas icones tema paineis
for p in "$@"; do
    case "$p" in paineis|tema|icones|janelas) "$AQUI/ferramentas/$p.sh" --desfazer ;;
        *) echo "Parte desconhecida: $p" >&2; exit 1 ;; esac
done
# sobra só uma pasta vazia quando tudo foi desfeito
[ -s "$ANTES" ] || rm -f "$ANTES"
rmdir "$VD" 2>/dev/null || true
echo; echo "Pronto. Saia da sessão e entre de novo."
