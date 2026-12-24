import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';

import { base, git, quitarCopiaDePaso, ramaLibre } from './copia.ts';
import { ejecutar } from './ejecutar.ts';
import { CARPETA_DE_TAREAS } from './plano.ts';

/** Dónde vive la rama de destino, que decide cómo se integra. */
export type Destino = 'github' | 'remoto' | 'local';

/** Un repositorio puede correr sus pruebas al hacer push. */
const LIMITE_PUSH_MS = 30 * 60_000;

const push = (carpeta: string, ...argumentos: string[]) =>
  ejecutar('git', ['push', '--quiet', 'origin', ...argumentos], carpeta, LIMITE_PUSH_MS);

export type Lugar = { carpeta: string; repositorio: string; rama: string };

export const cabeza = async (carpeta: string, ref = 'HEAD') => (await git(carpeta, 'rev-parse', `${ref}^{commit}`)).trim();

const url = (repositorio: string) => git(repositorio, 'config', '--get', 'remote.origin.url').catch(() => '');

export const destinoDe = async (repositorio: string): Promise<Destino> => {
  const origen = await url(repositorio);
  return !origen ? 'local' : /[@/]github\.com[-\w]*[:/]/.test(origen) ? 'github' : 'remoto';
};

/** La punta actual de la rama de destino, recién traída si está en un servidor. */
export const destinoActual = async ({ repositorio, rama }: Lugar) => {
  if (await url(repositorio)) await git(repositorio, 'fetch', '--quiet', 'origin', rama);
  const ref = await base(repositorio, rama);
  if (!ref) throw new Error(`La rama ${rama} no existe en ${repositorio}.`);
  return cabeza(repositorio, ref);
};

const contiene = (carpeta: string, commit: string, dentroDe: string) =>
  git(carpeta, 'merge-base', '--is-ancestor', commit, dentroDe).then(
    () => true,
    () => false,
  );

/** ¿La rama de la tarea ya incluye todo lo que hay en la de destino? */
export const estaAlDia = async (lugar: Lugar) => contiene(lugar.carpeta, await destinoActual(lugar), 'HEAD');

/** Trae la rama de destino a la de la tarea. Devuelve los archivos en conflicto, sin dejar el merge a medias. */
export const ponerAlDia = async (lugar: Lugar): Promise<string[]> => {
  const { carpeta, rama } = lugar;
  const destino = await destinoActual(lugar);
  if (await contiene(carpeta, destino, 'HEAD')) return [];
  try {
    await git(carpeta, 'merge', '--no-edit', '-m', `Merge ${rama} into ${await ramaActual(carpeta)}`, destino);
    return [];
  } catch (error) {
    const conflictos = (await git(carpeta, 'diff', '--name-only', '--diff-filter=U')).split('\n').filter(Boolean);
    await git(carpeta, 'merge', '--abort').catch(() => {});
    if (conflictos.length === 0) throw error;
    return conflictos;
  }
};

/** ¿La puesta al día trajo cambios en algún archivo que también toca la tarea? */
export const seCruzan = async (carpeta: string, tarea: string, puestaAlDia: string) => {
  const destino = await cabeza(carpeta, `${puestaAlDia}^2`);
  const origen = (await git(carpeta, 'merge-base', tarea, destino)).trim();
  const cambiados = async (hasta: string) =>
    (await git(carpeta, 'diff', '--name-only', '--no-renames', '-z', origen, hasta)).split('\0').filter(Boolean);
  const [suyos, ajenos] = await Promise.all([cambiados(tarea), cambiados(destino)]);
  return suyos.some((archivo) => ajenos.includes(archivo));
};

/** Lo que cambia la tarea respecto de la rama de destino. */
export const archivosDe = async ({ carpeta, repositorio, rama }: Lugar) => {
  const origen = (await git(carpeta, 'merge-base', 'HEAD', (await base(repositorio, rama)) ?? rama)).trim();
  return (await git(carpeta, 'diff', '--name-only', '--no-renames', '-z', origen, 'HEAD')).split('\0').filter(Boolean);
};

/** ¿Entre dos commits solo cambiaron archivos de tareas? */
export const soloTareas = async (carpeta: string, desde: string, hasta: string) =>
  (await git(carpeta, 'diff', '--name-only', '--no-renames', '-z', desde, hasta)).split('\0').every((archivo) => !archivo || archivo.startsWith(CARPETA_DE_TAREAS));

const ramaActual = async (carpeta: string) => (await git(carpeta, 'branch', '--show-current')).trim();

