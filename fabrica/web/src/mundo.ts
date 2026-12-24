import { toast } from '@heroui/react';
import { createContext, useContext, useEffect, useState } from 'react';

import {
  acabada,
  EXIGIDAS,
  REVISIONES,
  terminada,
  type Consumo,
  type Corrida,
  type EnVivo,
  type Instantanea,
  type Pregunta,
  type Proyecto as Registrado,
  type Tarea as DeLaNota,
  type Tramo,
  type VistaDeEquipo,
} from '../../compartido/tipos.ts';
import type { Fijo } from '../../compartido/idioma.ts';
import { accion } from './api.ts';
import { formatos, tr } from './idioma.ts';

/** Dónde está una tarea para quien mira: junta lo que dice la nota y lo que hace la fábrica. */
export const ESTADOS = ['Tu decisión', 'En curso', 'Control', 'En otra Mac', 'Aprobada', 'Por retomar', 'En pausa', 'Lista', 'Idea', 'Informe listo', 'Integrada'] as const;
export type Estado = (typeof ESTADOS)[number];

export type Proyecto = Pick<Registrado, 'id' | 'nombre' | 'pausado'> & { siglas: string; color: string; registro: Registrado | null; equipo: VistaDeEquipo | null };

export type Tarea = Omit<DeLaNota, 'estado' | 'proyecto'> & {
  estado: Estado;
  p: Proyecto;
  corrida: Corrida | null;
  vivo: EnVivo | null;
  pregunta: Pregunta | null;
  tramos: Tramo[];
};

const estadoDe = (tarea: DeLaNota, corrida: Corrida | undefined): Estado => {
  switch (corrida?.estado) {
    case 'lanzando':
    case 'trabajando':
      return 'En curso';
    case 'control':
      return 'Control';
    case 'retenida':
      return 'Aprobada';
    case 'pregunta':
      return corrida.respuesta ? 'Por retomar' : 'Tu decisión';
  }
  if (tarea.tiene) return 'En otra Mac';
  // Nadie la tiene: manda la nota, salvo que la nota diga que alguien la tiene.
  return tarea.estado === 'En curso' || tarea.estado === 'Necesita tu decisión' ? 'En pausa' : tarea.estado;
};

/** Todos se leen con texto blanco encima. */
const COLORES = ['#b4432b', '#2f5fb3', '#1f7a5c', '#a03a78', '#8a6410', '#6a4bb0', '#0f6f80', '#7a4a2e'];
const GRIS = '#5f6470';

const siglasDe = (nombre: string) => {
  const palabras = nombre.split(/[^\p{L}\p{N}]+|(?<=\p{Ll})(?=\p{Lu})/u).filter(Boolean);
  return (palabras.length > 1 ? palabras[0]![0]! + palabras[1]![0]! : nombre.slice(0, 2)).toUpperCase();
};

/** El color sale del nombre, para que no cambie al registrar o quitar otro. Si está tomado, usa el siguiente. */
const conColor = (registrados: Registrado[], equipos: Instantanea['equipos']) => {
  const tomados = new Set<number>();
  return registrados.map((registro): Proyecto => {
    let i = [...registro.nombre].reduce((n, letra) => (n * 31 + letra.codePointAt(0)!) % 9973, 7) % COLORES.length;
    while (tomados.has(i) && tomados.size < COLORES.length) i = (i + 1) % COLORES.length;
    tomados.add(i);
    return { id: registro.id, nombre: registro.nombre, pausado: registro.pausado, siglas: siglasDe(registro.nombre), color: COLORES[i]!, registro, equipo: equipos[registro.id] ?? null };
  });
};

export const mirar = (datos: Instantanea) => {
  const proyectos = conColor(datos.proyectos, datos.equipos);
  const corridas = new Map(datos.corridas.map((c) => [c.tareaId, c]));
  const tareas = datos.tareas.map((tarea): Tarea => {
    const corrida = corridas.get(tarea.id);
    const p =
      proyectos.find((x) => x.id === corrida?.proyectoId) ??
      proyectos.find((x) => x.nombre.toLowerCase() === tarea.proyecto.toLowerCase()) ??
      { id: '', nombre: tarea.proyecto || tr('Sin proyecto'), pausado: false, siglas: '?', color: GRIS, registro: null, equipo: null };
    const estado = estadoDe(tarea, corrida);
    return {
      ...tarea,
      // El tipo queda fijo cuando empieza, aunque después cambie la nota.
      tipo: corrida && !acabada(corrida) ? corrida.tipo : tarea.tipo,
      estado,
      p,
      corrida: corrida ?? null,
      vivo: datos.enVivo[tarea.id] ?? null,
      pregunta: estado === 'Tu decisión' ? (corrida?.pregunta ?? null) : null,
      tramos: corrida?.tramos ?? [],
    };
  });
  return { ...datos, proyectos, tareas, de: (estado: Estado) => tareas.filter((t) => t.estado === estado) };
};

export const VISTAS = [
  { id: 'entregas', nombre: 'Entregas' },
  { id: 'cabina', nombre: 'Cabina' },
  { id: 'tareas', nombre: 'Tareas' },
  { id: 'proyectos', nombre: 'Proyectos' },
] as const;
export type Vista = (typeof VISTAS)[number]['id'];
export type Mundo = ReturnType<typeof mirar> & {
  abrir: (id: string) => void;
  nueva: () => void;
  paleta: () => void;
  seguidas: () => void;
  vista: Vista;
  ir: (vista: Vista, proyecto?: string) => void;
  filtro: string;
};
export const Contexto = createContext<Mundo | null>(null);
export const useMundo = () => {
  const mundo = useContext(Contexto);
  if (!mundo) throw new Error('Falta el contexto.');
  return mundo;
};

