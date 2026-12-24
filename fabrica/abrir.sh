#!/bin/bash
# Abre la fábrica: instala lo que falte, arma el tablero y lo abre en el navegador.
set -e
cd "$(dirname "${BASH_SOURCE[0]}")"
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then npm ci --no-fund --no-audit; fi
npx vite build --logLevel warn
exec node server/main.ts
