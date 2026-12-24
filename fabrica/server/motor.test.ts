import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { appendFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';

import type { Riesgo } from '../compartido/tipos.ts';
import { leerId, leerSesiones, type Agentes, type Sesion } from './agentes.ts';
import { abrirAlmacen } from './almacen.ts';
import { crearFuenteObsidian, prepararBoveda } from './conectores/obsidian.ts';
import { mirarVersion } from './entregas.ts';
import { crearGithub, type Github } from './integrar.ts';
import { crearMotor } from './motor.ts';
import { crearProduccion } from './produccion.ts';
import { leerVeredicto, sumarConsumo, type Revisores } from './revisores.ts';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' });

type Lanzada = { id: string; carpeta: string; mensaje: string; modelo: string; sesion?: string };

const simularAgentes = () => {
  const lanzadas: Lanzada[] = [];
  const sesiones: Sesion[] = [];
  const agentes: Agentes = {
    async lanzar(pedido) {
      const id = `a${lanzadas.length + 1}`;
      lanzadas.push({ id, ...pedido });
      sesiones.push({ id, sesion: pedido.sesion ?? `s-${id}`, carpeta: pedido.carpeta, estado: 'trabajando', espera: '', quieta: false });
      return id;
    },
    listar: async () => structuredClone(sesiones),
    async detener(id) {
      const sesion = sesiones.find((s) => s.id === id);
      if (sesion?.estado === 'trabajando') sesion.estado = 'detenida';
    },
    mirar: async (_carpeta, desde) => ({ texto: 'Lee a.txt', cuando: desde }),
  };
  const ultima = () => {
    const lanzada = lanzadas.at(-1);
    const sesion = sesiones.at(-1);
    assert.ok(lanzada && sesion);
    return { lanzada, sesion };
  };
  /** El agente termina el turno; deja un commit y el resultado que se le indique. */
  const terminar = async (resultado: unknown, { commit = false } = {}) => {
    const { lanzada, sesion } = ultima();
    if (commit) {
      await appendFile(join(lanzada.carpeta, 'nuevo.txt'), 'x');
      git(lanzada.carpeta, 'add', '-A');
      git(lanzada.carpeta, 'commit', '-qm', 'cambio');
    }
    if (resultado) await writeFile(join(lanzada.carpeta, '.auto-code/fabrica/resultado.json'), JSON.stringify(resultado));
    sesion.estado = 'terminada';
  };
  return { agentes, lanzadas, sesiones, ultima, terminar };
};

type Respuesta = { aprobada: boolean; informe: string };

/** Aprueba todo, salvo lo que cada prueba ponga en `verificaciones` o `veredictos`. */
const simularRevisores = () => {
  const pedidos: string[] = [];
  const mensajes: string[] = [];
  const verificaciones: (Respuesta | ((carpeta: string) => Promise<Respuesta>))[] = [];
  const veredictos: ((carpeta: string, senal?: AbortSignal) => Promise<string>)[] = [];
  const revisores: Revisores = {
    async verificar({ carpeta }) {
      pedidos.push('verificar');
      const siguiente = verificaciones.shift() ?? { aprobada: true, informe: 'ok' };
      return typeof siguiente === 'function' ? siguiente(carpeta) : siguiente;
    },
    async revisar({ carpeta, agente, mensaje, senal }) {
      pedidos.push(agente);
      mensajes.push(mensaje);
      const siguiente = veredictos.shift();
      const commit = git(carpeta, 'rev-parse', 'HEAD').trim();
      const texto = siguiente ? await siguiente(carpeta, senal) : `Commit: ${commit}\nVeredicto: aprobado\n\nSin hallazgos.`;
      return { texto, sesion: `r-${pedidos.length}` };
    },
    consumo: async (sesiones) => ({ entrada: sesiones.length, cache: 0, salida: 0 }),
  };
  const rechazar = (informe: string) => async (carpeta: string) =>
    `**Commit:** \`${git(carpeta, 'rev-parse', 'HEAD').trim()}\`\n**Veredicto:** rechazado\n\n${informe}`;
  return { revisores, pedidos, mensajes, verificaciones, veredictos, rechazar };
};

const RECETA = {
  version: 'scripts/produccion/version.sh',
  copia: 'scripts/produccion/copia.sh',
  restaurar: 'scripts/produccion/restaurar.sh',
  desarrollo: { publicar: 'scripts/produccion/dev.sh', comprobar: 'scripts/produccion/dev-ok.sh' },
  comprobar: 'scripts/produccion/comprobar.sh',
  volver: 'scripts/produccion/volver.sh',
};
/** Producción es un archivo con el commit publicado. */
const GUIONES = {
  version: 'cat "$B/prod"',
  copia: 'echo datos > "$FABRICA_COPIA/base.sql"',
  restaurar: 'grep -q datos "$FABRICA_COPIA/base.sql"',
  dev: '',
  'dev-ok': '',
  publicar: 'echo "$FABRICA_COMMIT" > "$B/prod"',
  comprobar: '[ "$(cat "$B/prod")" = "$FABRICA_COMMIT" ]',
  volver: 'echo "$FABRICA_ANTERIOR" > "$B/prod"',
};

type Ajustes = { receta?: Partial<typeof GUIONES>; riesgo?: Riesgo; remoto?: boolean; alIntegrar?: boolean; graciaMs?: number; reintentosMs?: number[]; github?: Github };

const crear = async (t: TestContext, { riesgo = 'Medio', remoto = false, alIntegrar = false, graciaMs = 0, reintentosMs = [], github, receta }: Ajustes = {}) => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'motor con espacio-')));
  t.after(() => rm(base, { recursive: true, force: true }));
  const repo = join(base, 'repo');
  await mkdir(repo);
  git(repo, 'init', '-q', '-b', 'main');
  await writeFile(join(repo, 'a.txt'), 'a');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'base');

  if (receta) {
    await mkdir(join(repo, 'docs/auto-code'), { recursive: true });
    await mkdir(join(repo, 'scripts/produccion'), { recursive: true });
    const g = (nombre: string) => `scripts/produccion/${nombre}.sh`;
    const datos = { ...RECETA, publicar: alIntegrar ? undefined : g('publicar') };
    await writeFile(join(repo, 'docs/auto-code/produccion.json'), JSON.stringify(datos));
    for (const [nombre, cuerpo] of Object.entries({ ...GUIONES, ...receta })) {
      await writeFile(join(repo, g(nombre)), `#!/bin/bash\nset -e\nB=$(cd "$FABRICA_REPO/.." && pwd)\necho ${nombre} >> "$B/pasos"\n${cuerpo}\n`, { mode: 0o755 });
    }
    git(repo, 'add', '-A');
    git(repo, 'commit', '-qm', 'receta');
    await writeFile(join(base, 'prod'), git(repo, 'rev-parse', 'HEAD'));
  }
  if (remoto) {
    git(base, 'init', '-q', '--bare', '-b', 'main', 'servidor.git');
    git(repo, 'remote', 'add', 'origin', join(base, 'servidor.git'));
    git(repo, 'push', '-q', 'origin', 'main');
  }

  const simulados = { ...simularAgentes(), ...simularRevisores() };
  const boveda = join(base, 'boveda');
  const abrir = async () => {
    const almacen = await abrirAlmacen(join(base, 'estado'));
    return crearMotor({
      almacen,
      agentes: simulados.agentes,
      revisores: simulados.revisores,
      github: github ?? crearGithub('/no/existe'),
      fuente: () => (almacen.datos.boveda ? crearFuenteObsidian(almacen.datos.boveda, 0) : null),
      produccion: crearProduccion(join(base, 'copias')),
      prepararBoveda,
      graciaMs,
      reintentosMs,
    });
  };
  const motor = await abrir();
  await motor.elegirBoveda(boveda);
  await motor.registrarProyecto({
    nombre: 'Tienda',
    carpeta: repo,
    rama: 'main',
    fuente: 'obsidian', persona: '',
    grupo: '',
    verificacion: 'prueba',
    despliegue: { alIntegrar, documento: '' },
  });
  const tarea = await motor.crearTarea({
    proyecto: 'Tienda',
    titulo: 'Pagar en cuotas',
    detalle: 'Hasta 6.',
    estado: 'Lista',
    prioridad: 'Media',
    riesgo,
  });
  const nota = join(boveda, tarea.origen);
  const corrida = (m = motor) => {
    const encontrada = m.instantanea().corridas.find((c) => c.tareaId === tarea.id);
    assert.ok(encontrada);
    return encontrada;
  };
  /** El agente entrega y el control corre hasta el final. */
  const entregar = async (m = motor) => {
    await m.ciclo();
    await simulados.terminar({ estado: 'listo', resumen: 'Hecho' }, { commit: true });
    await m.ciclo();
    await m.reposo();
  };
  const pasos = async () => (await readFile(join(base, 'pasos'), 'utf8').catch(() => '')).split('\n').filter(Boolean);
  const habilitar = async () => {
    await motor.habilitarProduccion(motor.instantanea().proyectos[0]?.id ?? '');
    await motor.reposo();
    await rm(join(base, 'pasos'), { force: true });
    return motor.instantanea().proyectos[0]?.despliegue;
  };
  return { ...simulados, pasos, habilitar, motor, abrir, base, repo, nota, tarea, corrida, entregar };
};

