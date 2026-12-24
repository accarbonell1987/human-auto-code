/** Contrato entre el servidor y el tablero. */
import type { Idioma } from './idioma.ts';

export const ESTADOS = ['Idea', 'Lista', 'En curso', 'Necesita tu decisión', 'Integrada', 'Informe listo'] as const;
export type Estado = (typeof ESTADOS)[number];

export const PRIORIDADES = ['Alta', 'Media', 'Baja'] as const;
export type Prioridad = (typeof PRIORIDADES)[number];

export const RIESGOS = ['Bajo', 'Medio', 'Alto'] as const;
export type Riesgo = (typeof RIESGOS)[number];

/** Con qué se hace una tarea. Revisar no cambia nada: entrega un informe y propone otras tareas. */
export const TIPOS = ['Automático', 'Cambio', 'Error', 'Pantalla', 'Simplificar', 'Revisar'] as const;
export type Tipo = (typeof TIPOS)[number];

/** Una tarea tal como está en su fuente. */
export type Tarea = {
  id: string;
  /** Nombre del proyecto, como lo escribe la fuente. */
  proyecto: string;
  titulo: string;
  detalle: string;
  estado: Estado;
  prioridad: Prioridad;
  riesgo: Riesgo;
  tipo: Tipo;
  pr: string;
  /** Lo que dejó una tarea de Revisar, en Markdown. */
  informe: string;
  /** Ids de las que tienen que terminar antes. Lo que no se encuentra queda como se escribió. */
  depende: string[];
  creada: number;
  /** Id de la tarea de Revisar que la propuso, o ''. */
  revision: string;
  /** Dónde está el original, para mostrarlo o abrirlo. */
  origen: string;
  /** Lo que sigue solo lo usan los proyectos de equipo. La única persona que puede tomarla, o '' si puede cualquiera. */
  persona: string;
  /** Los cuartos que va a tocar. Sin ninguno, toma la casa entera. */
  cuartos: string[];
  /** Quién la pasó a Lista. */
  aprobo: string;
  /** Quién la está haciendo en otra Mac, o ''. */
  tiene: string;
};

/** Ya no le queda nada por hacer a la fábrica. */
export const terminada = ({ estado }: { estado: string }) => estado === 'Integrada' || estado === 'Informe listo';

/** De cuáles sigue esperando una tarea. La que no existe también la frena: quizás se borró por error. */
export const esperaA = (tarea: { depende: string[] }, tareas: readonly { id: string; estado: string }[]) =>
  tarea.depende.filter((id) => {
    const otra = tareas.find((t) => t.id === id);
    return !otra || !terminada(otra);
  });

/** Cuánto se puede deshacer una respuesta antes de que llegue al agente. */
export const GRACIA_MS = 8000;

export type Opcion = { texto: string; efecto: string };
/** `motivo` y `efecto` van vacíos si quien pregunta no los dio. La primera opción es la recomendada. */
export type Pregunta = { texto: string; motivo: string; opciones: Opcion[] };

export const crearPregunta = (texto: string, opciones: (string | Opcion)[], motivo = ''): Pregunta => ({
  texto,
  motivo,
  opciones: opciones.map((o) => (typeof o === 'string' ? { texto: o, efecto: '' } : o)),
});

export type Paso = 'Contexto' | 'Construir' | 'Verificar' | 'Control';

/** Lo que tiene que aprobar un cambio, en orden, desde que se termina hasta producción. */
export const REVISIONES = {
  verificacion: 'Verificación del repositorio',
  revisor: 'Revisor de código',
  evaluador: 'Evaluador',
  abuso: 'Casos de abuso y vuelta atrás',
  posterior: 'Verificación después de integrar',
  copia: 'Copia de seguridad restaurada',
  desarrollo: 'Prueba en desarrollo',
  produccion: 'Publicación en producción',
} as const;
export type TipoDeRevision = keyof typeof REVISIONES;

/** Las que tiene que aprobar un cambio antes de integrarse, en orden. */
export const EXIGIDAS: Record<Riesgo, Extract<TipoDeRevision, 'verificacion' | 'revisor' | 'evaluador' | 'abuso'>[]> = {
  Bajo: ['verificacion'],
  Medio: ['verificacion', 'revisor', 'evaluador'],
  Alto: ['verificacion', 'revisor', 'evaluador', 'abuso'],
};

/** Una aprobación vale solo para su commit. */
export type Revision = {
  tipo: TipoDeRevision;
  commit: string;
  aprobada: boolean;
  informe: string;
  cuando: number;
  /** Conversación de Claude que la hizo; vacía en las verificaciones. */
  sesion: string;
  /** Se aprobó en el commit anterior, y desde entonces solo cambiaron otros archivos. */
  heredada?: boolean;
};

export type Entorno = 'desarrollo' | 'produccion';

/** Cuándo se completó una tarea, con qué commit, y cuándo llegó a cada entorno, si se sabe. */
export type Entrega = { commit: string; cuando: number } & Partial<Record<Entorno, number>>;

export type Consumo = { entrada: number; cache: number; salida: number };

/** Quién tuvo la tarea y cuándo. Sin `hasta`, la sigue teniendo. */
export type Tramo = { tipo: 'agente' | 'control' | 'espera'; desde: number; hasta?: number };

/**
 * lanzando:  se está preparando la copia de trabajo y el agente.
 * trabajando: hay una sesión de Claude en marcha.
 * pregunta:  espera una respuesta de la persona; no hay sesión en marcha.
 * pausada:   detenida por la persona; la copia de trabajo sigue ahí.
 * control:   el agente terminó; se revisa el cambio y, si pasa, se integra.
 * retenida:  aprobada, pero integrarla publicaría en producción y sigue bloqueada.
 * integrada: ya está en la rama de destino.
 * informada: era de Revisar y dejó su informe. No integra nada.
 */
