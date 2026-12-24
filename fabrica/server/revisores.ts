import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { Consumo } from '../compartido/tipos.ts';
import { PLUGIN } from './agentes.ts';
import { ejecutarLargo } from './ejecutar.ts';
import { CONVERSACIONES } from './enVivo.ts';

const LIMITE_VERIFICACION_MS = 30 * 60_000;
const LIMITE_REVISION_MS = 60 * 60_000;
/** Lo que se le muestra al agente y a la persona de una salida larga: el final, donde está el error. */
const MAX_SALIDA = 6000;

export type Revisores = {
  verificar(pedido: { carpeta: string; comando: string; senal?: AbortSignal | undefined }): Promise<{ aprobada: boolean; informe: string }>;
  /** Una conversación nueva, que no vio cómo se hizo el cambio. */
  revisar(pedido: {
    carpeta: string;
    agente: 'revisor' | 'evaluador';
    mensaje: string;
    senal?: AbortSignal | undefined;
  }): Promise<{ texto: string; sesion: string }>;
  consumo(sesiones: string[]): Promise<Consumo>;
};

/** Las dos líneas con las que empieza todo informe. Van en español, pero un informe en inglés puede traducirlas igual. */
export const leerVeredicto = (texto: string) => {
  const limpio = texto.replace(/[*`]/g, '');
  const commit = /^\s*Commit:\s*([0-9a-f]{7,40})\b/im.exec(limpio)?.[1]?.toLowerCase();
  const veredicto = /^\s*(?:Veredicto|Verdict):\s*(aprobado|rechazado|approved|rejected)\s*\.?\s*$/im.exec(limpio)?.[1]?.toLowerCase();
  return commit && veredicto ? { commit, aprobado: veredicto === 'aprobado' || veredicto === 'approved' } : null;
};

/** Cómo se llama cada uno en el plugin. */
const AGENTE = { revisor: 'reviewer', evaluador: 'evaluator' };

type Linea = { message?: { id?: string; usage?: Record<string, unknown> } };

/** Suma lo que gastó una conversación. Un mismo mensaje aparece en varias líneas: cuenta una vez. */
export const sumarConsumo = (jsonl: string, total: Consumo) => {
  const usos = new Map<string, Record<string, unknown>>();
  for (const linea of jsonl.split('\n')) {
    if (!linea.includes('"usage"')) continue;
    try {
      const { message } = JSON.parse(linea) as Linea;
      if (message?.id && message.usage) usos.set(message.id, message.usage);
    } catch {
      // La última línea puede estar a medio escribir.
    }
  }
  const numero = (valor: unknown) => (typeof valor === 'number' ? valor : 0);
  for (const uso of usos.values()) {
    total.entrada += numero(uso.input_tokens) + numero(uso.cache_creation_input_tokens);
    total.cache += numero(uso.cache_read_input_tokens);
    total.salida += numero(uso.output_tokens);
  }
};

const listar = (carpeta: string) => readdir(carpeta).catch(() => []);

export const crearRevisores = (
  claude = 'claude',
  conversaciones = CONVERSACIONES,
): Revisores => ({
  async verificar({ carpeta, comando, senal }) {
    const final = await ejecutarLargo('/bin/bash', ['-c', comando], { cwd: carpeta, limiteMs: LIMITE_VERIFICACION_MS, senal });
    if (final.codigo === 127) throw new Error(`No se pudo correr "${comando}": ${final.errores.trim().slice(-500)}`);
    const salida = `${final.salida}\n${final.errores}`.trim().slice(-MAX_SALIDA);
    return {
      aprobada: final.codigo === 0,
      informe: final.vencido ? `Tardó más de ${LIMITE_VERIFICACION_MS / 60_000} minutos.\n${salida}` : salida,
    };
  },

  async revisar({ carpeta, agente, mensaje, senal }) {
    const final = await ejecutarLargo(
      claude,
      [
        '--print',
        '--output-format',
        'json',
        '--agent',
        `human-auto-code:${AGENTE[agente]}`,
        '--plugin-dir',
        PLUGIN,
        '--permission-mode',
        'auto',
        '--strict-mcp-config',
        '--no-chrome',
      ],
      { cwd: carpeta, limiteMs: LIMITE_REVISION_MS, senal, entrada: mensaje },
    );
    if (final.vencido) throw new Error(`El ${agente} tardó más de ${LIMITE_REVISION_MS / 60_000} minutos.`);
    let datos: { result?: unknown; session_id?: unknown; is_error?: unknown };
    try {
      datos = JSON.parse(final.salida) as typeof datos;
    } catch {
      throw new Error(`El ${agente} no respondió: ${(final.errores || final.salida).trim().slice(-500)}`);
    }
    const texto = String(datos.result ?? '').trim();
    if (datos.is_error || final.codigo !== 0) throw new Error(`El ${agente} falló: ${texto.slice(-500)}`);
    return { texto, sesion: String(datos.session_id ?? '') };
  },

  async consumo(sesiones) {
    const total: Consumo = { entrada: 0, cache: 0, salida: 0 };
    for (const proyecto of await listar(conversaciones)) {
      const carpeta = join(conversaciones, proyecto);
      const archivos = new Set(await listar(carpeta));
      for (const sesion of new Set(sesiones)) {
        if (!sesion || !archivos.has(`${sesion}.jsonl`)) continue;
        sumarConsumo(await readFile(join(carpeta, `${sesion}.jsonl`), 'utf8'), total);
        const ayudantes = join(carpeta, sesion, 'subagents');
        for (const archivo of await listar(ayudantes)) {
          if (archivo.endsWith('.jsonl')) sumarConsumo(await readFile(join(ayudantes, archivo), 'utf8'), total);
        }
      }
    }
    return total;
  },
});
