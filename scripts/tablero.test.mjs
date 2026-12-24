import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildBoard,
  escapeHtml,
  parseApprovedIds,
  parseCompletionDates,
  parseFeatureRefs,
  renderBoard,
} from './tablero.mjs';

const createInput = () => ({
  featuresFile: {
    paradas: ['F001', 'F003'],
    features: [
      { id: 'F002', prioridad: 2, titulo: 'Dos', passes: false },
      { id: 'F001', prioridad: 1, titulo: 'Uno', passes: true },
      { id: 'F003', prioridad: 3, titulo: 'Tres <b>', passes: false },
    ],
  },
  boardFile: {
    proyecto: 'Demo',
    ramaBase: 'develop',
    partes: [{ id: 'base', nombre: 'Base', descripcion: 'Base', features: ['F001', 'F002'] }],
    hitos: [
      {
        titulo: 'Criterio de terminado',
        etiqueta: 'pasos cumplidos',
        items: [
          { nombre: 'Paso 1', features: ['F001'] },
          { nombre: 'Paso 2', features: ['F002', 'F003'] },
        ],
      },
    ],
  },
  progressText: '## 2026-12-16 · F001 Uno · passes=true\n',
  approvedTexts: ['# APROBADO · Parada de revisión F001'],
  pullRequests: [],
  generatedAt: '2026-12-16T20:00:00.000Z',
  commit: 'abc1234',
  branch: 'develop',
});

test('parseFeatureRefs expands ranges and keeps single ids', () => {
  assert.deepEqual(parseFeatureRefs('F023 a F025, F029'), ['F023', 'F024', 'F025', 'F029']);
});

test('parseCompletionDates keeps the first entry of each feature', () => {
  const text =
    '## 2026-12-16 · F001 A\n## 2026-12-17 · F001 arreglo\n## 2026-12-17 · Parada F001\n';
  assert.deepEqual(parseCompletionDates(text), { F001: '2026-12-16' });
});

test('parseApprovedIds reads only APROBADO headings, ranges included', () => {
  const text = '# APROBADO · Parada de revisión F001\nmenciona F009\n## APROBADO · F010 a F012\n';
  assert.deepEqual([...parseApprovedIds([text])].sort(), ['F001', 'F010', 'F011', 'F012']);
});

test('buildBoard marks done, current and pending and groups by part', () => {
  const board = buildBoard(createInput());
  assert.deepEqual(board.total, { done: 1, total: 3, percent: 33 });
  assert.equal(board.current.id, 'F002');
  assert.deepEqual(
    board.modules.map((module) => [module.id, module.done, module.total]),
    [
      ['base', 1, 2],
      ['sin-asignar', 0, 1],
    ]
  );
  assert.deepEqual(
    board.stops.map((stop) => stop.state),
    ['approved', 'pending']
  );
  assert.equal(board.milestoneGroups[0].met, 1);
});

test('renderBoard names the project and escapes text from the sources', () => {
  const html = renderBoard(buildBoard(createInput()));
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('<title>Avance de Demo</title>'));
  assert.ok(html.includes('Tres &lt;b&gt;'));
  assert.equal(escapeHtml('"&\''), '&quot;&amp;&#39;');
});

test('the page is written in the language of the project', () => {
  const input = createInput();
  const spanish = renderBoard(buildBoard(input));
  assert.match(spanish, /<html lang="es">/);
  assert.match(spanish, /Avance de Demo/);
  const english = renderBoard(buildBoard({ ...input, boardFile: { ...input.boardFile, idioma: 'en' } }));
  assert.match(english, /<html lang="en">/);
  assert.match(english, /Demo progress/);
  assert.doesNotMatch(english, /Hecha|En curso|Pendiente|Parada|funcionalidad|undefined/);
});

test('parseFeatureRefs also reads English ranges', () => {
  assert.deepEqual(parseFeatureRefs('F001 to F003'), ['F001', 'F002', 'F003']);
});
