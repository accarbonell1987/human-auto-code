import type { Corrida, Entorno, Entrega, Proyecto } from '../compartido/tipos.ts';
import { git } from './copia.ts';

export const ENTORNOS: Entorno[] = ['desarrollo', 'produccion'];

/** Lo que se sabe de una tarea integrada por lo que hizo la fábrica. Sin `commit`, lo busca en sus revisiones. */
export const entregaDe = ({ revisiones, historial }: Corrida, commit = ''): Entrega => {
  const posterior = revisiones.findLast((r) => r.tipo === 'posterior' && r.aprobada);
  const entrega: Entrega = {
    commit: commit || (posterior?.commit ?? ''),
    cuando: commit ? Date.now() : (historial.at(-1)?.cuando ?? posterior?.cuando ?? 0),
  };
  for (const entorno of ENTORNOS) {
    const ultima = revisiones.findLast((r) => r.tipo === entorno);
    if (ultima?.aprobada) entrega[entorno] = ultima.cuando;
  }
  return entrega;
};

/** El primer commit del repositorio que nombra una respuesta, como {"version": "2026.01.31.1+0a1b2c3"}. */
const commitEn = async (texto: string, repositorio: string) => {
  for (const [posible] of texto.slice(0, 20_000).matchAll(/\b[0-9a-f]{7,40}\b/gi)) {
    const commit = await git(repositorio, 'rev-parse', '--verify', '--quiet', `${posible}^{commit}`).catch(() => '');
    if (commit) return commit.trim();
  }
  return '';
};

const leerCommit = async (direccion: string, { carpeta, rama }: Proyecto) => {
  const respuesta = await fetch(direccion, { signal: AbortSignal.timeout(10_000) }).catch(() => {
    throw new Error('No respondió.');
  });
  if (!respuesta.ok) throw new Error(`Respondió con el error ${respuesta.status}.`);
  const texto = await respuesta.text();
  const conocido = await commitEn(texto, carpeta);
  if (conocido) return conocido;
  // Puede ser un commit que todavía no se bajó.
  await git(carpeta, 'fetch', '--quiet', 'origin', rama).catch(() => {});
  const nuevo = await commitEn(texto, carpeta);
  if (!nuevo) throw new Error('Su respuesta no dice ningún commit de este repositorio.');
  return nuevo;
};

/**
 * Pregunta qué hay publicado en un entorno y devuelve cómo anotarlo: qué tareas
 * incluye ese commit. No cambia nada por su cuenta, porque tarda.
 */
export const mirarVersion = async (proyecto: Proyecto, entorno: Entorno, corridas: Corrida[]): Promise<() => void> => {
  const version = proyecto.versiones[entorno];
  try {
    const commit = await leerCommit(version.direccion, proyecto);
    const cambio = commit !== version.commit;
    // La primera vez no se sabe cuándo se subió: lo más cercano es la fecha de ese commit.
    const cuando = version.commit ? Date.now() : Number(await git(proyecto.carpeta, 'show', '-s', '--format=%ct', commit)) * 1000;
    const suyas = corridas.flatMap(({ proyectoId, entrega }) => (proyectoId === proyecto.id && entrega?.commit && (cambio || !entrega[entorno]) ? [entrega] : []));
    const incluidas = new Set<Entrega>();
    for (const entrega of suyas) {
      const esta = await git(proyecto.carpeta, 'merge-base', '--is-ancestor', entrega.commit, commit).then(() => true, () => false);
      if (esta) incluidas.add(entrega);
    }
    return () => {
      Object.assign(version, { commit, error: '' });
      for (const entrega of suyas) {
        // Si se volvió a una versión anterior, deja de estar subida.
        if (!incluidas.has(entrega)) delete entrega[entorno];
        else entrega[entorno] ??= Math.max(cuando, entrega.cuando);
      }
    };
  } catch (error) {
    return () => {
      version.error = (error as Error).message;
    };
  }
};
