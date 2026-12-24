import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';

import type { Tarea } from '../compartido/tipos.ts';
import type { Agentes, Sesion } from './agentes.ts';
import { abrirAlmacen } from './almacen.ts';
import type { TareaNueva } from './conectores/tipos.ts';
import { crearGithub } from './integrar.ts';
import { crearMotor } from './motor.ts';
import { crearProduccion } from './produccion.ts';
import type { Revisores } from './revisores.ts';

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const MIN = 60_000;

const PLANO = {
  version: 1,
  personas: { ana: { nombre: 'Ana', administra: true }, beto: { nombre: 'Beto' }, cora: { nombre: 'Cora' } },
  cuartos: { bloques: { carpetas: ['bloques'], responde: 'ana' }, panel: { carpetas: ['panel'], responde: 'beto' } },
  pasillo: { carpetas: ['rutas.txt'], responde: 'ana' },
};

/** Varias fábricas, cada una con su clon, contra un mismo servidor de git. Todas comparten el reloj de las llaves. */
const equipo = async (t: TestContext, personas = ['ana', 'beto'], plano: object | null = PLANO) => {
  const base = await mkdtemp(join(tmpdir(), 'equipo con espacio-'));
  t.after(() => rm(base, { recursive: true, force: true, maxRetries: 3 }));
  git(base, 'init', '-q', '--bare', '-b', 'main', 'servidor.git');
  const servidor = join(base, 'servidor.git');
  const reloj = { ahora: 1 };
  const integraciones: string[] = [];

  const abrir = async (persona: string, registrar = true) => {
    const repo = join(base, persona);
    const lanzadas: { carpeta: string; mensaje: string }[] = [];
    const sesiones: Sesion[] = [];
    const agentes: Agentes = {
      async lanzar(pedido) {
        const id = `${persona}${lanzadas.length + 1}`;
        lanzadas.push(pedido);
        sesiones.push({ id, sesion: pedido.sesion ?? `s-${id}`, carpeta: pedido.carpeta, estado: 'trabajando', espera: '', quieta: false });
        return id;
      },
      listar: async () => structuredClone(sesiones),
      async detener(id) {
        const sesion = sesiones.find((s) => s.id === id);
        if (sesion) sesion.estado = 'detenida';
      },
      mirar: async () => null,
    };
    /** Lo que corre la próxima verificación, para meter algo en el medio. */
    const enMedio: (() => Promise<void>)[] = [];
    const revisores: Revisores = {
      async verificar({ carpeta }) {
        await enMedio.shift()?.();
        integraciones.push(`${persona} verifica ${git(carpeta, 'ls-files').split('\n').filter((f) => /^(bloques|panel)\/.*[^0]\.txt$/.test(f)).join(' ')}`);
        return { aprobada: true, informe: 'ok' };
      },
      revisar: async ({ carpeta }) => ({ texto: `Commit: ${git(carpeta, 'rev-parse', 'HEAD').trim()}\nVeredicto: aprobado`, sesion: 'r' }),
      consumo: async () => ({ entrada: 0, cache: 0, salida: 0 }),
    };
    const almacen = await abrirAlmacen(join(base, `estado-${persona}`));
    const motor = crearMotor({
      almacen, agentes, revisores,
      github: crearGithub('/no/existe'),
      produccion: crearProduccion(join(base, 'copias')),
      fuente: () => null,
      prepararBoveda: async () => {},
      tiempos: { cadaMs: 0, ahora: () => reloj.ahora },
    });
    if (registrar) {
      await motor.registrarProyecto({ nombre: `Taller de ${persona}`, carpeta: repo, rama: 'main', fuente: 'repositorio', persona, grupo: '', verificacion: 'prueba', despliegue: { alIntegrar: false, documento: '' } });
    }
    const ver = (titulo: string): Tarea => {
      const tarea = motor.instantanea().tareas.find((x) => x.titulo === titulo);
      assert.ok(tarea, `${persona} no ve ${titulo}`);
      return tarea;
    };
    const corrida = (titulo: string) => motor.instantanea().corridas.find((c) => c.tareaId === ver(titulo).id);
    /** El agente entrega un cambio en ese archivo. */
    const terminar = async (titulo: string, archivo: string) => {
      const c = corrida(titulo);
      assert.ok(c);
      const ruta = join(c.carpeta, archivo);
      await mkdir(dirname(ruta), { recursive: true });
      await writeFile(ruta, `${titulo}\n`);
      git(c.carpeta, 'add', '-A');
      git(c.carpeta, 'commit', '-qm', titulo);
      await writeFile(join(c.carpeta, '.auto-code/fabrica/resultado.json'), JSON.stringify({ estado: 'listo', resumen: 'Hecho' }));
      for (const s of sesiones) if (s.carpeta === c.carpeta) s.estado = 'terminada';
    };
    /** El tiempo de espera entre intentos es real: acá se salta. */
    const vueltas = async (n = 1) => {
      for (let i = 0; i < n; i += 1) {
        await motor.ciclo();
        await motor.reposo();
      }
    };
    const crear = (titulo: string, extra: Partial<TareaNueva> = {}) =>
      motor.crearTarea({ proyecto: `Taller de ${persona}`, titulo, detalle: 'x', estado: 'Lista', prioridad: 'Media', riesgo: 'Bajo', cuartos: ['bloques'], ...extra });
    return { persona, repo, motor, almacen, lanzadas, sesiones, ver, corrida, terminar, vueltas, crear, enMedio };
  };

  const fabricas = [];
  for (const [n, persona] of personas.entries()) {
    git(base, 'clone', '-q', servidor, persona);
    const repo = join(base, persona);
    git(repo, 'config', 'user.name', persona);
    git(repo, 'config', 'user.email', `${persona}@ejemplo`);
    if (n === 0) {
      git(repo, 'checkout', '-q', '-b', 'main');
      const archivos = { 'rutas.txt': 'r', 'bloques/0.txt': '0', 'panel/0.txt': '0', ...(plano ? { 'docs/auto-code/equipo.json': JSON.stringify(plano) } : {}) };
      for (const [ruta, contenido] of Object.entries(archivos)) {
        await mkdir(dirname(join(repo, ruta)), { recursive: true });
        await writeFile(join(repo, ruta), contenido);
      }
      git(repo, 'add', '-A');
      git(repo, 'commit', '-qm', 'base');
      git(repo, 'push', '-q', 'origin', 'main');
    } else git(repo, 'pull', '-q', 'origin', 'main');
    fabricas.push(await abrir(persona));
  }
  const enServidor = (ruta: string) => git(servidor, 'show', `main:${ruta}`);
  const llaves = () => git(servidor, 'for-each-ref', '--format=%(refname:lstrip=1)', 'refs/fabrica').split('\n').filter(Boolean).sort();
  return { base, servidor, reloj, fabricas, abrir, enServidor, llaves, integraciones };
};

