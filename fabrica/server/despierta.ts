import { spawn, type ChildProcess } from 'node:child_process';

/**
 * Una Mac que se duerme detiene a los agentes a mitad de la tarea. Mientras
 * haya trabajo se la mantiene despierta; con la tapa cerrada se duerme igual.
 */
export const crearDespierta = (comando = process.platform === 'darwin' ? 'caffeinate' : '') => {
  let proceso: ChildProcess | null = null;
  return (hayTrabajo: boolean) => {
    if (!hayTrabajo) {
      proceso?.kill();
      proceso = null;
    } else if (!proceso && comando) {
      // -w: si la fábrica se cierra de golpe, la Mac vuelve sola a lo normal.
      const nuevo = spawn(comando, ['-i', '-w', String(process.pid)], { stdio: 'ignore' });
      proceso = nuevo;
      const soltar = () => {
        if (proceso === nuevo) proceso = null;
      };
      nuevo.on('exit', soltar).on('error', soltar);
    }
  };
};
