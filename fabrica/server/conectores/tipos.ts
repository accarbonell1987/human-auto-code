import type { Idioma } from '../../compartido/idioma.ts';
import type { Estado, Prioridad, Riesgo, Tarea, Tipo } from '../../compartido/tipos.ts';

/**
 * Un servicio externo puede cumplir hasta tres funciones, y cada conector
 * implementa solo las suyas. Obsidian cumple la primera.
 */
export type Conector = {
  tareas?: FuenteDeTareas;
  entrada?: Entrada;
  avisos?: Avisos;
};

export type TareaNueva = {
  proyecto: string;
  titulo: string;
  detalle: string;
  estado: Extract<Estado, 'Idea' | 'Lista'>;
  prioridad: Prioridad;
  riesgo: Riesgo;
  /** Sin él, Automático. */
  tipo?: Tipo;
  /** Id de la tarea que tiene que terminar antes. */
  depende?: string;
  /** Id de la tarea de Revisar que la propone. */
  revision?: string;
  /** Solo en proyectos de equipo. */
  persona?: string;
  cuartos?: string[];
};

export type CambioDeTarea = Partial<Pick<Tarea, 'estado' | 'prioridad' | 'riesgo' | 'tipo' | 'pr' | 'persona' | 'informe'>>;

export type Registro = { cuando: number; texto: string };

/** Tareas: el servicio guarda el original. */
export type FuenteDeTareas = {
  listar(): Promise<{ tareas: Tarea[]; avisos: string[] }>;
  leer(id: string): Promise<Tarea | null>;
  crear(tarea: TareaNueva): Promise<Tarea>;
  /**
   * Cambia propiedades de la tarea y, si hay, agrega líneas a su registro.
   * Devuelve false si ahora no se puede escribir sin riesgo de pisar a la persona.
   */
  cambiar(id: string, cambio: CambioDeTarea, registro?: Registro[]): Promise<boolean>;
};

/** Entrada: un mensaje se vuelve tarea, siempre en Idea y con enlace al original. */
export type Entrada = {
  recibir(): Promise<{ titulo: string; detalle: string; enlace: string }[]>;
};

/** Avisos: informa una decisión pendiente y, si el canal lo permite, trae la respuesta. */
export type Avisos = {
  avisar(aviso: { idioma: Idioma; tareaId: string; proyecto: string; titulo: string; texto: string; opciones: string[] }): Promise<void>;
  respuestas?(): Promise<{ tareaId: string; texto: string }[]>;
};