/** Cuenta lo que se hizo y ofrece volver atrás, en vez de preguntar antes. */
const avisar = (texto: string, deshacer: () => void) => {
  const id = toast(texto, {
    timeout: 6000,
    actionProps: {
      children: tr('Deshacer'),
      variant: 'tertiary',
      onPress: () => {
        toast.close(id);
        deshacer();
      },
    },
  });
};

export const responder = async (tarea: Tarea, respuesta: string) => {
  const ruta = `tareas/${tarea.id}/respuesta`;
  // La espera para deshacer la lleva el servidor: cerrar la página no pierde la respuesta.
  if (await accion('POST', ruta, { respuesta })) avisar(tr('Respuesta enviada'), () => accion('DELETE', ruta));
};

export const sePuedeMover = (tarea: Tarea, a: 'Idea' | 'Lista') =>
  a === 'Lista' ? tarea.estado === 'Idea' : !terminada(tarea) && tarea.estado !== 'Idea' && tarea.estado !== 'En otra Mac';

export const mover = async (tareas: Tarea[], a: 'Idea' | 'Lista') => {
  const pasar = (ids: string[], estado: 'Idea' | 'Lista') => Promise.all(ids.map((id) => accion('PATCH', `tareas/${id}`, { estado })));
  const ids = tareas.filter((t) => sePuedeMover(t, a)).map((t) => t.id);
  const hechas = await pasar(ids, a);
  const movidas = ids.filter((_, i) => hechas[i]);
  if (movidas.length === 0) return;
  avisar(tr(movidas.length === 1 ? 'La tarea pasó a {0}' : '{1} tareas pasaron a {0}', tr(a), movidas.length), () => pasar(movidas, a === 'Idea' ? 'Lista' : 'Idea'));
};

export const ocupada = (t: Tarea) => t.estado === 'En curso' || t.estado === 'Control';

const CORTOS = { verificacion: 'Verificación', revisor: 'Revisor de código', evaluador: 'Evaluador', abuso: 'Casos de abuso' } as const;
const DEL_AGENTE = ['Contexto', 'Construir', 'Verificar'];

/** El recorrido completo de una tarea y en qué paso va. Las revisiones dependen del riesgo. */
export const camino = (t: Tarea): { pasos: Fijo[]; va: number; nombre: Fijo } => {
  if (t.tipo === 'Revisar') {
    const pasos: Fijo[] = ['Contexto', 'Revisar', 'Informe'];
    const va = Math.max(0, DEL_AGENTE.indexOf(t.corrida?.paso ?? ''));
    return { pasos, va, nombre: pasos[va]! };
  }
  const revisiones = EXIGIDAS[t.riesgo];
  const pasos: Fijo[] = ['Contexto', 'Construir', 'Probar', ...revisiones.map((r) => CORTOS[r]), 'Integrar'];
  const { corrida } = t;
  let va = Math.max(0, DEL_AGENTE.indexOf(corrida?.paso ?? ''));
  if (t.estado === 'Control') {
    const { actividad = '' } = corrida ?? {};
    const revision = revisiones.findIndex((r) => actividad.includes(REVISIONES[r]));
    if (revision >= 0) va = 3 + revision;
    // Antes de la primera revisión pone la rama al día; todo lo demás viene después de la última.
    else va = actividad === '' || actividad.startsWith('Poniendo al día') ? 3 : pasos.length - 1;
  }
  return { pasos, va, nombre: pasos[va]! };
};

/** Un comando puede tardar varios minutos sin escribir nada. El servidor usa el mismo margen. */
const SIN_SENAL_MS = 10 * 60_000;

export const situacion = (t: Tarea, pausada: boolean, ahora: number) => {
  const senal = t.vivo?.accion?.cuando ?? 0;
  // Una integración ya empezada termina aunque la fábrica esté en pausa.
  const enPausa = (pausada || t.p.pausado) && !(t.estado === 'Control' && t.corrida?.actividad);
  const muda = senal > 0 && ahora - senal > SIN_SENAL_MS;
  return { senal, enPausa, muda, quieta: enPausa || muda };
};

export const esDeHoy = (cuando: number | undefined) => cuando !== undefined && new Date(cuando).toDateString() === new Date().toDateString();
export const integradaHoy = (t: Tarea) => t.estado === 'Integrada' && esDeHoy(t.corrida?.historial.at(-1)?.cuando);

export const useReloj = (cadaMs: number) => {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const reloj = setInterval(() => setAhora(Date.now()), cadaMs);
    return () => clearInterval(reloj);
  }, [cadaMs]);
  return ahora;
};

export const duracion = (ms: number) => {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 1) return tr('menos de 1 min');
  if (min < 60) return `${min} min`;
  return min < 1440 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${Math.floor(min / 1440)} d`;
};
export const lapso = (ms: number) => (ms < 90_000 ? `${Math.max(0, Math.round(ms / 1000))} s` : duracion(ms));

export const tokens = (consumo: Consumo | undefined) => formatos().compacto.format(consumo?.salida ?? 0);
export const describirConsumo = ({ entrada, cache, salida }: Consumo) => {
  const { compacto } = formatos();
  return tr('{0} tokens escritos, {1} leídos ({2} de caché)', compacto.format(salida), compacto.format(entrada + cache), compacto.format(cache));
};
export const contar = (n: number, uno: Fijo, varios: Fijo) => `${n} ${tr(n === 1 ? uno : varios)}`;

/** Para una línea suelta, donde las marcas de Markdown solo estorban. */
export const sinMarcas = (texto: string) => texto.replace(/`([^`\n]+)`/g, '$1').replace(/\*\*([^*\n]+)\*\*/g, '$1');
