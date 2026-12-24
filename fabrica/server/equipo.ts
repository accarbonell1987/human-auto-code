import { createHash, randomBytes } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { terminada, type Corrida, type Proyecto, type Tarea, type VistaDeEquipo } from '../compartido/tipos.ts';
import { editarNota, leerNotas, nombreDeArchivo, tipoSiHay } from './conectores/obsidian.ts';
import type { CambioDeTarea, TareaNueva } from './conectores/tipos.ts';
import { git } from './copia.ts';
import { crearLlaves, TIEMPOS, type Duenio, type Llave, type Tiempos } from './llaves.ts';
import {
  ARCHIVO_DEL_EQUIPO,
  CARPETA_DE_TAREAS,
  cuartosPedidos,
  cuartosTocados,
  leerPlano,
  llevaUnaClave,
  PASILLO,
  planoNuevo,
  VERSION_DEL_EQUIPO,
  type Plano,
} from './plano.ts';

/** Lo que un pedido espera al servidor. Si tarda más, sigue por detrás y el tablero no se traba. */
const ESPERA_MS = 5000;
const INTEGRAR = 'integrar';

const deTarea = (id: string) => `tareas/${/^[\w-]{1,80}$/.test(id) ? id : createHash('sha256').update(id).digest('hex').slice(0, 16)}`;
const deCuarto = (id: string) => `llaves/${id}`;

/** Lo que necesita ahora el trabajo de esta fábrica sobre una tarea. */
export type Necesidad = { tarea: string; estado: string; cuartos: string[]; /** Tiene un agente o un control en marcha. */ conCuartos: boolean; turno: boolean };