test('todas las fábricas ven la misma lista, y solo una construye cada tarea', async (t) => {
  const { fabricas: [ana, beto, cora], enServidor, llaves } = await equipo(t, ['ana', 'beto', 'cora']);
  await beto!.crear('Pagar en cuotas');
  await cora!.crear('Idea suelta', { estado: 'Idea' });
  await Promise.all([ana!, beto!, cora!].map((f) => f.motor.ciclo()));
  await Promise.all([ana!, beto!, cora!].map((f) => f.motor.ciclo()));
  assert.equal(ana!.lanzadas.length + beto!.lanzadas.length + cora!.lanzadas.length, 1);
  for (const f of [ana!, beto!, cora!]) {
    assert.deepEqual(f.motor.instantanea().tareas.map((x) => `${x.titulo}: ${x.estado}`).sort(), ['Idea suelta: Idea', 'Pagar en cuotas: En curso']);
  }
  const duenia = [ana!, beto!, cora!].find((f) => f.lanzadas.length === 1)!;
  for (const f of [ana!, beto!, cora!]) if (f !== duenia) assert.equal(f.ver('Pagar en cuotas').tiene.toLowerCase(), duenia.persona);
  assert.match(enServidor('docs/auto-code/tareas/Pagar en cuotas.md'), /^estado: Lista$/m, 'quién la tiene no genera commits');
  const id = duenia.ver('Pagar en cuotas').id;
  assert.deepEqual(llaves(), [`fabrica/llaves/bloques`, `fabrica/tareas/${id}`]);
  assert.equal(git(ana!.repo, 'status', '--porcelain'), '');
});