const estadoEnNota = async (ruta: string) => /^estado: (.*)$/m.exec(await readFile(ruta, 'utf8'))?.[1];

test('una tarea en Lista arranca sola en su propia copia y se ve en qué paso está', async (t) => {
  const { motor, repo, nota, corrida, lanzadas } = await crear(t);
  await motor.ciclo();
  assert.equal(lanzadas.length, 1);
  assert.match(lanzadas[0]?.mensaje ?? '', /# Pagar en cuotas\n\nHasta 6\./);
  assert.equal(corrida().estado, 'trabajando');
  assert.equal(git(repo, 'status', '--porcelain'), '', 'el checkout de la persona queda limpio');
  assert.equal(git(corrida().carpeta, 'branch', '--show-current').trim(), corrida().rama);
  await writeFile(join(corrida().carpeta, '.auto-code/fabrica/paso.txt'), 'Construir\n');
  await motor.ciclo();
  assert.equal(corrida().paso, 'Construir');
  assert.equal(await estadoEnNota(nota), 'En curso');
  assert.equal(lanzadas.length, 1);
});

test('guarda quién tuvo la tarea y cuánto gastó hoy cada proyecto', async (t) => {
  const { motor, tarea, corrida, terminar, abrir } = await crear(t);
  const tipos = (m = motor) => corrida(m).tramos.map((r) => `${r.tipo}${r.hasta === undefined ? ' abierto' : ''}`);
  await motor.ciclo();
  assert.deepEqual(tipos(), ['agente abierto']);
  await terminar({ estado: 'pregunta', pregunta: '¿Sigo?' });
  await motor.ciclo();
  assert.deepEqual(tipos(), ['agente', 'espera abierto']);
  await motor.responder(tarea.id, 'Sí');
  assert.deepEqual(tipos(), ['agente', 'espera']);
  await motor.ciclo();
  await terminar({ estado: 'listo', resumen: 'Listo.' }, { commit: true });
  await motor.ciclo();
  await motor.reposo();
  assert.deepEqual(tipos(), ['agente', 'espera', 'agente', 'control']);
  // Una sesión del agente y dos revisiones; medir varias veces no suma de más.
  assert.equal(motor.instantanea().consumoDeHoy[corrida().proyectoId]?.entrada, 3);
  assert.deepEqual(tipos(await abrir()), tipos());
});

test('los revisores leen lo que la persona decidió', async (t) => {
  const { motor, tarea, mensajes, terminar } = await crear(t);
  await motor.ciclo();
  await terminar({ estado: 'pregunta', pregunta: '¿Cómo se redondea?' });
  await motor.ciclo();
  await motor.responder(tarea.id, 'A la centena');
  await motor.ciclo();
  await terminar({ estado: 'listo', resumen: 'Listo.' }, { commit: true });
  await motor.ciclo();
  await motor.reposo();
  assert.equal(mensajes.length, 2);
  for (const mensaje of mensajes) assert.match(mensaje, /¿Cómo se redondea\?\n  Respondió: A la centena/);
});

test('al cambiar a inglés, agentes, revisores y registro lo siguen, y lo guardado no cambia', async (t) => {
  const { motor, abrir, tarea, nota, corrida, lanzadas, mensajes, terminar, veredictos, repo } = await crear(t);
  await motor.ciclo();
  assert.match(lanzadas[0]?.mensaje ?? '', /La persona lee español/);
  await motor.cambiarIdioma('en');
  await terminar({ estado: 'pregunta', pregunta: 'Round it?', opciones: ['Yes'] });
  await motor.ciclo();
  await motor.responder(tarea.id, 'Yes');
  await motor.ciclo();
  assert.match(lanzadas[1]?.mensaje ?? '', /Respuesta a tu pregunta: Yes[\s\S]*La persona lee inglés/);
  const enIngles = async (carpeta: string) => `Commit: ${git(carpeta, 'rev-parse', 'HEAD').trim()}\nVerdict: approved\n\nNo findings.`;
  veredictos.push(enIngles, enIngles);
  await terminar({ estado: 'listo', resumen: 'Done.', resumenPr: 'Hecho.', idiomaPr: 'es' }, { commit: true });
  await motor.ciclo();
  await motor.reposo();
  await motor.ciclo();
  assert.equal(corrida().estado, 'integrada');
  assert.deepEqual(corrida().paraElPr, { texto: 'Hecho.', idioma: 'es' });
  for (const mensaje of mensajes) assert.match(mensaje, /La persona lee inglés/);
  const escrita = await readFile(nota, 'utf8');
  assert.match(escrita, /^estado: Integrada$/m);
  assert.match(escrita, /Question: Round it\?[\s\S]*Code reviewer: approved[\s\S]*Merged and verified\./);
  assert.ok(corrida().historial.some((h) => h.texto === 'Integrada y verificada.'), 'lo guardado sigue en español');
  assert.equal((await abrir()).instantanea().idioma, 'en');
  assert.match(git(repo, 'log', '-1', '--format=%s'), /Pagar en cuotas/);
});

test('desde el tablero se detiene una tarea empezada y al volver a Lista la retoma', async (t) => {
  const { motor, tarea, corrida, lanzadas, sesiones } = await crear(t);
  await motor.ciclo();
  await motor.ciclo();
  await motor.cambiarTarea(tarea.id, { estado: 'Idea' });
  assert.equal(corrida().estado, 'pausada');
  assert.equal(sesiones[0]?.estado, 'detenida');
  await motor.ciclo();
  assert.equal(lanzadas.length, 1);
  await motor.cambiarTarea(tarea.id, { estado: 'Lista' });
  await motor.ciclo();
  assert.equal(lanzadas[1]?.sesion, 's-a1');
});

test('una respuesta se puede deshacer hasta que la recibe el agente', async (t) => {
  const { motor, tarea, nota, corrida, lanzadas, terminar } = await crear(t, { graciaMs: 60_000 });
  await motor.ciclo();
  await terminar({ estado: 'pregunta', pregunta: '¿Sigo?' });
  await motor.ciclo();
  const { desde } = corrida().tramos.at(-1)!;
  await motor.responder(tarea.id, 'Sí');
  await motor.ciclo();
  assert.equal(lanzadas.length, 1);
  await motor.deshacerRespuesta(tarea.id);
  assert.deepEqual(corrida().tramos.at(-1), { tipo: 'espera', desde });
  await assert.rejects(motor.deshacerRespuesta(tarea.id), /ya siguió/);
  await motor.ciclo();
  assert.equal(await estadoEnNota(nota), 'Necesita tu decisión');
});

test('se ve en vivo qué hace el agente y cuánto lleva cambiado', async (t) => {
  const { motor, ultima, corrida } = await crear(t);
  await motor.ciclo();
  const { carpeta } = ultima().lanzada;
  await writeFile(join(carpeta, 'a.txt'), 'b');
  await writeFile(join(carpeta, 'con espacio.txt'), 'x');
  git(carpeta, 'add', '-A');
  git(carpeta, 'commit', '-qm', 'uno');
  await writeFile(join(carpeta, 'a.txt'), 'c');
  await writeFile(join(carpeta, 'suelto.txt'), 'x');
  await motor.ciclo();
  const vivo = motor.instantanea().enVivo[corrida().tareaId];
  assert.deepEqual(vivo, { desde: corrida().desde, accion: { texto: 'Lee a.txt', cuando: corrida().desde }, archivos: 3, commits: 1 });
  await motor.pausar(true);
  await motor.ciclo();
  assert.deepEqual(motor.instantanea().enVivo, {});
});

test('una pregunta llega al tablero y la respuesta retoma la misma conversación', async (t) => {
  const { motor, tarea, nota, corrida, lanzadas, terminar } = await crear(t);
  await motor.ciclo();
  await terminar({ estado: 'pregunta', pregunta: '¿Con interés?', motivo: 'Es dinero.', opciones: [{ texto: 'Sin', efecto: 'Seis iguales.' }, 'Con'] });
  await motor.ciclo();
  assert.deepEqual(corrida().pregunta, {
    texto: '¿Con interés?',
    motivo: 'Es dinero.',
    opciones: [{ texto: 'Sin', efecto: 'Seis iguales.' }, { texto: 'Con', efecto: '' }],
  });
  await motor.ciclo();
  assert.equal(await estadoEnNota(nota), 'Necesita tu decisión');

  await motor.responder(tarea.id, 'Sin');
  await assert.rejects(motor.responder(tarea.id, 'Con'), /ya no espera/);
  await motor.ciclo();
  assert.equal(lanzadas.length, 2);
  assert.equal(lanzadas[1]?.sesion, 's-a1');
  assert.match(lanzadas[1]?.mensaje ?? '', /Respuesta a tu pregunta: Sin/);
  assert.equal(corrida().estado, 'trabajando');
  assert.equal(existsSync(join(corrida().carpeta, '.auto-code/fabrica/resultado.json')), false);
});

test('solo pasa al control con commits y sin cambios sueltos', async (t) => {
  const { motor, corrida, lanzadas, terminar } = await crear(t);
  await motor.ciclo();
  await terminar({ estado: 'listo', resumen: 'Hecho' });
  await motor.ciclo();
  assert.equal(corrida().estado, 'trabajando');
  assert.match(lanzadas[1]?.mensaje ?? '', /ningún commit nuevo/);
  await terminar({ estado: 'listo', resumen: 'Hecho' }, { commit: true });
  await motor.ciclo();
  assert.equal(corrida().estado, 'control');
  assert.equal(corrida().resumen, 'Hecho');
  await motor.reposo();
  await motor.ciclo();
  assert.equal(lanzadas.length, 2);
});

test('si el agente termina sin resultado, insiste dos veces y después pregunta', async (t) => {
  const { motor, corrida, lanzadas, terminar } = await crear(t);
  await motor.ciclo();
  for (let i = 0; i < 3; i += 1) {
    await terminar(null);
    await motor.ciclo();
  }
  assert.equal(lanzadas.length, 3);
  assert.equal(corrida().estado, 'pregunta');
  assert.match(corrida().pregunta?.texto ?? '', /sin terminar/);
});

test('una sesión bloqueada por un permiso se vuelve una pregunta', async (t) => {
  const { motor, corrida, ultima } = await crear(t);
  await motor.ciclo();
  Object.assign(ultima().sesion, { estado: 'bloqueada', espera: 'permission prompt' });
  await motor.ciclo();
  assert.match(corrida().pregunta?.texto ?? '', /permission prompt/);
});

test('una sesión que terminó pero figura bloqueada entrega su resultado', async (t) => {
  const { motor, corrida, ultima, terminar } = await crear(t);
  await motor.ciclo();
  await terminar({ estado: 'listo', resumen: 'Hecho' }, { commit: true });
  ultima().sesion.estado = 'bloqueada';
  await motor.ciclo();
  assert.equal(corrida().estado, 'control');
  await motor.reposo();
});

test('una sesión quieta que figura trabajando entrega su resultado, y sin resultado se retoma', async (t) => {
  const { motor, corrida, ultima, terminar, lanzadas } = await crear(t);
  await motor.ciclo();
  Object.assign(ultima().sesion, { quieta: true });
  await motor.ciclo();
  await motor.ciclo();
  assert.equal(corrida().estado, 'trabajando', 'puede estar esperando algo en segundo plano');
  assert.equal(lanzadas.length, 1);

  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 11 * 60_000 });
  await motor.ciclo();
  assert.equal(lanzadas.length, 2);
  t.mock.timers.reset();

  await terminar({ estado: 'listo', resumen: 'Hecho' }, { commit: true });
  Object.assign(ultima().sesion, { estado: 'trabajando', quieta: true });
  await motor.ciclo();
  await motor.ciclo();
  assert.equal(corrida().estado, 'control');
  assert.equal(ultima().sesion.estado, 'detenida');
  await motor.reposo();
});

