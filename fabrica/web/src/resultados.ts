import { esperaA, terminada } from '../../compartido/tipos.ts';
import type { Fijo } from '../../compartido/idioma.ts';
import type { Proyecto, Tarea } from './mundo.ts';

/** Hasta dónde llegó una tarea. */
export const ETAPAS = [
  { id: 'cuando', nombre: 'Completadas', varias: 'tareas completadas' },
  { id: 'desarrollo', nombre: 'Subidas a desarrollo', varias: 'tareas subidas a desarrollo' },
  { id: 'produccion', nombre: 'Subidas a producción', varias: 'tareas subidas a producción' },
] as const;
export type Etapa = (typeof ETAPAS)[number]['id'];

const entregaDe = (t: Tarea) => (t.estado === 'Integrada' ? t.corrida?.entrega : null);
export const llego = (t: Tarea, etapa: Etapa) => entregaDe(t)?.[etapa];

/** Si el dato existe. Sin esto un 0 diría que no se subió nada, cuando no se sabe. */
export const seSabe = (p: Proyecto, etapa: Etapa, tareas: Tarea[]) =>
  etapa === 'cuando' ||
  Boolean(p.registro?.versiones[etapa].commit) ||
  (etapa === 'produccion' && p.registro?.despliegue.produccion === 'permitida') ||
  tareas.some((t) => t.p.id === p.id && llego(t, etapa) !== undefined);

const diaDe = (cuando: number) => new Date(cuando).setHours(0, 0, 0, 0);

/** Los últimos días hasta hoy, cada uno por su comienzo. */
export const ultimosDias = (cuantos: number, ahora = Date.now()) =>
  Array.from({ length: cuantos }, (_, i) => {
    const dia = new Date(diaDe(ahora));
    // Por calendario: un día con cambio de hora no dura 24.
    return dia.setDate(dia.getDate() - (cuantos - 1 - i));
  });

/** Las que llegaron a una etapa en esos días, la más nueva primero. */
export const entregadas = (tareas: Tarea[], etapa: Etapa, dias: number[]) =>
  tareas
    .flatMap((t) => {
      const cuando = llego(t, etapa);
      return cuando !== undefined && dias.includes(diaDe(cuando)) ? [{ t, dia: diaDe(cuando), cuando }] : [];
    })
    .sort((a, b) => b.cuando - a.cuando);

export type Freno = { t: Tarea; causa: Fijo; desde: number | undefined; detras: Tarea[]; tuya: boolean; enProyectos: boolean };

/** Lo que está parado, agrupado por lo que lo destraba. Lo que frena más tareas va primero. */
export const frenos = (tareas: Tarea[]): Freno[] => {
  const paradas = tareas.filter((t) => t.estado === 'Lista' && esperaA(t, tareas).length > 0);
  /** Las que no pueden empezar por esta, también a través de otra. */
  const detrasDe = (id: string) => {
    const vistas = new Set<Tarea>();
    const mirar = (previa: string) => {
      for (const t of paradas) {
        if (vistas.has(t) || !t.depende.includes(previa)) continue;
        vistas.add(t);
        mirar(t.id);
      }
    };
    mirar(id);
    return [...vistas];
  };
  return tareas
    .flatMap((t): Freno[] => {
      const todas = detrasDe(t.id);
      const detras = todas.filter((x) => x !== t);
      const ultimo = t.tramos.at(-1);
      const freno = (causa: Fijo, extra: Partial<Freno> = {}) => [{ t, causa, desde: undefined, detras, tuya: false, enProyectos: false, ...extra }];
      if (t.estado === 'Tu decisión') return freno('Falta tu respuesta', { desde: ultimo?.desde, tuya: true });
      if (t.estado === 'Aprobada') {
        const otraVez = t.p.registro?.despliegue.produccion === 'permitida';
        return freno(otraVez ? 'Falta volver a habilitar producción' : 'Falta habilitar producción', { desde: ultimo?.hasta, enProyectos: true });
      }
      if (t.estado === 'Lista') {
        if (!t.p.registro) return freno('Su proyecto no está registrado', { enProyectos: true });
        if (todas.includes(t)) return freno('Depende de una tarea que depende de ella');
        if (esperaA(t, tareas).some((id) => !tareas.some((x) => x.id === id))) return freno('Depende de una tarea que no existe');
      }
      // Lo que sigue solo importa si alguien lo espera.
      if (detras.length === 0) return [];
      if (t.estado === 'Idea') return freno('Sigue en Idea');
      if (t.estado === 'En pausa') return freno('Está en pausa');
      if (!terminada(t) && t.p.pausado) return freno('Su proyecto está en pausa', { enProyectos: true });
      return [];
    })
    .sort((a, b) => b.detras.length - a.detras.length || (a.desde ?? Infinity) - (b.desde ?? Infinity) || 0);
};