/**
 * Un revisor no debería cambiar nada. Si dejó archivos, se descartan: la copia
 * es de la fábrica y estaba limpia justo antes de que empezara.
 */
export const restaurar = async (carpeta: string, commit: string) => {
  await git(carpeta, 'reset', '--quiet', '--hard', commit);
  await git(carpeta, 'clean', '-fdq');
};

/**
 * Mueve la rama de destino al commit nuevo, sin forzar nunca. Si no hay
 * servidor y la persona la tiene abierta, avanza su checkout sin pisar cambios.
 */
const avanzar = async ({ repositorio, rama }: Lugar, nuevo: string, anterior: string) => {
  if (await url(repositorio)) {
    await push(repositorio, `${nuevo}:refs/heads/${rama}`);
    await git(repositorio, 'fetch', '--quiet', 'origin', rama);
    return;
  }
  const copias = (await git(repositorio, 'worktree', 'list', '--porcelain')).split('\n\n');
  const abierta = copias.find((c) => c.split('\n').includes(`branch refs/heads/${rama}`));
  const carpeta = abierta && /^worktree (.*)$/m.exec(abierta)?.[1];
  if (carpeta) await git(carpeta, 'merge', '--quiet', '--ff-only', nuevo);
  else await git(repositorio, 'update-ref', `refs/heads/${rama}`, nuevo, anterior);
};

/** El merge, todavía sin publicar. La rama está al día, así que su contenido es el del commit aprobado. */
export const crearMerge = async (lugar: Lugar, commit: string, titulo: string) => {
  const destino = await destinoActual(lugar);
  const { carpeta } = lugar;
  if (!(await contiene(carpeta, destino, commit))) return null;
  const mensaje = `${titulo}\n\nMerge ${await ramaActual(carpeta)}`;
  return (await git(carpeta, 'commit-tree', `${commit}^{tree}`, '-p', destino, '-p', commit, '-m', mensaje)).trim();
};

export const publicarMerge = async (lugar: Lugar, merge: string) => avanzar(lugar, merge, await cabeza(lugar.carpeta, `${merge}^1`));

export const yaIntegrado = async (lugar: Lugar, merge: string) => contiene(lugar.carpeta, merge, await destinoActual(lugar));

/** Corre algo sobre la rama de destino tal como quedó y vuelve a la rama de la tarea. */
export const sobreDestino = async <T>(lugar: Lugar, hacer: (commit: string) => Promise<T>): Promise<T> => {
  const { carpeta } = lugar;
  const rama = await ramaActual(carpeta);
  const destino = await destinoActual(lugar);
  await git(carpeta, 'checkout', '--quiet', '--detach', destino);
  try {
    return await hacer(destino);
  } finally {
    await restaurar(carpeta, 'HEAD');
    if (rama) await git(carpeta, 'checkout', '--quiet', rama);
  }
};

/** El commit que ya deshizo este merge en la rama de destino, o ''. */
export const vueltaAtrasDe = async (lugar: Lugar, merge: string) => {
  const destino = await destinoActual(lugar);
  const filtro = `--grep=This reverts commit ${merge}`;
  return (await git(lugar.carpeta, 'log', '--format=%H', '--fixed-strings', filtro, `${merge}..${destino}`)).trim().split('\n')[0] ?? '';
};

/**
 * Deshace el merge en la rama de destino y deja el cambio en una rama nueva.
 * No sirve seguir en la anterior: git ya la da por integrada.
 */
export const revertir = async (lugar: Lugar, merge: string, tareaId: string) => {
  const { carpeta, repositorio } = lugar;
  const deshacer = async (commit: string) => {
    const padres = (await git(carpeta, 'rev-list', '--parents', '-n', '1', commit)).trim().split(' ').length - 1;
    await git(carpeta, 'revert', '--no-edit', ...(padres > 1 ? ['-m', '1'] : []), commit);
    return cabeza(carpeta);
  };
  const vuelta =
    (await vueltaAtrasDe(lugar, merge)) ||
    (await sobreDestino(lugar, async (destino) => {
      const nuevo = await deshacer(merge);
      await avanzar(lugar, nuevo, destino);
      return nuevo;
    }));
  const anterior = await ramaActual(carpeta);
  const rama = await ramaLibre(repositorio, tareaId);
  await git(carpeta, 'checkout', '--quiet', '--no-track', '-b', rama, vuelta);
  await deshacer(vuelta);
  await borrarRama(repositorio, anterior);
  return rama;
};