test('la pausa detiene al agente, conserva el trabajo y al seguir lo retoma', async (t) => {
  const { motor, corrida, lanzadas, ultima } = await crear(t);
  await motor.ciclo();
  await motor.ciclo();
  await writeFile(join(corrida().carpeta, 'a medias.txt'), 'x');
  await motor.pausar(true);
  assert.equal(ultima().sesion.estado, 'detenida');
  await motor.ciclo();
  assert.equal(lanzadas.length, 1);
  await motor.pausar(false);
  await motor.ciclo();
  assert.equal(lanzadas[1]?.sesion, 's-a1');
  assert.ok(existsSync(join(corrida().carpeta, 'a medias.txt')));
});

test('si la persona pasa la nota a Idea, el agente se detiene; en Lista, retoma', async (t) => {
  const { motor, nota, corrida, lanzadas } = await crear(t);
  await motor.ciclo();
  await motor.ciclo();
  const cambiar = async (de: string, a: string) =>
    writeFile(nota, (await readFile(nota, 'utf8')).replace(`estado: ${de}`, `estado: ${a}`));
  await cambiar('En curso', 'Idea');
  await motor.ciclo();
  assert.equal(corrida().estado, 'pausada');
  assert.equal(lanzadas.length, 1);
  await cambiar('Idea', 'Lista');
  await motor.ciclo();
  assert.equal(corrida().estado, 'trabajando');
  assert.equal(lanzadas.length, 2);
});

test('después de reiniciar sigue con la sesión que estaba en marcha', async (t) => {
  const { motor, abrir, corrida, lanzadas, terminar } = await crear(t);
  await motor.ciclo();
  const otro = await abrir();
  await otro.ciclo();
  assert.equal(corrida(otro).estado, 'trabajando');
  await terminar({ estado: 'pregunta', pregunta: '¿Sigo?' });
  await otro.ciclo();
  assert.equal(corrida(otro).estado, 'pregunta');
  assert.equal(lanzadas.length, 1);
});

test('si la Mac se reinició y la sesión murió, la retoma', async (t) => {
  const { motor, abrir, corrida, lanzadas, sesiones } = await crear(t);
  await motor.ciclo();
  await motor.ciclo();
  sesiones.splice(0);
  corrida().desde = 0;
  await motor.pausar(false);
  await motor.cambiarLimite(2);
  const otro = await abrir();
  await otro.ciclo();
  assert.equal(corrida(otro).estado, 'trabajando');
  assert.equal(lanzadas[1]?.sesion, 's-a1');
});