test('un agente por cuarto: en otro cuarto sí se avanza a la vez', async (t) => {
  const { fabricas: [ana, beto] } = await equipo(t);
  await ana!.crear('Uno', { persona: 'ana' });
  await ana!.crear('Dos', { persona: 'beto' });
  await ana!.crear('Tres', { persona: 'beto', cuartos: ['panel'], prioridad: 'Baja' });
  await ana!.motor.ciclo();
  await beto!.motor.ciclo();
  await beto!.motor.ciclo();
  assert.equal(ana!.corrida('Uno')?.estado, 'trabajando');
  assert.equal(beto!.corrida('Dos'), undefined);
  assert.equal(beto!.corrida('Tres')?.estado, 'trabajando');
});

test('la tarea y el cambio entran juntos, se sueltan las llaves y nadie la repite', async (t) => {
  const { fabricas: [ana, beto], enServidor, llaves } = await equipo(t);
  await ana!.crear('Uno', { persona: 'ana' });
  await ana!.motor.ciclo();
  await ana!.terminar('Uno', 'bloques/uno.txt');
  await ana!.vueltas(2);
  assert.equal(ana!.corrida('Uno')?.estado, 'integrada');
  assert.equal(enServidor('bloques/uno.txt'), 'Uno\n');
  assert.match(enServidor('docs/auto-code/tareas/Uno.md'), /^estado: Integrada$/m);
  await ana!.vueltas(2);
  await beto!.vueltas(2);
  assert.deepEqual(llaves(), []);
  assert.equal(beto!.ver('Uno').estado, 'Integrada');
  assert.equal(ana!.lanzadas.length + beto!.lanzadas.length, 1);
});

test('lo que toca un archivo de otro cuarto no se integra sin esa llave', async (t) => {
  const { fabricas: [ana, beto], enServidor } = await equipo(t);
  await ana!.crear('Uno', { persona: 'ana' });
  await ana!.crear('Dos', { persona: 'beto', cuartos: ['panel'] });
  await ana!.motor.ciclo();
  await beto!.motor.ciclo();
  await ana!.terminar('Uno', 'panel/uno.txt');
  await ana!.vueltas(2);
  assert.equal(ana!.corrida('Uno')?.estado, 'control');
  assert.match(ana!.corrida('Uno')?.actividad ?? '', /Espera una llave que tiene Beto, con "Dos"/);
  assert.throws(() => enServidor('panel/uno.txt'));
  await beto!.terminar('Dos', 'panel/dos.txt');
  await beto!.vueltas(2);
  assert.equal(beto!.corrida('Dos')?.estado, 'integrada');
  await beto!.vueltas(1);
  await ana!.vueltas(3);
  assert.equal(ana!.corrida('Uno')?.estado, 'integrada');
  assert.equal(enServidor('panel/uno.txt'), 'Uno\n');
});

test('dos que tocan el cuarto de la otra no se quedan esperándose', async (t) => {
  const { fabricas: [ana, beto] } = await equipo(t);
  await ana!.crear('Uno', { persona: 'ana' });
  await ana!.crear('Dos', { persona: 'beto', cuartos: ['panel'] });
  await ana!.motor.ciclo();
  await beto!.motor.ciclo();
  await ana!.terminar('Uno', 'panel/uno.txt');
  await beto!.terminar('Dos', 'bloques/dos.txt');
  for (let n = 0; n < 6; n += 1) await Promise.all([ana!.vueltas(), beto!.vueltas()]);
  assert.equal(ana!.corrida('Uno')?.estado, 'integrada');
  assert.equal(beto!.corrida('Dos')?.estado, 'integrada');
});

test('dos cambios aprobados a la vez entran uno detrás del otro, y el segundo se verifica con el primero adentro', async (t) => {
  const { fabricas: [ana, beto], servidor, integraciones } = await equipo(t);
  await ana!.crear('Uno', { persona: 'ana' });
  await ana!.crear('Dos', { persona: 'beto', cuartos: ['panel'] });
  await ana!.motor.ciclo();
  await beto!.motor.ciclo();
  await ana!.terminar('Uno', 'bloques/uno.txt');
  await beto!.terminar('Dos', 'panel/dos.txt');
  for (let n = 0; n < 5; n += 1) await Promise.all([ana!.vueltas(), beto!.vueltas()]);
  assert.equal(ana!.corrida('Uno')?.estado, 'integrada');
  assert.equal(beto!.corrida('Dos')?.estado, 'integrada');
  const merges = git(servidor, 'log', '--first-parent', '--merges', '--format=%s', 'main').split('\n').filter(Boolean);
  assert.equal(merges.length, 2);
  const segunda = merges[0] === 'Uno' ? 'ana' : 'beto';
  // Antes de integrar y después de integrar.
  assert.equal(integraciones.filter((x) => x === `${segunda} verifica bloques/uno.txt panel/dos.txt`).length, 2);
});

