import { open, readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, relative } from 'node:path';

import type { Accion } from '../compartido/tipos.ts';
import { base, git } from './copia.ts';

export const CONVERSACIONES = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects');

/** Alcanza para las últimas acciones sin leer entera una conversación de varios megas. */
const COLA_BYTES = 256 * 1024;

type Bloque = { type?: string; name?: string; input?: Record<string, unknown> };

const describir = ({ name = '', input = {} }: Bloque, carpeta: string) => {
  const dato = (clave: string) => (typeof input[clave] === 'string' ? input[clave] : '');
  const ruta = dato('file_path') || dato('notebook_path');
  const dentro = ruta && relative(carpeta, ruta);
  // De lo que está fuera de la copia basta el nombre.
  const archivo = dentro.startsWith('..') ? (ruta.split('/').at(-1) ?? '') : dentro;
  switch (name) {
    case 'Bash':
      // El comando puede llevar una clave: solo se muestra su descripción.
      return dato('description') || 'Ejecuta un comando';
    case 'Edit':
    case 'Write':
    case 'NotebookEdit':
      return `Escribe ${archivo}`;
    case 'Read':
      return `Lee ${archivo}`;
    case 'Grep':
    case 'Glob':
      return 'Busca en el código';
    case 'WebSearch':
    case 'WebFetch':
      return 'Consulta la web';
    case 'Skill':
      return `Sigue la guía ${dato('skill')}`;
    case 'Agent':
    case 'Task':
      return `Consulta a un ayudante: ${dato('description')}`;
    default:
      return `Usa ${name}`;
  }
};

/** Lo último que hizo Claude, según el final de su conversación. */
export const leerAccion = (jsonl: string, carpeta: string) => {
  for (const linea of jsonl.split('\n').toReversed()) {
    if (!linea.includes('"tool_use"')) continue;
    try {
      const { message } = JSON.parse(linea) as { message?: { content?: unknown } };
      const bloques = Array.isArray(message?.content) ? (message.content as Bloque[]) : [];
      const uso = bloques.findLast((b) => b.type === 'tool_use');
      if (uso) return describir(uso, carpeta).replace(/\s+/g, ' ').slice(0, 160);
    } catch {
      // La primera línea llega cortada y la última puede estar a medio escribir.
    }
  }
  return '';
};

const masReciente = async (carpeta: string) => {
  const nombres = await readdir(carpeta, { recursive: true }).catch(() => []);
  const archivos = await Promise.all(
    nombres
      .filter((n) => n.endsWith('.jsonl'))
      .map(async (n) => {
        const ruta = join(carpeta, n);
        const datos = await stat(ruta).catch(() => null);
        return { ruta, cuando: datos?.mtimeMs ?? 0, bytes: datos?.size ?? 0 };
      }),
  );
  return archivos.sort((a, b) => b.cuando - a.cuando)[0];
};

/**
 * Lo último que hizo cualquier conversación abierta en esa carpeta: el agente,
 * un revisor o sus ayudantes. Nada si no hubo actividad después de `desde`.
 */
export const mirarAccion = async (carpeta: string, desde: number, conversaciones = CONVERSACIONES): Promise<Accion | null> => {
  const ultima = await masReciente(join(conversaciones, carpeta.replace(/[^a-zA-Z0-9]/g, '-')));
  if (!ultima || ultima.cuando < desde) return null;
  const archivo = await open(ultima.ruta);
  try {
    const largo = Math.min(COLA_BYTES, ultima.bytes);
    const { buffer, bytesRead } = await archivo.read(Buffer.alloc(largo), 0, largo, ultima.bytes - largo);
    return { texto: leerAccion(buffer.toString('utf8', 0, bytesRead), carpeta), cuando: Math.round(ultima.cuando) };
  } finally {
    await archivo.close();
  }
};

/** Archivos distintos que cambia la tarea, con o sin commit, y sus commits. */
export const medirCambios = async (carpeta: string, repositorio: string, rama: string) => {
  const origen = await base(repositorio, rama);
  // Sin candados opcionales: el agente usa git en la misma carpeta.
  const leer = (...argumentos: string[]) => git(carpeta, '--no-optional-locks', ...argumentos);
  const [conCommit, sinCommit, nuevos, commits] = await Promise.all([
    leer('diff', '--name-only', '-z', `${origen}...HEAD`),
    leer('diff', '--name-only', '-z', 'HEAD'),
    leer('ls-files', '--others', '--exclude-standard', '-z'),
    leer('rev-list', '--count', '--no-merges', `${origen}..HEAD`),
  ]);
  const archivos = new Set([conCommit, sinCommit, nuevos].flatMap((s) => s.split('\0')).filter(Boolean));
  return { archivos: archivos.size, commits: Number(commits) };
};