test('un fallo al lanzar queda como pregunta y se puede reintentar', async (t) => {
  const { motor, agentes, tarea, corrida, lanzadas } = await crear(t);
  const lanzar = agentes.lanzar;
  agentes.lanzar = async () => {
    throw new Error('Workspace not trusted.');
  };
  await motor.ciclo();
  assert.match(corrida().pregunta?.texto ?? '', /not trusted/);
  agentes.lanzar = lanzar;
  await motor.responder(tarea.id, 'Volver a intentar');
  await motor.ciclo();
  assert.equal(corrida().estado, 'trabajando');
  assert.match(lanzadas[0]?.mensaje ?? '', /# Pagar en cuotas/);
});

test('no registra dos veces el mismo repositorio ni una rama que no existe', async (t) => {
  const { motor, repo } = await crear(t);
  const proyecto = {
    nombre: 'Otro',
    carpeta: repo,
    rama: 'main',
    fuente: 'obsidian', persona: '',
    grupo: '',
    verificacion: 'prueba',
    despliegue: { alIntegrar: false, documento: '' },
  } as const;
  await assert.rejects(motor.registrarProyecto(proyecto), /Ya está registrado como Tienda/);
  await assert.rejects(motor.registrarProyecto({ ...proyecto, rama: 'nada' }), /rama nada no existe/);
});

test('entiende la salida de Claude Code', () => {
  assert.equal(leerId('Starting background service…\nbackgrounded · 5b7a4953\n  claude agents'), '5b7a4953');
  assert.equal(leerId('backgrounded · 7c5dcf5d · fabrica-t-1'), '7c5dcf5d');
  const [sesion, ...resto] = leerSesiones(
    JSON.stringify([
      { kind: 'interactive', cwd: '/x', sessionId: 'i' },
      { kind: 'background', id: 'b', cwd: '/x', sessionId: 'larga', state: 'blocked' },
    ]),
  );
  assert.equal(resto.length, 0);
  assert.deepEqual(sesion, { id: 'b', sesion: 'larga', carpeta: '/x', estado: 'bloqueada', espera: '', quieta: false });
  const [quieta] = leerSesiones(JSON.stringify([{ kind: 'background', id: 'q', state: 'working', status: 'idle' }]));
  assert.deepEqual([quieta?.estado, quieta?.quieta], ['trabajando', true]);
});

const enMain = (repo: string, archivo: string, ref = 'main') => git(repo, 'ls-tree', '--name-only', ref, archivo).trim() !== '';

test('lo aprobado se integra solo, sin servidor, y avanza el checkout abierto', async (t) => {
  const { motor, repo, nota, corrida, pedidos, entregar } = await crear(t);
  await writeFile(join(repo, 'mio.txt'), 'sin commit');
  await motor.ciclo();
  const { carpeta, rama } = corrida();
  await entregar();
  assert.deepEqual(pedidos, ['verificar', 'revisor', 'evaluador', 'verificar']);
  assert.equal(corrida().estado, 'integrada');
  assert.ok(existsSync(join(repo, 'nuevo.txt')));
  assert.equal(await readFile(join(repo, 'mio.txt'), 'utf8'), 'sin commit');
  assert.equal(existsSync(carpeta), false);
  assert.equal(git(repo, 'branch', '--list', rama), '');
  assert.equal(corrida().consumo.entrada, 3);
  await motor.ciclo();
  assert.equal(await estadoEnNota(nota), 'Integrada');
});

test('el riesgo decide cuánto se revisa, y el agente solo puede subirlo', async (t) => {
  const bajo = await crear(t, { riesgo: 'Bajo' });
  await bajo.entregar();
  assert.deepEqual(bajo.pedidos, ['verificar', 'verificar']);

  const sube = await crear(t, { riesgo: 'Bajo' });
  await sube.motor.ciclo();
  await sube.terminar({ estado: 'listo', resumen: 'Hecho', riesgo: 'Alto' }, { commit: true });
  await sube.motor.ciclo();
  await sube.motor.reposo();
  assert.deepEqual(sube.pedidos, ['verificar', 'revisor', 'evaluador', 'evaluador', 'verificar']);

  const baja = await crear(t, { riesgo: 'Medio' });
  await baja.motor.ciclo();
  await baja.terminar({ estado: 'listo', resumen: 'Hecho', riesgo: 'Bajo' }, { commit: true });
  await baja.motor.ciclo();
  await baja.motor.reposo();
  assert.equal(baja.pedidos.includes('evaluador'), true);
});

test('el código de riesgo Alto lo escribe Opus y el resto, Sonnet', async (t) => {
  for (const [riesgo, modelo] of [['Alto', 'opus'], ['Medio', 'sonnet'], ['Bajo', 'sonnet']] as const) {
    const { motor, lanzadas } = await crear(t, { riesgo });
    await motor.ciclo();
    assert.equal(lanzadas[0]?.modelo, modelo, riesgo);
  }
});

test('un rechazo vuelve al agente con el informe y el commit nuevo se revisa entero', async (t) => {
  const { motor, repo, corrida, lanzadas, pedidos, veredictos, rechazar, terminar, entregar } = await crear(t);
  veredictos.push(rechazar('a.ts:3 cobra dos veces'));
  await entregar();
  assert.equal(corrida().estado, 'trabajando');
  assert.equal(corrida().intentos, 1);
  assert.match(lanzadas[1]?.mensaje ?? '', /cobra dos veces[\s\S]*reglas\.md/);
  assert.equal(lanzadas[1]?.sesion, 's-a1');
  assert.equal(enMain(repo, 'nuevo.txt'), false);

  pedidos.splice(0);
  await terminar({ estado: 'listo', resumen: 'Corregido' }, { commit: true });
  await motor.ciclo();
  await motor.reposo();
  assert.deepEqual(pedidos, ['verificar', 'revisor', 'evaluador', 'verificar']);
  assert.equal(corrida().estado, 'integrada');
});

test('después de cinco rechazos pregunta', async (t) => {
  const { motor, corrida, verificaciones, lanzadas, terminar } = await crear(t);
  await motor.ciclo();
  for (let i = 0; i < 5; i += 1) {
    verificaciones.push({ aprobada: false, informe: 'rojo' });
    await terminar({ estado: 'listo', resumen: 'Hecho' }, { commit: true });
    await motor.ciclo();
    await motor.reposo();
  }
  assert.equal(lanzadas.length, 5);
  assert.equal(corrida().estado, 'pregunta');
  assert.match(corrida().pregunta?.texto ?? '', /5 veces/);
});

test('un veredicto sobre otro commit no aprueba nada', async (t) => {
  const { repo, corrida, veredictos, entregar } = await crear(t);
  const ajeno = async () => `Commit: ${'a'.repeat(40)}\nVeredicto: aprobado`;
  // El revisor y el evaluador, dos veces cada uno.
  veredictos.push(ajeno, ajeno, ajeno, ajeno);
  await entregar();
  assert.match(corrida().pregunta?.texto ?? '', /revisó otro commit/);
  assert.equal(enMain(repo, 'nuevo.txt'), false);
});

test('lo que un revisor deje en la copia no se integra', async (t) => {
  const { repo, corrida, veredictos, entregar } = await crear(t);
  veredictos.push(async (carpeta) => {
    const commit = git(carpeta, 'rev-parse', 'HEAD').trim();
    await writeFile(join(carpeta, 'suelto.txt'), 'x');
    await writeFile(join(carpeta, 'colado.txt'), 'x');
    git(carpeta, 'add', 'colado.txt');
    git(carpeta, 'commit', '-qm', 'colado');
    return `Commit: ${commit}\nVeredicto: aprobado`;
  });
  await entregar();
  assert.equal(corrida().estado, 'integrada');
  assert.equal(enMain(repo, 'colado.txt'), false);
  assert.equal(enMain(repo, 'suelto.txt'), false);
});

const LECTURAS = ['revisor', 'evaluador'];
for (const { caso, riesgo, archivo, repetidas } of [
  { caso: 'en otros archivos solo repite los tests', riesgo: 'Medio', archivo: 'ajeno.txt', repetidas: [] },
  { caso: 'en los mismos archivos se revisa de nuevo', riesgo: 'Medio', archivo: 'a.txt', repetidas: LECTURAS },
  { caso: 'y el riesgo es Alto se revisa de nuevo', riesgo: 'Alto', archivo: 'ajeno.txt', repetidas: [...LECTURAS, 'evaluador'] },
] as const) {
  test(`si la rama de destino avanza mientras se revisa ${caso}`, async (t) => {
    const { motor, repo, corrida, pedidos, veredictos, terminar } = await crear(t, { remoto: true, riesgo });
    await motor.ciclo();
    git(corrida().carpeta, 'update-index', '--chmod=+x', 'a.txt');
    git(corrida().carpeta, 'commit', '-qm', 'permiso de a.txt');
    git(corrida().carpeta, 'checkout', '-q', '--', 'a.txt');
    veredictos.push(async (carpeta) => {
      await writeFile(join(repo, archivo), 'otro contenido');
      git(repo, 'add', '-A');
      git(repo, 'commit', '-qm', 'ajeno');
      git(repo, 'push', '-q', 'origin', 'main');
      return `Commit: ${git(carpeta, 'rev-parse', 'HEAD').trim()}\nVeredicto: aprobado`;
    });
    await terminar({ estado: 'listo', resumen: 'Hecho', riesgo }, { commit: true });
    await motor.ciclo();
    await motor.reposo();
    const primeras = riesgo === 'Alto' ? [...LECTURAS, 'evaluador'] : LECTURAS;
    assert.deepEqual(pedidos, ['verificar', ...primeras, 'verificar', ...repetidas, 'verificar']);
    assert.equal(corrida().estado, 'integrada', corrida().pregunta?.texto);
    git(repo, 'fetch', '-q');
    assert.ok(enMain(repo, 'nuevo.txt', 'origin/main') && enMain(repo, archivo, 'origin/main'));
    assert.equal(enMain(repo, 'nuevo.txt'), false, 'con servidor, la rama local de la persona no se mueve');
  });
}

test('las revisiones trabajan a la vez, cada una en su copia, y sus rechazos llegan juntos', async (t) => {
  const { repo, corrida, lanzadas, veredictos, rechazar, entregar } = await crear(t);
  const carpetas: string[] = [];
  let entraron = () => {};
  const ambos = new Promise<void>((seguir) => (entraron = seguir));
  const esperarAlOtro = (informe: string) => async (carpeta: string) => {
    carpetas.push(carpeta);
    if (carpetas.length === 2) entraron();
    await ambos;
    return rechazar(informe)(carpeta);
  };
  veredictos.push(esperarAlOtro('falla A'), esperarAlOtro('falla B'));
  await entregar();
  assert.equal(new Set(carpetas).size, 2);
  assert.equal(corrida().intentos, 1);
  assert.match(lanzadas[1]?.mensaje ?? '', /falla A[\s\S]*falla B/);
  assert.equal(git(repo, 'worktree', 'list').trim().split('\n').length, 2, 'no quedan copias de los revisores');
});

test('una falla de afuera se reintenta sola, sin repetir lo aprobado, y recién después pregunta', async (t) => {
  const { motor, corrida, pedidos, veredictos, terminar } = await crear(t, { reintentosMs: [0] });
  const caido = async () => {
    throw new Error('sin red');
  };
  const bien = async (carpeta: string) => `Commit: ${git(carpeta, 'rev-parse', 'HEAD').trim()}\nVeredicto: aprobado`;
  // Cada revisión se intenta dos veces antes de darse por caída.
  veredictos.push(caido, bien, caido, caido, caido);
  await motor.ciclo();
  await terminar({ estado: 'listo', resumen: 'Hecho' }, { commit: true });
  await motor.ciclo();
  await motor.reposo();
  assert.equal(corrida().estado, 'control');
  await motor.ciclo();
  await motor.reposo();
  assert.match(corrida().pregunta?.texto ?? '', /sin red/);
  assert.deepEqual(pedidos, ['verificar', 'revisor', 'evaluador', 'revisor', 'revisor', 'revisor']);
});

test('mientras una tarea se revisa, el proyecto empieza la siguiente', async (t) => {
  const { motor, corrida, lanzadas, veredictos, terminar } = await crear(t);
  let soltar = () => {};
  const espera = new Promise<void>((seguir) => (soltar = seguir));
  veredictos.push(async (carpeta) => {
    await espera;
    return `Commit: ${git(carpeta, 'rev-parse', 'HEAD').trim()}\nVeredicto: aprobado`;
  });
  await motor.crearTarea({ proyecto: 'Tienda', titulo: 'Otra', detalle: '', estado: 'Lista', prioridad: 'Baja', riesgo: 'Bajo' });
  await motor.ciclo();
  assert.equal(lanzadas.length, 1);
  await terminar({ estado: 'listo', resumen: 'Hecho' }, { commit: true });
  await motor.ciclo();
  await motor.ciclo();
  assert.equal(corrida().estado, 'control');
  assert.equal(lanzadas.length, 2);
  soltar();
  await motor.reposo();
  assert.equal(corrida().estado, 'integrada', corrida().pregunta?.texto);
});

test('un conflicto vuelve al agente sin dejar el merge a medias', async (t) => {
  const { motor, repo, corrida, lanzadas, terminar } = await crear(t);
  await motor.ciclo();
  await writeFile(join(repo, 'nuevo.txt'), 'otro contenido');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'ajeno');
  await terminar({ estado: 'listo', resumen: 'Hecho' }, { commit: true });
  await motor.ciclo();
  await motor.reposo();
  assert.match(lanzadas[1]?.mensaje ?? '', /conflictos[\s\S]*nuevo\.txt/);
  assert.equal(git(corrida().carpeta, 'status', '--porcelain'), '');
});

