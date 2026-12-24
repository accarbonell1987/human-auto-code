import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';

import { crearLlaves, TIEMPOS } from './llaves.ts';
import { cuartosTocados, leerPlano, llevaUnaClave } from './plano.ts';

const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' });
const MIN = 60_000;

const crear = async (t: TestContext, cuantas: number) => {
  const base = await mkdtemp(join(tmpdir(), 'llaves-'));
  t.after(() => rm(base, { recursive: true, force: true }));
  git(base, 'init', '-q', '--bare', '-b', 'main', 'servidor.git');
  const reloj = { ahora: 0 };
  const maquinas = [];
  for (let n = 0; n < cuantas; n += 1) {
    git(base, 'clone', '-q', join(base, 'servidor.git'), `m${n}`);
    const repositorio = join(base, `m${n}`);
    git(repositorio, 'config', 'user.name', 't');
    git(repositorio, 'config', 'user.email', 't@t');
    if (n === 0) {
      git(repositorio, 'commit', '-q', '--allow-empty', '-m', 'base');
      git(repositorio, 'push', '-q', 'origin', 'HEAD:main');
    }
    const llaves = crearLlaves({ repositorio, rama: 'main', maquina: `m${n}`, tiempos: { ...TIEMPOS, ahora: () => reloj.ahora } });
    await llaves.leer();
    maquinas.push(llaves);
  }
  return { base, reloj, maquinas };
};
const de = (tarea: string, estado = 'agente') => ({ persona: 'p', tarea, estado, cuartos: ['a'] });

test('tres máquinas piden la misma llave a la vez y siempre gana una', async (t) => {
  const { maquinas } = await crear(t, 3);
  for (let n = 0; n < 8; n += 1) {
    const finales = await Promise.all(maquinas.map((m, i) => m.tomar([`llaves/c${n}`], de(`t${i}`))));
    assert.equal(finales.filter((f) => f === null).length, 1);
    const ganadora = finales.indexOf(null);
    for (const f of finales) if (f) assert.equal(f.maquina, `m${ganadora}`);
  }
});

test('se toman todas o ninguna', async (t) => {
  const { maquinas: [a, b] } = await crear(t, 2);
  assert.equal(await a!.tomar(['llaves/x'], de('t1')), null);
  // B todavía no la vio: lo decide el servidor.
  assert.equal((await b!.tomar(['llaves/y', 'llaves/x'], de('t2')))?.tarea, 't1');
  assert.equal(b!.ver('llaves/y'), undefined);
});

test('vence a los 30 minutos sin cambios, y la que vuelve tarde no la recupera', async (t) => {
  const { reloj, maquinas: [a, b] } = await crear(t, 2);
  const mias = async () => new Map([['llaves/x', de('t1')]]);
  await a!.tomar(['llaves/x'], de('t1'));
  await b!.leer();
  for (let n = 0; n < 8; n += 1) {
    reloj.ahora += 5 * MIN;
    await a!.ordenar(mias);
    await b!.leer();
  }
  assert.ok(await b!.tomar(['llaves/x'], de('t2')), 'mientras la renueva es suya, aunque pasen 40 minutos');
  reloj.ahora += 29 * MIN;
  await b!.leer();
  assert.ok(await b!.tomar(['llaves/x'], de('t2')));
  reloj.ahora += MIN;
  await b!.leer();
  assert.equal(await b!.tomar(['llaves/x'], de('t2')), null);
  await a!.ordenar(mias);
  assert.equal(a!.esMia('llaves/x', 't1'), false);
  assert.equal(a!.ver('llaves/x')?.tarea, 't2');
});

test('suelta lo que ya no hace falta y nunca lo de otra', async (t) => {
  const { maquinas: [a, b] } = await crear(t, 2);
  await a!.tomar(['llaves/x', 'tareas/t1'], de('t1'));
  await b!.tomar(['llaves/y'], de('t2'));
  await a!.ordenar(async () => new Map([['tareas/t1', de('t1', 'pregunta')]]));
  await b!.leer();
  assert.deepEqual([...b!.todas().keys()].sort(), ['llaves/y', 'tareas/t1']);
  assert.equal(b!.ver('tareas/t1')?.estado, 'pregunta');
});

test('dos que escriben a la vez en la rama no se pisan, y no se toca ningún checkout', async (t) => {
  const { base, maquinas: [a, b] } = await crear(t, 2);
  await Promise.all([a!.escribir('uno', async () => ({ 'd/á b.md': 'uno' })), b!.escribir('dos', async () => ({ 'd/dos.md': 'dos' }))]);
  await a!.leer();
  assert.deepEqual((await a!.archivos('d')).map((x) => `${x.origen}=${x.contenido}`).sort(), ['d/dos.md=dos', 'd/á b.md=uno']);
  assert.equal(git(join(base, 'm1'), 'status', '--porcelain'), '');
});

test('el plano dice de qué cuarto es cada archivo', () => {
  const plano = leerPlano(JSON.stringify({ personas: { Ana: { administra: true } }, cuartos: { web: { carpetas: ['apps/web/'] }, pagos: { carpetas: ['./apps/web/pagos'] } }, pasillo: { carpetas: ['apps/web/rutas.ts'] } }));
  assert.deepEqual(cuartosTocados(plano, ['apps/web/a.ts', 'apps/web/pagos/b.ts']), ['web', 'pagos']);
  assert.deepEqual(cuartosTocados(plano, ['apps/web/rutas.ts', 'package.json', 'apps/webcam/x']), ['pasillo']);
  assert.deepEqual(cuartosTocados(plano, ['docs/auto-code/reglas.md']), []);
  assert.deepEqual(cuartosTocados(plano, ['docs/auto-code/equipo.json']), ['pasillo']);
  assert.throws(() => leerPlano('{'), /JSON/);
  assert.throws(() => leerPlano('{"cuartos":{"Con Espacio":{"carpetas":[]}}}'), /nombre de cuarto/);
  assert.throws(() => leerPlano('{"cuartos":{"a":{}}}'), /lista de carpetas/);
});

test('reconoce una clave antes de subirla', () => {
  for (const texto of [`ghp_${'a'.repeat(36)}`, 'postgres://u:secreto@host/db', 'API_KEY=abcdef1234567890']) assert.equal(llevaUnaClave(texto), true, texto);
  for (const texto of ['Que el token venza a los 30 días', 'https://ejemplo.com/a:b', 'La clave: debe tener 8 letras']) assert.equal(llevaUnaClave(texto), false, texto);
});
