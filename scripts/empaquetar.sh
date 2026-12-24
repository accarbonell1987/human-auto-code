#!/bin/bash
# Genera dist/human-auto-code-<versión>.zip para subirlo en Claude (Plugins > Add > Upload plugin).
set -e
cd "$(dirname "$0")/.."
mkdir -p dist
python3 - <<'PY'
import glob, json, os, subprocess, zipfile
version = json.load(open('.claude-plugin/plugin.json'))['version']
destino = f'dist/human-auto-code-{version}.zip'
incluir = ['.claude-plugin', 'skills', 'agents', 'hooks', 'scripts', 'guias', 'fabrica', 'docs', 'REGLAS.md', 'README.md', 'README.es.md',
           'CONTRIBUTING.md', 'CONTRIBUTING.es.md', 'LICENSE', 'SECURITY.md', 'THIRD_PARTY_NOTICES.md']
# Solo lo que está en git: nada propio de esta máquina llega al zip.
# La fábrica va en fuentes: scripts/fabrica.sh instala y compila en la máquina de cada persona.
archivos = subprocess.check_output(['git', 'ls-files', '-z', '--', *incluir], text=True).split('\0')
with zipfile.ZipFile(destino + '.tmp', 'w', zipfile.ZIP_DEFLATED) as z:
    for f in archivos:
        if f and not f.endswith('.test.ts'): z.write(f)
os.replace(destino + '.tmp', destino)
# Queda solo la versión actual, para no subir otra por error.
for viejo in glob.glob('dist/human-auto-code*.zip'):
    if viejo != destino: os.remove(viejo)
print(destino, 'listo')
PY
