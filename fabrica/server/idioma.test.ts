import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { EN } from '../compartido/en.ts';
import { mostrar, traducir } from '../compartido/idioma.ts';

const lugares = (texto: string) => [...texto.matchAll(/\{\d\}/g)].map(String).sort().join();

test('cada traducción lleva los mismos datos', () => {
  for (const [es, en] of Object.entries(EN)) assert.equal(lugares(en), lugares(es), es);
});

test('en español nada cambia, y en inglés se completa con los datos', () => {
  assert.equal(traducir('es', '{0} de {1}', 1, 3), '1 de 3');
  assert.equal(traducir('en', '{0} de {1}', 1, 3), '1 of 3');
  assert.equal(mostrar('es', 'El control se detuvo. x'), 'El control se detuvo. x');
});

test('lo que armó el servidor se traduce al mostrarlo, con lo que lleva adentro', () => {
  const casos = {
    'Volver a intentar': 'Try again',
    'Respondiste: Volver a intentar': 'You answered: Try again',
    'Pregunta: ¿Redondeo?': 'Question: ¿Redondeo?',
    'Verificación del repositorio: aprobado (0a1b2c3).': 'Repository checks: approved (0a1b2c3).',
    'Vuelve al agente (1 de 5). Revisor de código y Evaluador: rechazado.': 'Back to the agent (1 of 5). Code reviewer and Evaluator: rejected.',
    'El control se detuvo. No se publicó. La copia no se pudo restaurar. pg_restore: error': 'The review stopped. It was not released. The backup could not be restored. pg_restore: error',
    'Copia de seguridad restaurada: falló. La copia de seguridad quedó vacía. (0a1b2c3).': 'Backup restored: failed. The backup was empty. (0a1b2c3).',
    'Producción de Tienda necesita atención ahora. Producción no respondió bien. No se pudo volver atrás: falló a.sh. 502':
      'Production of Tienda needs attention now. Production did not respond well. Could not go back: a.sh failed. 502',
  };
  for (const [es, en] of Object.entries(casos)) assert.equal(mostrar('en', es), en);
});

test('lo que escribió un agente o la persona queda como está', () => {
  for (const texto of ['¿El precio se redondea a la centena?', 'Agregué el filtro. Pasan 12 tests.', 'Do it by zone.', '']) assert.equal(mostrar('en', texto), texto);
});

/** El texto que sigue a una llamada, con cada `${…}` como {0}, {1}… Null si ahí no hay un texto fijo. */
const leerTexto = (codigo: string, desde: number) => {
  const comilla = codigo[desde];
  if (comilla !== "'" && comilla !== '`') return null;
  let texto = '';
  let datos = 0;
  for (let i = desde + 1; i < codigo.length; i += 1) {
    if (codigo[i] === '\\') texto += codigo[(i += 1)];
    else if (codigo[i] === comilla) return texto;
    else if (comilla === '`' && codigo.startsWith('${', i)) {
      let hondo = 1;
      for (i += 2; hondo > 0; i += 1) hondo += codigo[i] === '{' ? 1 : codigo[i] === '}' ? -1 : 0;
      i -= 1;
      texto += `{${datos}}`;
      datos += 1;
    } else texto += codigo[i];
  }
  return null;
};

/** Las formas en que el servidor le escribe a la persona. */
const LLAMADAS = /(?:new Rechazo\(|new Error\(|crearPregunta\(|preguntar\(|hacer\(|contar\(|motivo: |avisos\.push\(|bovedaError = |soltar\(corrida, |anotar\([^`'\n]*\{[^`'\n]*\}, )\s*/g;
/** Solo se ven en la terminal, o son para el agente. */
const NO_SE_MUESTRAN = new Set(['No se pudo leer {0}: {1}', 'Interrumpido.']);

test('todo lo que el servidor le escribe a la persona tiene su versión en inglés', async () => {
  const carpeta = import.meta.dirname;
  const faltan: string[] = [];
  let vistos = 0;
  for (const nombre of await readdir(carpeta, { recursive: true })) {
    if (!nombre.endsWith('.ts') || nombre.endsWith('.test.ts')) continue;
    const codigo = await readFile(join(carpeta, nombre), 'utf8');
    for (const { index, 0: llamada } of codigo.matchAll(LLAMADAS)) {
      const texto = leerTexto(codigo, index + llamada.length);
      // Lo que solo une otros textos se prueba arriba, ya completo.
      if (!texto || NO_SE_MUESTRAN.has(texto) || !/\p{L}/u.test(texto.replace(/\{\d\}/g, ''))) continue;
      vistos += 1;
      const ejemplo = texto.replace(/\{(\d)\}/g, 'dato$1');
      if (mostrar('en', ejemplo) === ejemplo) faltan.push(`${nombre}: ${texto}`);
    }
  }
  assert.deepEqual(faltan, []);
  assert.ok(vistos > 60, `solo encontró ${vistos}: cambió la forma de escribirlos`);
});
