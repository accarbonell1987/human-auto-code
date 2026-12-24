import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { Idioma } from '../compartido/idioma.ts';
import { crearPregunta, type Consumo, type Corrida, type Opcion, type Proyecto, type Tipo, type Tramo } from '../compartido/tipos.ts';
import { entregaDe } from './entregas.ts';
import type { CambioDeTarea, Registro } from './conectores/tipos.ts';

export type Datos = {
  /** Distingue a esta fábrica de las otras del equipo. No dice nada de la máquina. */
  maquina: string;
  idioma: Idioma;
  boveda: string;
  pausada: boolean;
  limite: number;
  proyectos: Proyecto[];
  corridas: Corrida[];
  /** Por día y, dentro, por id de proyecto. */
  consumoPorDia: Record<string, Record<string, Consumo>>;
  /** Cambios que esperan a que la persona deje de editar la nota. */
  porEscribir: Record<string, { cambio: CambioDeTarea; registro: Registro[] }>;
};

const VACIO: Datos = { maquina: '', idioma: 'es', boveda: '', pausada: false, limite: 3, proyectos: [], corridas: [], consumoPorDia: {}, porEscribir: {} };

/** Completa lo que guardó una versión anterior. Ante la duda, integrar cuenta como publicar. */
const alDia = (datos: Datos): Datos => ({
  ...datos,
  proyectos: datos.proyectos.map((p) => ({
    ...p,
    persona: p.persona ?? '',
    verificacion: p.verificacion ?? '',
    versiones: p.versiones ?? versionesNuevas(),
    despliegue: {
      ...despliegueNuevo(),
      ...p.despliegue,
      alIntegrar: p.despliegue.alIntegrar ?? true,
      prueba: { enCurso: false, texto: p.despliegue.prueba?.texto ?? '' },
    },
  })),
  corridas: datos.corridas.map((c) => ({
    ...controlNuevo(),
    ...c,
    decisiones: c.decisiones ?? [],
    pregunta: c.pregunta && crearPregunta(c.pregunta.texto, c.pregunta.opciones as (string | Opcion)[], c.pregunta.motivo),
    tramos: c.tramos ?? tramoAbierto(c),
    entrega: c.entrega ?? (c.estado === 'integrada' ? entregaDe(c) : null),
  })),
});

/** De lo que se guardó sin tramos solo se sabe cuándo empezó lo que sigue en marcha. */
const tramoAbierto = (c: Corrida): Tramo[] => {
  if (c.estado === 'trabajando') return [{ tipo: 'agente', desde: c.desde }];
  const ultimo = c.historial.at(-1);
  return c.estado === 'pregunta' && !c.respuesta && ultimo ? [{ tipo: 'espera', desde: ultimo.cuando }] : [];
};

/** Producción empieza bloqueada y solo la habilita la persona. */
export const despliegueNuevo = () => ({
  produccion: 'bloqueada' as const,
  firma: '',
  prueba: { enCurso: false, texto: '' },
});

export const versionesNuevas = (): Proyecto['versiones'] => ({
  desarrollo: { direccion: '', commit: '', error: '' },
  produccion: { direccion: '', commit: '', error: '' },
});

/** Los campos con los que empieza el control de una tarea. */
export const controlNuevo = () => ({
  paraElPr: null,
  revisiones: [],
  intentos: 0,
  actividad: '',
  integracion: null,
  consumo: { entrada: 0, cache: 0, salida: 0 },
  tramos: [] as Tramo[],
  entrega: null,
  tipo: 'Automático' as Tipo,
  reservados: [],
  sinLeer: false,
  cuartos: [] as string[],
  cambios: {},
});

export type Almacen = { datos: Datos; guardar(): Promise<void> };

/** Todo lo que la fábrica recuerda vive en un archivo, escrito siempre completo. */
export const abrirAlmacen = async (carpeta: string): Promise<Almacen> => {
  const ruta = join(carpeta, 'fabrica.json');
  let datos = structuredClone(VACIO);
  try {
    datos = alDia({ ...datos, ...(JSON.parse(await readFile(ruta, 'utf8')) as Partial<Datos>) });
  } catch (error) {
    // Si el archivo existe y está dañado, no se pisa: se avisa y se detiene.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw new Error(`No se pudo leer ${ruta}: ${(error as Error).message}`);
    }
  }
  datos.maquina ||= randomBytes(6).toString('hex');
  return {
    datos,
    async guardar() {
      await mkdir(dirname(ruta), { recursive: true });
      await writeFile(`${ruta}.nuevo`, `${JSON.stringify(datos, null, 2)}\n`, { mode: 0o600 });
      await rename(`${ruta}.nuevo`, ruta);
    },
  };
};