test('una llave abandonada se toma a los 30 minutos, y la que vuelve tarde no integra', async (t) => {
  const { fabricas: [ana, beto], reloj, enServidor } = await equipo(t);
  await ana!.crear('Uno');
  await ana!.motor.ciclo();
  await ana!.motor.ciclo();
  await beto!.motor.ciclo();
  reloj.ahora += 29 * MIN;
  await beto!.motor.ciclo();
  assert.equal(beto!.lanzadas.length, 0);
  reloj.ahora += 2 * MIN;
  await beto!.motor.ciclo();
  await beto!.motor.ciclo();
  assert.equal(beto!.lanzadas.length, 1);
  await ana!.terminar('Uno', 'bloques/de-ana.txt');
  await ana!.vueltas(3);
  assert.equal(ana!.corrida('Uno')?.estado, 'pausada');
  assert.match(ana!.corrida('Uno')?.historial.at(-1)?.texto ?? '', /la tomó Beto/);
  assert.equal(ana!.ver('Uno').tiene, 'Beto');
  await beto!.terminar('Uno', 'bloques/de-beto.txt');
  await beto!.vueltas(3);
  await ana!.vueltas(2);
  assert.equal(enServidor('bloques/de-beto.txt'), 'Uno\n');
  assert.throws(() => enServidor('bloques/de-ana.txt'));
  assert.equal(ana!.ver('Uno').estado, 'Integrada');
  assert.equal(ana!.motor.instantanea().corridas.length, 0);
});

test('si pierde la llave justo antes de integrar, no integra', async (t) => {
  const { fabricas: [ana], servidor, enServidor } = await equipo(t);
  await ana!.crear('Uno');
  await ana!.motor.ciclo();
  await ana!.terminar('Uno', 'bloques/uno.txt');
  ana!.enMedio.push(async () => {
    const otra = git(servidor, '-c', 'user.name=x', '-c', 'user.email=x@x', 'commit-tree', 'main^{tree}', '-m', JSON.stringify({ persona: 'beto', maquina: 'otra', tarea: 'z' })).trim();
    git(servidor, 'update-ref', 'refs/fabrica/llaves/bloques', otra);
  });
  await ana!.vueltas(2);
  assert.throws(() => enServidor('bloques/uno.txt'));
  assert.notEqual(ana!.corrida('Uno')?.estado, 'integrada');
});

test('una pregunta suelta los cuartos pero no la tarea', async (t) => {
  const { fabricas: [ana, beto], llaves } = await equipo(t);
  await ana!.crear('Uno', { prioridad: 'Alta' });
  await ana!.motor.ciclo();
  await writeFile(join(ana!.corrida('Uno')!.carpeta, '.auto-code/fabrica/resultado.json'), JSON.stringify({ estado: 'pregunta', pregunta: '¿Sigo?' }));
  ana!.sesiones[0]!.estado = 'terminada';
  await ana!.motor.ciclo();
  await ana!.motor.ciclo();
  assert.deepEqual(llaves(), [`fabrica/tareas/${ana!.ver('Uno').id}`]);
  await ana!.crear('Dos', { persona: 'beto' });
  await beto!.motor.ciclo();
  assert.equal(beto!.corrida('Dos')?.estado, 'trabajando');
  await ana!.motor.responder(ana!.ver('Uno').id, 'Sí');
  await ana!.motor.ciclo();
  assert.equal(ana!.lanzadas.length, 1, 'su cuarto está ocupado');
  await beto!.terminar('Dos', 'bloques/dos.txt');
  await beto!.vueltas(3);
  await ana!.motor.ciclo();
  await ana!.motor.ciclo();
  assert.equal(ana!.lanzadas.length, 2);
});

test('al pasarla a otra persona, la suelta una y la toma la otra', async (t) => {
  const { fabricas: [ana, beto] } = await equipo(t);
  await ana!.crear('Uno', { persona: 'ana' });
  await ana!.motor.ciclo();
  await ana!.motor.cambiarTarea(ana!.ver('Uno').id, { persona: 'beto' });
  await ana!.motor.ciclo();
  assert.equal(ana!.corrida('Uno')?.estado, 'pausada');
  assert.equal(ana!.sesiones[0]?.estado, 'detenida');
  await ana!.motor.ciclo();
  await beto!.motor.ciclo();
  await beto!.motor.ciclo();
  assert.equal(beto!.lanzadas.length, 1);
});

