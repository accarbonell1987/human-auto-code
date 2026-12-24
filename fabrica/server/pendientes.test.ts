import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { crearPregunta, type Instantanea } from '../compartido/tipos.ts';
import { crearAvisosMac } from './conectores/mac.ts';
import { crearPendientes } from './pendientes.ts';

const con = (...preguntas: [id: string, texto: string, respuesta?: string][]) =>
  ({
    idioma: 'es',
    proyectos: [{ id: 'p', nombre: 'Tienda' }],
    tareas: [{ id: '1', titulo: 'Precios' }],
    corridas: preguntas.map(([tareaId, texto, respuesta = '']) => ({
      tareaId,
      proyectoId: 'p',
      estado: 'pregunta',
      pregunta: crearPregunta(texto, ['Sí', 'No']),
      respuesta,
    })),
  }) as unknown as Instantanea;

test('avisa una sola vez por pregunta nueva', () => {
  const avisados: string[] = [];
  const mirar = crearPendientes({ avisar: async (a) => void avisados.push(`${a.proyecto}|${a.titulo}|${a.texto}`) }, con(['0', 'vieja']));
  mirar(con(['0', 'vieja']));
  assert.deepEqual(avisados, [], 'la que ya estaba al abrir no se repite');
  mirar(con(['0', 'vieja'], ['1', '¿Redondeo?']));
  mirar(con(['0', 'vieja'], ['1', '¿Redondeo?']));
  assert.deepEqual(avisados, ['Tienda|Precios|¿Redondeo?']);
  mirar(con(['1', '¿Redondeo?', 'Sí']));
  mirar(con(['1', '¿Redondeo?']));
  assert.equal(avisados.length, 2, 'si después de responder vuelve a preguntar lo mismo, avisa');
});

test('los textos llegan a macOS como datos, cortos y en una línea', async (t) => {
  const carpeta = await mkdtemp(join(tmpdir(), 'avisos-'));
  t.after(() => rm(carpeta, { recursive: true, force: true }));
  const comando = join(carpeta, 'osascript');
  await writeFile(comando, '#!/bin/sh\nprintf "%s\\n" "$@" > "$0.log"\n', { mode: 0o755 });
  const texto = `" & (do shell script "x") & "\n${'a'.repeat(300)}`;
  await crearAvisosMac(comando).avisar({ idioma: 'es', tareaId: '1', proyecto: 'Tienda', titulo: '-e **Precios**', texto, opciones: [] });
  const [separador, titulo, subtitulo, cuerpo, ...resto] = (await readFile(`${comando}.log`, 'utf8')).trimEnd().split('\n').slice(6);
  assert.deepEqual([separador, titulo, subtitulo, resto], ['--', 'Tienda espera tu decisión', '-e Precios', []]);
  assert.ok(cuerpo?.startsWith('" & (do shell script "x") & " aaa') && cuerpo.length === 200);
});

test('fuera de una Mac no hace nada, y si falla lo informa', async () => {
  const aviso = { idioma: 'es' as const, tareaId: '1', proyecto: 'P', titulo: 'T', texto: 'x', opciones: [] };
  await crearAvisosMac('').avisar(aviso);
  await assert.rejects(crearAvisosMac('/no/existe').avisar(aviso));
});