/** Solo ramas de la fábrica, que ya están integradas. Lo que no se pueda quitar no molesta. */
const borrarRama = async (repositorio: string, rama: string) => {
  if (!rama.startsWith('fabrica/')) return;
  await git(repositorio, 'branch', '-D', rama).catch(() => {});
  if (await url(repositorio)) await push(repositorio, '--delete', rama).catch(() => {});
};

/** Quita la copia y la rama de una tarea integrada. */
export const limpiar = async ({ carpeta, repositorio }: Lugar, rama: string) => {
  await git(repositorio, 'worktree', 'remove', carpeta).catch(() => {});
  await borrarRama(repositorio, rama);
};

/** Quita la copia y la rama de una tarea que no integra nada, con lo que haya quedado adentro. */
export const descartar = async ({ carpeta, repositorio }: Lugar, rama: string) => {
  await quitarCopiaDePaso(repositorio, carpeta);
  if (rama.startsWith('fabrica/')) await git(repositorio, 'branch', '-D', rama).catch(() => {});
};

type EstadoPr = {
  url: string;
  state: 'OPEN' | 'CLOSED' | 'MERGED';
  mergeCommit: { oid: string } | null;
  statusCheckRollup: { name?: string; context?: string; status?: string; conclusion?: string; state?: string }[];
};

export type Comprobaciones = { estado: 'ninguna' | 'pendientes' | 'bien' } | { estado: 'mal'; nombres: string[] };

export const leerComprobaciones = (lista: EstadoPr['statusCheckRollup']): Comprobaciones => {
  if (lista.length === 0) return { estado: 'ninguna' };
  const resultado = (c: (typeof lista)[number]) => c.state ?? (c.status === 'COMPLETED' ? c.conclusion : 'PENDING') ?? 'PENDING';
  const mal = lista.filter((c) => !['SUCCESS', 'NEUTRAL', 'SKIPPED', 'PENDING', 'EXPECTED'].includes(resultado(c)));
  if (mal.length > 0) return { estado: 'mal', nombres: mal.map((c) => c.name ?? c.context ?? 'sin nombre') };
  return { estado: lista.some((c) => ['PENDING', 'EXPECTED'].includes(resultado(c))) ? 'pendientes' : 'bien' };
};

/**
 * Con varias cuentas en `gh`, la activa cambia según en qué más trabaje la
 * persona. Cada repositorio usa la que puede escribir en él: primero la de su
 * dueño y después las demás. Sin una clara, decide `gh`.
 */
