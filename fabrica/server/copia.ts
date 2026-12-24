import { appendFile, mkdir, readFile, realpath, rm, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';

import { IDIOMAS } from '../compartido/idioma.ts';
import { crearPregunta, PRIORIDADES, RIESGOS, TIPOS, type Corrida, type Hallazgo, type Paso, type Pregunta, type Riesgo } from '../compartido/tipos.ts';
import { ejecutar } from './ejecutar.ts';

/** Lo que la fábrica y el agente se dicen, dentro de la copia de trabajo y fuera de git. */
const BUZON = '.auto-code/fabrica';
const PASOS: Paso[] = ['Contexto', 'Construir', 'Verificar'];

export const git = (carpeta: string, ...argumentos: string[]) => ejecutar('git', argumentos, carpeta);

const existe = async (ruta: string) => {
  try {
    await stat(ruta);
    return true;
  } catch {
    return false;
  }
};

export type Resultado =
  | { estado: 'listo'; resumen: string; paraElPr: Corrida['paraElPr']; riesgo: Riesgo | null; /** Solo los deja una tarea de Revisar. */ informe: string; hallazgos: Hallazgo[] }
  | { estado: 'pregunta'; pregunta: Pregunta }
  | null;

/** Devuelve la raíz real del repositorio, o falla con un motivo que se entienda. */
export const comprobarRepositorio = async (carpeta: string, rama: string) => {
  if (!isAbsolute(carpeta)) throw new Error('Escribe la ruta completa de la carpeta.');
  if (!(await existe(carpeta))) throw new Error(`La carpeta ${carpeta} no existe.`);
  let raiz: string;
  try {
    raiz = await realpath((await git(carpeta, 'rev-parse', '--show-toplevel')).trim());
  } catch {
    throw new Error(`${carpeta} no es un repositorio git.`);
  }
  if (!(await base(raiz, rama))) throw new Error(`La rama ${rama} no existe en ese repositorio.`);
  return raiz;
};

/** La rama de GitHub si existe; si no, la local. */
export const base = async (repositorio: string, rama: string) => {
  for (const ref of [`refs/remotes/origin/${rama}`, `refs/heads/${rama}`]) {
    try {
      await git(repositorio, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
      return ref;
    } catch {
      // Se prueba la siguiente.
    }
  }
  return null;
};

/**
 * Prepara una copia de trabajo (worktree) propia de la tarea. No toca el
 * checkout de la persona. Está dentro del repositorio para que Claude Code la
 * trate como parte de una carpeta en la que la persona ya confió.
 */
export const prepararCopia = async (repositorio: string, ramaBase: string, tareaId: string, ramaActual = '') => {
  const carpeta = join(repositorio, '.claude', 'worktrees', `fabrica-${tareaId}`);
  if (await existe(join(carpeta, '.git'))) {
    return { carpeta, rama: (await git(carpeta, 'branch', '--show-current')).trim() || ramaActual };
  }

  await ignorarEnLocal(repositorio);
  if ((await git(repositorio, 'remote')).split('\n').includes('origin')) {
    await git(repositorio, 'fetch', '--quiet', 'origin', ramaBase);
  }
  const origen = await base(repositorio, ramaBase);
  if (!origen) throw new Error(`La rama ${ramaBase} no existe en ${repositorio}.`);
  await mkdir(dirname(carpeta), { recursive: true });
  await git(repositorio, 'worktree', 'prune');
  const rama = ramaActual || (await ramaLibre(repositorio, tareaId));
  if ((await git(repositorio, 'branch', '--list', rama)).trim()) await git(repositorio, 'worktree', 'add', carpeta, rama);
  else await git(repositorio, 'worktree', 'add', '--no-track', '-b', rama, carpeta, origen);
  return { carpeta, rama };
};

/** Una tarea que se reabre no reutiliza la rama que ya se integró. */
export const ramaLibre = async (repositorio: string, tareaId: string) => {
  const ramas = (await git(repositorio, 'for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes/origin')).split('\n');
  for (let n = 1; ; n += 1) {
    const rama = n === 1 ? `fabrica/${tareaId}` : `fabrica/${tareaId}-${n}`;
    if (!ramas.includes(`refs/heads/${rama}`) && !ramas.includes(`refs/remotes/origin/${rama}`)) return rama;
  }
};

/** Excluye las carpetas de la fábrica sin modificar el .gitignore del proyecto. */
const ignorarEnLocal = async (repositorio: string) => {
  const comun = resolve(repositorio, (await git(repositorio, 'rev-parse', '--git-common-dir')).trim());
  const ruta = join(comun, 'info', 'exclude');
  const actual = (await existe(ruta)) ? await readFile(ruta, 'utf8') : '';
  const faltan = ['/.claude/worktrees/', '/.auto-code/'].filter((linea) => !actual.split(/\r?\n/).includes(linea));
  if (faltan.length === 0) return;
  await mkdir(dirname(ruta), { recursive: true });
  await appendFile(ruta, `${actual && !actual.endsWith('\n') ? '\n' : ''}${faltan.join('\n')}\n`);
};

export const vaciarBuzon = async (carpeta: string) => {
  await rm(join(carpeta, BUZON), { recursive: true, force: true });
  await mkdir(join(carpeta, BUZON), { recursive: true });
};

export const leerPaso = async (carpeta: string): Promise<Paso | null> => {
  try {
    const paso = (await readFile(join(carpeta, BUZON, 'paso.txt'), 'utf8')).trim();
    return PASOS.find((p) => p === paso) ?? null;
  } catch {
    return null;
  }
};

/** Los que no tienen título no se pueden proponer. Lo demás que falte o esté mal toma un valor prudente. */
const leerHallazgos = (valor: unknown): Hallazgo[] =>
  (Array.isArray(valor) ? valor : []).flatMap((h: unknown) => {
    const { titulo, detalle, tipo, riesgo, prioridad, cuartos, seguridad } = (typeof h === 'object' && h ? h : {}) as Record<string, unknown>;
    const nombre = String(titulo ?? '').trim();
    if (!nombre) return [];
    return [{
      titulo: nombre,
      detalle: String(detalle ?? '').trim(),
      tipo: TIPOS.find((t) => t === tipo && t !== 'Revisar') ?? 'Automático',
      riesgo: RIESGOS.find((r) => r === riesgo) ?? 'Medio',
      prioridad: PRIORIDADES.find((p) => p === prioridad) ?? 'Media',
      cuartos: Array.isArray(cuartos) ? cuartos.map(String) : [],
      seguridad: seguridad === true,
    }];
  });

/** Lo que dejó el agente al terminar. Un archivo ausente o mal escrito cuenta como nada. */
export const leerResultado = async (carpeta: string): Promise<Resultado> => {
  try {
    const datos = JSON.parse(await readFile(join(carpeta, BUZON, 'resultado.json'), 'utf8')) as Record<string, unknown>;
    if (datos.estado === 'listo') {
      const riesgo = RIESGOS.find((r) => r === datos.riesgo) ?? null;
      const texto = String(datos.resumenPr ?? '').trim();
      const idioma = IDIOMAS.find((i) => i === datos.idiomaPr);
      const informe = (await readFile(join(carpeta, BUZON, 'informe.md'), 'utf8').catch(() => '')).trim();
      return {
        estado: 'listo',
        resumen: String(datos.resumen ?? '').trim(),
        paraElPr: texto && idioma ? { texto, idioma } : null,
        riesgo,
        informe,
        hallazgos: leerHallazgos(datos.hallazgos),
      };
    }
    const texto = String(datos.pregunta ?? '').trim();
    if (datos.estado !== 'pregunta' || !texto) return null;
    const opciones = (Array.isArray(datos.opciones) ? datos.opciones : [])
      .map((o: unknown) => {
        const { texto: nombre, efecto } = (typeof o === 'object' && o ? o : { texto: o }) as Record<string, unknown>;
        return { texto: String(nombre ?? '').trim(), efecto: String(efecto ?? '').trim() };
      })
      .filter((o) => o.texto)
      .slice(0, 4);
    return { estado: 'pregunta', pregunta: crearPregunta(texto, opciones, String(datos.motivo ?? '').trim()) };
  } catch {
    return null;
  }
};

/** Motivo por el que el trabajo no está entregado, o '' si lo está. */
export const faltaEntregar = async (carpeta: string, repositorio: string, ramaBase: string) => {
  if ((await git(carpeta, 'status', '--porcelain')).trim()) return 'Quedan cambios sin commit.';
  const origen = await base(repositorio, ramaBase);
  const commits = Number(await git(carpeta, 'rev-list', '--count', `${origen}..HEAD`));
  return commits > 0 ? '' : 'La rama no tiene ningún commit nuevo.';
};

/** Copias de trabajo de paso, junto a las de las tareas. Si quedó una de antes, se reemplaza. */
export const crearCopiaDePaso = async (repositorio: string, nombre: string, commit: string) => {
  const carpeta = join(repositorio, '.claude', 'worktrees', nombre);
  await ignorarEnLocal(repositorio);
  await quitarCopiaDePaso(repositorio, carpeta);
  await git(repositorio, 'worktree', 'add', '--quiet', '--detach', carpeta, commit);
  return carpeta;
};

export const quitarCopiaDePaso = async (repositorio: string, carpeta: string) => {
  await git(repositorio, 'worktree', 'remove', '--force', carpeta).catch(() => {});
  await rm(carpeta, { recursive: true, force: true }).catch(() => {});
  await git(repositorio, 'worktree', 'prune');
};

/** Para correr algo sobre la rama de destino sin tocar el checkout de la persona. */
export const enCopiaDescartable = async <T>(repositorio: string, hacer: (carpeta: string) => Promise<T>): Promise<T> => {
  const carpeta = await crearCopiaDePaso(repositorio, 'fabrica-produccion', 'HEAD');
  try {
    return await hacer(carpeta);
  } finally {
    await quitarCopiaDePaso(repositorio, carpeta);
  }
};
