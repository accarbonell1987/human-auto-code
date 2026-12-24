import { esperaA, PRIORIDADES, type Corrida, type Proyecto, type Tarea } from '../compartido/tipos.ts';

export type Turno = { tarea: Tarea; proyecto: Proyecto; corrida: Corrida | null };

const clave = (proyecto: Proyecto) => proyecto.grupo || proyecto.id;

export const proyectoDe = (tarea: Tarea, proyectos: Proyecto[]) =>
  proyectos.find((p) => p.nombre.toLowerCase() === tarea.proyecto.toLowerCase()) ?? null;

const construye = (corrida: Corrida) => corrida.estado === 'lanzando' || corrida.estado === 'trabajando';
/** Con una terminada en revisión se empieza la siguiente. Con dos se espera, para no apilar trabajo que después choque. */
const MAX_EN_CONTROL = 1;

/** Cómo se reparte un proyecto de equipo: por cuartos, y no solo entre los agentes de esta Mac. */
export type Reparto = {
  /** Los cuartos que ocupa una tarea, o null si el proyecto no es de equipo. */
  cuartos(tarea: Tarea, proyecto: Proyecto): string[] | null;
  /** ¿La puede tomar esta fábrica? */
  tomable(tarea: Tarea, proyecto: Proyecto): boolean;
  /** Los que tiene otra Mac. */
  ajenos(proyecto: Proyecto): string[];
};
const SIN_REPARTO: Reparto = { cuartos: () => null, tomable: () => true, ajenos: () => [] };

/**
 * Qué empieza ahora. No empieza lo que depende de otra tarea sin integrar, ni otra donde ya hay un agente construyendo, ni hay más
 * repositorios a la vez que el límite. Primero lo que ya estaba empezado,
 * después la prioridad y, a igual prioridad, lo más antiguo.
 */
export const siguientes = (
  tareas: Tarea[],
  corridas: Corrida[],
  proyectos: Proyecto[],
  limite: number,
  reparto = SIN_REPARTO,
): Turno[] => {
  const porTarea = new Map(corridas.map((c) => [c.tareaId, c]));
  const porId = new Map(proyectos.map((p) => [p.id, p]));
  const porCuarto = (proyecto: Proyecto, cuarto: string) => `${proyecto.id}/${cuarto}`;
  const lugares = (filtro: (corrida: Corrida) => boolean) =>
    corridas.filter(filtro).flatMap((c) => {
      const proyecto = porId.get(c.proyectoId);
      if (!proyecto) return [c.proyectoId];
      return proyecto.fuente === 'repositorio' ? [] : [clave(proyecto)];
    });
  const deEquipo = corridas.filter((c) => porId.get(c.proyectoId)?.fuente === 'repositorio' && (construye(c) || c.estado === 'control'));
  const enControl = lugares((c) => c.estado === 'control');
  const ocupados = new Set(lugares(construye));
  for (const lugar of enControl) if (enControl.filter((l) => l === lugar).length > MAX_EN_CONTROL) ocupados.add(lugar);
  // En un equipo el cuarto queda tomado hasta integrar, y cada tarea cuenta por separado para el límite.
  for (const c of deEquipo) for (const cuarto of c.cuartos) ocupados.add(porCuarto(porId.get(c.proyectoId)!, cuarto));
  for (const p of proyectos) for (const cuarto of reparto.ajenos(p)) ocupados.add(porCuarto(p, cuarto));
  const activos = new Set([...lugares(construye), ...enControl, ...deEquipo.map((c) => c.tareaId)]);

  const candidatos = tareas.flatMap((tarea): Turno[] => {
    const corrida = porTarea.get(tarea.id) ?? null;
    const proyecto = corrida ? (porId.get(corrida.proyectoId) ?? null) : proyectoDe(tarea, proyectos);
    if (!proyecto || proyecto.pausado || !reparto.tomable(tarea, proyecto)) return [];
    // Lo ya empezado sigue: una dependencia que se agrega después no lo corta.
    if ((!corrida || corrida.estado === 'integrada') && esperaA(tarea, tareas).length > 0) return [];
    const puede = corrida
      ? (corrida.estado === 'pregunta' && corrida.respuesta !== '') ||
        (corrida.estado === 'integrada' && tarea.estado === 'Lista') ||
        (corrida.estado === 'pausada' && (tarea.estado === 'Lista' || tarea.estado === 'En curso'))
      : tarea.estado === 'Lista';
    return puede ? [{ tarea, proyecto, corrida }] : [];
  });
  candidatos.sort(
    (a, b) =>
      Number(b.corrida !== null) - Number(a.corrida !== null) ||
      PRIORIDADES.indexOf(a.tarea.prioridad) - PRIORIDADES.indexOf(b.tarea.prioridad) ||
      a.tarea.creada - b.tarea.creada ||
      a.tarea.id.localeCompare(b.tarea.id),
  );

  const turnos: Turno[] = [];
  for (const turno of candidatos) {
    const cuartos = turno.corrida?.cuartos.length ? turno.corrida.cuartos : reparto.cuartos(turno.tarea, turno.proyecto);
    const suyos = cuartos?.map((c) => porCuarto(turno.proyecto, c)) ?? [clave(turno.proyecto)];
    const cuenta = cuartos ? turno.tarea.id : clave(turno.proyecto);
    if (suyos.some((lugar) => ocupados.has(lugar)) || (!activos.has(cuenta) && activos.size >= limite)) continue;
    for (const lugar of suyos) ocupados.add(lugar);
    activos.add(cuenta);
    turnos.push(turno);
  }
  return turnos;
};