export type EstadoCorrida = 'lanzando' | 'trabajando' | 'pregunta' | 'pausada' | 'control' | 'retenida' | 'integrada' | 'informada';

/** Lo que encontró una tarea de Revisar. */
export type Hallazgo = Pick<Tarea, 'titulo' | 'detalle' | 'tipo' | 'riesgo' | 'prioridad' | 'cuartos'> & {
  /** Hoy se podría usar para atacar el producto. */
  seguridad: boolean;
};

/** La fábrica ya no la tiene entre manos. Si la tarea vuelve a Lista, empieza de nuevo. */
export const acabada = ({ estado }: { estado: EstadoCorrida }) => estado === 'integrada' || estado === 'informada';

/** El trabajo de la fábrica sobre una tarea. */
export type Corrida = {
  tareaId: string;
  proyectoId: string;
  /** El que tenía la tarea al empezar. */
  tipo: Tipo;
  estado: EstadoCorrida;
  paso: Paso;
  carpeta: string;
  rama: string;
  /** Id corto de la sesión en segundo plano, para `claude stop` y `claude attach`. */
  agente: string;
  /** Id completo de la conversación, para retomarla. */
  sesion: string;
  pregunta: Pregunta | null;
  /** Respuesta de la persona que todavía no recibió el agente. */
  respuesta: string;
  /** Lo que la persona ya decidió. Los revisores lo leen junto con el pedido. */
  decisiones: { pregunta: string; respuesta: string }[];
  resumen: string;
  /** El mismo resumen en el idioma de los PR del repositorio, si no es el de la persona. */
  paraElPr: { texto: string; idioma: Idioma } | null;
  /** Veces seguidas que la sesión terminó sin dejar un resultado válido. */
  sinResultado: number;
  revisiones: Revision[];
  /** Veces seguidas que el control devolvió el cambio. */
  intentos: number;
  /** Qué está haciendo el control ahora. */
  actividad: string;
  /** El merge en curso, para terminarlo si la fábrica se cierra en el medio. */
  integracion: { merge: string; publicando?: { anterior: string; copia: string } } | null;
  consumo: Consumo;
  /** Cuándo empezó la sesión actual. */
  desde: number;
  historial: { cuando: number; texto: string }[];
  tramos: Tramo[];
  /** Null hasta que se integra. */
  entrega: Entrega | null;
  /** Problemas de seguridad que no se subieron al repositorio de un equipo. */
  reservados: Hallazgo[];
  /** La persona todavía no dijo que leyó el informe. */
  sinLeer: boolean;
  /** Los cuartos cuya llave necesita mientras está en marcha. Vacío si el proyecto no es de equipo. */
  cuartos: string[];
  /** En un proyecto de equipo, lo que cambió mientras se hace. Entra al archivo de la tarea cuando se integra. */
  cambios: Partial<Pick<Tarea, 'prioridad' | 'riesgo' | 'pr'>>;
};

export type Proyecto = {
  id: string;
  nombre: string;
  carpeta: string;
  rama: string;
  /** `repositorio` es un proyecto de equipo: sus tareas viven en él y cada una se toma con llaves. */
  fuente: 'obsidian' | 'repositorio';
  /** Quién usa esta fábrica en un proyecto de equipo: su usuario de GitHub. */
  persona: string;
  /** Los proyectos con el mismo grupo cuentan como uno en la cola. */
  grupo: string;
  pausado: boolean;
  /** Comando que comprueba el repositorio completo. */
  verificacion: string;
  despliegue: {
    /** Integrar en la rama de destino publica en producción. */
    alIntegrar: boolean;
    /** Documento del repositorio que dice cómo se publica. */
    documento: string;
    /** Producción sigue bloqueada hasta que una copia de seguridad se restaure bien. */
    produccion: 'bloqueada' | 'permitida';
    /** La receta que la persona habilitó. Si el repositorio la cambia, deja de valer. */
    firma: string;
    /** Qué hace ahora la prueba de la copia, o por qué falló. */
    prueba: { enCurso: boolean; texto: string };
  };
  /** Qué hay publicado en cada entorno, según una dirección que responde con su commit. Vacía si no hay. */
  versiones: Record<Entorno, { direccion: string; commit: string; error: string }>;
};

export type Accion = { texto: string; cuando: number };

/** Lo que pasa ahora mismo con una tarea en marcha. No se guarda. */
export type EnVivo = {
  /** Desde cuándo está en lo que hace. */
  desde: number;
  /** Lo último que hizo Claude; null si todavía nada, o si lo que corre no es Claude. */
  accion: Accion | null;
  archivos: number;
  commits: number;
};

/** Lo que se sabe ahora de un proyecto de equipo. */
export type VistaDeEquipo = {
  /** Por qué ahora no se toman tareas ni se integra, o ''. */
  error: string;
  personas: { id: string; nombre: string; administra: boolean }[];
  /** El pasillo va último. */
  cuartos: { id: string; responde: string; tiene: string; tarea: string }[];
};

export type Instantanea = {
  /** El de la persona: en él se muestra todo y preguntan los agentes. */
  idioma: Idioma;
  boveda: string;
  bovedaError: string;
  pausada: boolean;
  limite: number;
  proyectos: Proyecto[];
  tareas: Tarea[];
  corridas: Corrida[];
  /** Lo gastado hoy, por id de proyecto. */
  consumoDeHoy: Record<string, Consumo>;
  /** Por id de tarea. */
  enVivo: Record<string, EnVivo>;
  /** Por id de proyecto. */
  equipos: Record<string, VistaDeEquipo>;
  /** Notas que no se pudieron leer como tarea. */
  avisos: string[];
};
