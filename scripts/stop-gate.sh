#!/bin/bash
# Puerta de calidad: mientras el modo autónomo esté activo, Claude no puede
# terminar el turno si la verificación falla, quedan funcionalidades
# pendientes o falta la aprobación del evaluador.
# Salir con código 2 bloquea el cierre y envía stderr a Claude.

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# El trabajo puede estar en un worktree: ahí CLAUDE_PROJECT_DIR sigue apuntando
# a la carpeta donde empezó la sesión y es el "cwd" de la entrada el que indica
# dónde trabaja Claude. Gana la primera raíz con el modo autónomo activo.
entrada=""
[ -t 0 ] || entrada=$(cat)
cwd=$(printf '%s' "$entrada" | tr -d '\n' | sed -nE 's/.*"cwd"[[:space:]]*:[[:space:]]*"(([^"\\]|\\.)*)".*/\1/p' | sed -E 's/\\(["\\\/])/\1/g')

ROOT=""
for dir in "$cwd" "$CLAUDE_PROJECT_DIR" "$(pwd)"; do
  [ -n "$dir" ] && [ -d "$dir" ] || continue
  raiz=$(git -C "$dir" rev-parse --show-toplevel 2>/dev/null || echo "$dir")
  if [ -f "$raiz/.auto-code/state/autonomo" ]; then ROOT="$raiz"; break; fi
done
[ -n "$ROOT" ] || exit 0

STATE="$ROOT/.auto-code/state"
DOCS="$ROOT/docs/auto-code"
FLAG="$STATE/autonomo"
MAX_FIX=5      # intentos seguidos de arreglar una verificación fallida
MAX_LOOPS=80   # continuaciones totales por corrida autónoma

cd "$ROOT" || exit 0

bump() {
  local f="$STATE/$1" n
  n=$(cat "$f" 2>/dev/null || echo 0)
  n=$((n + 1))
  echo "$n" > "$f"
  echo "$n"
}

release() {
  rm -f "$FLAG" "$STATE/fix" "$STATE/loops"
  if [ -n "$1" ]; then
    printf '\n## %s\n%s\n' "$(date '+%Y-%m-%d %H:%M')" "$1" >> "$DOCS/BLOQUEO.md"
  fi
  exit 0
}

loops=$(bump loops)
if [ "$loops" -gt "$MAX_LOOPS" ]; then
  release "El modo autónomo alcanzó el tope de $MAX_LOOPS continuaciones y se detuvo. Revisa docs/auto-code/progress.md."
fi

# 1. Verificación determinística
if [ -x "$ROOT/scripts/verify.sh" ]; then
  if ! "$ROOT/scripts/verify.sh" > "$STATE/verify.log" 2>&1; then
    fix=$(bump fix)
    if [ "$fix" -gt "$MAX_FIX" ]; then
      release "scripts/verify.sh sigue fallando después de $MAX_FIX intentos. Último resultado en .auto-code/state/verify.log."
    fi
    {
      echo "scripts/verify.sh falló (intento $fix de $MAX_FIX). Corrige la causa, no el test. Últimas líneas:"
      tail -n 40 "$STATE/verify.log"
    } >&2
    exit 2
  fi
fi
rm -f "$STATE/fix"

# 2. Funcionalidades pendientes
if [ -f "$DOCS/features.json" ]; then
  pending=$(grep -Ec '"passes"[[:space:]]*:[[:space:]]*false' "$DOCS/features.json" || true)
  if [ "${pending:-0}" -gt 0 ]; then
    echo "Quedan $pending funcionalidades con passes=false en docs/auto-code/features.json. Continúa con la siguiente según el skill human-auto-code:build. Si necesitas una decisión del usuario, escribe docs/auto-code/BLOQUEO.md y borra .auto-code/state/autonomo." >&2
    exit 2
  fi
  # 3. Aprobación final del evaluador, atada al commit que revisó
  if ! motivo=$("$AQUI/aprobacion.sh" "$ROOT" final); then
    {
      echo "Todas las funcionalidades están marcadas como hechas, pero falta una evaluación final que valga para el código actual."
      echo "$motivo"
      echo "Haz commit de lo pendiente y ejecuta el skill human-auto-code:evaluate con alcance final. No edites APROBADO.md: lo escribe el evaluador."
    } >&2
    exit 2
  fi
fi

release ""
