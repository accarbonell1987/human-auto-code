import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { GRACIA_MS } from '../compartido/tipos.ts';
import { crearAgentes } from './agentes.ts';
import { abrirAlmacen } from './almacen.ts';
import { crearAvisosMac } from './conectores/mac.ts';
import { crearFuenteObsidian, prepararBoveda } from './conectores/obsidian.ts';
import { crearDespierta } from './despierta.ts';
import { matarTodo } from './ejecutar.ts';
import { crearGithub } from './integrar.ts';
import { crearMotor } from './motor.ts';
import { crearPendientes } from './pendientes.ts';
import { crearProduccion } from './produccion.ts';
import { crearRevisores } from './revisores.ts';
import { crearServidor } from './web.ts';

const CARPETA = process.env.FABRICA_CARPETA || join(homedir(), '.human-auto-code', 'fabrica');
const PUERTO = Number(process.env.FABRICA_PUERTO || 4750);
const CADA_MS = 3000;

const almacen = await abrirAlmacen(CARPETA);
const motor = crearMotor({
  almacen,
  agentes: crearAgentes(process.env.FABRICA_CLAUDE || 'claude'),
  revisores: crearRevisores(process.env.FABRICA_CLAUDE || 'claude'),
  github: crearGithub(process.env.FABRICA_GH || 'gh'),
  produccion: crearProduccion(join(CARPETA, 'copias')),
  fuente: () => (almacen.datos.boveda ? crearFuenteObsidian(almacen.datos.boveda) : null),
  prepararBoveda,
  graciaMs: GRACIA_MS,
  reintentosMs: [60_000, 3 * 60_000, 10 * 60_000],
  alCambiar: () => avisar(),
});
const { servidor, avisar } = crearServidor(motor, fileURLToPath(new URL('../dist', import.meta.url)));

const EN_MARCHA = new Set(['lanzando', 'trabajando', 'control']);
const mantenerDespierta = crearDespierta();

const url = `http://localhost:${PUERTO}`;
const abrir = () => {
  if (process.platform === 'darwin' && !process.env.FABRICA_SIN_ABRIR) spawn('open', [url], { stdio: 'ignore' });
};

servidor.on('error', (error: NodeJS.ErrnoException) => {
  // Otra fábrica ya está en marcha: dos a la vez lanzarían agentes repetidos.
  if (error.code !== 'EADDRINUSE') throw error;
  console.log(`La fábrica ya está abierta en ${url}`);
  abrir();
  process.exit(0);
});

for (const senal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
  process.on(senal, () => {
    matarTodo();
    process.exit(0);
  });
}

servidor.listen(PUERTO, '127.0.0.1', async () => {
  console.log(`Fábrica abierta en ${url}. Ciérrala con Ctrl+C; los agentes en marcha siguen y se retoman al volver.`);
  abrir();
  const avisarPendientes = crearPendientes(crearAvisosMac(), motor.instantanea());
  for (;;) {
    await motor.ciclo().catch((error: unknown) => console.error('El ciclo falló:', error));
    const actual = motor.instantanea();
    const { pausada, corridas } = actual;
    avisarPendientes(actual);
    mantenerDespierta(!pausada && corridas.some((c) => EN_MARCHA.has(c.estado)));
    await new Promise((seguir) => setTimeout(seguir, CADA_MS));
  }
});
