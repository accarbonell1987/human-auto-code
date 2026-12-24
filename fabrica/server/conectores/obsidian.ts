import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';

import { parseDocument } from 'yaml';

import { ESTADOS, PRIORIDADES, RIESGOS, terminada, TIPOS, type Tarea, type Tipo } from '../../compartido/tipos.ts';
import type { CambioDeTarea, FuenteDeTareas, Registro } from './tipos.ts';

const CARPETA = 'Tareas';
const INFORME = '## Informe de la fábrica';
const REGISTRO = '## Registro de la fábrica';

/**
 * Obsidian guarda unos dos segundos después de la última tecla. Una nota que
 * cambió hace menos que esto puede estar en plena edición: no se toca.
 */
const REPOSO_MS = 4000;

const CABECERA = /^---\r?\n([\s\S]*?)\r?\n?---[ \t]*(?:\r?\n|$)/;

const PLANTILLA = `---
proyecto:
estado: Idea
prioridad: Media
riesgo: Medio
tipo: Automático
depende:
pr:
---

Qué se quiere:

Está bien cuando:

-
`;

const TABLERO = `filters:
  and:
    - file.inFolder("${CARPETA}")
    - file.ext == "md"
views:
  - type: table
    name: Todas
    order:
      - file.name
      - proyecto
      - estado
      - prioridad
      - riesgo
      - tipo
      - pr
  - type: kanban
    name: Kanban
    groupBy:
      property: note.estado
      direction: ASC
    groupOrder:
${ESTADOS.map((estado) => `      - ${estado}`).join('\n')}
    order:
      - file.name
      - proyecto
      - prioridad
`;

/** Crea lo que falte de la bóveda. Nunca reemplaza un archivo existente. */
export const prepararBoveda = async (boveda: string, proyectos: string[] = []) => {
  await mkdir(join(boveda, '.obsidian'), { recursive: true });
  await mkdir(join(boveda, 'Plantillas'), { recursive: true });
  for (const proyecto of ['', ...proyectos]) {
    await mkdir(join(boveda, CARPETA, nombreDeArchivo(proyecto)), { recursive: true });
  }
  await crearSiFalta(join(boveda, 'Plantillas', 'Tarea.md'), PLANTILLA);
  await crearSiFalta(join(boveda, 'Tareas.base'), TABLERO);
  await crearSiFalta(join(boveda, '.obsidian', 'templates.json'), '{\n  "folder": "Plantillas"\n}\n');
};

