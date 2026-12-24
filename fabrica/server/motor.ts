import { basename } from 'node:path';

import { mostrar, traducir, type Idioma } from '../compartido/idioma.ts';
import { acabada, crearPregunta, PRIORIDADES, RIESGOS, terminada, type Corrida, type Entorno, type EnVivo, type Instantanea, type Pregunta, type Proyecto, type Tarea, type Tramo } from '../compartido/tipos.ts';
import type { Agentes, Sesion } from './agentes.ts';
import { controlNuevo, despliegueNuevo, versionesNuevas, type Almacen } from './almacen.ts';
import { nombreDeArchivo, sinAcentos } from './conectores/obsidian.ts';
import { proyectoDe, siguientes, type Reparto, type Turno } from './cola.ts';
import type { CambioDeTarea, FuenteDeTareas, TareaNueva } from './conectores/tipos.ts';
import { controlar, copiaDe, REINTENTAR, type Permisos, type Salida } from './control.ts';
import { comprobarRepositorio, enCopiaDescartable, faltaEntregar, git, leerPaso, leerResultado, prepararCopia, vaciarBuzon, type Resultado } from './copia.ts';
import { medirCambios } from './enVivo.ts';
import { ENTORNOS, mirarVersion } from './entregas.ts';
import { crearEquipo, type Equipo, type Necesidad } from './equipo.ts';
import { descartar, destinoActual, destinoDe, verificacionDe, type Github } from './integrar.ts';
import { enIdioma, mensajeCorregir, mensajeDecision, mensajeInicial, mensajeRespuesta, mensajeRevisar, mensajeSeguir, OTRA_VEZ_EL_INFORME } from './mensajes.ts';
import { TIEMPOS, type Llave, type Tiempos } from './llaves.ts';
import { esUsuario, llevaUnaClave } from './plano.ts';
import { firmar, leerReceta, type Produccion } from './produccion.ts';
import type { Revisores } from './revisores.ts';

/** Veces que se insiste cuando la sesión termina sin un resultado válido. */
const MAX_SIN_RESULTADO = 2;
/** Veces que el control devuelve un cambio antes de preguntar. */
const MAX_INTENTOS = 5;
/** Margen para que una sesión recién lanzada aparezca en la lista. */
const ESPERA_ARRANQUE_MS = 30_000;
/** Una sesión quieta y sin resultado puede estar esperando algo en segundo plano; pasado esto, no. */
const MAX_QUIETA_MS = 10 * 60_000;

/** Cuántas tareas propone como máximo una revisión. */
const MAX_PROPUESTAS = 10;

/** Cada cuánto se mide lo que va gastando un agente en marcha: lee conversaciones enteras. */
const CADA_MEDIDA_MS = 60_000;

/** Cada cuánto se pregunta qué hay publicado. */
const CADA_VERSION_MS = 5 * 60_000;

export type Motor = ReturnType<typeof crearMotor>;

type Opciones = {
  almacen: Almacen;
  agentes: Agentes;
  revisores: Revisores;
  github: Github;
  produccion: Produccion;
  /** Se vuelve a pedir cada vez: la bóveda puede cambiar. */
  fuente: () => FuenteDeTareas | null;
  prepararBoveda: (ruta: string, proyectos: string[]) => Promise<void>;
  /** Cuánto espera una respuesta antes de llegar al agente, para poder deshacerla. */
  graciaMs?: number;
  /** Cuánto espera antes de cada reintento si el control se detiene por algo de afuera. Después pregunta. */
  reintentosMs?: number[];
  /** Los de las llaves de los proyectos de equipo. */
  tiempos?: Partial<Tiempos>;
  alCambiar?: () => void;
};

export type ProyectoNuevo = Omit<Proyecto, 'id' | 'pausado' | 'despliegue' | 'versiones'> & {
  despliegue: Pick<Proyecto['despliegue'], 'alIntegrar' | 'documento'>;
};

export class Rechazo extends Error {}

/** Estados en los que la fábrica tiene la tarea entre manos. */
const ACTIVAS: Corrida['estado'][] = ['trabajando', 'pregunta', 'control', 'retenida'];

const estadoEsperado = (corrida: Corrida) =>
  corrida.estado === 'pregunta' && !corrida.respuesta ? 'Necesita tu decisión' : 'En curso';

/** Mientras tanto nadie más puede trabajar en sus cuartos. */
const EN_MARCHA: Corrida['estado'][] = ['lanzando', 'trabajando', 'control'];

const TRAMO: Partial<Record<Corrida['estado'], Tramo['tipo']>> = {
  lanzando: 'agente',
  trabajando: 'agente',
  control: 'control',
  pregunta: 'espera',
};

/** Cierra el tramo abierto si la tarea cambió de manos y abre el nuevo. */
const marcarTramo = (corrida: Corrida) => {
  const tipo = corrida.estado === 'pregunta' && corrida.respuesta ? undefined : TRAMO[corrida.estado];
  const ultimo = corrida.tramos.at(-1);
  const abierto = ultimo && ultimo.hasta === undefined ? ultimo : null;
  if (abierto?.tipo === tipo) return;
  const ahora = Date.now();
  if (abierto) abierto.hasta = ahora;
  if (tipo) corrida.tramos.push({ tipo, desde: ahora });
};

/** El día de esta máquina, como 2026-01-31. */
const hoy = () => new Date().toLocaleDateString('sv');

