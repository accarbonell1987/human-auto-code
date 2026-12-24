import type { Tarea } from '../compartido/tipos.ts';

export const CARPETA_DEL_EQUIPO = 'docs/auto-code/';
export const ARCHIVO_DEL_EQUIPO = `${CARPETA_DEL_EQUIPO}equipo.json`;
export const CARPETA_DE_TAREAS = `${CARPETA_DEL_EQUIPO}tareas/`;

/** Cómo se hablan las fábricas de un equipo. Sube solo si una vieja se equivocaría al leer lo de una nueva. */
export const VERSION_DEL_EQUIPO = 1;

export const PASILLO = 'pasillo';

type Persona = { id: string; nombre: string; administra: boolean };
type Cuarto = { id: string; carpetas: string[]; responde: string };
export type Plano = { version: number; personas: Persona[]; /** El pasillo va último. */ cuartos: Cuarto[] };

/** Un usuario de GitHub. */
export const esUsuario = (texto: string) => /^[a-z\d](?:-?[a-z\d]){0,38}$/i.test(texto);

const objeto = (valor: unknown): Record<string, unknown> => (valor && typeof valor === 'object' && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {});

/** Falla con un motivo que se entienda: sin un plano claro nadie sabe qué llave pedir. */
export const leerPlano = (json: string): Plano => {
  let datos: Record<string, unknown>;
  try {
    datos = objeto(JSON.parse(json));
  } catch {
    throw new Error(`${ARCHIVO_DEL_EQUIPO} no es un JSON válido.`);
  }
  const personas = Object.entries(objeto(datos.personas)).map(([id, valor]) => {
    const { nombre, administra } = objeto(valor);
    return { id: id.toLowerCase(), nombre: String(nombre || id), administra: administra === true };
  });
  const cuarto = (id: string, valor: unknown): Cuarto => {
    const { carpetas, responde } = objeto(valor);
    if (!Array.isArray(carpetas) || carpetas.some((c) => typeof c !== 'string')) throw new Error(`En ${ARCHIVO_DEL_EQUIPO}, a "${id}" le falta la lista de carpetas.`);
    return { id, carpetas: carpetas.map((c: string) => c.replace(/^\.?\/+|\/+$/g, '')), responde: String(responde ?? '').toLowerCase() };
  };
  const cuartos = Object.entries(objeto(datos.cuartos)).map(([id, valor]) => {
    if (id === PASILLO || !/^[a-z\d]+(?:-[a-z\d]+)*$/.test(id)) throw new Error(`En ${ARCHIVO_DEL_EQUIPO}, "${id}" no sirve como nombre de cuarto. Usa minúsculas, números y guiones.`);
    return cuarto(id, valor);
  });
  return { version: Number(datos.version) || 1, personas, cuartos: [...cuartos, cuarto(PASILLO, { carpetas: [], ...objeto(datos.pasillo) })] };
};

/** El equipo recién creado: una persona y ningún cuarto, así que todo es pasillo. */
export const planoNuevo = (persona: string) =>
  `${JSON.stringify({ version: VERSION_DEL_EQUIPO, personas: { [persona]: { nombre: persona, administra: true } }, cuartos: {}, pasillo: { carpetas: [], responde: persona } }, null, 2)}\n`;

/**
 * De qué cuartos es lo que se tocó. Gana la carpeta más específica, y lo que no
 * figura en el plano es pasillo. Los documentos del flujo los toca toda tarea,
 * así que no piden llave; el plano sí.
 */
export const cuartosTocados = ({ cuartos }: Plano, archivos: string[]) => {
  const tocados = new Set<string>();
  for (const archivo of archivos) {
    if (archivo.startsWith(CARPETA_DEL_EQUIPO) && archivo !== ARCHIVO_DEL_EQUIPO) continue;
    let mejor = { id: PASILLO, largo: -1 };
    for (const { id, carpetas } of cuartos) {
      for (const carpeta of carpetas) {
        if ((archivo === carpeta || archivo.startsWith(`${carpeta}/`)) && carpeta.length > mejor.largo) mejor = { id, largo: carpeta.length };
      }
    }
    tocados.add(mejor.id);
  }
  return [...tocados];
};

/** Los que pide una tarea. Si no dice ninguno, la casa entera: nadie más construye mientras tanto. */
export const cuartosPedidos = ({ cuartos }: Plano, tarea: Pick<Tarea, 'cuartos'>) =>
  tarea.cuartos.length > 0 ? [...new Set(tarea.cuartos)] : cuartos.map((c) => c.id);

const CLAVES = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:AKIA|ASIA)[A-Z\d]{16}\b/,
  /\bgh[pousr]_[A-Za-z\d]{30,}\b/,
  /\bgithub_pat_\w{30,}/,
  /\bsk-[A-Za-z\d_-]{20,}/,
  /\bxox[abprs]-[A-Za-z\d-]{10,}/,
  /\bAIza[\w-]{35}\b/,
  /\b\w+:\/\/[^\s/:@]+:[^\s/@]+@/,
  /\b(?:password|passwd|secret|token|api_?key|clave|contraseña)\s*[:=]\s*["']?[^\s"']{12,}/i,
];

/** ¿Parece llevar una clave? Lo que se sube al repositorio lo lee todo el equipo. */
export const llevaUnaClave = (texto: string) => CLAVES.some((patron) => patron.test(texto));