for (const remoto of [false, true]) {
  test(`si la rama falla después de integrar, revierte y la corrección se puede integrar (${remoto ? 'con' : 'sin'} servidor)`, async (t) => {
    const { motor, repo, corrida, lanzadas, verificaciones, terminar, entregar } = await crear(t, { riesgo: 'Bajo', remoto });
    const ref = remoto ? 'origin/main' : 'main';
    const mal = { aprobada: false, informe: 'se cayó' };
    verificaciones.push({ aprobada: true, informe: '' }, mal, mal);
    await entregar();
    assert.equal(corrida().estado, 'trabajando');
    assert.equal(enMain(repo, 'nuevo.txt', ref), false);
    assert.match(git(repo, 'log', '--format=%s', ref), /^Revert/);
    assert.match(corrida().rama, /-2$/);
    const ramas = (donde: string) => git(donde, 'branch', '--list', 'fabrica/*').trim().split('\n').filter(Boolean).length;
    assert.equal(ramas(repo), 1, 'la rama revertida no queda suelta');
    assert.match(lanzadas[1]?.mensaje ?? '', /se cayó/);
    assert.ok(existsSync(join(corrida().carpeta, 'nuevo.txt')), 'el agente conserva su cambio');

    await terminar({ estado: 'listo', resumen: 'Corregido' }, { commit: true });
    await motor.ciclo();
    await motor.reposo();
    assert.equal(corrida().estado, 'integrada');
    assert.equal(git(repo, 'show', `${ref}:nuevo.txt`), 'xx');
    assert.equal(ramas(repo), 0);
  });
}

test('un fallo pasajero después de integrar no revierte', async (t) => {
  const { corrida, verificaciones, entregar } = await crear(t, { riesgo: 'Bajo' });
  verificaciones.push({ aprobada: true, informe: '' }, { aprobada: false, informe: 'red' });
  await entregar();
  assert.equal(corrida().estado, 'integrada');
});

test('si la fábrica se cierra durante la verificación final, al volver la termina', async (t) => {
  const { abrir, motor, corrida, verificaciones, terminar } = await crear(t, { riesgo: 'Bajo' });
  let llego = () => {};
  const llegada = new Promise<void>((seguir) => (llego = seguir));
  verificaciones.push({ aprobada: true, informe: '' }, () => {
    llego();
    return new Promise(() => {});
  });
  await motor.ciclo();
  await terminar({ estado: 'listo', resumen: 'Hecho' }, { commit: true });
  await motor.ciclo();
  await llegada;
  const otro = await abrir();
  await otro.ciclo();
  await otro.reposo();
  assert.equal(corrida(otro).estado, 'integrada');
});

test('si integrar publica en producción y está bloqueada, espera aprobada y sin tocar la rama', async (t) => {
  const { motor, repo, corrida, tarea, pedidos, entregar } = await crear(t, { riesgo: 'Bajo', alIntegrar: true });
  await entregar();
  assert.equal(corrida().estado, 'retenida');
  assert.equal(enMain(repo, 'nuevo.txt'), false);
  await motor.cambiarProyecto(corrida().proyectoId, { alIntegrar: false });
  await motor.ciclo();
  await motor.reposo();
  assert.equal(corrida().estado, 'integrada', tarea.titulo);
  assert.deepEqual(pedidos, ['verificar', 'verificar'], 'lo ya aprobado no se repite');
});

