#!/bin/bash
# Abre la fábrica instalada con el plugin, y la actualiza si cambió la versión.
#
# Uso: fabrica.sh [abrir | cerrar | estado], o en inglés [open | close | status]
#
# Corre desde una copia propia, fuera de la carpeta del plugin: Claude Code puede
# reemplazar esa carpeta al actualizarlo, y la fábrica sigue abierta. Los datos
# (proyectos, tareas empezadas, copias) van aparte y no se tocan.
set -e
ORIGEN="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CASA="${FABRICA_CASA:-$HOME/.human-auto-code}"
PROGRAMA="$CASA/programa"
PUERTO="${FABRICA_PUERTO:-4750}"
URL="http://localhost:$PUERTO"
PID="$CASA/fabrica.pid"
REGISTRO="$CASA/fabrica.log"

version() { sed -nE 's/.*"version": *"([^"]+)".*/\1/p' "$1/.claude-plugin/plugin.json" 2>/dev/null | head -n 1; }
responde() { curl -fsS -m 2 -o /dev/null "$URL/api/estado" 2>/dev/null; }
# El pid pudo quedar de antes y ser hoy de otro programa.
propia() { [ -f "$PID" ] && ps -p "$(cat "$PID")" -o command= 2>/dev/null | grep -q 'server/main.ts'; }
cerrar() {
  propia || return 0
  kill "$(cat "$PID")"
  for _ in $(seq 50); do propia || break; sleep 0.1; done
  rm -f "$PID"
}
mostrar() { [ -n "$FABRICA_SIN_ABRIR" ] || { command -v open >/dev/null && open "$URL"; } || true; }

NUEVA="$(version "$ORIGEN")"
case "${1:-abrir}" in
  estado | status)
    if responde; then echo "Abierta en $URL. Versión $(propia && version "$PROGRAMA" || echo "de otra carpeta")."; else echo "Cerrada."; fi
    exit 0 ;;
  cerrar | close)
    if propia; then cerrar; echo "Cerrada. Los agentes en marcha siguen y se retoman al volver a abrirla."
    elif responde; then echo "La fábrica que está abierta no la inició este comando: ciérrala en su terminal."; exit 1
    else echo "Ya estaba cerrada."; fi
    exit 0 ;;
  abrir | open) ;;
  *) echo "Uso: fabrica.sh [abrir | cerrar | estado]" >&2; exit 2 ;;
esac

if responde; then
  if ! propia || [ "$(version "$PROGRAMA")" = "$NUEVA" ]; then
    echo "Ya está abierta en $URL."
    mostrar
    exit 0
  fi
fi

node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=18)?0:1)' 2>/dev/null || {
  echo "La fábrica necesita Node 22.18 o más nuevo. Esta máquina tiene $(node --version 2>/dev/null || echo ninguno)." >&2; exit 1; }
[ -d "$ORIGEN/fabrica" ] || { echo "Esta instalación del plugin no trae la fábrica. Vuelve a instalarlo." >&2; exit 1; }

mkdir -p "$CASA"
if [ "$(version "$PROGRAMA")" != "$NUEVA" ] || [ ! -f "$PROGRAMA/fabrica/dist/index.html" ]; then
  echo "Instalando la fábrica $NUEVA. La primera vez tarda uno o dos minutos."
  rm -rf "$PROGRAMA.nuevo"
  mkdir -p "$PROGRAMA.nuevo"
  (cd "$ORIGEN" && tar -cf - --exclude=./.git --exclude=./dist --exclude=./fabrica/dist --exclude=node_modules .) | tar -xf - -C "$PROGRAMA.nuevo"
  (cd "$PROGRAMA.nuevo/fabrica" && npm ci --no-fund --no-audit --loglevel=error && npx vite build --logLevel warn) >"$REGISTRO" 2>&1 || {
    echo "No se pudo instalar. Lo último que dijo:" >&2; tail -n 15 "$REGISTRO" >&2; exit 1; }
  # Recién acá se cierra la anterior: si algo falla antes, sigue la que había.
  cerrar
  rm -rf "$PROGRAMA"
  mv "$PROGRAMA.nuevo" "$PROGRAMA"
fi

cd "$PROGRAMA/fabrica"
FABRICA_SIN_ABRIR=1 nohup node server/main.ts >"$REGISTRO" 2>&1 </dev/null &
echo $! >"$PID"
for _ in $(seq 100); do responde && break; sleep 0.2; done
if ! responde; then echo "La fábrica no arrancó. Lo último que dijo:" >&2; tail -n 15 "$REGISTRO" >&2; exit 1; fi
echo "Abierta en $URL, versión $NUEVA."
mostrar
