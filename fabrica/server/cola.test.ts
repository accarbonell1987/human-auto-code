import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Corrida, Proyecto, Tarea } from '../compartido/tipos.ts';
import { controlNuevo, despliegueNuevo, versionesNuevas } from './almacen.ts';
import { siguientes } from './cola.ts';

const proyecto = (id: string, extra: Partial<Proyecto> = {}): Proyecto => ({
  id,
  nombre: id.toUpperCase(),
  carpeta: `/${id}`,
  rama: 'main',
  fuente: 'obsidian',
  persona: '',
  grupo: '',
  pausado: false,
  verificacion: 'x',
  despliegue: { ...despliegueNuevo(), alIntegrar: false, documento: '' },
  versiones: versionesNuevas(),
  ...extra,
});
const tarea = (id: string, p: string, extra: Partial<Tarea> = {}): Tarea => ({
  id,
  proyecto: p,
  titulo: id,
  detalle: '',
  estado: 'Lista',
  prioridad: 'Media',
  tipo: 'Automático', informe: '', revision: '', riesgo: 'Medio',
  pr: '',
  creada: 1,
  origen: '',
  depende: [],
  persona: '',
  cuartos: [],
  aprobo: '',
  tiene: '',
  ...extra,
});
const corrida = (tareaId: string, proyectoId: string, extra: Partial<Corrida> = {}): Corrida => ({
  tareaId,
  proyectoId,
  estado: 'trabajando',
  paso: 'Contexto',
  carpeta: '',
  rama: '',
  agente: '',
  sesion: '',
  pregunta: null,
  respuesta: '',
  decisiones: [],
  resumen: '',
  sinResultado: 0,
  desde: 0,
  historial: [],
  ...controlNuevo(),
  ...extra,
});
const ids = (...args: Parameters<typeof siguientes>) => siguientes(...args).map((t) => t.tarea.id);

test('primero la prioridad más alta y después lo más antiguo', () => {
  const tareas = [
    tarea('baja', 'A', { prioridad: 'Baja' }),
    tarea('nueva', 'B', { prioridad: 'Alta', creada: 9 }),
    tarea('vieja', 'C', { prioridad: 'Alta', creada: 2 }),
  ];
  assert.deepEqual(ids(tareas, [], [proyecto('a'), proyecto('b'), proyecto('c')], 3), ['vieja', 'nueva', 'baja']);
});

test('nunca dos agentes en el mismo repositorio ni en el mismo grupo', () => {
  const proyectos = [proyecto('a'), proyecto('b', { grupo: 'core' }), proyecto('c', { grupo: 'core' })];
  assert.deepEqual(ids([tarea('1', 'A'), tarea('2', 'A')], [], proyectos, 3), ['1']);
  assert.deepEqual(ids([tarea('2', 'A')], [corrida('1', 'a')], proyectos, 3), []);
  assert.deepEqual(ids([tarea('2', 'C')], [corrida('1', 'b')], proyectos, 3), []);
});

test('respeta el límite, la pausa del proyecto y el estado', () => {
  const proyectos = [proyecto('a'), proyecto('b'), proyecto('c', { pausado: true })];
  assert.deepEqual(ids([tarea('1', 'A'), tarea('2', 'B')], [], proyectos, 1), ['1']);
  assert.deepEqual(ids([tarea('1', 'C'), tarea('2', 'A', { estado: 'Idea' }), tarea('3', 'X')], [], proyectos, 3), []);
});

test('una pregunta libera el repositorio, y su respuesta va antes que lo nuevo', () => {
  const proyectos = [proyecto('a')];
  const tareas = [tarea('p', 'A', { estado: 'Necesita tu decisión' }), tarea('n', 'A', { prioridad: 'Alta' })];
  assert.deepEqual(ids(tareas, [corrida('p', 'a', { estado: 'pregunta' })], proyectos, 3), ['n']);
  assert.deepEqual(ids(tareas, [corrida('p', 'a', { estado: 'pregunta', respuesta: 'sí' })], proyectos, 3), ['p']);
});

test('con una tarea en revisión empieza la siguiente; con dos, espera', () => {
  const proyectos = [proyecto('a'), proyecto('b')];
  const enControl = (id: string) => corrida(id, 'a', { estado: 'control' });
  assert.deepEqual(ids([tarea('n', 'A')], [enControl('1')], proyectos, 3), ['n']);
  assert.deepEqual(ids([tarea('n', 'A')], [enControl('1'), enControl('2')], proyectos, 3), []);
  assert.deepEqual(ids([tarea('n', 'A')], [enControl('1'), corrida('2', 'a')], proyectos, 3), []);
  // El límite cuenta proyectos: el que ya está activo puede seguir y otro nuevo no entra.
  assert.deepEqual(ids([tarea('m', 'B'), tarea('n', 'A')], [enControl('1')], proyectos, 1), ['n']);
});

test('espera a que se integren las tareas de las que depende', () => {
  const proyectos = [proyecto('a'), proyecto('b')];
  const antes = tarea('antes', 'A', { estado: 'En curso' });
  const despues = tarea('despues', 'B', { depende: ['antes'] });
  assert.deepEqual(ids([antes, despues], [corrida('antes', 'a')], proyectos, 3), []);
  assert.deepEqual(ids([{ ...antes, estado: 'Integrada' }, despues], [], proyectos, 3), ['despues']);
  // Una que no existe también la frena, y lo ya empezado sigue.
  assert.deepEqual(ids([despues], [], proyectos, 3), []);
  assert.deepEqual(ids([antes, despues], [corrida('despues', 'b', { estado: 'pausada' })], proyectos, 3), ['despues']);
});