const crearCuentas = (gh: string) => {
  const conocidas = new Map<string, Record<string, string>>();
  const elegir = async (carpeta: string, repo: string) => {
    // Con una cuenta vencida `gh` termina con error, pero igual las informa a todas.
    const estado = await ejecutar(gh, ['auth', 'status', '--hostname', 'github.com'], carpeta).catch((error: Error) => error.message);
    const cuentas = [...new Set([...estado.matchAll(/ account (\S+)/g)].map(([, nombre = '']) => nombre))];
    if (cuentas.length < 2) return {};
    const duenio = repo.split('/')[0]?.toLowerCase();
    for (const cuenta of cuentas.sort((a, b) => Number(b.toLowerCase() === duenio) - Number(a.toLowerCase() === duenio))) {
      try {
        const entorno = { GH_TOKEN: (await ejecutar(gh, ['auth', 'token', '--hostname', 'github.com', '--user', cuenta], carpeta)).trim() };
        const puede = await ejecutar(gh, ['api', `repos/${repo}`, '--jq', '.permissions.push'], carpeta, undefined, entorno);
        if (puede.trim() === 'true') return entorno;
      } catch {
        // Esta cuenta venció o no ve el repositorio.
      }
    }
    return null;
  };
  return async (carpeta: string) => {
    const repo = /[@/]github\.com[-\w]*[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec((await url(carpeta)).trim())?.[1];
    if (!repo || process.env.GH_TOKEN) return {};
    const entorno = conocidas.get(repo) ?? (await elegir(carpeta, repo));
    if (entorno) conocidas.set(repo, entorno);
    return entorno ?? {};
  };
};

/** En GitHub se integra con un PR, así quedan las comprobaciones y el registro del repositorio. */
export const crearGithub = (gh = 'gh', { cadaMs = 10_000, graciaMs = 30_000, limiteMs = 45 * 60_000 } = {}) => {
  const cuentaDe = crearCuentas(gh);
  const pedir = async (argumentos: string[], carpeta: string) => ejecutar(gh, argumentos, carpeta, undefined, await cuentaDe(carpeta));
  const ver = async (carpeta: string, pr: string) =>
    JSON.parse(
      await pedir(['pr', 'view', pr, '--json', 'url,state,mergeCommit,statusCheckRollup'], carpeta),
    ) as EstadoPr;

  return {
    /** El usuario con el que se trabaja en este repositorio. */
    usuario: async (carpeta: string) => (await pedir(['api', 'user', '--jq', '.login'], carpeta)).trim().toLowerCase(),

    /** Sube la rama y abre su PR, o actualiza el que ya tiene. */
    async abrir({ carpeta, rama }: Lugar, titulo: string, cuerpo: string) {
      const propia = await ramaActual(carpeta);
      await push(carpeta, `HEAD:refs/heads/${propia}`);
      const abiertos = JSON.parse(
        await pedir(['pr', 'list', '--head', propia, '--base', rama, '--state', 'open', '--json', 'url'], carpeta),
      ) as { url: string }[];
      const [abierto] = abiertos;
      if (abierto) {
        await pedir(['pr', 'edit', abierto.url, '--body', cuerpo], carpeta);
        return abierto.url;
      }
      const salida = await pedir(['pr', 'create', '--head', propia, '--base', rama, '--title', titulo, '--body', cuerpo], carpeta);
      const direccion = /https:\/\/\S+\/pull\/\d+/.exec(salida)?.[0];
      if (!direccion) throw new Error(`GitHub no informó la dirección del PR: ${salida.trim().slice(0, 300)}`);
      return direccion;
    },

    /** Las comprobaciones tardan unos segundos en aparecer: recién después de la gracia se da por hecho que no hay. */
    async esperarComprobaciones(carpeta: string, pr: string, senal?: AbortSignal): Promise<string[]> {
      const inicio = Date.now();
      for (;;) {
        const actual = leerComprobaciones((await ver(carpeta, pr)).statusCheckRollup);
        const pasaron = Date.now() - inicio;
        if (actual.estado === 'mal') return actual.nombres;
        if (actual.estado === 'bien' || (actual.estado === 'ninguna' && pasaron >= graciaMs)) return [];
        if (pasaron > limiteMs) throw new Error(`Las comprobaciones del PR siguen sin terminar después de ${limiteMs / 60_000} minutos.`);
        await esperar(cadaMs, undefined, { ...(senal ? { signal: senal } : {}) });
      }
    },

    /** GitHub rechaza el merge si la rama ya no está en el commit aprobado. */
    async integrar(carpeta: string, pr: string, commit: string) {
      const permitido = JSON.parse(
        await pedir(['repo', 'view', '--json', 'mergeCommitAllowed,squashMergeAllowed'], carpeta),
      ) as { mergeCommitAllowed: boolean; squashMergeAllowed: boolean };
      const modo = permitido.mergeCommitAllowed ? '--merge' : '--squash';
      if (modo === '--squash' && !permitido.squashMergeAllowed) {
        throw new Error('El repositorio solo permite integrar con rebase, y así no se puede revertir de una vez.');
      }
      await pedir(['pr', 'merge', pr, modo, '--match-head-commit', commit], carpeta);
    },

    /** El commit con el que se integró el PR, o '' si sigue abierto. GitHub puede tardar en informarlo. */
    async mergeDe(carpeta: string, pr: string, intentos = 1) {
      for (let n = 1; ; n += 1) {
        const actual = await ver(carpeta, pr);
        const commit = actual.state === 'MERGED' ? (actual.mergeCommit?.oid ?? '') : '';
        if (commit || n >= intentos) return commit;
        await esperar(cadaMs);
      }
    },
  };
};

export type Github = ReturnType<typeof crearGithub>;

/** Si no hay un comando configurado, el que el repositorio ya usa. */
export const verificacionDe = async (carpeta: string) => {
  for (const guion of ['scripts/verify.sh', 'verify.sh']) if (existsSync(join(carpeta, guion))) return `./${guion}`;
  try {
    const { scripts = {} } = JSON.parse(await readFile(join(carpeta, 'package.json'), 'utf8')) as { scripts?: Record<string, string> };
    const gestor = existsSync(join(carpeta, 'pnpm-lock.yaml')) ? 'pnpm' : existsSync(join(carpeta, 'yarn.lock')) ? 'yarn' : 'npm';
    const nombre = ['verify', 'test'].find((n) => scripts[n] && !scripts[n].includes('no test specified'));
    return nombre ? `${gestor} run ${nombre}` : '';
  } catch {
    return '';
  }
};
