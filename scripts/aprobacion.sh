#!/bin/bash
# ¿La última aprobación del evaluador vale para el código que hay ahora?
#
# Uso: aprobacion.sh [raíz del repositorio] [final]
#   Con "final", además exige que la última entrada sea la evaluación final.
#
# Una aprobación pertenece a un commit. Deja de valer si después cambió
# cualquier archivo, con o sin commit, salvo la documentación de
# docs/auto-code/ (features.json sí cuenta: es el contrato).
#
# Sale con 0 e imprime el commit aprobado, o con 1 y el motivo.

ROOT="${1:-$(pwd)}"
FILE="$ROOT/docs/auto-code/qa/APROBADO.md"

no() { echo "$1"; exit 1; }

cd "$ROOT" 2>/dev/null || no "No existe la carpeta $ROOT."
git rev-parse --git-dir >/dev/null 2>&1 || no "La carpeta no es un repositorio git: no hay commit al que atar la aprobación."
[ -f "$FILE" ] || no "No existe docs/auto-code/qa/APROBADO.md."

# Última entrada: desde el último encabezado con APROBADO hasta el final.
entrada=$(awk '/^#+ .*APROBADO/ { e = "" ; dentro = 1 } dentro { e = e $0 "\n" } END { printf "%s", e }' "$FILE")
[ -n "$entrada" ] || no "docs/auto-code/qa/APROBADO.md no tiene ninguna entrada."

if [ "$2" = "final" ] && ! printf '%s\n' "$entrada" | head -n 1 | grep -qiw 'final'; then
  no "La última entrada de APROBADO.md no es la evaluación final (falta \"final\" en el encabezado)."
fi

# El commit sale de la primera línea que lo nombra y que existe en el repositorio.
sha=""
for c in $(printf '%s\n' "$entrada" | grep -i 'commit' | tr -c '0-9a-f' '\n' | grep -E '^[0-9a-f]{7,40}$'); do
  if sha=$(git rev-parse --verify --quiet "$c^{commit}"); then break; fi
  sha=""
done
[ -n "$sha" ] || no "La última entrada de APROBADO.md no indica un commit de este repositorio (línea \"Commit: <sha>\")."

cambios=$(
  {
    git diff --name-only "$sha" -- . ':(exclude)docs/auto-code'
    git diff --name-only "$sha" -- docs/auto-code/features.json
    git ls-files --others --exclude-standard -- . ':(exclude)docs/auto-code'
  } 2>&1 | sort -u
)
if [ -n "$cambios" ]; then
  echo "El código cambió después de la aprobación del commit $(git rev-parse --short "$sha"), así que ya no vale. Archivos:"
  printf '%s\n' "$cambios" | head -n 15
  exit 1
fi

echo "$sha"
