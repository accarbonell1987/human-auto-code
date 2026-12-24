import assert from 'node:assert/strict';
import { test } from 'node:test';

import { entregadas, frenos, seSabe, ultimosDias } from './resultados.ts';
import type { Estado, Proyecto, Tarea } from './mundo.ts';

const proyecto = (commit = '', extra: object = {}) =>
  ({
    id: 'p',
    nombre: 'P',
    pausado: false,
    registro: { despliegue: { produccion: 'bloqueada' }, versiones: { desarrollo: { commit }, produccion: { commit: '' } } },
    ...extra,
  }) as unknown as Proyecto;
const tarea = (id: string, estado: Estado, extra: object = {}) => ({ id, titulo: id, estado, p: proyecto(), depende: [], tramos: [], corrida: null, ...extra }) as unknown as Tarea;
const ver = (tareas: Tarea[]) => frenos(tareas).map((f) => [f.t.id, f.causa, f.detras.map((x) => x.id).join()]);

test('cada freno dice qué lo destraba y a cuáles frena, también a través de otra', () => {
  assert.deepEqual(
    ver([
      tarea('sola', 'Tu decisión'),
      tarea('base', 'Tu decisión'),
      tarea('hija', 'Lista', { depende: ['base'] }),
      tarea('nieta', 'Lista', { depende: ['hija'] }),
      tarea('aprobada', 'Aprobada'),
    ]),
    [
      ['base', 'Falta tu respuesta', 'hija,nieta'],
      ['sola', 'Falta tu respuesta', ''],
      ['aprobada', 'Falta habilitar producción', ''],
    ],
  );
});

test('lo que avanza no es un freno, aunque otra lo espere', () => {
  assert.deepEqual(ver([tarea('a', 'En curso'), tarea('b', 'Lista', { depende: ['a'] }), tarea('c', 'Idea'), tarea('d', 'En pausa')]), []);
  assert.deepEqual(ver([tarea('c', 'Idea'), tarea('b', 'Lista', { depende: ['c'] })]), [['c', 'Sigue en Idea', 'b']]);
  assert.deepEqual(ver([tarea('a', 'Integrada'), tarea('b', 'Lista', { depende: ['a'] })]), []);
});

test('avisa si nunca podría empezar', () => {
  assert.deepEqual(ver([tarea('a', 'Lista', { depende: ['x'] })]), [['a', 'Depende de una tarea que no existe', '']]);
  assert.deepEqual(ver([tarea('a', 'Lista', { depende: ['b'] }), tarea('b', 'Lista', { depende: ['a'] })]), [
    ['a', 'Depende de una tarea que depende de ella', 'b'],
    ['b', 'Depende de una tarea que depende de ella', 'a'],
  ]);
  assert.deepEqual(ver([tarea('a', 'Lista', { p: proyecto('', { registro: null }) })]), [['a', 'Su proyecto no está registrado', '']]);
});

test('cuenta por la fecha en que llegó a cada etapa', () => {
  const ahora = new Date(2026, 0, 31, 15).getTime();
  const dia = (n: number) => new Date(2026, 0, n, 10).getTime();
  const tareas = [
    tarea('vieja', 'Integrada', { corrida: { entrega: { commit: 'x', cuando: dia(24), desarrollo: dia(31) } } }),
    tarea('nueva', 'Integrada', { corrida: { entrega: { commit: 'x', cuando: dia(31) } } }),
    tarea('reabierta', 'En curso', { corrida: { entrega: { commit: 'x', cuando: dia(31) } } }),
  ];
  const ids = (etapa: 'cuando' | 'desarrollo', dias: number) => entregadas(tareas, etapa, ultimosDias(dias, ahora)).map((e) => e.t.id);
  assert.deepEqual(ids('cuando', 1), ['nueva']);
  assert.deepEqual(ids('cuando', 7), ['nueva']);
  assert.deepEqual(ids('cuando', 8), ['nueva', 'vieja']);
  assert.deepEqual(ids('desarrollo', 1), ['vieja']);
});

test('distingue no saber de no haber subido nada', () => {
  assert.equal(seSabe(proyecto(), 'cuando', []), true);
  assert.equal(seSabe(proyecto(), 'desarrollo', []), false);
  assert.equal(seSabe(proyecto('abc'), 'desarrollo', []), true);
  assert.equal(seSabe(proyecto('abc'), 'produccion', []), false);
});
