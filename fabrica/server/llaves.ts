import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ejecutar } from './ejecutar.ts';

/** Quién tiene una llave y para qué. Lo lee todo el que pueda leer el repositorio. */
export type Duenio = { persona: string; maquina: string; tarea: string; estado: string; cuartos: string[] };
export type Llave = Duenio & { valor: string; desde: number; vencida: boolean };

export type Tiempos = {
  /** Cada cuánto se lee el servidor. */
  cadaMs: number;
  renuevaMs: number;
  /** Cuánto tiene que pasar una llave sin cambios, a la vista de esta fábrica, para poder tomarla. */
  venceMs: number;
  ahora: () => number;
};
export const TIEMPOS: Tiempos = { cadaMs: 20_000, renuevaMs: 5 * 60_000, venceMs: 30 * 60_000, ahora: Date.now };

const REMOTAS = 'refs/fabrica/';
/** Copia local de lo que hay en el servidor. No usa las ramas `origin/*`, que son de la persona y del control. */
const VISTAS = 'refs/fabrica-remota/llaves/';
const RAMA = 'refs/fabrica-remota/rama';
const LIMITE_MS = 30_000;
const MAX_ESCRITURAS = 5;

/**
 * Las llaves de un repositorio: referencias de git que se crean solo si no
 * existen y se renuevan solo si nadie las cambió. Es el servidor quien decide
 * quién gana, así que dos máquinas nunca tienen la misma.
 */
