import { execFile, spawn } from 'node:child_process';

/** Ejecuta un comando sin shell. Rechaza con la salida de error, que es lo que sirve leer. */
export const ejecutar = (comando: string, argumentos: string[], cwd: string, limiteMs = 120_000, entorno: Record<string, string> = {}) =>
  new Promise<string>((resolver, rechazar) => {
    execFile(
      comando,
      argumentos,
      { cwd, env: { ...process.env, ...entorno }, timeout: limiteMs, maxBuffer: 32 * 1024 * 1024, encoding: 'utf8' },
      (error, salida, errores) => {
        if (!error) return resolver(salida);
        const detalle = errores.trim() || salida.trim() || error.message;
        rechazar(new Error(error.killed ? `${comando} tardó más de ${limiteMs / 1000} s.` : detalle));
      },
    );
  });

const enMarcha = new Set<number>();

const matar = (pid: number) => {
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    // Ya había terminado.
  }
};

/** Al cerrar la fábrica no quedan revisiones sueltas: se repiten al volver. */
export const matarTodo = () => enMarcha.forEach(matar);

export type Final = { codigo: number | null; salida: string; errores: string; vencido: boolean };

/**
 * Para lo que tarda minutos. Un final con error no rechaza: el código también
 * es una respuesta. Al interrumpir o vencer termina también a los procesos hijos.
 */
export const ejecutarLargo = (
  comando: string,
  argumentos: string[],
  {
    cwd,
    limiteMs,
    senal,
    entrada = '',
    entorno = {},
  }: { cwd: string; limiteMs: number; senal?: AbortSignal | undefined; entrada?: string; entorno?: Record<string, string> },
) =>
  new Promise<Final>((resolver, rechazar) => {
    senal?.throwIfAborted();
    const proceso = spawn(comando, argumentos, { cwd, detached: true, env: { ...process.env, CI: 'true', ...entorno } });
    const { pid } = proceso;
    if (pid) enMarcha.add(pid);
    const partes = { salida: '', errores: '' };
    let vencido = false;
    const detener = () => pid && matar(pid);
    const reloj = setTimeout(() => {
      vencido = true;
      detener();
    }, limiteMs);
    senal?.addEventListener('abort', detener, { once: true });
    const limpiar = () => {
      clearTimeout(reloj);
      senal?.removeEventListener('abort', detener);
      if (pid) enMarcha.delete(pid);
    };
    proceso.stdout.setEncoding('utf8').on('data', (parte: string) => (partes.salida += parte));
    proceso.stderr.setEncoding('utf8').on('data', (parte: string) => (partes.errores += parte));
    proceso.stdin.on('error', () => {});
    proceso.stdin.end(entrada);
    proceso.on('error', (error) => {
      limpiar();
      rechazar(error);
    });
    // Un servidor que quedó en segundo plano mantendría abierta la salida: alcanza con que termine el proceso.
    proceso.on('exit', (codigo) =>
      setTimeout(() => {
        limpiar();
        detener();
        if (senal?.aborted) rechazar(senal.reason as Error);
        else resolver({ codigo, ...partes, vencido });
      }, 50),
    );
  });