const mensaje = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const crearMotor = ({ almacen, agentes, revisores, github, produccion, fuente, prepararBoveda, graciaMs = 0, reintentosMs = [], tiempos, alCambiar = () => {} }: Opciones) => {
  const { datos } = almacen;
  let tareas: Tarea[] = [];
  let avisos: string[] = [];
  let bovedaError = '';
  let ultima = '';
  let enVivo: Record<string, EnVivo> = {};

  const equipos = new Map<string, Equipo>();
  const abrirEquipo = (proyecto: Proyecto) => crearEquipo(proyecto, datos.maquina, { ...TIEMPOS, ...tiempos });
  const equipoDe = (proyectoId: string | undefined) => {
    const proyecto = datos.proyectos.find((p) => p.id === proyectoId);
    if (proyecto?.fuente !== 'repositorio') return null;
    const equipo = equipos.get(proyecto.id) ?? abrirEquipo(proyecto);
    equipos.set(proyecto.id, equipo);
    return equipo;
  };
  const equipoDeTarea = (tarea: Tarea) => equipoDe(corridaDe(tarea.id)?.proyectoId ?? proyectoDe(tarea, datos.proyectos)?.id);
  const deEquipo = () => datos.proyectos.flatMap((proyecto) => {
    const equipo = equipoDe(proyecto.id);
    return equipo ? [{ proyecto, equipo }] : [];
  });
  /** Controles que esperan una llave. Mientras esperan cuartos no retienen ninguno: así dos tareas no se traban entre sí. */
  const esperando = new Map<string, 'cuartos' | 'turno'>();
  const conTurno = new Set<string>();

  /** Controles en marcha. Tardan minutos, así que corren fuera del ciclo. */
  const controles = new Map<string, { freno: AbortController; firme: boolean; desde: number; fin: Promise<void> }>();

  // Una operación a la vez: el ciclo y los pedidos del tablero tocan los mismos datos.
  let cola: Promise<unknown> = Promise.resolve();
  const enOrden = <T>(tarea: () => Promise<T>): Promise<T> => {
    const resultado = cola.then(tarea);
    cola = resultado.catch(() => {});
    return resultado;
  };

  const instantanea = (): Instantanea => ({
    idioma: datos.idioma,
    boveda: datos.boveda,
    bovedaError,
    pausada: datos.pausada,
    limite: datos.limite,
    proyectos: datos.proyectos,
    tareas,
    corridas: datos.corridas,
    consumoDeHoy: datos.consumoPorDia[hoy()] ?? {},
    enVivo,
    equipos: Object.fromEntries(deEquipo().map(({ proyecto, equipo }) => [proyecto.id, equipo.vista()])),
    avisos,
  });

  const publicar = async () => {
    datos.corridas.forEach(marcarTramo);
    const actual = JSON.stringify([instantanea(), datos.porEscribir]);
    if (actual === ultima) return;
    ultima = actual;
    await almacen.guardar();
    alCambiar();
  };

  /** Cuándo respondió la persona cada pregunta. */
  const respondidas = new Map<string, number>();
  const enGracia = (tareaId: string) => Date.now() - (respondidas.get(tareaId) ?? 0) < graciaMs;

  const corridaDe = (tareaId: string) => datos.corridas.find((c) => c.tareaId === tareaId) ?? null;
  const proyectoDeCorrida = (corrida: Corrida) => datos.proyectos.find((p) => p.id === corrida.proyectoId) ?? null;

  /** Deja el cambio anotado; se escribe en la nota cuando no haya riesgo de pisar a nadie. */
  const anotar = (tareaId: string, cambio: CambioDeTarea, texto = '') => {
    const corrida = corridaDe(tareaId);
    if (equipoDe(corrida?.proyectoId) && corrida) {
      // El archivo de un equipo no lleva la cuenta de cómo va: cada commit ahí le llegaría a todos.
      const { estado: _, persona: __, ...propios } = cambio;
      Object.assign(corrida.cambios, propios);
      if (texto) corrida.historial.push({ cuando: Date.now(), texto });
      Object.assign(tareas.find((t) => t.id === tareaId) ?? {}, cambio);
      return;
    }
    const pendiente = (datos.porEscribir[tareaId] ??= { cambio: {}, registro: [] });
    Object.assign(pendiente.cambio, cambio);
    const registro = { cuando: Date.now(), texto };
    if (texto) {
      pendiente.registro.push(registro);
      corrida?.historial.push(registro);
    }
    const tarea = tareas.find((t) => t.id === tareaId);
    if (tarea) Object.assign(tarea, cambio);
  };

  const escribirPendientes = async (origen: FuenteDeTareas) => {
    for (const [id, { cambio, registro }] of Object.entries(datos.porEscribir)) {
      try {
        const enSuIdioma = registro.map((r) => ({ ...r, texto: mostrar(datos.idioma, r.texto) }));
        if (await origen.cambiar(id, cambio, enSuIdioma)) delete datos.porEscribir[id];
      } catch (error) {
        // La nota ya no está o no se puede editar: insistir no lo arregla.
        delete datos.porEscribir[id];
        avisos.push(`No se pudo actualizar la nota de la tarea ${id}: ${mensaje(error)}`);
      }
    }
  };

  const detener = async (corrida: Corrida) => {
    if (!corrida.agente) return;
    try {
      await agentes.detener(corrida.agente);
    } catch {
      // Ya no estaba en marcha.
    }
  };

  const preguntar = (corrida: Corrida, pregunta: Pregunta) => {
    corrida.estado = 'pregunta';
    corrida.pregunta = pregunta;
    corrida.respuesta = '';
    corrida.sinResultado = 0;
    anotar(corrida.tareaId, { estado: 'Necesita tu decisión' }, `Pregunta: ${pregunta.texto}`);
  };

  /** Lo que todavía se puede hacer en un proyecto, sin contar una de sus tareas. */
  const abiertasDe = (proyecto: Proyecto, menos: string) => tareas.filter((t) => t.id !== menos && !terminada(t) && proyectoDe(t, datos.proyectos) === proyecto);

  const primerMensaje = (tarea: Tarea, proyecto: Proyecto, { tipo, rama, cuartos }: Corrida) => {
    const equipo = equipoDe(proyecto.id);
    if (tipo !== 'Revisar') return mensajeInicial({ ...tarea, tipo }, proyecto, rama, equipo?.carpetasDe(cuartos));
    const abiertas = abiertasDe(proyecto, tarea.id).map((t) => t.titulo);
    return mensajeRevisar(tarea, proyecto, abiertas, equipo?.carpetasDe(equipo.cuartosPedidos({ cuartos: [] })));
  };

  const empezar = async ({ tarea, proyecto, corrida: anterior }: Turno, cuartos: string[] = []) => {
    const reabierta = anterior !== null && acabada(anterior);
    if (reabierta) datos.corridas = datos.corridas.filter((c) => c !== anterior);
    const previa = reabierta ? null : anterior;
    const corrida: Corrida = previa ?? {
      tareaId: tarea.id,
      proyectoId: proyecto.id,
      estado: 'lanzando',
      paso: 'Contexto',
      carpeta: '',
      rama: '',
      agente: '',
      sesion: '',
      pregunta: null,
      respuesta: '',
      decisiones: [],
      resumen: '',
      sinResultado: 0,
      desde: 0,
      historial: anterior?.historial ?? [],
      ...controlNuevo(),
      tipo: tarea.tipo,
      tramos: anterior?.tramos ?? [],
    };
    if (!previa) datos.corridas.push(corrida);
    corrida.cuartos = cuartos;
    const { respuesta, pregunta } = corrida;
    const delControl = corrida.paso === 'Control';
    if (delControl && respuesta && (respuesta === REINTENTAR || corrida.integracion)) {
      Object.assign(corrida, { estado: 'control', pregunta: null, respuesta: '', intentos: 0 });
      anotar(tarea.id, { estado: 'En curso' }, `Respondiste: ${respuesta}`);
      return;
    }
    corrida.estado = 'lanzando';
    await publicar();
    try {
      Object.assign(corrida, await prepararCopia(proyecto.carpeta, proyecto.rama, tarea.id, corrida.rama));
      const texto = !corrida.sesion
        ? primerMensaje(tarea, proyecto, corrida) + (respuesta ? `\n\nAviso de la persona: ${respuesta}` : '')
        : respuesta
          ? delControl
            ? mensajeDecision(pregunta?.texto ?? '', respuesta, corrida.rama)
            : mensajeRespuesta(respuesta)
          : mensajeSeguir('El trabajo estuvo en pausa.');
      await lanzar(corrida, texto);
      if (pregunta && respuesta && respuesta !== REINTENTAR) corrida.decisiones.push({ pregunta: pregunta.texto, respuesta });
      corrida.pregunta = null;
      corrida.respuesta = '';
      corrida.intentos = 0;
      anotar(
        tarea.id,
        { estado: 'En curso' },
        respuesta ? `Respondiste: ${respuesta}` : previa ? 'Retomada.' : `Empezada en la rama ${corrida.rama}.`,
      );
    } catch (error) {
      preguntar(corrida, crearPregunta(`No se pudo iniciar el agente: ${mensaje(error)}`, ['Volver a intentar']));
    }
  };

  const lanzar = async (corrida: Corrida, texto: string) => {
    await detener(corrida);
    await vaciarBuzon(corrida.carpeta);
    corrida.agente = await agentes.lanzar({
      carpeta: corrida.carpeta,
      nombre: `fabrica-${corrida.tareaId}`,
      mensaje: texto + (corrida.tipo === 'Revisar' && corrida.sesion ? OTRA_VEZ_EL_INFORME : '') + enIdioma(datos.idioma),
      modelo: corrida.tipo === 'Revisar' || tareas.find((t) => t.id === corrida.tareaId)?.riesgo === 'Alto' ? 'opus' : 'sonnet',
      ...(corrida.sesion ? { sesion: corrida.sesion } : {}),
    });
    corrida.estado = 'trabajando';
    corrida.paso = 'Contexto';
    corrida.desde = Date.now();
  };

  /** Desde cuándo está quieta cada sesión que dice seguir trabajando. */
  const quietas = new Map<string, number>();

  const terminoEnSilencio = async (corrida: Corrida, sesion: Sesion) => {
    if (!sesion.quieta) {
      quietas.delete(sesion.id);
      return false;
    }
    const desde = quietas.get(sesion.id);
    if (desde === undefined) {
      quietas.set(sesion.id, Date.now());
      return false;
    }
    if (!(await leerResultado(corrida.carpeta)) && Date.now() - desde < MAX_QUIETA_MS) return false;
    quietas.delete(sesion.id);
    return true;
  };

  const seguir = async (corrida: Corrida, sesiones: Sesion[]) => {
    const sesion = sesiones.find((s) => s.id === corrida.agente);
    if (!sesion && Date.now() - corrida.desde < ESPERA_ARRANQUE_MS) return;
    if (sesion?.sesion) corrida.sesion = sesion.sesion;
    corrida.paso = (await leerPaso(corrida.carpeta)) ?? corrida.paso;
    if (sesion?.estado === 'trabajando') {
      if (!(await terminoEnSilencio(corrida, sesion))) return;
      await detener(corrida);
    }

    // Claude también queda "bloqueada" si terminó el turno con una pregunta en la
    // conversación: solo hay algo que destrabar cuando dice qué espera.
    if (sesion?.estado === 'bloqueada' && sesion.espera && !(await leerResultado(corrida.carpeta))) {
      await detener(corrida);
      preguntar(corrida, crearPregunta(`El agente se detuvo a esperar un permiso o un dato (${sesion.espera}). Para verlo: claude logs ${sesion.id}`, ['Sigue sin eso, por otro camino']));
      return;
    }

    const proyecto = proyectoDeCorrida(corrida);
    const resultado = await leerResultado(corrida.carpeta);
    if (resultado?.estado === 'pregunta') return preguntar(corrida, resultado.pregunta);

    const revisa = corrida.tipo === 'Revisar';
    const falta =
      !resultado || !proyecto
        ? 'La sesión terminó sin dejar un resultado.'
        : !revisa
          ? await faltaEntregar(corrida.carpeta, proyecto.carpeta, proyecto.rama)
          : resultado.informe
            ? ''
            : 'Falta el informe.';
    if (resultado && proyecto && revisa && !falta) {
      // Si no se pudo guardar, el resultado sigue en la copia y se intenta de nuevo en el próximo ciclo.
      return entregarInforme(corrida, proyecto, resultado).catch((error: unknown) => {
        avisos.push(`No se pudo guardar el informe de "${tareas.find((t) => t.id === corrida.tareaId)?.titulo ?? ''}". ${mensaje(error)}`);
      });
    }
    if (resultado && !falta) {
      corrida.estado = 'control';
      corrida.paso = 'Control';
      corrida.resumen = resultado.resumen;
      corrida.paraElPr = resultado.paraElPr;
      await medir(corrida).catch(() => {});
      corrida.sinResultado = 0;
      anotar(corrida.tareaId, {}, `Terminada. Empieza el control: ${resultado.resumen}`);
      // El agente puede subir el riesgo por lo que ve en su cambio, nunca bajarlo.
      const riesgo = tareas.find((t) => t.id === corrida.tareaId)?.riesgo;
      if (riesgo && resultado.riesgo && RIESGOS.indexOf(resultado.riesgo) > RIESGOS.indexOf(riesgo)) {
        anotar(corrida.tareaId, { riesgo: resultado.riesgo }, `El riesgo sube a ${resultado.riesgo} por lo que toca el cambio.`);
      }
      return;
    }

    corrida.sinResultado += 1;
    if (corrida.sinResultado > MAX_SIN_RESULTADO || !corrida.sesion) {
      preguntar(corrida, crearPregunta(`El agente se detuvo sin terminar. ${falta} Su trabajo sigue en la rama ${corrida.rama}.`, ['Volver a intentar']));
      return;
    }
    try {
      await lanzar(corrida, mensajeSeguir(falta));
    } catch (error) {
      preguntar(corrida, crearPregunta(`No se pudo retomar el agente: ${mensaje(error)}`, ['Volver a intentar']));
    }
  };

  /** Una revisión termina acá: el informe queda en su tarea y cada hallazgo, como una Idea. No integra nada. */
  const entregarInforme = async (corrida: Corrida, proyecto: Proyecto, { resumen, informe, hallazgos }: Extract<Resultado, { estado: 'listo' }>) => {
    const tarea = tareas.find((t) => t.id === corrida.tareaId);
    if (!tarea) return;
    const equipo = equipoDe(proyecto.id);
    // Lo que va al repositorio de un equipo lo lee más gente: ahí no va cómo atacar el producto ni una clave.
    const reservados = equipo ? hallazgos.filter((h) => h.seguridad || llevaUnaClave(`${h.titulo}\n${h.detalle}`)) : [];
    const comparable = (titulo: string) => sinAcentos(nombreDeArchivo(titulo));
    const vistas = new Set(['', ...abiertasDe(proyecto, tarea.id).map((t) => comparable(t.titulo))]);
    const cuartos = equipo?.vista().cuartos.map((c) => c.id) ?? [];
    const propuestas = hallazgos
      .toSorted((a, b) => PRIORIDADES.indexOf(a.prioridad) - PRIORIDADES.indexOf(b.prioridad))
      .filter((h) => {
        const clave = comparable(h.titulo);
        if (reservados.includes(h) || vistas.has(clave)) return false;
        vistas.add(clave);
        return true;
      })
      .slice(0, MAX_PROPUESTAS)
      .map(({ seguridad: _, ...h }): TareaNueva => ({ ...h, proyecto: proyecto.nombre, estado: 'Idea', revision: tarea.id, cuartos: h.cuartos.filter((c) => cuartos.includes(c)) }));

    if (equipo) {
      const publicable = !llevaUnaClave(informe) && !reservados.some((h) => informe.includes(h.titulo));
      if (!publicable) reservados.push({ titulo: 'Informe completo', detalle: informe, tipo: 'Automático', riesgo: 'Alto', prioridad: 'Alta', cuartos: [], seguridad: true });
      const suyo = publicable ? informe : traducir(datos.idioma, 'El informe tenía datos que no van en el repositorio. Lo tiene {0}.', equipo.nombrar(equipo.persona));
      await equipo.entregarInforme(tarea.id, suyo, propuestas);
      Object.assign(tarea, { estado: 'Informe listo', informe: suyo });
    } else {
      const origen = exigirFuente();
      for (const propuesta of propuestas) tareas.push(await origen.crear(propuesta));
    }
    const { rama } = corrida;
    Object.assign(corrida, { estado: 'informada', resumen, reservados, sinLeer: true, sinResultado: 0, rama: '' });
    anotar(tarea.id, equipo ? {} : { estado: 'Informe listo', informe }, `Informe listo. Tareas propuestas: ${propuestas.length}. ${resumen}`);
    await medir(corrida).catch(() => {});
    await detener(corrida);
    // Ya está todo guardado: una copia que no se pudo borrar solo ocupa lugar.
    await descartar({ carpeta: corrida.carpeta, repositorio: proyecto.carpeta, rama: proyecto.rama }, rama).catch(() => {});
  };

  /** Cuándo se midió por última vez el consumo de cada tarea. */
  const medidas = new Map<string, number>();

  const medir = async (corrida: Corrida) => {
    const sesiones = [corrida.sesion, ...corrida.revisiones.map((r) => r.sesion)].filter(Boolean);
    const antes = corrida.consumo;
    const ahora = await revisores.consumo(sesiones);
    corrida.consumo = ahora;
    const dia = (datos.consumoPorDia[hoy()] ??= {});
    const suma = (dia[corrida.proyectoId] ??= { entrada: 0, cache: 0, salida: 0 });
    // Si Claude borró una conversación vieja, el total baja: eso no es gasto de hoy.
    for (const clave of ['entrada', 'cache', 'salida'] as const) suma[clave] += Math.max(0, ahora[clave] - antes[clave]);
    medidas.set(corrida.tareaId, Date.now());
  };

  /** Fallas seguidas de cada control, y desde cuándo se puede volver a intentar. */
  const tropiezos = new Map<string, { veces: number; desde: number }>();

  /** Una red caída o un servicio lento no necesitan a la persona. */
  const tropezar = (corrida: Corrida, error: unknown): Salida => {
    const { veces } = tropiezos.get(corrida.tareaId) ?? { veces: 0 };
    const espera = reintentosMs[veces];
    if (espera === undefined) {
      tropiezos.delete(corrida.tareaId);
      return { tipo: 'preguntar', pregunta: crearPregunta(`El control se detuvo. ${mensaje(error)}`, [REINTENTAR]) };
    }
    tropiezos.set(corrida.tareaId, { veces: veces + 1, desde: Date.now() + espera });
    return { tipo: 'reintentar', motivo: mensaje(error) };
  };

  /** Uno por repositorio: si dos se integran a la vez, uno tiene que revisarse de nuevo. Primero el que quedó a medias. */
  const iniciarControles = () => {
    const lugar = (corrida: Corrida) => proyectoDeCorrida(corrida)?.grupo || corrida.proyectoId;
    const ocupados = new Set(datos.corridas.filter((c) => controles.has(c.tareaId)).map(lugar));
    const listas = datos.corridas.filter((c) => c.estado === 'control' && (tropiezos.get(c.tareaId)?.desde ?? 0) <= Date.now());
    for (const corrida of listas.sort((a, b) => Number(b.integracion !== null) - Number(a.integracion !== null))) {
      const proyecto = proyectoDeCorrida(corrida);
      if (!proyecto || proyecto.pausado || ocupados.has(lugar(corrida)) || equipoDe(proyecto.id)?.error()) continue;
      ocupados.add(lugar(corrida));
      iniciarControl(corrida, proyecto);
    }
  };

  const quienTiene = (equipo: Equipo, { persona, tarea }: Llave) => {
    const titulo = equipo.tareas().find((t) => t.id === tarea)?.titulo;
    return titulo ? `${equipo.nombrar(persona)}, con "${titulo}"` : equipo.nombrar(persona);
  };

  /** Las llaves que pide el control de una tarea de equipo. */
  const permisosDe = (corrida: Corrida): Permisos | null => {
    const equipo = equipoDe(corrida.proyectoId);
    if (!equipo) return null;
    const id = corrida.tareaId;
    return {
      cerrarArchivo: (carpeta) => equipo.cerrarArchivo(carpeta, id, corrida.cambios),
      cuartos: async (archivos) => {
        const todos = [...new Set([...corrida.cuartos, ...equipo.cuartosTocados(archivos)])];
        if (equipo.esMia(id) && equipo.tieneCuartos(id, todos)) {
          corrida.cuartos = todos;
          return '';
        }
        const ocupada = await equipo.tomarTarea(id, todos, 'control');
        corrida.cuartos = todos;
        equipo.anotada(id);
        if (!ocupada) {
          esperando.delete(id);
          return '';
        }
        esperando.set(id, 'cuartos');
        return `Espera una llave que tiene ${quienTiene(equipo, ocupada)}.`;
      },
      turno: async () => {
        const ocupada = await equipo.tomarTurno(id, corrida.cuartos);
        if (ocupada) {
          esperando.set(id, 'turno');
          return `Espera su turno para integrar. Ahora pasa ${quienTiene(equipo, ocupada)}.`;
        }
        esperando.delete(id);
        conTurno.add(id);
        return '';
      },
      siguen: () => equipo.sigueSiendoMia(id, corrida.cuartos),
    };
  };

  /** Lo que esta fábrica necesita seguir teniendo en un proyecto de equipo. */
  const necesidadesDe = (proyectoId: string, equipo: Equipo): Necesidad[] =>
    datos.corridas.flatMap((c) => {
      if (c.proyectoId !== proyectoId || acabada(c)) return [];
      const tarea = equipo.tareas().find((t) => t.id === c.tareaId);
      // Si la persona la soltó, la pasó a otra o la dejó en Idea, queda para el equipo.
      if (c.estado === 'pausada' && (tarea?.estado !== 'Lista' || (tarea.persona && tarea.persona !== equipo.persona))) return [];
      const espera = esperando.get(c.tareaId);
      return [{
        tarea: c.tareaId,
        cuartos: c.cuartos,
        estado: c.estado === 'control' && (espera === 'turno' || conTurno.has(c.tareaId)) ? 'integrar' : c.estado,
        conCuartos: EN_MARCHA.includes(c.estado) && espera !== 'cuartos',
        turno: conTurno.has(c.tareaId) || c.integracion !== null,
      }];
    });

  const latir = ({ proyecto, equipo }: { proyecto: Proyecto; equipo: Equipo }, ya = false) => equipo.latir(() => necesidadesDe(proyecto.id, equipo), ya);

  /** Las tareas de los equipos como las ve esta persona: el archivo, las llaves y lo que hace esta fábrica. */
  const leerEquipos = async () => {
    const todas: Tarea[] = [];
    for (const { proyecto, equipo } of deEquipo()) {
      await latir({ proyecto, equipo });
      avisos.push(...equipo.avisos());
      if (equipo.error()) avisos.push(`${proyecto.nombre}: ${equipo.error()}`);
      for (const original of equipo.tareas()) {
        const tarea = { ...original };
        const corrida = corridaDe(tarea.id);
        if (corrida?.estado === 'integrada') {
          // La lectura puede ser de justo antes de integrar.
          if (tarea.estado !== 'Integrada' && corrida.entrega && !(await equipo.incluye(corrida.entrega.commit))) tarea.estado = 'Integrada';
        } else if (corrida && corrida.estado !== 'informada' && terminada(tarea) && !ACTIVAS.includes(corrida.estado)) {
          // La terminó otra persona. La copia de trabajo queda en el disco.
          datos.corridas = datos.corridas.filter((c) => c !== corrida);
        } else if (corrida && ACTIVAS.includes(corrida.estado)) {
          await cuidar(corrida, tarea, equipo);
        }
        const ajena = equipo.ajena(tarea.id);
        if (ajena && tarea.estado === 'Lista' && !(corrida && ACTIVAS.includes(corrida.estado))) Object.assign(tarea, { estado: 'En curso', tiene: equipo.nombrar(ajena.persona) });
        if (tarea.estado === 'Lista' && !corrida && !tarea.persona) {
          const motivo = equipo.error() ? '' : equipo.impedimento(tarea);
          if (motivo) avisos.push(`${proyecto.nombre}, "${tarea.titulo}": ${motivo}`);
        }
        todas.push(tarea);
      }
    }
    return todas;
  };

  /** Una tarea en marcha se detiene si ya no es de esta fábrica; si no, muestra cómo va. */
  const cuidar = async (corrida: Corrida, tarea: Tarea, equipo: Equipo) => {
    let motivo = '';
    if (tarea.estado !== 'Lista') motivo = `Detenida: la pasaste a ${tarea.estado}.`;
    else if (tarea.persona && tarea.persona !== equipo.persona) motivo = `Detenida: ahora es para ${equipo.nombrar(tarea.persona)}.`;
    else if (!equipo.error() && (!equipo.esMia(tarea.id) || (corrida.estado === 'trabajando' && !equipo.tieneCuartos(tarea.id, corrida.cuartos)))) {
      const ajena = equipo.ajena(tarea.id);
      motivo = ajena ? `Detenida: su llave venció y la tomó ${equipo.nombrar(ajena.persona)}.` : 'Detenida: perdió su llave.';
    }
    if (motivo && (await soltar(corrida, motivo))) return;
    Object.assign(tarea, corrida.cambios, { estado: estadoEsperado(corrida) });
  };

  /** Revisar no cambia nada: no le cierra ningún cuarto a nadie. */
  const cuartosDe = (equipo: Equipo, tarea: Tarea) => (tarea.tipo === 'Revisar' ? [] : equipo.cuartosPedidos(tarea));

  const reparto: Reparto = {
    cuartos: (tarea, proyecto) => {
      const equipo = equipoDe(proyecto.id);
      return equipo ? cuartosDe(equipo, tarea) : null;
    },
    tomable: (tarea, proyecto) => {
      const equipo = equipoDe(proyecto.id);
      // Vale lo que aprobó el equipo: el riesgo que suba el agente pide más revisiones, no otro permiso.
      return !equipo?.impedimento(equipo.tareas().find((t) => t.id === tarea.id) ?? tarea);
    },
    ajenos: (proyecto) => equipoDe(proyecto.id)?.cuartosAjenos() ?? [],
  };

  /** En un proyecto de equipo primero se consiguen las llaves. Si otra Mac se adelantó, la tarea espera al próximo ciclo. */
  const empezarConLlaves = async (turno: Turno) => {
    const equipo = equipoDe(turno.proyecto.id);
    if (!equipo) return empezar(turno);
    const { tarea, corrida } = turno;
    const viva = corrida && !acabada(corrida) ? corrida : null;
    const cuartos = viva?.cuartos.length ? viva.cuartos : cuartosDe(equipo, { ...tarea, tipo: viva?.tipo ?? tarea.tipo });
    try {
      if (await equipo.tomarTarea(tarea.id, cuartos, 'trabajando')) return;
      // Al tomarla se leyó de nuevo: pudo cambiar o terminarse mientras tanto.
      const actual = equipo.tareas().find((t) => t.id === tarea.id);
      if (actual?.estado === 'Lista' && !equipo.impedimento(actual)) await empezar({ ...turno, tarea: { ...actual, ...corrida?.cambios } }, cuartos);
    } catch (error) {
      avisos.push(`${turno.proyecto.nombre}: no se pudo tomar la llave de "${tarea.titulo}". ${mensaje(error)}`);
    } finally {
      equipo.anotada(tarea.id);
    }
  };

  const iniciarControl = (corrida: Corrida, proyecto: Proyecto) => {
    const freno = new AbortController();
    const control = { freno, firme: false, desde: Date.now(), fin: Promise.resolve() };
    const guardar = () => enOrden(publicar);
    controles.set(corrida.tareaId, control);
    control.fin = controlar({
      corrida,
      proyecto,
      idioma: () => datos.idioma,
      tarea: () => {
        const tarea = tareas.find((t) => t.id === corrida.tareaId);
        if (!tarea) throw new Error('La nota de la tarea ya no está.');
        return tarea;
      },
      revisores,
      github,
      produccion,
      permisos: permisosDe(corrida),
      senal: freno.signal,
      sinVueltaAtras: () => {
        control.firme = true;
      },
      contar: (texto, pr) => {
        anotar(corrida.tareaId, pr === undefined ? {} : { pr }, texto);
        return guardar();
      },
      hacer: (actividad) => {
        corrida.actividad = actividad;
        control.desde = Date.now();
        return guardar();
      },
    })
      .catch((error: unknown): Salida | null =>
        freno.signal.aborted
          ? null
          : tropezar(corrida, error),
      )
      .then((salida) =>
        enOrden(async () => {
          controles.delete(corrida.tareaId);
          conTurno.delete(corrida.tareaId);
          corrida.actividad = '';
          await medir(corrida).catch(() => {});
          if (salida && corrida.estado === 'control') await cerrarControl(corrida, salida);
          await publicar();
          // Otra Mac puede estar esperando esta llave.
          const proyecto = proyectoDeCorrida(corrida);
          const equipo = equipoDe(proyecto?.id);
          if (proyecto && equipo) await latir({ proyecto, equipo }, true);
        }),
      )
      .catch((error: unknown) => console.error('No se pudo cerrar el control:', error));
  };

  const cerrarControl = async (corrida: Corrida, salida: Salida) => {
    if (salida.tipo === 'reintentar') return anotar(corrida.tareaId, {}, `El control se detuvo y se reintenta solo. ${salida.motivo}`);
    if (salida.tipo === 'esperar') {
      tropiezos.set(corrida.tareaId, { veces: 0, desde: Date.now() + (tiempos?.cadaMs ?? TIEMPOS.cadaMs) });
      if (corrida.historial.at(-1)?.texto !== salida.motivo) anotar(corrida.tareaId, {}, salida.motivo);
      corrida.actividad = salida.motivo;
      return;
    }
    tropiezos.delete(corrida.tareaId);
    esperando.delete(corrida.tareaId);
    switch (salida.tipo) {
      case 'preguntar':
        return preguntar(corrida, salida.pregunta);
      case 'retenida':
        corrida.estado = 'retenida';
        return anotar(corrida.tareaId, {}, `Aprobada, sin integrar: hacerlo la publica. ${salida.motivo}`);
      case 'integrada':
        corrida.estado = 'integrada';
        await detener(corrida);
        return anotar(corrida.tareaId, { estado: 'Integrada' }, 'Integrada y verificada.');
      case 'corregir':
    }
    corrida.intentos += 1;
    if (corrida.intentos >= MAX_INTENTOS) {
      return preguntar(corrida, crearPregunta(`El control devolvió esta tarea ${corrida.intentos} veces. La última: ${salida.motivo} El detalle está en la tarea. ¿Qué hacemos?`, ['Sigue intentando, con otro enfoque']));
    }
    anotar(corrida.tareaId, {}, `Vuelve al agente (${corrida.intentos} de ${MAX_INTENTOS}). ${salida.motivo}`);
    try {
      await lanzar(corrida, mensajeCorregir(salida.motivo, salida.informe, corrida.rama));
    } catch (error) {
      preguntar(corrida, crearPregunta(`No se pudo retomar el agente: ${mensaje(error)}`, [REINTENTAR]));
    }
  };

  const pruebas = new Map<string, Promise<void>>();

  /** Las que esperaban por producción se vuelven a controlar; lo ya aprobado no se repite. */
  const soltarRetenidas = (proyectoId: string) => {
    for (const c of datos.corridas) if (c.estado === 'retenida' && c.proyectoId === proyectoId) c.estado = 'control';
  };

  const probarCopia = async (proyecto: Proyecto) => {
    const { despliegue } = proyecto;
    let texto = '';
    let firma = '';
    try {
      firma = await enCopiaDescartable(proyecto.carpeta, async (carpeta) => {
        const commit = await destinoActual({ carpeta, repositorio: proyecto.carpeta, rama: proyecto.rama });
        const receta = await leerReceta(carpeta, commit, despliegue.alIntegrar);
        if (!receta) throw new Error('Falta docs/auto-code/produccion.json en la rama de destino.');
        await git(carpeta, 'checkout', '--quiet', '--detach', commit);
        const hacer = (actividad: string) => {
          despliegue.prueba.texto = actividad;
          return enOrden(publicar);
        };
        const anterior = await produccion.version({ carpeta, proyecto, commit, hacer }, receta);
        const { fallo } = await produccion.respaldar({ carpeta, proyecto, commit, anterior, hacer }, receta);
        if (fallo) throw new Error(`${fallo.motivo} ${fallo.informe.slice(-500)}`);
        return firmar(carpeta, commit);
      });
    } catch (error) {
      texto = mensaje(error);
    }
    await enOrden(async () => {
      despliegue.prueba = { enCurso: false, texto };
      if (firma) {
        Object.assign(despliegue, { produccion: 'permitida', firma });
        soltarRetenidas(proyecto.id);
      }
      await publicar();
    });
  };

  /** Una integración ya empezada no se corta: termina o se revierte. */
  const frenarControl = (corrida: Corrida) => {
    const control = controles.get(corrida.tareaId);
    if (control?.firme) return false;
    control?.freno.abort(new Error('Interrumpido.'));
    return true;
  };

  /** Deja una tarea empezada, sin perder su trabajo. Devuelve false si ya no se puede. */
  const soltar = async (corrida: Corrida, texto: string) => {
    if (!frenarControl(corrida)) return false;
    await detener(corrida);
    corrida.estado = 'pausada';
    corrida.historial.push({ cuando: Date.now(), texto });
    return true;
  };

  /** Si la persona cambió el estado en Obsidian, gana lo que ella hizo. */
  const atenderCambiosDeLaPersona = async () => {
    for (const corrida of datos.corridas) {
      if (datos.porEscribir[corrida.tareaId]) continue;
      const equipo = equipoDe(corrida.proyectoId);
      if (equipo && (!equipo.cargado() || tareas.some((t) => t.id === corrida.tareaId))) continue;
      const tarea = tareas.find((t) => t.id === corrida.tareaId);
      if (!ACTIVAS.includes(corrida.estado) || tarea?.estado === estadoEsperado(corrida)) continue;
      if (!tarea || tarea.estado === 'Idea' || terminada(tarea)) {
        await soltar(corrida, tarea ? `Detenida: la pasaste a ${tarea.estado}.` : 'Detenida: su nota ya no está.');
      } else {
        anotar(corrida.tareaId, { estado: estadoEsperado(corrida) });
      }
    }
  };

  /** La fábrica se cerró a mitad de un lanzamiento: adopta la sesión si llegó a existir. */
  const recuperar = async (corrida: Corrida, sesiones: Sesion[]) => {
    const sesion = corrida.carpeta ? sesiones.findLast((s) => s.carpeta === corrida.carpeta) : undefined;
    if (sesion) {
      corrida.agente = sesion.id;
      corrida.sesion = sesion.sesion;
      corrida.estado = 'trabajando';
    } else {
      corrida.estado = 'pausada';
      const tarea = tareas.find((t) => t.id === corrida.tareaId);
      if (tarea?.estado === 'Necesita tu decisión') anotar(corrida.tareaId, { estado: 'En curso' });
    }
  };

  /** Lo último que hizo el agente o cualquiera de sus revisores. */
  const mirarTodas = async (corrida: Corrida, desde: number) => {
    const carpetas = corrida.estado === 'control' ? (['evaluador', 'revisor', 'abuso'] as const).map((r) => copiaDe(corrida.carpeta, r)) : [corrida.carpeta];
    const acciones = await Promise.all(carpetas.map((carpeta) => agentes.mirar(carpeta, desde)));
    return acciones.reduce((a, b) => ((b?.cuando ?? 0) > (a?.cuando ?? 0) ? b : a), null);
  };

  /** Es solo para mostrar: si no se puede leer, el trabajo sigue igual. */
  const observar = async () => {
    const vistas = await Promise.all(
      datos.corridas.map(async (corrida): Promise<[string, EnVivo] | null> => {
        const proyecto = proyectoDeCorrida(corrida);
        const desde = corrida.estado === 'trabajando' ? corrida.desde : controles.get(corrida.tareaId)?.desde;
        if (!proyecto || !desde) return null;
        try {
          const [accion, cambios] = await Promise.all([
            mirarTodas(corrida, desde),
            medirCambios(corrida.carpeta, proyecto.carpeta, proyecto.rama),
          ]);
          return [corrida.tareaId, { desde, accion, ...cambios }];
        } catch {
          return null;
        }
      }),
    );
    enVivo = Object.fromEntries(vistas.filter((v) => v !== null));
  };

  let versionesDesde = 0;
  let versiones: Promise<void> | null = null;

  /** Va aparte del ciclo: un servidor lento no frena el trabajo. */
  const mirarVersiones = async () => {
    for (const proyecto of [...datos.proyectos]) {
      for (const entorno of ENTORNOS) {
        const { direccion } = proyecto.versiones[entorno];
        if (!direccion) continue;
        const anotarla = await mirarVersion(proyecto, entorno, datos.corridas);
        await enOrden(async () => {
          // Mientras respondía pudo cambiar la dirección.
          if (proyecto.versiones[entorno].direccion === direccion) anotarla();
          await publicar();
        });
      }
    }
  };

  const ciclo = () =>
    enOrden(async () => {
      const origen = fuente();
      if (!origen && deEquipo().length === 0) return publicar();
      avisos = [];
      try {
        const lista = { tareas: [] as Tarea[], avisos: [] as string[] };
        if (origen) {
          await escribirPendientes(origen);
          Object.assign(lista, await origen.listar());
        }
        const suyas = lista.tareas.filter((tarea) => {
          const proyecto = proyectoDe(tarea, datos.proyectos);
          if (proyecto?.fuente !== 'repositorio') return true;
          if (tarea.estado === 'Lista') lista.avisos.push(`${tarea.origen}: ${proyecto.nombre} es un proyecto de equipo y sus tareas van en su repositorio.`);
          return false;
        });
        for (const tarea of suyas) Object.assign(tarea, datos.porEscribir[tarea.id]?.cambio);
        avisos.push(...lista.avisos);
        tareas = [...suyas, ...(await leerEquipos())];
        for (const tarea of tareas) {
          if (tarea.estado === 'Lista' && !proyectoDe(tarea, datos.proyectos)) {
            avisos.push(`${tarea.origen}: está en Lista, pero el proyecto "${tarea.proyecto}" no está registrado.`);
          }
        }
        bovedaError = '';
      } catch (error) {
        // Sin fuente no se decide nada: los agentes en marcha siguen por su cuenta.
        bovedaError = `No se pudo leer la bóveda: ${mensaje(error)}`;
        return publicar();
      }

      await atenderCambiosDeLaPersona();
      if (datos.corridas.some((c) => c.estado === 'trabajando' || c.estado === 'lanzando')) {
        try {
          const sesiones = await agentes.listar();
          for (const corrida of datos.corridas) {
            if (corrida.estado === 'lanzando') await recuperar(corrida, sesiones);
            else if (corrida.estado === 'trabajando') await seguir(corrida, sesiones);
          }
        } catch (error) {
          avisos.push(`No se pudo consultar a los agentes: ${mensaje(error)}`);
        }
      }
      if (!datos.pausada) {
        const listas = datos.corridas.filter((c) => !enGracia(c.tareaId));
        for (const turno of siguientes(tareas, listas, datos.proyectos, datos.limite, reparto)) await empezarConLlaves(turno);
        iniciarControles();
      }
      if (!versiones && Date.now() - versionesDesde > CADA_VERSION_MS) {
        versionesDesde = Date.now();
        versiones = mirarVersiones()
          .catch((error: unknown) => console.error('No se pudo mirar qué hay publicado:', error))
          .finally(() => {
            versiones = null;
          });
      }
      await observar();
      for (const corrida of datos.corridas) {
        const ultimaVez = medidas.get(corrida.tareaId) ?? corrida.desde;
        if (corrida.estado === 'trabajando' && corrida.sesion && Date.now() - ultimaVez > CADA_MEDIDA_MS) await medir(corrida).catch(() => {});
      }
      await publicar();
    });

  const pausarCorridas = async (filtro: (corrida: Corrida) => boolean) => {
    for (const corrida of datos.corridas) {
      if (corrida.estado === 'control' && filtro(corrida)) frenarControl(corrida);
      if (corrida.estado !== 'trabajando' || !filtro(corrida)) continue;
      await detener(corrida);
      corrida.estado = 'pausada';
      anotar(corrida.tareaId, {}, 'En pausa. La copia de trabajo se conserva.');
    }
  };

  /** Lo que está en Lista se construye y se integra solo: lo de riesgo Alto lo decide quien administra. */
  const exigirPermiso = (equipo: Equipo, riesgo: Tarea['riesgo']) => {
    if (equipo.error()) throw new Rechazo(equipo.error());
    if (riesgo === 'Alto' && !equipo.administra()) throw new Rechazo(`Una tarea de riesgo Alto solo la pasa a Lista ${equipo.administradores()}. Déjala como Idea.`);
  };

  const escribirEnEquipo = <T>(hacer: () => Promise<T>) =>
    hacer().catch((error: unknown) => {
      const texto = mensaje(error);
      throw new Rechazo(/protected branch|GH006|GH013/i.test(texto) ? 'La rama de destino no acepta cambios directos, y ahí viven las tareas del equipo. Permite que el equipo suba a docs/auto-code/, o agrega la tarea con un PR.' : texto);
    });

  /** En un equipo el archivo guarda solo lo que decide una persona. */
  const cambiarEnEquipo = async (equipo: Equipo, tarea: Tarea, cambio: CambioDeTarea) => {
    const corrida = corridaDe(tarea.id);
    const mia = corrida && ACTIVAS.includes(corrida.estado) ? corrida : null;
    if (cambio.estado === 'Lista' || (cambio.riesgo && tarea.riesgo === 'Alto')) exigirPermiso(equipo, tarea.riesgo);
    if (cambio.riesgo === 'Alto' && tarea.estado === 'Lista') exigirPermiso(equipo, 'Alto');
    if (mia && cambio.estado === undefined && cambio.persona === undefined) return anotar(tarea.id, cambio);
    await escribirEnEquipo(() => equipo.cambiar(tarea.id, cambio));
    Object.assign(tarea, cambio);
  };

  const exigirFuente = () => {
    const origen = fuente();
    if (!origen) throw new Rechazo('Primero elige dónde va la bóveda de Obsidian.');
    return origen;
  };

  /** En un equipo cada fábrica es de una persona, que se nombra con su usuario de GitHub. */
  const identificar = async (escrita: string, carpeta: string) => {
    if ((await destinoDe(carpeta)) === 'local') throw new Rechazo('Un proyecto de equipo necesita un repositorio compartido, con un remoto llamado origin.');
    const persona = (escrita || (await github.usuario(carpeta).catch(() => ''))).replace(/^@/, '').toLowerCase();
    if (!esUsuario(persona)) throw new Rechazo('Escribe tu usuario de GitHub.');
    return persona;
  };

  const exigirProyecto = (id: string) => {
    const proyecto = datos.proyectos.find((p) => p.id === id);
    if (!proyecto) throw new Rechazo('Ese proyecto no está registrado.');
    return proyecto;
  };

  return {
    instantanea,
    ciclo,

    elegirBoveda: (ruta: string) =>
      enOrden(async () => {
        if (datos.corridas.some((c) => !acabada(c))) {
          throw new Rechazo('Hay tareas empezadas en la bóveda actual. Termínalas antes de cambiarla.');
        }
        await prepararBoveda(ruta, datos.proyectos.map((p) => p.nombre));
        datos.boveda = ruta;
        await publicar();
      }),

    registrarProyecto: (nuevo: ProyectoNuevo) =>
      enOrden(async () => {
        const carpeta = await comprobarRepositorio(nuevo.carpeta, nuevo.rama).catch((error: unknown) => {
          throw new Rechazo(mensaje(error));
        });
        const nombre = nuevo.nombre || basename(carpeta);
        const repetido = datos.proyectos.find(
          (p) => p.carpeta === carpeta || p.nombre.toLowerCase() === nombre.toLowerCase(),
        );
        if (repetido) throw new Rechazo(`Ya está registrado como ${repetido.nombre}.`);
        const verificacion = nuevo.verificacion || (await verificacionDe(carpeta));
        if (!verificacion) {
          throw new Rechazo('No encontré cómo se verifica este proyecto. Escribe el comando que corre sus pruebas.');
        }
        const despliegue = { ...despliegueNuevo(), ...nuevo.despliegue };
        const deEquipo = nuevo.fuente === 'repositorio';
        const persona = deEquipo ? await identificar(nuevo.persona, carpeta) : '';
        const proyecto: Proyecto = { ...nuevo, persona, despliegue, versiones: versionesNuevas(), verificacion, id: crypto.randomUUID().slice(0, 8), nombre, carpeta, pausado: false };
        if (deEquipo) {
          const equipo = abrirEquipo(proyecto);
          await equipo.preparar().catch((error: unknown) => {
            throw new Rechazo(`No se pudo preparar el equipo. ${mensaje(error)}`);
          });
          equipos.set(proyecto.id, equipo);
        }
        datos.proyectos.push(proyecto);
        if (!deEquipo && datos.boveda) await prepararBoveda(datos.boveda, [nombre]);
        await publicar();
        return proyecto;
      }),

    cambiarProyecto: (id: string, cambio: { verificacion?: string; alIntegrar?: boolean } & Partial<Record<Entorno, string>>) =>
      enOrden(async () => {
        const proyecto = exigirProyecto(id);
        if (cambio.verificacion !== undefined) proyecto.verificacion = cambio.verificacion;
        if (cambio.alIntegrar !== undefined && cambio.alIntegrar !== proyecto.despliegue.alIntegrar) {
          // Lo que se habilitó era para la otra forma de publicar.
          Object.assign(proyecto.despliegue, { alIntegrar: cambio.alIntegrar, produccion: 'bloqueada', firma: '' });
          soltarRetenidas(id);
        }
        for (const entorno of ENTORNOS) {
          const direccion = cambio[entorno];
          const { versiones: suyas } = proyecto;
          if (direccion === undefined || direccion === suyas[entorno].direccion) continue;
          // Lo que se supo por la dirección anterior no vale para la nueva.
          if (suyas[entorno].direccion) for (const c of datos.corridas) if (c.proyectoId === id) delete c.entrega?.[entorno];
          suyas[entorno] = { direccion, commit: '', error: '' };
          versionesDesde = 0;
        }
        await publicar();
      }),

    bloquearProduccion: (id: string) =>
      enOrden(async () => {
        const { despliegue } = exigirProyecto(id);
        Object.assign(despliegue, { produccion: 'bloqueada', firma: '' });
        await publicar();
      }),

    /**
     * La persona habilita producción una vez. Antes se hace una copia de verdad
     * y se comprueba que se puede restaurar.
     */
    habilitarProduccion: (id: string) =>
      enOrden(async () => {
        const proyecto = exigirProyecto(id);
        const equipo = equipoDe(id);
        if (equipo && !equipo.administra()) throw new Rechazo(`En este equipo publica solo ${equipo.administradores()}.`);
        if (proyecto.despliegue.prueba.enCurso) throw new Rechazo('Ya se está probando la copia.');
        proyecto.despliegue.prueba = { enCurso: true, texto: 'Preparando la prueba' };
        await publicar();
        pruebas.set(id, probarCopia(proyecto).finally(() => pruebas.delete(id)));
      }),

    /** Termina cuando no queda nada en marcha fuera del ciclo. */
    reposo: async () => {
      await versiones;
      while (pruebas.size > 0) await Promise.all(pruebas.values());
      while (controles.size > 0) await Promise.all([...controles.values()].map((c) => c.fin));
    },

    quitarProyecto: (id: string) =>
      enOrden(async () => {
        const proyecto = exigirProyecto(id);
        if (datos.corridas.some((c) => c.proyectoId === id && !acabada(c))) {
          throw new Rechazo(`${proyecto.nombre} tiene tareas empezadas. Ponlo en pausa si no quieres que siga.`);
        }
        datos.proyectos = datos.proyectos.filter((p) => p.id !== id);
        equipos.delete(id);
        await publicar();
      }),

    pausar: (pausada: boolean, proyectoId = '') =>
      enOrden(async () => {
        if (proyectoId) exigirProyecto(proyectoId).pausado = pausada;
        else datos.pausada = pausada;
        if (pausada) await pausarCorridas((c) => !proyectoId || c.proyectoId === proyectoId);
        await publicar();
      }),

    cambiarIdioma: (idioma: Idioma) =>
      enOrden(async () => {
        datos.idioma = idioma;
        await publicar();
      }),

    cambiarLimite: (limite: number) =>
      enOrden(async () => {
        datos.limite = limite;
        await publicar();
      }),

    crearTarea: (nueva: TareaNueva) =>
      enOrden(async () => {
        const proyecto = datos.proyectos.find((p) => p.nombre === nueva.proyecto);
        if (!proyecto) throw new Rechazo('Elige un proyecto registrado.');
        const equipo = equipoDe(proyecto.id);
        if (equipo && nueva.estado === 'Lista') exigirPermiso(equipo, nueva.riesgo);
        const origen = equipo ? null : exigirFuente();
        if (nueva.depende && !tareas.some((t) => t.id === nueva.depende)) throw new Rechazo('La tarea de la que depende ya no existe.');
        const tarea = origen ? await origen.crear(nueva) : await escribirEnEquipo(() => equipo!.crear(nueva));
        tareas.push(tarea);
        await publicar();
        return tarea;
      }),

    /** Desde el tablero la persona mueve entre Idea y Lista, y detiene lo empezado; el resto lo mueve la fábrica. */
    cambiarTarea: (id: string, cambio: CambioDeTarea) =>
      enOrden(async () => {
        const tarea = tareas.find((t) => t.id === id);
        if (!tarea) throw new Rechazo('Esa tarea ya no existe.');
        const corrida = corridaDe(id);
        const equipo = equipoDeTarea(tarea);
        if (tarea.tiene) throw new Rechazo(`La tiene ${tarea.tiene} en su Mac.`);
        if (cambio.tipo && corrida && !acabada(corrida)) throw new Rechazo('La tarea ya empezó: su tipo de trabajo no cambia.');
        if (cambio.estado === 'Idea' && !terminada(tarea)) {
          if (corrida && ACTIVAS.includes(corrida.estado) && !(await soltar(corrida, 'Detenida desde el tablero.'))) throw new Rechazo('Ya se está integrando: termina o se revierte sola.');
        } else if (cambio.estado && tarea.estado !== 'Idea' && tarea.estado !== 'Lista') {
          throw new Rechazo(`La tarea está ${tarea.estado}: ahora la mueve la fábrica.`);
        }
        if (equipo) await cambiarEnEquipo(equipo, tarea, cambio);
        else anotar(id, cambio);
        await publicar();
      }),

    responder: (id: string, respuesta: string) =>
      enOrden(async () => {
        const corrida = corridaDe(id);
        if (corrida?.estado !== 'pregunta' || corrida.respuesta) {
          throw new Rechazo('Esta tarea ya no espera una respuesta.');
        }
        corrida.respuesta = respuesta;
        respondidas.set(id, Date.now());
        anotar(id, { estado: 'En curso' });
        await publicar();
      }),

    marcarLeido: (id: string) =>
      enOrden(async () => {
        const corrida = corridaDe(id);
        if (corrida) corrida.sinLeer = false;
        await publicar();
      }),

    /** Solo mientras el agente no la haya recibido. */
    deshacerRespuesta: (id: string) =>
      enOrden(async () => {
        const corrida = corridaDe(id);
        if (corrida?.estado !== 'pregunta' || !corrida.respuesta) throw new Rechazo('El agente ya siguió con tu respuesta.');
        corrida.respuesta = '';
        // Nunca dejó de esperar: sigue el mismo tramo.
        delete corrida.tramos.at(-1)?.hasta;
        anotar(id, { estado: 'Necesita tu decisión' });
        await publicar();
      }),
  };
};