test('lo de riesgo Alto solo lo pasa a Lista quien administra, también si alguien edita el archivo', async (t) => {
  const { fabricas: [ana, beto] } = await equipo(t);
  await assert.rejects(beto!.crear('Cobros', { riesgo: 'Alto' }), /solo la pasa a Lista Ana/);
  const { id } = await beto!.crear('Cobros', { riesgo: 'Alto', estado: 'Idea' });
  await assert.rejects(beto!.motor.cambiarTarea(id, { estado: 'Lista' }), /solo la pasa a Lista Ana/);
  await assert.rejects(beto!.motor.cambiarTarea(id, { riesgo: 'Bajo' }), /Ana/);
  git(beto!.repo, 'pull', '-q', 'origin', 'main');
  const ruta = join(beto!.repo, 'docs/auto-code/tareas/Cobros.md');
  await writeFile(ruta, (await readFile(ruta, 'utf8')).replace('estado: Idea', 'estado: Lista'));
  git(beto!.repo, 'commit', '-qam', 'a mano');
  git(beto!.repo, 'push', '-q', 'origin', 'main');
  await beto!.motor.ciclo();
  assert.equal(beto!.lanzadas.length, 0);
  assert.ok(beto!.motor.instantanea().avisos.some((a) => /riesgo Alto/.test(a)));
  await ana!.motor.ciclo();
  await ana!.motor.cambiarTarea(id, { estado: 'Idea' });
  await ana!.motor.cambiarTarea(id, { estado: 'Lista' });
  await beto!.motor.ciclo();
  assert.equal(beto!.lanzadas.length, 1);
});

test('sin conexión no empieza ni integra; al volver, sigue', async (t) => {
  const { fabricas: [ana], servidor, base, enServidor } = await equipo(t);
  await ana!.crear('Uno');
  await ana!.motor.ciclo();
  await ana!.terminar('Uno', 'bloques/uno.txt');
  execFileSync('mv', [servidor, join(base, 'lejos')]);
  await ana!.vueltas(2);
  assert.equal(ana!.corrida('Uno')?.estado, 'control');
  assert.match(ana!.motor.instantanea().avisos.join(), /Sin conexión/);
  execFileSync('mv', [join(base, 'lejos'), servidor]);
  await ana!.vueltas(3);
  assert.equal(enServidor('bloques/uno.txt'), 'Uno\n');
});

test('una fábrica vieja no toma tareas, y quien no está en el equipo no entra', async (t) => {
  const { fabricas: [ana], abrir, base, servidor } = await equipo(t, ['ana']);
  git(base, 'clone', '-q', servidor, 'zoe');
  await assert.rejects(abrir('zoe'), /zoe no está en el equipo[^]*Ana/);
  await ana!.crear('Uno');
  git(ana!.repo, 'pull', '-q', 'origin', 'main');
  await writeFile(join(ana!.repo, 'docs/auto-code/equipo.json'), JSON.stringify({ ...PLANO, version: 99 }));
  git(ana!.repo, 'commit', '-qam', 'versión');
  git(ana!.repo, 'push', '-q', 'origin', 'main');
  await ana!.motor.ciclo();
  assert.equal(ana!.lanzadas.length, 0);
  assert.match(ana!.motor.instantanea().equipos[ana!.motor.instantanea().proyectos[0]!.id]?.error ?? '', /más nueva/);
});

test('un repositorio sin docs/auto-code/ queda listo al registrarlo, y sin plano se avanza de a una', async (t) => {
  const { fabricas: [ana], enServidor, servidor } = await equipo(t, ['ana'], null);
  assert.equal(JSON.parse(enServidor('docs/auto-code/equipo.json')).personas.ana.administra, true);
  assert.equal(git(servidor, 'ls-tree', '-r', '--name-only', 'main', 'docs').trim(), 'docs/auto-code/equipo.json');
  await ana!.crear('Uno', { cuartos: [] });
  await ana!.crear('Dos', { cuartos: [] });
  await ana!.motor.ciclo();
  await ana!.motor.ciclo();
  assert.equal(ana!.lanzadas.length, 1);
});