/** Un proyecto de equipo: sus tareas, su plano y las llaves que lo reparten entre varias fábricas. */
export const crearEquipo = (
  proyecto: Pick<Proyecto, 'nombre' | 'carpeta' | 'rama' | 'persona'>,
  maquina: string,
  tiempos: Tiempos = TIEMPOS,
) => {
  const { persona } = proyecto;
  const llaves = crearLlaves({ repositorio: proyecto.carpeta, rama: proyecto.rama, maquina, tiempos });
  let plano: Plano | null = null;
  let tareas: Tarea[] = [];
  let avisos: string[] = [];
  let leido = '';
  let sinConexion = '';
  let errorDelPlano = '';
  let ultima = -Infinity;
  let enCurso: Promise<void> | null = null;
  /** Llaves recién tomadas por una tarea que todavía no quedó anotada. */
  const reservas = new Map<string, Necesidad>();

  const interpretar = async () => {
    if (llaves.commit() === leido) return;
    const [[equipo], notas] = await Promise.all([llaves.archivos(ARCHIVO_DEL_EQUIPO), llaves.archivos(CARPETA_DE_TAREAS)]);
    const lectura = leerNotas(notas.filter((n) => n.origen.endsWith('.md')).map((n) => ({ ...n, ruta: n.origen, creada: 0 })));
    tareas = lectura.notas.map(({ tarea }) => ({
      ...tarea,
      proyecto: proyecto.nombre,
      // Quién la hace lo dicen las llaves. En el archivo solo cuenta lo que decide una persona.
      estado: tarea.estado === 'Idea' || terminada(tarea) ? tarea.estado : 'Lista',
    }));
    avisos = lectura.avisos;
    try {
      if (!equipo) throw new Error(`Falta ${ARCHIVO_DEL_EQUIPO} en la rama ${proyecto.rama}.`);
      plano = leerPlano(equipo.contenido);
      errorDelPlano = '';
    } catch (error) {
      // Con el plano anterior se podría pedir una llave equivocada: no se toma nada hasta que lo arreglen.
      errorDelPlano = (error as Error).message;
    }
    leido = llaves.commit();
  };

  const nombrar = (id: string) => plano?.personas.find((p) => p.id === id)?.nombre || id || 'otra persona';
  const administra = (id = persona) => plano?.personas.some((p) => p.id === id && p.administra) ?? false;
  const administradores = () => plano?.personas.filter((p) => p.administra).map((p) => p.nombre).join(', ') ?? '';

  const error = () => {
    if (sinConexion) return sinConexion;
    if (errorDelPlano) return errorDelPlano;
    if (!plano) return 'Leyendo el proyecto.';
    if (plano.version > VERSION_DEL_EQUIPO) return 'El equipo usa una versión más nueva de la fábrica. Actualiza Human-Auto-Code para volver a tomar tareas.';
    if (!plano.personas.some((p) => p.id === persona)) return `${persona} no está en el equipo de este proyecto. Tiene que sumarte ${administradores()}.`;
    return '';
  };

  const nombresDe = ({ tarea, cuartos, conCuartos, turno }: Necesidad) => [
    deTarea(tarea),
    ...(conCuartos ? cuartos.map(deCuarto) : []),
    ...(turno ? [INTEGRAR] : []),
  ];
  const comoDuenio = ({ tarea, estado, cuartos }: Necesidad) => ({ persona, tarea, estado, cuartos });

  const ajena = (id: string) => {
    const llave = llaves.ver(deTarea(id));
    return llave && !llave.vencida && llave.maquina !== maquina ? llave : null;
  };

  const tomar = async (necesidad: Necesidad, nombres: string[]) => {
    reservas.set(necesidad.tarea, necesidad);
    try {
      const ocupada = await llaves.tomar(nombres, comoDuenio(necesidad));
      if (ocupada) reservas.delete(necesidad.tarea);
      return ocupada;
    } catch (fallo) {
      reservas.delete(necesidad.tarea);
      throw fallo;
    }
  };

  /** Por qué esta fábrica no puede tomar una tarea que está en Lista, o ''. */
  const impedimento = (tarea: Tarea) => {
    if (error()) return error();
    if (tarea.persona && tarea.persona !== persona) return 'Es para otra persona.';
    const desconocido = tarea.cuartos.find((c) => !plano?.cuartos.some(({ id }) => id === c));
    if (desconocido) return `"${desconocido}" no es un cuarto del plano.`;
    if (tarea.riesgo === 'Alto' && !administra(tarea.aprobo)) return `Es de riesgo Alto: tiene que pasarla a Lista ${administradores()}.`;
    return '';
  };

  const cambiarArchivo = (id: string, mensaje: string, cambio: (tarea: Tarea) => Record<string, string>) =>
    llaves.escribir(mensaje, async () => {
      await interpretar();
      const tarea = tareas.find((t) => t.id === id);
      const [archivo] = tarea ? await llaves.archivos(tarea.origen) : [];
      if (!tarea || !archivo) throw new Error('Esa tarea ya no existe.');
      return { [tarea.origen]: editarNota(archivo.contenido, { ...cambio(tarea), id }) };
    }).then(interpretar);

  /** El archivo de una tarea nueva. Los que ya se usan van en `usados`, que se completa con este. */
  const comoArchivo = (nueva: TareaNueva, id: string, usados: Set<string>): [string, string] => {
    const titulo = nombreDeArchivo(nueva.titulo);
    let origen = `${CARPETA_DE_TAREAS}${titulo}.md`;
    for (let n = 2; usados.has(origen.toLowerCase()); n += 1) origen = `${CARPETA_DE_TAREAS}${titulo} ${n}.md`;
    usados.add(origen.toLowerCase());
    const enlazar = (otra?: string) => {
      const tarea = tareas.find((t) => t.id === otra);
      return tarea ? `[[${basename(tarea.origen, '.md')}]]` : '';
    };
    const propiedades = {
      estado: nueva.estado,
      prioridad: nueva.prioridad,
      riesgo: nueva.riesgo,
      ...tipoSiHay(nueva.tipo),
      cuartos: nueva.cuartos ?? [],
      persona: nueva.persona ?? '',
      depende: enlazar(nueva.depende),
      ...(nueva.revision ? { revision: enlazar(nueva.revision) } : {}),
      aprobo: nueva.estado === 'Lista' ? persona : '',
      creada: new Date().toISOString(),
      id,
    };
    return [origen, `${editarNota('---\n---\n', propiedades)}\n${nueva.detalle.trim()}\n`];
  };
  const archivosUsados = () => new Set(tareas.map((t) => t.origen.toLowerCase()));
  const idNuevo = () => `t-${randomBytes(4).toString('hex')}`;

  return {
    persona,
    error,
    administra,
    administradores,
    impedimento,
    nombrar,
    /** Falso hasta la primera lectura: sin ella no se sabe si una tarea ya no está. */
    cargado: () => leido !== '',
    /** Para el agente: dónde trabaja. */
    carpetasDe: (cuartos: string[]) => (plano?.cuartos ?? []).filter((c) => cuartos.includes(c.id)).map((c) => `${c.id} (${c.carpetas.join(', ') || 'lo que no es de otro cuarto'})`),
    tareas: () => tareas,
    avisos: () => avisos.map((aviso) => `${proyecto.nombre}: ${aviso}`),
    cuartosPedidos: (tarea: Pick<Tarea, 'cuartos'>) => (plano ? cuartosPedidos(plano, tarea) : []),
    /** Quién la está haciendo en otra Mac. */
    ajena,
    esMia: (id: string) => llaves.esMia(deTarea(id), id),
    tieneCuartos: (id: string, cuartos: string[]) => cuartos.every((c) => llaves.esMia(deCuarto(c), id)),
    cuartosAjenos: () =>
      [...llaves.todas()].filter(([nombre, l]) => nombre.startsWith('llaves/') && !l.vencida && l.maquina !== maquina).map(([nombre]) => nombre.slice('llaves/'.length)),
    incluye: (commit: string) =>
      git(proyecto.carpeta, 'merge-base', '--is-ancestor', commit, llaves.commit()).then(() => true, () => false),

    vista: (): VistaDeEquipo => ({
      error: error(),
      personas: plano?.personas ?? [],
      cuartos: (plano?.cuartos ?? []).map(({ id, responde }) => {
        const llave = llaves.ver(deCuarto(id));
        return { id, responde: responde && nombrar(responde), tiene: llave && !llave.vencida ? nombrar(llave.persona) : '', tarea: llave?.tarea ?? '' };
      }),
    }),

    /** Lee el servidor, renueva lo que se está usando y suelta el resto. */
    latir: async (necesidades: () => Necesidad[], ya = false) => {
      if (!enCurso && (ya || tiempos.ahora() - ultima >= tiempos.cadaMs)) {
        enCurso = llaves
          .ordenar(async () => {
            await interpretar();
            const pedidas = new Map<string, Omit<Duenio, 'maquina'>>();
            for (const n of [...necesidades(), ...reservas.values()]) for (const nombre of nombresDe(n)) pedidas.set(nombre, comoDuenio(n));
            return pedidas;
          })
          .then(
            () => {
              sinConexion = '';
            },
            (fallo: Error) => {
              sinConexion = `Sin conexión con el repositorio: no se empieza ni se integra nada. ${fallo.message.trim().split('\n').at(-1)?.slice(0, 200)}`;
            },
          )
          .finally(() => {
            ultima = tiempos.ahora();
            enCurso = null;
          });
      }
      if (!enCurso) return;
      let reloj: NodeJS.Timeout | undefined;
      await Promise.race([enCurso, new Promise((seguir) => (reloj = setTimeout(seguir, ESPERA_MS)))]);
      clearTimeout(reloj);
    },

    /** La tarea y todos sus cuartos, o nada. Al terminar de anotarla hay que llamar a `anotada`. */
    tomarTarea: async (id: string, cuartos: string[], estado: string): Promise<Llave | null> => {
      const necesidad = { tarea: id, estado, cuartos, conCuartos: true, turno: false };
      const ocupada = await tomar(necesidad, nombresDe(necesidad));
      if (!ocupada) await interpretar();
      return ocupada;
    },
    anotada: (id: string) => void reservas.delete(id),

    cuartosTocados: (archivos: string[]) => (plano ? cuartosTocados(plano, archivos) : [PASILLO]),

    /** La llave de integrar, que es una sola. Lo que toca el pasillo pasa primero. */
    tomarTurno: async (id: string, cuartos: string[]): Promise<Llave | null> => {
      if (!cuartos.includes(PASILLO)) {
        await llaves.leer();
        const primero = [...llaves.todas()].find(([nombre, l]) => nombre.startsWith('tareas/') && !l.vencida && l.tarea !== id && l.estado === INTEGRAR && l.cuartos.includes(PASILLO));
        if (primero) return primero[1];
      }
      return llaves.tomar([INTEGRAR], { persona, tarea: id, estado: INTEGRAR, cuartos });
    },
    /** Justo antes de integrar: ¿sigue siendo suyo todo, según el servidor? */
    sigueSiendoMia: async (id: string, cuartos: string[]) => {
      await llaves.leer();
      return [deTarea(id), INTEGRAR, ...cuartos.map(deCuarto)].every((nombre) => llaves.esMia(nombre, id));
    },

    /** Primer uso: crea el equipo si el repositorio no tiene, o comprueba que la persona esté en él. */
    preparar: async () => {
      await llaves.leer();
      if ((await llaves.archivos(ARCHIVO_DEL_EQUIPO)).length === 0) {
        await llaves.escribir('chore(auto-code): crea el equipo de la fábrica [skip ci]', async (): Promise<Record<string, string>> =>
          (await llaves.archivos(ARCHIVO_DEL_EQUIPO)).length > 0 ? {} : { [ARCHIVO_DEL_EQUIPO]: planoNuevo(persona) },
        );
      }
      await interpretar();
      if (error()) throw new Error(error());
    },

    crear: async (nueva: TareaNueva): Promise<Tarea> => {
      const titulo = nombreDeArchivo(nueva.titulo);
      if (!titulo) throw new Error('La tarea necesita un título.');
      if (llevaUnaClave(`${nueva.titulo}\n${nueva.detalle}`)) throw new Error('El texto parece llevar una clave y lo leería todo el equipo. Quítala y vuelve a crearla.');
      const id = idNuevo();
      await llaves.escribir(`docs(tareas): agrega "${titulo}" [skip ci]`, async () => {
        await interpretar();
        return Object.fromEntries([comoArchivo(nueva, id, archivosUsados())]);
      });
      await interpretar();
      const creada = tareas.find((t) => t.id === id);
      if (!creada) throw new Error('La tarea se creó, pero no se pudo leer.');
      return creada;
    },

    cambiar: (id: string, cambio: Omit<CambioDeTarea, 'informe'>) =>
      cambiarArchivo(id, 'docs(tareas): cambia una tarea [skip ci]', () => ({ ...cambio, ...(cambio.estado === 'Lista' ? { aprobo: persona } : {}) })),

    /** Una revisión termina con un solo commit: su informe y lo que propone, en Idea. */
    entregarInforme: (id: string, informe: string, propuestas: TareaNueva[]) =>
      llaves.escribir('docs(tareas): agrega el informe de una revisión [skip ci]', async () => {
        await interpretar();
        const tarea = tareas.find((t) => t.id === id);
        const [archivo] = tarea ? await llaves.archivos(tarea.origen) : [];
        if (!tarea || !archivo) throw new Error('Esa tarea ya no existe.');
        const usados = archivosUsados();
        return Object.fromEntries([
          [tarea.origen, editarNota(archivo.contenido, { estado: 'Informe listo', id }, [], informe)],
          ...propuestas.map((nueva) => comoArchivo(nueva, idNuevo(), usados)),
        ]);
      }).then(interpretar),

    /**
     * La tarea queda Integrada en su propia rama. Así el estado entra a la rama
     * de destino junto con el cambio, y se deshace con él si hay que revertir.
     */
    cerrarArchivo: async (carpeta: string, id: string, cambios: Corrida['cambios']) => {
      const raiz = join(carpeta, CARPETA_DE_TAREAS);
      const nombres = (await readdir(raiz).catch(() => [])).filter((n) => n.endsWith('.md'));
      const archivos = await Promise.all(
        nombres.map(async (n) => ({ origen: `${CARPETA_DE_TAREAS}${n}`, ruta: join(raiz, n), creada: 0, contenido: await readFile(join(raiz, n), 'utf8') })),
      );
      const nota = leerNotas(archivos).notas.find(({ tarea }) => tarea.id === id);
      if (!nota) return;
      const { pr: _, ...propios } = { ...cambios, estado: 'Integrada' as const };
      if (Object.entries(propios).every(([clave, valor]) => nota.tarea[clave as keyof typeof propios] === valor)) return;
      await writeFile(nota.ruta, editarNota(await readFile(nota.ruta, 'utf8'), propios));
      await git(carpeta, 'commit', '--quiet', '--no-verify', '-m', 'docs(tareas): marca la tarea como integrada', '--', nota.tarea.origen);
    },
  };
};

export type Equipo = ReturnType<typeof crearEquipo>;