const crearSiFalta = async (ruta: string, texto: string) => {
  try {
    await writeFile(ruta, texto, { flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
};

/** Quita lo que Obsidian o el sistema de archivos no aceptan en un nombre. */
export const nombreDeArchivo = (texto: string) =>
  texto
    .replace(/[\\/:*?"<>|#^[\]\p{Cc}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+/, '')
    .slice(0, 120)
    .trim();

export const sinAcentos = (texto: string) =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

/** Acepta diferencias de mayúsculas y acentos: la persona escribe a mano. */
const elegir = <T extends string>(valor: unknown, opciones: readonly T[], porDefecto: T): T | null => {
  if (valor === null || valor === undefined || valor === '') return porDefecto;
  return opciones.find((opcion) => sinAcentos(opcion) === sinAcentos(String(valor))) ?? null;
};

const texto = (valor: unknown) => (valor === null || valor === undefined ? '' : String(valor).trim());

/** Un enlace de Obsidian, con comillas o sin ellas, un título o una lista de cualquiera de los dos. */
const leerDependencias = (valor: unknown) =>
  [valor]
    .flat(Infinity)
    .map((v) => texto(v).replace(/^\[\[|\]\]$/g, '').replace(/[|#].*$/, '').replace(/\.md$/, '').trim())
    .filter(Boolean);

export const sinMd = (origen: string) => origen.replace(/\.md$/, '');

/** Cambia cada nombre por el id de su tarea. Si no la encuentra lo deja como está, y la tarea espera. */
const resolverDependencias = (tareas: Tarea[]) => {
  const avisos: string[] = [];
  const buscarla = (nombre: string, para: Tarea) => {
    const buscado = sinAcentos(nombre);
    const exacta = tareas.find((t) => t.id === nombre || sinAcentos(sinMd(t.origen)) === buscado);
    if (exacta) return exacta;
    const iguales = tareas.filter((t) => sinAcentos(t.titulo) === buscado);
    const cercanas = iguales.filter((t) => t.proyecto === para.proyecto);
    return iguales.length === 1 ? iguales[0] : cercanas.length === 1 ? cercanas[0] : undefined;
  };
  for (const tarea of tareas) {
    tarea.depende = tarea.depende.map((nombre) => {
      const otra = buscarla(nombre, tarea);
      if (!otra && !terminada(tarea)) avisos.push(`${tarea.origen}: depende de "${nombre}", que no existe o no es la única con ese nombre.`);
      return otra?.id ?? nombre;
    });
    tarea.revision &&= buscarla(tarea.revision, tarea)?.id ?? '';
  }
  return avisos;
};

type Nota = { tarea: Tarea; ruta: string };

/** Lee varias notas juntas: avisa de las que no se entienden o repiten id, y enlaza las que dependen de otra. */
export const leerNotas = (archivos: { contenido: string; origen: string; ruta: string; creada: number }[]) => {
  const notas: Nota[] = [];
  const avisos: string[] = [];
  const vistos = new Map<string, string>();
  for (const { contenido, origen, ruta, creada } of archivos) {
    const nota = leerNota(contenido, origen, creada);
    if (typeof nota === 'string') {
      avisos.push(nota);
      continue;
    }
    const otra = vistos.get(nota.id);
    if (otra) {
      avisos.push(`${origen}: tiene el mismo id que ${otra}. Borra la propiedad id de la copia.`);
      continue;
    }
    vistos.set(nota.id, origen);
    notas.push({ tarea: nota, ruta });
  }
  avisos.push(...resolverDependencias(notas.map((nota) => nota.tarea)));
  return { notas, avisos };
};

export const leerNota = (contenido: string, origen: string, creada: number): Tarea | string => {
  const cabecera = CABECERA.exec(contenido);
  if (!cabecera) return `${origen}: no tiene propiedades, así que no se toma como tarea.`;
  const documento = parseDocument(cabecera[1] ?? '');
  if (documento.errors.length > 0) return `${origen}: sus propiedades tienen un error de formato.`;
  const datos = (documento.toJS() ?? {}) as Record<string, unknown>;

  const estado = elegir(datos.estado, ESTADOS, 'Idea');
  const prioridad = elegir(datos.prioridad, PRIORIDADES, 'Media');
  const riesgo = elegir(datos.riesgo, RIESGOS, 'Medio');
  const tipo = elegir(datos.tipo, TIPOS, 'Automático');
  if (!estado) return `${origen}: el estado "${texto(datos.estado)}" no existe. Usa ${ESTADOS.join(', ')}.`;
  if (!prioridad) return `${origen}: la prioridad "${texto(datos.prioridad)}" no existe.`;
  if (!riesgo) return `${origen}: el riesgo "${texto(datos.riesgo)}" no existe.`;
  if (!tipo) return `${origen}: el tipo "${texto(datos.tipo)}" no existe. Usa ${TIPOS.join(', ')}.`;

  // Sin propiedad, el proyecto es la carpeta que contiene la nota.
  const partes = origen.split('/');
  const proyecto = texto(datos.proyecto) || (partes.length > 2 ? (partes[1] ?? '') : '');
  const { detalle, informe } = partir(contenido.slice(cabecera[0].length));

  return {
    id: texto(datos.id) || `n-${createHash('sha256').update(origen).digest('hex').slice(0, 10)}`,
    proyecto,
    titulo: basename(origen, '.md'),
    detalle: detalle.trim(),
    estado,
    prioridad,
    riesgo,
    tipo,
    informe: informe.slice(INFORME.length + 1).trim(),
    pr: texto(datos.pr),
    depende: leerDependencias(datos.depende),
    revision: leerDependencias(datos.revision)[0] ?? '',
    creada: Date.parse(texto(datos.creada)) || creada,
    origen,
    persona: texto(datos.persona).replace(/^@/, '').toLowerCase(),
    cuartos: [datos.cuartos].flat().map((c) => texto(c).toLowerCase()).filter(Boolean),
    aprobo: texto(datos.aprobo).toLowerCase(),
    tiene: '',
  };
};

/** Lo que agrega la fábrica va al final de la nota: primero el informe y después el registro. */
const partir = (cuerpo: string) => {
  const sinRegistro = cuerpo.indexOf(`\n${REGISTRO}`);
  const fin = sinRegistro >= 0 ? sinRegistro : cuerpo.length;
  const suyo = cuerpo.slice(0, fin);
  const corte = suyo.indexOf(`\n${INFORME}`);
  return corte >= 0
    ? { detalle: suyo.slice(0, corte), informe: suyo.slice(corte), registro: cuerpo.slice(fin) }
    : { detalle: suyo, informe: '', registro: cuerpo.slice(fin) };
};

/** Cambia solo las propiedades pedidas y el informe, si hay; el resto de la nota queda igual. */
export const editarNota = (
  contenido: string,
  propiedades: Record<string, string | string[]>,
  registro: Registro[] = [],
  informe = '',
) => {
  const cabecera = CABECERA.exec(contenido);
  if (!cabecera) throw new Error('La nota no tiene propiedades.');
  const salto = contenido.includes('\r\n') ? '\r\n' : '\n';
  const documento = parseDocument((cabecera[1] ?? '').replaceAll('\r\n', '\n'));
  if (documento.errors.length > 0) throw new Error('Las propiedades de la nota tienen un error de formato.');
  for (const [clave, valor] of Object.entries(propiedades)) documento.set(clave, documento.createNode(valor));
  const yaml = documento.toString({ lineWidth: 0, nullStr: '' }).trimEnd().replaceAll('\n', salto);

  let cuerpo = contenido.slice(cabecera[0].length);
  if (informe) {
    const partes = partir(cuerpo);
    cuerpo = `${partes.detalle.trimEnd()}${salto}${salto}${INFORME}${salto}${salto}${informe.trim().replace(/\r?\n/g, salto)}${salto}${partes.registro}`;
  }
  if (registro.length > 0) {
    const formato = new Intl.DateTimeFormat('es', { dateStyle: 'short', timeStyle: 'short' });
    const lineas = registro
      .map(({ cuando, texto }) => `- ${formato.format(cuando)} · ${texto.replace(/\s*\r?\n\s*/g, ' ')}`)
      .join(salto);
    const base = cuerpo.trimEnd();
    cuerpo = cuerpo.includes(REGISTRO)
      ? `${base}${salto}${lineas}${salto}`
      : `${base}${salto}${salto}${REGISTRO}${salto}${salto}${lineas}${salto}`;
  }
  return `---${salto}${yaml}${salto}---${salto}${cuerpo}`;
};

/** Automático es lo mismo que nada: la nota no lo lleva. */
export const tipoSiHay = (tipo: Tipo = 'Automático'): Record<string, string> => (tipo === 'Automático' ? {} : { tipo });

export const crearFuenteObsidian = (boveda: string, reposoMs = REPOSO_MS): FuenteDeTareas => {
  const raiz = join(boveda, CARPETA);

  const leerCarpeta = async () => {
    const entradas = await readdir(raiz, { recursive: true, withFileTypes: true });
    const rutas = entradas
      .filter((e) => e.isFile() && e.name.endsWith('.md') && !e.name.startsWith('.'))
      .map((e) => join(e.parentPath, e.name))
      .sort();
    const archivos: Parameters<typeof leerNotas>[0] = [];
    for (const ruta of rutas) {
      const origen = relative(boveda, ruta).split('\\').join('/');
      try {
        const [contenido, datos] = await Promise.all([readFile(ruta, 'utf8'), stat(ruta)]);
        archivos.push({ contenido, origen, ruta, creada: datos.birthtimeMs || datos.mtimeMs });
      } catch (error) {
        // La nota se movió o se borró mientras se leía la carpeta.
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    }
    return leerNotas(archivos);
  };

  const buscar = async (id: string) => (await leerCarpeta()).notas.find((nota) => nota.tarea.id === id) ?? null;

  return {
    async listar() {
      const { notas, avisos } = await leerCarpeta();
      return { tareas: notas.map((nota) => nota.tarea), avisos };
    },

    async leer(id) {
      return (await buscar(id))?.tarea ?? null;
    },

    async crear(nueva) {
      const titulo = nombreDeArchivo(nueva.titulo);
      if (!titulo) throw new Error('La tarea necesita un título.');
      const enlazar = async (clave: 'depende' | 'revision') => {
        const otra = nueva[clave] ? (await buscar(nueva[clave]))?.tarea : undefined;
        return otra ? { [clave]: `[[${sinMd(otra.origen)}|${otra.titulo}]]` } : {};
      };
      const id = `t-${randomBytes(4).toString('hex')}`;
      const vacia = '---\n---\n';
      const contenido = `${editarNota(vacia, {
        proyecto: nueva.proyecto,
        estado: nueva.estado,
        prioridad: nueva.prioridad,
        riesgo: nueva.riesgo,
        ...tipoSiHay(nueva.tipo),
        ...(await enlazar('depende')),
        ...(await enlazar('revision')),
        pr: '',
        id,
      })}\n${nueva.detalle.trim()}\n`;
      for (let numero = 1; ; numero += 1) {
        const nombre = numero === 1 ? titulo : `${titulo} ${numero}`;
        const ruta = join(raiz, nombreDeArchivo(nueva.proyecto), `${nombre}.md`);
        await mkdir(dirname(ruta), { recursive: true });
        try {
          await writeFile(ruta, contenido, { flag: 'wx' });
          const tarea = await buscar(id);
          if (!tarea) throw new Error('La nota se creó, pero no se pudo leer.');
          return tarea.tarea;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        }
      }
    },

    async cambiar(id: string, { informe, ...propiedades }: CambioDeTarea, registro: Registro[] = []) {
      const nota = await buscar(id);
      if (!nota) throw new Error('La nota de esta tarea ya no existe.');
      const datos = await stat(nota.ruta);
      if (Date.now() - datos.mtimeMs < reposoMs) return false;
      const contenido = await readFile(nota.ruta, 'utf8');
      const nuevo = editarNota(contenido, { ...propiedades, id }, registro, informe);
      // Última comprobación: si alguien guardó entre la lectura y ahora, se deja para después.
      if ((await stat(nota.ruta)).mtimeMs !== datos.mtimeMs) return false;
      await writeFile(nota.ruta, nuevo);
      return true;
    },
  };
};