test('producción se habilita solo si la copia se restaura', async (t) => {
  const mala = await crear(t, { receta: { restaurar: 'echo "faltan tablas"; exit 1' } });
  const fallida = await mala.habilitar();
  assert.equal(fallida?.produccion, 'bloqueada');
  assert.match(fallida?.prueba.texto ?? '', /no se pudo restaurar[\s\S]*faltan tablas/);

  const vacia = await crear(t, { receta: { copia: 'true' } });
  assert.match((await vacia.habilitar())?.prueba.texto ?? '', /quedó vacía/);

  const sinReceta = await crear(t);
  assert.match((await sinReceta.habilitar())?.prueba.texto ?? '', /Falta docs\/auto-code\/produccion\.json/);

  const sinVersion = await crear(t, { receta: { version: 'echo desconocida' } });
  assert.match((await sinVersion.habilitar())?.prueba.texto ?? '', /No se sabe qué versión/);

  const buena = await crear(t, { receta: {} });
  assert.equal((await buena.habilitar())?.produccion, 'permitida');
  assert.equal(git(buena.repo, 'worktree', 'list').trim().split('\n').length, 1);
});

test('integra, prueba en desarrollo, copia y publica, en ese orden', async (t) => {
  const { base, repo, corrida, pasos, habilitar, entregar } = await crear(t, { riesgo: 'Bajo', receta: {} });
  await habilitar();
  await entregar();
  assert.equal(corrida().estado, 'integrada', corrida().pregunta?.texto);
  assert.deepEqual(await pasos(), ['version', 'dev', 'dev-ok', 'copia', 'restaurar', 'publicar', 'comprobar']);
  assert.equal((await readFile(join(base, 'prod'), 'utf8')).trim(), git(repo, 'rev-parse', 'main').trim());
});

test('con producción bloqueada integra y no ejecuta nada', async (t) => {
  const { corrida, pasos, entregar } = await crear(t, { riesgo: 'Bajo', receta: {} });
  await entregar();
  assert.equal(corrida().estado, 'integrada');
  assert.deepEqual(await pasos(), []);
  assert.match(corrida().historial.map((h) => h.texto).join('\n'), /sin publicar/);
});

test('si producción falla, vuelve a la versión anterior, revierte y reabre', async (t) => {
  const falla = '[ "$FABRICA_COMMIT" = "$FABRICA_ANTERIOR" ] || { echo "error 500"; exit 1; }';
  const { base, repo, corrida, pasos, lanzadas, habilitar, entregar } = await crear(t, { riesgo: 'Bajo', receta: { comprobar: falla } });
  const antes = git(repo, 'rev-parse', 'main').trim();
  // Integrado por la persona y nunca publicado: no es a donde hay que volver.
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'sin publicar');
  await habilitar();
  await entregar();
  assert.deepEqual((await pasos()).slice(-4), ['publicar', 'comprobar', 'volver', 'comprobar']);
  assert.equal((await readFile(join(base, 'prod'), 'utf8')).trim(), antes);
  assert.equal(enMain(repo, 'nuevo.txt'), false);
  assert.equal(corrida().estado, 'trabajando');
  assert.match(lanzadas[1]?.mensaje ?? '', /error 500/);
});

test('si tampoco puede volver atrás, avisa a la persona', async (t) => {
  const { corrida, habilitar, entregar } = await crear(t, { riesgo: 'Bajo', receta: { comprobar: 'exit 1', volver: 'echo "sin conexión"; exit 1' } });
  await habilitar();
  await entregar();
  assert.equal(corrida().estado, 'pregunta');
  assert.match(corrida().pregunta?.texto ?? '', /necesita atención ahora[\s\S]*sin conexión/);
});

test('sin copia no se publica', async (t) => {
  const { base, corrida, pasos, habilitar, entregar } = await crear(t, {
    riesgo: 'Bajo',
    receta: { copia: 'echo datos > "$FABRICA_COPIA/base.sql"; [ ! -e "$B/sin-disco" ]' },
  });
  await habilitar();
  await writeFile(join(base, 'sin-disco'), '');
  await entregar();
  assert.match(corrida().pregunta?.texto ?? '', /No se publicó\. Falló la copia/);
  assert.equal((await pasos()).includes('publicar'), false);
});

test('si la tarea cambia cómo se publica, producción vuelve a esperar a la persona', async (t) => {
  const { motor, corrida, pasos, habilitar, terminar } = await crear(t, { riesgo: 'Bajo', receta: {} });
  await habilitar();
  await motor.ciclo();
  await appendFile(join(corrida().carpeta, 'scripts/produccion/publicar.sh'), 'echo otra cosa\n');
  await terminar({ estado: 'listo', resumen: 'Hecho' }, { commit: true });
  await motor.ciclo();
  await motor.reposo();
  assert.equal(corrida().estado, 'integrada');
  assert.deepEqual(await pasos(), []);
});

test('si integrar publica, la copia va antes del merge', async (t) => {
  const { motor, repo, corrida, pasos, habilitar, terminar } = await crear(t, {
    riesgo: 'Bajo',
    alIntegrar: true,
    receta: { copia: 'git -C "$FABRICA_REPO" rev-parse main > "$FABRICA_COPIA/antes"; cp "$FABRICA_COPIA/antes" "$B/antes"', restaurar: '', comprobar: '' },
  });
  const antes = git(repo, 'rev-parse', 'main').trim();
  await motor.ciclo();
  await terminar({ estado: 'listo', resumen: 'Hecho' }, { commit: true });
  await motor.ciclo();
  await motor.reposo();
  assert.equal(corrida().estado, 'retenida');
  await habilitar();
  await motor.ciclo();
  await motor.reposo();
  assert.equal(corrida().estado, 'integrada', corrida().pregunta?.texto);
  assert.deepEqual(await pasos(), ['version', 'dev', 'dev-ok', 'copia', 'restaurar', 'comprobar']);
  assert.equal((await readFile(join(repo, '../antes'), 'utf8')).trim(), antes);
});

test('una receta no puede ejecutar algo fuera de su carpeta', async (t) => {
  const { repo, habilitar } = await crear(t, { receta: {} });
  const ruta = join(repo, 'docs/auto-code/produccion.json');
  for (const copia of ['npm run copia', 'scripts/produccion/../x.sh', 'scripts/produccion/a.sh; rm x']) {
    await writeFile(ruta, JSON.stringify({ ...RECETA, publicar: RECETA.copia, copia }));
    git(repo, 'commit', '-qam', 'receta');
    assert.match((await habilitar())?.prueba.texto ?? '', /"copia" tiene que ser un guion/);
  }
});

test('la pausa corta la revisión y al seguir la repite', async (t) => {
  const { motor, corrida, pedidos, veredictos, terminar } = await crear(t);
  let llego = () => {};
  const llegada = new Promise<void>((seguir) => (llego = seguir));
  veredictos.push((_, senal) => {
    llego();
    return new Promise((_seguir, cortar) => senal?.addEventListener('abort', () => cortar(senal.reason as Error)));
  });
  await motor.ciclo();
  await terminar({ estado: 'listo', resumen: 'Hecho' }, { commit: true });
  await motor.ciclo();
  await llegada;
  await motor.pausar(true);
  await motor.reposo();
  await motor.ciclo();
  assert.equal(corrida().estado, 'control');
  assert.deepEqual(pedidos, ['verificar', 'revisor', 'evaluador']);
  await motor.pausar(false);
  await motor.ciclo();
  await motor.reposo();
  assert.deepEqual(pedidos.slice(3), ['revisor', 'verificar'], 'la que alcanzó a terminar no se repite');
  assert.equal(corrida().estado, 'integrada');
});

test('una tarea integrada que vuelve a Lista empieza de nuevo', async (t) => {
  const { motor, nota, corrida, lanzadas, entregar } = await crear(t, { riesgo: 'Bajo' });
  await entregar();
  await motor.ciclo();
  await writeFile(nota, (await readFile(nota, 'utf8')).replace('estado: Integrada', 'estado: Lista'));
  await motor.ciclo();
  assert.equal(corrida().estado, 'trabajando');
  assert.equal(lanzadas[1]?.sesion, undefined);
  assert.equal(corrida().revisiones.length, 0);
});

