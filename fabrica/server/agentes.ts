import { fileURLToPath } from 'node:url';

import type { Accion } from '../compartido/tipos.ts';
import { ejecutar } from './ejecutar.ts';
import { mirarAccion } from './enVivo.ts';

/** El plugin de este mismo repositorio, para que agentes y fábrica usen la misma versión. */
export const PLUGIN = fileURLToPath(new URL('../../', import.meta.url));

export type Sesion = {
  id: string;
  sesion: string;
  carpeta: string;
  estado: 'trabajando' | 'bloqueada' | 'terminada' | 'fallida' | 'detenida';
  espera: string;
  /** Sin actividad ahora. Claude puede seguir figurando como trabajando después de cerrar el turno. */
  quieta: boolean;
};

/** Los alias llevan a la versión más nueva de cada uno. */
export type Modelo = 'opus' | 'sonnet';

export type Agentes = {
  /** Inicia una conversación nueva, o retoma una si recibe su id. Devuelve el id corto. */
  lanzar(pedido: { carpeta: string; nombre: string; mensaje: string; modelo: Modelo; sesion?: string }): Promise<string>;
  listar(): Promise<Sesion[]>;
  detener(id: string): Promise<void>;
  /** Lo último que hizo Claude en esa carpeta después de `desde`. */
  mirar(carpeta: string, desde: number): Promise<Accion | null>;
};

const ESTADOS: Record<string, Sesion['estado']> = {
  working: 'trabajando',
  blocked: 'bloqueada',
  done: 'terminada',
  failed: 'fallida',
  stopped: 'detenida',
};

/** La primera línea es "backgrounded · 7c5dcf5d · nombre". */
export const leerId = (salida: string) => /backgrounded\s+·\s+([0-9a-z]+)/i.exec(salida)?.[1] ?? '';

export const leerSesiones = (json: string): Sesion[] =>
  (JSON.parse(json) as Record<string, unknown>[])
    .filter((s) => s.kind === 'background' && typeof s.id === 'string')
    .map((s) => ({
      id: String(s.id),
      sesion: String(s.sessionId ?? ''),
      carpeta: String(s.cwd ?? ''),
      estado: ESTADOS[String(s.state)] ?? 'trabajando',
      espera: String(s.waitingFor ?? ''),
      quieta: s.status === 'idle',
    }));

/** Usa las sesiones en segundo plano de Claude Code, que siguen vivas si la fábrica se cierra. */
export const crearAgentes = (claude = 'claude', aqui = process.cwd()): Agentes => ({
  async lanzar({ carpeta, nombre, mensaje, modelo, sesion }) {
    // Una conversación retomada ya guarda sus opciones: repetirlas crea una copia con otro id.
    const opciones = sesion
      ? ['--resume', sesion]
      : [
          '--name',
          nombre,
          '--model',
          modelo,
          '--plugin-dir',
          PLUGIN,
          '--permission-mode',
          'auto',
          // Un MCP del proyecto sin aprobar deja la sesión esperando un aviso que nadie ve.
          '--strict-mcp-config',
          // El navegador de la persona no es para las pruebas.
          '--no-chrome',
        ];
    const salida = await ejecutar(claude, ['--bg', ...opciones, mensaje], carpeta);
    const id = leerId(salida);
    if (!id) throw new Error(`Claude no informó el id de la sesión: ${salida.trim().slice(0, 300)}`);
    return id;
  },
  async listar() {
    return leerSesiones(await ejecutar(claude, ['agents', '--json', '--all'], aqui));
  },
  async detener(id) {
    await ejecutar(claude, ['stop', id], aqui);
  },
  mirar: (carpeta, desde) => mirarAccion(carpeta, desde),
});
