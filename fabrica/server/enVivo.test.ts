import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { leerAccion, mirarAccion } from './enVivo.ts';

const uso = (name: string, input: unknown) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } });

test('cuenta la última acción sin mostrar comandos ni rutas de afuera', () => {
  const leer = (...lineas: string[]) => leerAccion(lineas.join('\n'), '/r/copia');
  assert.equal(leer(uso('Read', { file_path: '/r/copia/a.ts' }), uso('Edit', { file_path: '/r/copia/src/b.ts' }), '{"tool_use" cortada'), 'Escribe src/b.ts');
  assert.equal(leer(uso('Read', { file_path: '/Users/alguien/privado/c.md' })), 'Lee c.md');
  assert.equal(leer(uso('Bash', { command: 'CLAVE=secreta ./x', description: 'Corre las pruebas' })), 'Corre las pruebas');
  assert.equal(leer(uso('Bash', { command: 'CLAVE=secreta ./x' })), 'Ejecuta un comando');
  assert.equal(leer('{}'), '');
});

test('mira la conversación más reciente de la carpeta, también la de un ayudante', async (t) => {
  const base = await mkdtemp(join(tmpdir(), 'vivo-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  const ayudantes = join(base, '-r--claude-copia', 's1', 'subagents');
  await mkdir(ayudantes, { recursive: true });
  const escribir = async (ruta: string, linea: string, segundos: number) => {
    await writeFile(ruta, `${linea}\n`);
    await utimes(ruta, segundos, segundos);
  };
  await escribir(join(base, '-r--claude-copia', 's1.jsonl'), uso('Glob', {}), 100);
  await escribir(join(ayudantes, 'x.jsonl'), 'x'.repeat(300_000) + '\n' + uso('Read', { file_path: '/r/.claude/copia/a.ts' }), 200);
  assert.deepEqual(await mirarAccion('/r/.claude/copia', 150_000, base), { texto: 'Lee a.ts', cuando: 200_000 });
  assert.equal(await mirarAccion('/r/.claude/copia', 201_000, base), null);
  assert.equal(await mirarAccion('/otra', 0, base), null);
});
