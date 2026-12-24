import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';

import { crearFuenteObsidian, editarNota, leerNota, nombreDeArchivo, prepararBoveda } from './conectores/obsidian.ts';

const abrir = async (t: TestContext) => {
  const boveda = await mkdtemp(join(tmpdir(), 'boveda-'));
  t.after(() => rm(boveda, { recursive: true, force: true }));
  await prepararBoveda(boveda, ['Tienda']);
  return boveda;
};

/** Hace como si la nota llevara un rato sin tocarse. */
const reposar = (ruta: string) => utimes(ruta, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000));

const nueva = {
  proyecto: 'Tienda',
  titulo: 'Pagar en cuotas',
  detalle: 'Hasta 6 cuotas.',
  estado: 'Idea',
  prioridad: 'Alta',
  riesgo: 'Alto',
} as const;

test('preparar la bóveda no reemplaza lo que la persona cambió', async (t) => {
  const boveda = await abrir(t);
  await writeFile(join(boveda, 'Plantillas/Tarea.md'), 'mía');
  await prepararBoveda(boveda);
  assert.equal(await readFile(join(boveda, 'Plantillas/Tarea.md'), 'utf8'), 'mía');
});

test('la plantilla es una tarea válida en Idea', async (t) => {
  const boveda = await abrir(t);
  const nota = leerNota(await readFile(join(boveda, 'Plantillas/Tarea.md'), 'utf8'), 'Tareas/Tienda/x.md', 1);
  assert.ok(typeof nota === 'object');
  assert.equal(nota.estado, 'Idea');
  assert.equal(nota.proyecto, 'Tienda');
});

test('crea, lista y no repite nombres', async (t) => {
  const fuente = crearFuenteObsidian(await abrir(t));
  const primera = await fuente.crear(nueva);
  const segunda = await fuente.crear({ ...nueva, titulo: 'Pagar en cuotas' });
  assert.equal(primera.origen, 'Tareas/Tienda/Pagar en cuotas.md');
  assert.equal(segunda.origen, 'Tareas/Tienda/Pagar en cuotas 2.md');
  assert.equal(primera.detalle, 'Hasta 6 cuotas.');
  assert.equal((await fuente.listar()).tareas.length, 2);
});

test('no escribe una nota que se acaba de editar', async (t) => {
  const boveda = await abrir(t);
  const fuente = crearFuenteObsidian(boveda);
  const { id, origen } = await fuente.crear(nueva);
  const ruta = join(boveda, origen);
  const antes = await readFile(ruta, 'utf8');
  assert.equal(await fuente.cambiar(id, { estado: 'En curso' }), false);
  assert.equal(await readFile(ruta, 'utf8'), antes);
  await reposar(ruta);
  assert.equal(await fuente.cambiar(id, { estado: 'En curso' }), true);
  assert.equal((await fuente.leer(id))?.estado, 'En curso');
});

test('al editar conserva comentarios, propiedades ajenas y el texto', () => {
  const nota = '---\n# mía\nestado: lista\ntags: [a, b]\nfecha: 2026-12-23\nvacia:\n---\n\nTexto\n\n---\n\nMás\n';
  const editada = editarNota(nota, { estado: 'En curso' }, [{ cuando: 0, texto: 'uno\ndos' }]);
  assert.match(editada, /^---\n# mía\nestado: En curso\ntags: \[ ?a, b ?\]\nfecha: 2026-12-23\nvacia:\n---\n\nTexto\n\n---\n\nMás\n/);
  assert.match(editada, /## Registro de la fábrica\n\n- .* · uno dos\n$/);
  const otra = editarNota(editada, {}, [{ cuando: 0, texto: 'tres' }]);
  assert.equal(otra.match(/## Registro/g)?.length, 1);
  assert.match(otra, /uno dos\n- .* · tres\n$/);
});

test('el registro de la fábrica no se mezcla con el detalle', () => {
  const nota = editarNota('---\nestado: Lista\n---\nQué quiero\n', {}, [{ cuando: 0, texto: 'x' }]);
  const tarea = leerNota(nota, 'Tareas/Tienda/a.md', 1);
  assert.ok(typeof tarea === 'object');
  assert.equal(tarea.detalle, 'Qué quiero');
});

test('acepta minúsculas y falta de acentos, y avisa lo que no entiende', async (t) => {
  const boveda = await abrir(t);
  await writeFile(join(boveda, 'Tareas/Tienda/a.md'), '---\nestado: necesita tu decision\nprioridad: ALTA\n---\n');
  await writeFile(join(boveda, 'Tareas/Tienda/b.md'), '---\nestado: Hecho\n---\n');
  await writeFile(join(boveda, 'Tareas/Tienda/c.md'), 'sin propiedades');
  await writeFile(join(boveda, 'Tareas/Tienda/d.md'), '---\nestado: [\n---\n');
  const { tareas, avisos } = await crearFuenteObsidian(boveda).listar();
  assert.deepEqual(tareas.map((t2) => [t2.estado, t2.prioridad]), [['Necesita tu decisión', 'Alta']]);
  assert.equal(avisos.length, 3);
});

test('una copia con el mismo id se avisa y no se toma dos veces', async (t) => {
  const boveda = await abrir(t);
  const fuente = crearFuenteObsidian(boveda);
  const { origen } = await fuente.crear(nueva);
  await writeFile(join(boveda, 'Tareas/Tienda/Pagar en cuotas copia.md'), await readFile(join(boveda, origen)));
  const { tareas, avisos } = await fuente.listar();
  assert.equal(tareas.length, 1);
  assert.match(avisos[0] ?? '', /mismo id/);
});

test('un título no puede salir de la carpeta', () => {
  assert.equal(nombreDeArchivo('../../etc/passwd'), 'etc passwd');
  assert.equal(nombreDeArchivo('¿Qué: "tal"?'), '¿Qué tal');
});

test('entiende de qué depende una tarea, como sea que se escriba', async (t) => {
  const boveda = await abrir(t);
  await prepararBoveda(boveda, ['Tienda', 'Otra']);
  const fuente = crearFuenteObsidian(boveda);
  const primera = await fuente.crear(nueva);
  await fuente.crear({ ...nueva, proyecto: 'Otra' });
  const escribir = (nombre: string, depende: string) => writeFile(join(boveda, 'Tareas/Tienda', `${nombre}.md`), `---\nid: ${nombre}\ndepende: ${depende}\n---\n`);
  await escribir('titulo', 'pagar en cuotas');
  await escribir('enlace', '"[[Tareas/Tienda/Pagar en cuotas|Pagar]]"');
  await escribir('sin-comillas', '[[Pagar en cuotas]]');
  await escribir('lista', '\n  - "[[Pagar en cuotas]]"\n  - titulo');
  await escribir('vacia', '');
  await escribir('perdida', 'No está');
  const creada = await fuente.crear({ ...nueva, titulo: 'Creada', depende: primera.id });
  const { tareas, avisos } = await fuente.listar();
  const de = (id: string) => tareas.find((x) => x.id === id)?.depende;
  for (const id of ['titulo', 'enlace', 'sin-comillas', creada.id]) assert.deepEqual(de(id), [primera.id], id);
  assert.deepEqual(de('lista'), [primera.id, 'titulo']);
  assert.deepEqual(de('vacia'), []);
  assert.deepEqual(de('perdida'), ['No está']);
  assert.equal(avisos.length, 1);
  assert.match(avisos[0] ?? '', /perdida\.md: depende de "No está"/);
});