/** Un `gh` simulado sobre un servidor git local: guarda sus PR en un archivo. */
const GH = `#!/usr/bin/env node
const fs = require('fs'); const { execFileSync } = require('child_process');
const F = __dirname + '/gh.json'; const S = __dirname + '/servidor.git';
const e = fs.existsSync(F) ? JSON.parse(fs.readFileSync(F)) : { prs: [], checks: [], llamadas: [] };
const a = process.argv.slice(2); const de = (n) => a[a.indexOf(n) + 1];
const git = (...x) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-C', S, ...x], { encoding: 'utf8' }).trim();
e.llamadas.push(a.slice(0, 2).join(' '));
const pr = e.prs.find((p) => p.url === a[2]);
const permitida = !e.cuentas || process.env.GH_TOKEN === 'clave-de-colabora';
if (a[1] === 'status') { (e.cuentas ?? []).forEach((c) => console.error('  X Failed to log in to github.com account ' + c + ' (keyring)')); process.exit(1); }
if (a[1] === 'token') { console.log('clave-de-' + de('--user')); process.exit(0); }
if (a[0] === 'api') { console.log(permitida); process.exit(0); }
if (!permitida) { console.error('must be a collaborator'); process.exit(1); }
if (a[0] === 'repo') console.log(JSON.stringify({ mergeCommitAllowed: !e.squash, squashMergeAllowed: true }));
else if (a[1] === 'list') console.log(JSON.stringify(e.prs.filter((p) => p.head === de('--head') && p.state === 'OPEN')));
else if (a[1] === 'create') { const url = 'https://github.com/x/y/pull/' + (e.prs.length + 1); e.prs.push({ url, head: de('--head'), body: de('--body'), state: 'OPEN', mergeCommit: null }); console.log(url); }
else if (a[1] === 'view') console.log(JSON.stringify({ ...pr, statusCheckRollup: e.checks.shift() ?? [] }));
else if (a[1] === 'merge') {
  const c = git('rev-parse', pr.head); if (c !== de('--match-head-commit')) { console.error('head cambió'); process.exit(1); }
  const p = a.includes('--squash') ? [] : ['-p', c];
  const oid = git('commit-tree', c + '^{tree}', '-p', 'main', ...p, '-m', 'PR'); git('update-ref', 'refs/heads/main', oid);
  pr.state = 'MERGED'; pr.mergeCommit = { oid };
}
fs.writeFileSync(F, JSON.stringify(e));
`;

const crearEnGithub = async (t: TestContext, estado: object = {}) => {
  const carpeta = await realpath(await mkdtemp(join(tmpdir(), 'gh-')));
  t.after(() => rm(carpeta, { recursive: true, force: true }));
  const ruta = join(carpeta, 'gh');
  await writeFile(ruta, GH, { mode: 0o755 });
  await writeFile(join(carpeta, 'gh.json'), JSON.stringify({ prs: [], checks: [], llamadas: [], ...estado }));
  git(carpeta, 'init', '-q', '--bare', '-b', 'main', 'servidor.git');
  const todo = await crear(t, { riesgo: 'Bajo', github: crearGithub(ruta, { cadaMs: 1, graciaMs: 0 }) });
  // La dirección es de GitHub, y git la resuelve al servidor local.
  git(todo.repo, 'config', `url.${join(carpeta, 'servidor.git')}.insteadOf`, 'https://github.com/x/y.git');
  git(todo.repo, 'config', 'remote.origin.url', 'https://github.com/x/y.git');
  git(todo.repo, 'config', 'remote.origin.fetch', '+refs/heads/*:refs/remotes/origin/*');
  git(todo.repo, 'push', '-q', 'origin', 'main');
  const leer = async () =>
    JSON.parse(await readFile(join(carpeta, 'gh.json'), 'utf8')) as { prs: { body: string; state: string }[]; llamadas: string[] };
  return { ...todo, leer };
};

