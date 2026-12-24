import { mostrar } from '../compartido/idioma.ts';
import type { Instantanea } from '../compartido/tipos.ts';
import type { Avisos } from './conectores/tipos.ts';

const esperando = ({ corridas }: Instantanea) =>
  corridas.flatMap((c) => (c.estado === 'pregunta' && c.pregunta && !c.respuesta ? [{ ...c, pregunta: c.pregunta }] : []));

/** Avisa una vez por cada pregunta nueva. Las que ya estaban al abrir la fábrica no se repiten. */
export const crearPendientes = (avisos: Avisos, inicial: Instantanea) => {
  const clave = (c: ReturnType<typeof esperando>[number]) => `${c.tareaId} ${c.pregunta.texto}`;
  let avisadas = new Set(esperando(inicial).map(clave));
  return (actual: Instantanea) => {
    const ahora = esperando(actual);
    for (const c of ahora) {
      if (avisadas.has(clave(c))) continue;
      avisos
        .avisar({
          idioma: actual.idioma,
          tareaId: c.tareaId,
          proyecto: actual.proyectos.find((p) => p.id === c.proyectoId)?.nombre ?? mostrar(actual.idioma, 'La fábrica'),
          titulo: actual.tareas.find((t) => t.id === c.tareaId)?.titulo ?? '',
          texto: mostrar(actual.idioma, c.pregunta.texto),
          opciones: c.pregunta.opciones.map((o) => mostrar(actual.idioma, o.texto)),
        })
        .catch((error: unknown) => console.error('No se pudo avisar:', error));
    }
    avisadas = new Set(ahora.map(clave));
  };
};
