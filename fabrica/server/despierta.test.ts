import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as esperar } from 'node:timers/promises';

import { crearDespierta } from './despierta.ts';

test('mantiene despierta la máquina con un solo proceso, y lo corta al terminar el trabajo', async (t) => {
  const carpeta = await mkdtemp(join(tmpdir(), 'despierta-'));
  t.after(() => rm(carpeta, { recursive: true, force: true }));
  const comando = join(carpeta, 'caffeinate');
  await writeFile(comando, '#!/bin/sh\necho "$$ $*" >> "$0.log"\nexec sleep 30\n', { mode: 0o755 });
  const lanzados = async () => (await readFile(`${comando}.log`, 'utf8').catch(() => '')).split('\n').filter(Boolean);
  const hasta = async (condicion: () => Promise<boolean> | boolean) => {
    for (let n = 0; n < 200 && !(await condicion()); n += 1) await esperar(10);
    assert.ok(await condicion());
  };
  const vive = (pid: number) => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };

  const despierta = crearDespierta(comando);
  despierta(false);
  despierta(true);
  despierta(true);
  await hasta(async () => (await lanzados()).length > 0);
  const [primero = ''] = await lanzados();
  assert.match(primero, new RegExp(` -i -w ${process.pid}$`));
  assert.equal((await lanzados()).length, 1);
  despierta(false);
  await hasta(() => !vive(Number.parseInt(primero, 10)));
  despierta(true);
  await hasta(async () => (await lanzados()).length === 2);
  despierta(false);
});

test('sin el comando sigue trabajando', async () => {
  const despierta = crearDespierta('/no/existe');
  despierta(true);
  await esperar(20);
  despierta(true);
  await esperar(20);
});