test('si se cierra a mitad de una tarea, al volver sigue siendo suya', async (t) => {
  const { fabricas: [ana], abrir, llaves } = await equipo(t, ['ana']);
  await ana!.crear('Uno');
  await ana!.motor.ciclo();
  const antes = llaves();
  const otra = await abrir('ana', false);
  await otra.motor.ciclo();
  assert.deepEqual(llaves(), antes);
  assert.equal(otra.corrida('Uno')?.estado, 'trabajando');
});

test('no sube una tarea que lleva una clave', async (t) => {
  const { fabricas: [ana], enServidor } = await equipo(t, ['ana']);
  await assert.rejects(ana!.crear('Conectar', { detalle: `Usa ghp_${'a'.repeat(36)}` }), /clave/);
  assert.throws(() => enServidor('docs/auto-code/tareas/Conectar.md'));
});

test('una revisión no cierra cuartos, sube el informe para todos y se guarda lo que serviría para atacar', async (t) => {
  const { fabricas: [ana, beto], servidor } = await equipo(t);
  assert.ok(ana && beto);
  await ana.crear('Revisar todo', { tipo: 'Revisar', cuartos: [] });
  await ana.crear('Bloque nuevo');
  await ana.vueltas();
  assert.equal(ana.lanzadas.length, 2, 'construye en un cuarto mientras revisa');
  assert.match(ana.lanzadas.find((l) => l.mensaje.startsWith('Revisa'))!.mensaje, /"cuartos"[^]*panel \(panel\)/);

  const { carpeta } = ana.corrida('Revisar todo')!;
  const hallazgos = [
    { titulo: 'Se entra sin clave', detalle: 'Con el id de otro.', seguridad: true },
    { titulo: 'La clave está en el código', detalle: 'password = "abcdefghijklmnop"' },
    { titulo: 'El panel tarda', detalle: 'Mucho.', tipo: 'Error', cuartos: ['panel', 'sótano'] },
  ];
  await writeFile(join(carpeta, '.auto-code/fabrica/informe.md'), 'Todo bien, salvo el panel.');
  await writeFile(join(carpeta, '.auto-code/fabrica/resultado.json'), JSON.stringify({ estado: 'listo', resumen: 'Hecho', hallazgos }));
  for (const s of ana.sesiones) if (s.carpeta === carpeta) s.estado = 'terminada';
  const commits = () => Number(git(servidor, 'rev-list', '--count', 'main'));
  const antes = commits();
  await ana.vueltas();
  assert.equal(commits(), antes + 1, 'el informe y las tareas van juntos');
  assert.deepEqual(ana.corrida('Revisar todo')?.reservados.map((h) => h.titulo), ['Se entra sin clave', 'La clave está en el código']);
  assert.doesNotMatch(git(servidor, 'grep', '-h', '', 'main', '--', 'docs/auto-code/tareas'), /sin clave|abcdefgh/);

  await beto.vueltas(2);
  assert.equal(beto.ver('Revisar todo').estado, 'Informe listo');
  assert.equal(beto.ver('Revisar todo').informe, 'Todo bien, salvo el panel.');
  assert.deepEqual([beto.ver('El panel tarda').estado, beto.ver('El panel tarda').cuartos, beto.ver('El panel tarda').revision], ['Idea', ['panel'], beto.ver('Revisar todo').id]);
  assert.equal(beto.lanzadas.length, 0);
  await ana.vueltas(2);
  assert.equal(ana.corrida('Revisar todo')?.estado, 'informada');
});

test('un informe que cuenta lo reservado tampoco se sube', async (t) => {
  const { fabricas: [ana] } = await equipo(t, ['ana']);
  assert.ok(ana);
  await ana.crear('Revisar todo', { tipo: 'Revisar' });
  await ana.vueltas();
  const { carpeta } = ana.corrida('Revisar todo')!;
  await writeFile(join(carpeta, '.auto-code/fabrica/informe.md'), 'Grave: Se entra sin clave.');
  await writeFile(join(carpeta, '.auto-code/fabrica/resultado.json'), JSON.stringify({ estado: 'listo', resumen: 'x', hallazgos: [{ titulo: 'Se entra sin clave', seguridad: true }] }));
  ana.sesiones[0]!.estado = 'terminada';
  await ana.vueltas();
  assert.equal(ana.ver('Revisar todo').informe, 'El informe tenía datos que no van en el repositorio. Lo tiene Ana.');
  assert.equal(ana.corrida('Revisar todo')?.reservados.at(-1)?.detalle, 'Grave: Se entra sin clave.');
});