test('en GitHub integra con un PR y espera sus comprobaciones', async (t) => {
  const pendiente = [{ name: 'ci', status: 'IN_PROGRESS' }];
  const bien = [{ name: 'ci', status: 'COMPLETED', conclusion: 'SUCCESS' }];
  const { motor, repo, nota, corrida, leer, entregar } = await crearEnGithub(t, { checks: [pendiente, bien] });
  await entregar();
  assert.equal(corrida().estado, 'integrada', corrida().pregunta?.texto);
  const { prs } = await leer();
  assert.equal(prs[0]?.state, 'MERGED');
  assert.match(prs[0]?.body ?? '', /Verificación del repositorio/);
  assert.ok(enMain(repo, 'nuevo.txt', 'origin/main'));
  await motor.ciclo();
  assert.match(await readFile(nota, 'utf8'), /pr: "?https:\/\/github\.com\/x\/y\/pull\/1/);
});

test('usa la cuenta de GitHub que puede escribir en el repositorio, aunque la activa sea otra', async (t) => {
  const { GH_TOKEN: previa } = process.env;
  delete process.env.GH_TOKEN;
  t.after(() => previa !== undefined && (process.env.GH_TOKEN = previa));
  const { corrida, leer, entregar } = await crearEnGithub(t, { cuentas: ['ajena', 'colabora'] });
  await entregar();
  assert.equal(corrida().estado, 'integrada', corrida().pregunta?.texto);
  assert.equal((await leer()).prs[0]?.state, 'MERGED');
});

test('una comprobación roja en GitHub vuelve al agente y el PR se reutiliza', async (t) => {
  const { motor, corrida, lanzadas, leer, terminar, entregar } = await crearEnGithub(t, {
    checks: [[{ name: 'e2e', status: 'COMPLETED', conclusion: 'FAILURE' }]],
  });
  await entregar();
  assert.match(lanzadas[1]?.mensaje ?? '', /e2e/);
  await terminar({ estado: 'listo', resumen: 'Corregido' }, { commit: true });
  await motor.ciclo();
  await motor.reposo();
  assert.equal(corrida().estado, 'integrada', corrida().pregunta?.texto);
  assert.equal((await leer()).prs.length, 1);
});

test('un PR integrado con squash también se revierte, y la corrección va en otro PR', async (t) => {
  const { motor, repo, corrida, verificaciones, leer, terminar, entregar } = await crearEnGithub(t, { squash: true });
  const mal = { aprobada: false, informe: 'se cayó' };
  verificaciones.push({ aprobada: true, informe: '' }, mal, mal);
  await entregar();
  assert.equal(corrida().estado, 'trabajando', corrida().pregunta?.texto);
  assert.equal(enMain(repo, 'nuevo.txt', 'origin/main'), false);
  await terminar({ estado: 'listo', resumen: 'Corregido' }, { commit: true });
  await motor.ciclo();
  await motor.reposo();
  assert.equal(corrida().estado, 'integrada', corrida().pregunta?.texto);
  assert.equal((await leer()).prs.length, 2);
});

test('lee el veredicto y el consumo de Claude', () => {
  assert.deepEqual(leerVeredicto('Listo.\n\n**Commit:** `abcdef1234`\n**Veredicto:** aprobado\n'), { commit: 'abcdef1234', aprobado: true });
  assert.deepEqual(leerVeredicto('Commit: abcdef1\nVerdict: rejected\n\nIt fails.'), { commit: 'abcdef1', aprobado: false });
  assert.equal(leerVeredicto('Commit: abcdef1\nVeredicto: aprobado | rechazado'), null);
  assert.equal(leerVeredicto('Veredicto: aprobado'), null);
  const total = { entrada: 0, cache: 0, salida: 0 };
  const linea = (id: string, salida: number) =>
    JSON.stringify({ message: { id, usage: { input_tokens: 1, cache_creation_input_tokens: 2, cache_read_input_tokens: 5, output_tokens: salida } } });
  sumarConsumo([linea('a', 1), linea('a', 4), linea('b', 2), '{"usage": cortada'].join('\n'), total);
  assert.deepEqual(total, { entrada: 6, cache: 10, salida: 6 });
});

test('guarda cuándo se completó y qué subió la fábrica a cada entorno', async (t) => {
  const { corrida, entregar, habilitar } = await crear(t, { receta: {} });
  await habilitar();
  await entregar();
  const { entrega } = corrida();
  assert.ok(entrega?.commit && entrega.cuando > 0);
  assert.ok(entrega.desarrollo && entrega.produccion);
});

test('sabe qué se publicó por fuera de la fábrica por la dirección que dice el commit', async (t) => {
  const { motor, repo, corrida, entregar } = await crear(t, { riesgo: 'Bajo' });
  let version = `{"version":"2026.01.31.1+${git(repo, 'rev-parse', 'HEAD').slice(0, 7)}"}`;
  const servidor = createServer((_, respuesta) => respuesta.end(version)).listen(0, '127.0.0.1');
  t.after(() => servidor.close());
  await once(servidor, 'listening');
  const { id } = motor.instantanea().proyectos[0]!;
  const direccion = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/health`;
  const mirar = async (desarrollo = direccion) => {
    // Cambiar la dirección hace que se mire en el próximo ciclo.
    await motor.cambiarProyecto(id, { desarrollo: '' });
    await motor.cambiarProyecto(id, { desarrollo });
    await motor.ciclo();
    await motor.reposo();
    return motor.instantanea().proyectos[0]!.versiones.desarrollo;
  };
  await entregar();
  assert.equal((await mirar()).error, '');
  assert.equal(corrida().entrega?.desarrollo, undefined);

  version = `{"version":"2026.01.31.2+${git(repo, 'rev-parse', 'main').slice(0, 7)}"}`;
  await mirar();
  assert.ok(corrida().entrega?.desarrollo);
  assert.equal(corrida().entrega?.produccion, undefined);

  // Si se vuelve a una versión anterior, deja de estar subida.
  version = git(repo, 'rev-list', '--max-parents=0', 'main').trim();
  const { proyectos, corridas } = motor.instantanea();
  (await mirarVersion(proyectos[0]!, 'desarrollo', corridas))();
  assert.equal(corrida().entrega?.desarrollo, undefined);

  version = 'ok';
  assert.match((await mirar()).error, /no dice ningún commit/);
  assert.match((await mirar('http://127.0.0.1:1/')).error, /No respondió/);
});

const HALLAZGOS = [
  { titulo: 'Simplificar el carrito', detalle: 'Se repite.', tipo: 'Simplificar', riesgo: 'Bajo', prioridad: 'Baja' },
  { titulo: 'El total: suma mal', detalle: 'Con 3 productos da 2.', tipo: 'Error', riesgo: 'Alto', prioridad: 'Alta', seguridad: true },
  { titulo: 'el total  suma mal', detalle: 'Repetido.', prioridad: 'Media' },
  { titulo: 'Pagar en cuotas', detalle: 'Ya está anotada.', tipo: 'Cambio' },
  { titulo: 'Otra revisión', detalle: '', tipo: 'Revisar', riesgo: 'Enorme' },
  { detalle: 'Sin título.' },
];

test('revisar deja el informe en la tarea, propone Ideas sin repetir y no integra nada', async (t) => {
  const { motor, repo, base, corrida: _, lanzadas, terminar, pedidos, abrir } = await crear(t);
  await motor.pausar(true);
  const revision = await motor.crearTarea({ proyecto: 'Tienda', titulo: 'Revisar la compra', detalle: 'Solo el pago.', estado: 'Lista', prioridad: 'Alta', riesgo: 'Bajo', tipo: 'Revisar' });
  const despues = await motor.crearTarea({ proyecto: 'Tienda', titulo: 'Después de revisar', detalle: '', estado: 'Lista', prioridad: 'Alta', riesgo: 'Bajo', depende: revision.id });
  await motor.pausar(false);
  const antes = git(repo, 'rev-parse', 'main');
  const ver = (id: string, m = motor) => m.instantanea().tareas.find((x) => x.id === id);
  const suya = () => motor.instantanea().corridas.find((c) => c.tareaId === revision.id);

  await motor.ciclo();
  assert.equal(lanzadas.length, 1);
  assert.match(lanzadas[0]!.mensaje, /`human-auto-code:review` en modo solo informe/);
  assert.match(lanzadas[0]!.mensaje, /No las propongas otra vez[^]*- Pagar en cuotas/);
  assert.equal(lanzadas[0]!.modelo, 'opus');
  await assert.rejects(motor.cambiarTarea(revision.id, { tipo: 'Cambio' }), /ya empezó/);

  // Sin informe no terminó, aunque diga que sí.
  await terminar({ estado: 'listo', resumen: 'x', hallazgos: HALLAZGOS });
  await motor.ciclo();
  assert.match(lanzadas.at(-1)!.mensaje, /Falta el informe\.[^]*vuelve a dejar también informe\.md/);
  const { carpeta, rama } = suya()!;
  await writeFile(join(carpeta, '.auto-code/fabrica/informe.md'), '# Estado\n\nEl pago anda.\n\n## Hallazgos\n\n- Uno\n');
  await terminar({ estado: 'listo', resumen: 'El pago anda.', hallazgos: HALLAZGOS }, { commit: true });
  await motor.ciclo();
  assert.equal(suya()?.estado, 'informada');
  assert.equal(suya()?.sinLeer, true);
  assert.equal(suya()?.entrega, null);
  assert.deepEqual(pedidos, []);
  assert.equal(git(repo, 'rev-parse', 'main'), antes);
  assert.equal(existsSync(carpeta), false);
  assert.equal(git(repo, 'branch', '--list', rama), '');

  await motor.ciclo();
  assert.equal(ver(revision.id)?.estado, 'Informe listo');
  assert.equal(ver(revision.id)?.detalle, 'Solo el pago.');
  assert.match(ver(revision.id)?.informe ?? '', /^# Estado[^]*## Hallazgos\n\n- Uno$/);
  const nota = await readFile(join(base, 'boveda', revision.origen), 'utf8');
  assert.match(nota, /## Informe de la fábrica[^]*- Uno\n\n?## Registro de la fábrica[^]*Informe listo\. Tareas propuestas: 3\./);
  const propuestas = motor.instantanea().tareas.filter((x) => x.revision === revision.id);
  assert.deepEqual(propuestas.map((x) => [x.titulo, x.estado, x.tipo, x.riesgo]).sort(), [
    ['El total suma mal', 'Idea', 'Error', 'Alto'],
    ['Otra revisión', 'Idea', 'Automático', 'Medio'],
    ['Simplificar el carrito', 'Idea', 'Simplificar', 'Bajo'],
  ]);
  // La que esperaba el informe ya puede empezar.
  assert.equal(motor.instantanea().corridas.find((c) => c.tareaId === despues.id)?.estado, 'trabajando');

  await motor.marcarLeido(revision.id);
  assert.equal(suya()?.sinLeer, false);
  assert.equal((await abrir()).instantanea().corridas.find((c) => c.tareaId === revision.id)?.estado, 'informada');
});

test('una revisión propone como mucho diez tareas, las más graves primero', async (t) => {
  const { motor, tarea, corrida, terminar } = await crear(t);
  await motor.cambiarTarea(tarea.id, { tipo: 'Revisar' });
  await motor.ciclo();
  await motor.ciclo();
  await writeFile(join(corrida().carpeta, '.auto-code/fabrica/informe.md'), 'Bien.');
  await terminar({ estado: 'listo', resumen: 'x', hallazgos: Array.from({ length: 14 }, (_, i) => ({ titulo: `H${i}`, prioridad: i === 13 ? 'Alta' : 'Baja' })) });
  await motor.ciclo();
  const titulos = motor.instantanea().tareas.filter((x) => x.revision === tarea.id).map((x) => x.titulo);
  assert.equal(titulos.length, 10);
  assert.ok(titulos.includes('H13') && !titulos.includes('H9'));
});

test('cada tipo le dice al agente qué skill usar, y el evaluador de una simplificación mira que nada cambie', async (t) => {
  const { motor, tarea, lanzadas, mensajes, entregar } = await crear(t);
  assert.equal(motor.instantanea().tareas[0]?.tipo, 'Automático');
  await motor.cambiarTarea(tarea.id, { tipo: 'Simplificar' });
  await entregar();
  assert.match(lanzadas[0]!.mensaje, /`human-auto-code:simplify`: la persona eligió el tipo Simplificar[^]*termina con el estado `pregunta`/);
  assert.doesNotMatch(lanzadas[0]!.mensaje, /human-auto-code:fix/);
  assert.equal(mensajes.filter((m) => /seguir haciendo exactamente lo mismo/.test(m)).length, 1);
});
