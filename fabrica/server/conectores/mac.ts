import { execFile } from 'node:child_process';

import { traducir } from '../../compartido/idioma.ts';
import type { Avisos } from './tipos.ts';

/** Los textos van como argumentos, no dentro del guion: una comilla en una tarea no puede ejecutar nada. */
const GUION = [
  'on run argv',
  'display notification (item 3 of argv) with title (item 1 of argv) subtitle (item 2 of argv) sound name "Glass"',
  'end run',
];
const LARGO = 200;

const corto = (texto: string) => {
  const limpio = texto.replace(/[*`]/g, '').replace(/\s+/g, ' ').trim();
  return limpio.length > LARGO ? `${limpio.slice(0, LARGO - 1)}…` : limpio;
};

/** Notificaciones de macOS. Llegan aunque la fábrica no esté abierta en el navegador. */
export const crearAvisosMac = (comando = process.platform === 'darwin' ? 'osascript' : ''): Avisos => ({
  avisar: ({ idioma, proyecto, titulo, texto }) =>
    new Promise((listo, fallo) => {
      if (!comando) return listo();
      const textos = [traducir(idioma, '{0} espera tu decisión', proyecto), titulo, texto].map(corto);
      execFile(comando, [...GUION.flatMap((linea) => ['-e', linea]), '--', ...textos], { timeout: 10_000 }, (error) => (error ? fallo(error) : listo()));
    }),
});