export const crearLlaves = ({ repositorio, rama, maquina, tiempos }: { repositorio: string; rama: string; maquina: string; tiempos: Tiempos }) => {
  const { venceMs, renuevaMs, ahora } = tiempos;
  const git = (argumentos: string[], entorno: Record<string, string> = {}) =>
    ejecutar('git', argumentos, repositorio, LIMITE_MS, { GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C', ...entorno });

  let commit = '';
  let llaves = new Map<string, Llave>();
  /** Desde cuándo se ve cada una con el mismo valor. Es el reloj de quien mira, no el de quien escribe. */
  const vistas = new Map<string, { valor: string; desde: number }>();

  // Una operación a la vez: leer mientras se escribe mostraría algo a medias.
  let fila: Promise<unknown> = Promise.resolve();
  const enFila = <T>(hacer: () => Promise<T>): Promise<T> => {
    const resultado = fila.then(hacer);
    fila = resultado.catch(() => {});
    return resultado;
  };

  const leer = async () => {
    await git(['fetch', '--quiet', '--prune', '--no-tags', '--no-write-fetch-head', '--refmap=', 'origin', `+refs/heads/${rama}:${RAMA}`, `+${REMOTAS}*:${VISTAS}*`]);
    const salida = await git(['for-each-ref', '--format=%(objectname) %(refname) %(contents:subject)', RAMA, VISTAS]);
    const cuando = ahora();
    const nuevas = new Map<string, Llave>();
    for (const linea of salida.split('\n').filter(Boolean)) {
      const [valor = '', ref = '', ...resto] = linea.split(' ');
      if (ref === RAMA) {
        commit = valor;
        continue;
      }
      const nombre = ref.slice(VISTAS.length);
      const antes = vistas.get(nombre);
      const desde = antes?.valor === valor ? antes.desde : cuando;
      vistas.set(nombre, { valor, desde });
      nuevas.set(nombre, { ...leerDuenio(resto.join(' ')), valor, desde, vencida: cuando - desde >= venceMs });
    }
    for (const nombre of vistas.keys()) if (!nuevas.has(nombre)) vistas.delete(nombre);
    llaves = nuevas;
  };

  const vacio = async () => {
    const carpeta = await mkdtemp(join(tmpdir(), 'fabrica-'));
    try {
      return (await git(['write-tree'], { GIT_INDEX_FILE: join(carpeta, 'indice') })).trim();
    } finally {
      await rm(carpeta, { recursive: true, force: true });
    }
  };
  let arbol: Promise<string> | null = null;

  /** Un commit vacío que dice de quién es. El número al azar lo hace distinto aunque diga lo mismo. */
  const firmar = async (duenio: Duenio) => {
    const quien = { GIT_AUTHOR_NAME: 'fabrica', GIT_AUTHOR_EMAIL: 'fabrica@localhost', GIT_COMMITTER_NAME: 'fabrica', GIT_COMMITTER_EMAIL: 'fabrica@localhost' };
    arbol ??= vacio();
    return (await git(['commit-tree', await arbol, '-m', JSON.stringify({ ...duenio, n: randomUUID() })], quien)).trim();
  };

  /** `--no-verify`: los tests que un repositorio corre al hacer push no tienen nada que ver con una llave. */
  const empujar = (cambios: { nombre: string; antes: string; nuevo: string }[]) =>
    git([
      'push', '--quiet', '--no-verify', '--atomic',
      ...cambios.map(({ nombre, antes }) => `--force-with-lease=${REMOTAS}${nombre}:${antes}`),
      'origin',
      ...cambios.map(({ nombre, nuevo }) => `${nuevo}:${REMOTAS}${nombre}`),
    ]);

  const esMia = (nombre: string, tarea: string) => {
    const llave = llaves.get(nombre);
    return llave?.maquina === maquina && llave.tarea === tarea;
  };

  return {
    commit: () => commit,
    ver: (nombre: string) => llaves.get(nombre),
    todas: () => llaves,
    esMia,
    leer: () => enFila(leer),

    /** Todas o ninguna. Devuelve la que lo impide, o null si ya son suyas. */
    tomar: (nombres: string[], duenio: Omit<Duenio, 'maquina'>) =>
      enFila(async (): Promise<Llave | null> => {
        const ajena = () => nombres.map((nombre) => llaves.get(nombre)).find((l) => l && !l.vencida && !(l.maquina === maquina && l.tarea === duenio.tarea)) ?? null;
        const ocupada = ajena();
        if (ocupada) return ocupada;
        const nuevo = await firmar({ ...duenio, maquina });
        const fallo = await empujar(nombres.map((nombre) => ({ nombre, antes: llaves.get(nombre)?.valor ?? '', nuevo }))).then(() => null, (error: Error) => error);
        // Lo que vale es lo que dice el servidor, también si la respuesta se perdió en el camino.
        await leer();
        if (nombres.every((nombre) => esMia(nombre, duenio.tarea))) return null;
        const quien = ajena();
        if (quien) return quien;
        throw fallo ?? new Error('El servidor aceptó las llaves, pero no las muestra.');
      }),

    /** Suelta las que ya no hacen falta y renueva las demás. Una por una: si perdió una, las otras siguen. */
    ordenar: (necesarias: () => Promise<Map<string, Omit<Duenio, 'maquina'>>>) =>
      enFila(async () => {
        await leer();
        const pedidas = await necesarias();
        let hubo = false;
        for (const [nombre, { valor, desde, vencida: _, ...duenio }] of [...llaves]) {
          if (duenio.maquina !== maquina) continue;
          const pedida = pedidas.get(nombre);
          const sirve = pedida?.tarea === duenio.tarea ? { ...pedida, maquina } : null;
          if (sirve && ahora() - desde < renuevaMs && mismo(sirve, duenio)) continue;
          hubo = true;
          await empujar([{ nombre, antes: valor, nuevo: sirve ? await firmar(sirve) : '' }]).catch(() => {});
        }
        if (hubo) await leer();
      }),

    /** Los archivos de una carpeta, o uno solo, tal como están en la rama de destino. */
    archivos: async (ruta: string) => {
      if (!commit) return [];
      const lista = (await git(['ls-tree', '-r', '-z', commit, '--', ruta])).split('\0').filter(Boolean);
      return Promise.all(
        lista.map(async (linea) => {
          const [datos = '', origen = ''] = linea.split('\t');
          return { origen, contenido: await git(['cat-file', 'blob', datos.split(' ')[2] ?? '']) };
        }),
      );
    },

    /**
     * Cambia archivos en la rama de destino con un commit propio, sin tocar el
     * checkout de nadie. Si otra persona se adelantó, lo rehace sobre lo suyo.
     */
    escribir: (mensaje: string, cambiar: () => Promise<Record<string, string>>) =>
      enFila(async () => {
        for (let intento = 1; ; intento += 1) {
          await leer();
          const carpeta = await mkdtemp(join(tmpdir(), 'fabrica-'));
          const indice = { GIT_INDEX_FILE: join(carpeta, 'indice') };
          const base = commit;
          try {
            await git(['read-tree', base], indice);
            for (const [ruta, contenido] of Object.entries(await cambiar())) {
              const archivo = join(carpeta, 'archivo');
              await writeFile(archivo, contenido);
              const objeto = (await git(['hash-object', '-w', '--no-filters', archivo])).trim();
              await git(['update-index', '--add', '--cacheinfo', `100644,${objeto},${ruta}`], indice);
            }
            const nuevo = (await git(['commit-tree', (await git(['write-tree'], indice)).trim(), '-p', base, '-m', mensaje])).trim();
            try {
              await git(['push', '--quiet', '--no-verify', 'origin', `${nuevo}:refs/heads/${rama}`]);
            } catch (error) {
              await leer();
              if (commit !== base && intento < MAX_ESCRITURAS) continue;
              throw error;
            }
            await leer();
            return;
          } finally {
            await rm(carpeta, { recursive: true, force: true });
          }
        }
      }),
  };
};

export type Llaves = ReturnType<typeof crearLlaves>;

const mismo = (a: Duenio, b: Duenio) => a.persona === b.persona && a.estado === b.estado && a.cuartos.join() === b.cuartos.join();

/** Una que no se entiende es de alguien igual: se respeta hasta que venza. */
const leerDuenio = (texto: string): Duenio => {
  let datos: Partial<Record<keyof Duenio, unknown>> = {};
  try {
    datos = JSON.parse(texto) as typeof datos;
  } catch {
    // Queda sin dueño conocido.
  }
  return {
    persona: String(datos.persona ?? ''),
    maquina: String(datos.maquina ?? ''),
    tarea: String(datos.tarea ?? ''),
    estado: String(datos.estado ?? ''),
    cuartos: Array.isArray(datos.cuartos) ? datos.cuartos.map(String) : [],
  };
};
