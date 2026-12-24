import { createHash } from 'node:crypto';
import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import type { Proyecto } from '../compartido/tipos.ts';
import { git } from './copia.ts';
import { ejecutarLargo } from './ejecutar.ts';

/** Cómo se publica cada proyecto lo dice su repositorio, con estos archivos. */
const RECETA = 'docs/auto-code/produccion.json';
const GUIONES = 'scripts/produccion/';
const LIMITE_MS = 45 * 60_000;

export type Receta = {
  /** Escribe el commit que está publicado ahora. */
  version: string;
  /** Deja la base y los archivos en $FABRICA_COPIA. */
  copia: string;
  /** Restaura $FABRICA_COPIA en un lugar descartable y comprueba los datos. */
  restaurar: string;
  /** Publica y comprueba en desarrollo, o null si el proyecto no tiene ese entorno. */
  desarrollo: { publicar: string; comprobar: string } | null;
  /** Null si se publica al integrar. */
  publicar: string | null;
  /** Falla si producción no responde bien con $FABRICA_COMMIT. */
  comprobar: string;
  /** Vuelve a $FABRICA_ANTERIOR. */
  volver: string;
};

/** Lee la receta de un commit. Null si el proyecto no tiene; falla si está incompleta. */
export const leerReceta = async (carpeta: string, commit: string, alIntegrar: boolean): Promise<Receta | null> => {
  const existe = (await git(carpeta, 'ls-tree', '--name-only', commit, RECETA)).trim() !== '';
  if (!existe) return null;
  let datos: Record<string, unknown>;
  try {
    datos = JSON.parse(await git(carpeta, 'show', `${commit}:${RECETA}`)) as Record<string, unknown>;
  } catch {
    throw new Error(`${RECETA} no es JSON válido.`);
  }
  // Solo guiones de esa carpeta: así la firma cubre todo lo que se ejecuta.
  const guion = (valor: unknown, nombre: string) => {
    const ruta = typeof valor === 'string' ? valor.trim() : '';
    if (!/^scripts\/produccion\/[\w.-]+( [\w.=:/-]+)*$/.test(ruta) || ruta.includes('..')) {
      throw new Error(`En ${RECETA}, "${nombre}" tiene que ser un guion de ${GUIONES}.`);
    }
    return ruta;
  };
  const { desarrollo } = datos;
  if (desarrollo === undefined) throw new Error(`En ${RECETA} falta "desarrollo". Pon null si no existe ese entorno.`);
  const dev = desarrollo as Record<string, unknown> | null;
  return {
    version: guion(datos.version, 'version'),
    copia: guion(datos.copia, 'copia'),
    restaurar: guion(datos.restaurar, 'restaurar'),
    desarrollo: dev && {
      publicar: guion(dev.publicar, 'desarrollo.publicar'),
      comprobar: guion(dev.comprobar, 'desarrollo.comprobar'),
    },
    publicar: alIntegrar ? null : guion(datos.publicar, 'publicar'),
    comprobar: guion(datos.comprobar, 'comprobar'),
    volver: guion(datos.volver, 'volver'),
  };
};

/** Identifica la receta y sus guiones. Si cambian, la persona tiene que habilitar producción otra vez. */
export const firmar = async (carpeta: string, commit: string) =>
  createHash('sha256').update(await git(carpeta, 'ls-tree', '-r', commit, '--', RECETA, GUIONES)).digest('hex');

/** Por qué este commit no puede llegar a producción, o ''. */
export const frenoDeProduccion = async (proyecto: Proyecto, carpeta: string, commit: string) => {
  const { produccion, firma, alIntegrar } = proyecto.despliegue;
  if (produccion === 'bloqueada') return 'Producción sigue bloqueada: falta comprobar una copia de seguridad.';
  if (!(await leerReceta(carpeta, commit, alIntegrar))) return `Falta ${RECETA}, que dice cómo se publica.`;
  if ((await firmar(carpeta, commit)) !== firma) return 'Cambió cómo se publica este proyecto. Revísalo y vuelve a habilitar producción.';
  return '';
};

export type Fallo = { motivo: string; informe: string };

type Pedido = {
  carpeta: string;
  proyecto: Proyecto;
  commit: string;
  anterior: string;
  senal?: AbortSignal | undefined;
  hacer: (actividad: string) => Promise<void>;
};

export type Produccion = ReturnType<typeof crearProduccion>;

export const crearProduccion = (copias: string) => {
  const correr = async (guion: string, { carpeta, proyecto, commit, anterior, senal }: Pedido, copia: string) => {
    const [archivo = '', ...argumentos] = guion.split(' ');
    const final = await ejecutarLargo(join(carpeta, archivo), argumentos, {
      cwd: carpeta,
      limiteMs: LIMITE_MS,
      senal,
      entorno: { FABRICA_COMMIT: commit, FABRICA_ANTERIOR: anterior, FABRICA_COPIA: copia, FABRICA_REPO: proyecto.carpeta },
    });
    const salida = `${final.salida}\n${final.errores}`.trim().slice(-6000);
    return { bien: final.codigo === 0, salida: final.vencido ? `Tardó demasiado.\n${salida}` : salida };
  };

  return {
    /**
     * A qué versión habría que volver. Se le pregunta a producción: la persona
     * pudo publicar por su cuenta, o puede haber cambios integrados sin publicar.
     */
    async version(pedido: Omit<Pedido, 'anterior'>, receta: Receta) {
      await pedido.hacer('Mirando qué versión está publicada');
      const { bien, salida } = await correr(receta.version, { ...pedido, anterior: '' }, '');
      const sha = /\b[0-9a-f]{7,40}\b/.exec(salida)?.[0];
      const commit = bien && sha ? await git(pedido.carpeta, 'rev-parse', '--verify', '--quiet', `${sha}^{commit}`).catch(() => '') : '';
      if (!commit) throw new Error(`No se sabe qué versión está en producción, así que no habría a dónde volver. ${salida.slice(-300)}`);
      return commit.trim();
    },

    /** Copia producción y comprueba que esa copia se puede restaurar. Sin las dos cosas no se publica. */
    async respaldar(pedido: Pedido, receta: Receta): Promise<{ fallo: Fallo | null; copia: string }> {
      const cuando = new Date().toISOString().replace(/[:.]/g, '-');
      const copia = join(copias, pedido.proyecto.id, `${cuando}-${pedido.commit.slice(0, 7)}`);
      await mkdir(copia, { recursive: true, mode: 0o700 });
      await pedido.hacer('Copia de seguridad');
      const hecha = await correr(receta.copia, pedido, copia);
      if (!hecha.bien) return { copia, fallo: { motivo: 'Falló la copia de seguridad.', informe: hecha.salida } };
      if ((await readdir(copia)).length === 0) {
        return { copia, fallo: { motivo: 'La copia de seguridad quedó vacía.', informe: hecha.salida } };
      }
      await pedido.hacer('Restaurando la copia para comprobarla');
      const restaurada = await correr(receta.restaurar, pedido, copia);
      return { copia, fallo: restaurada.bien ? null : { motivo: 'La copia no se pudo restaurar.', informe: restaurada.salida } };
    },

    async probarEnDesarrollo(pedido: Pedido, receta: Receta): Promise<Fallo | null> {
      if (!receta.desarrollo) return null;
      await pedido.hacer('Publicando en desarrollo');
      for (const guion of [receta.desarrollo.publicar, receta.desarrollo.comprobar]) {
        const paso = await correr(guion, pedido, '');
        if (!paso.bien) return { motivo: `Falló en desarrollo, con ${guion}.`, informe: paso.salida };
      }
      return null;
    },

    /** Publica, salvo que ya lo haya hecho la integración, y comprueba. */
    async publicar(pedido: Pedido, receta: Receta, yaPublicado: boolean): Promise<Fallo | null> {
      if (receta.publicar && !yaPublicado) {
        await pedido.hacer('Publicando en producción');
        const paso = await correr(receta.publicar, pedido, '');
        if (!paso.bien) return { motivo: 'Falló al publicar en producción.', informe: paso.salida };
      }
      await pedido.hacer('Comprobando producción');
      const paso = await correr(receta.comprobar, pedido, '');
      return paso.bien ? null : { motivo: 'Producción no respondió bien.', informe: paso.salida };
    },

    async volver(pedido: Pedido, receta: Receta, copia: string): Promise<Fallo | null> {
      await pedido.hacer('Volviendo a la versión anterior');
      for (const guion of [receta.volver, receta.comprobar]) {
        // Después de volver, la versión que tiene que responder es la anterior.
        const commit = guion === receta.comprobar ? pedido.anterior : pedido.commit;
        const paso = await correr(guion, { ...pedido, commit }, copia);
        if (!paso.bien) return { motivo: `No se pudo volver atrás: falló ${guion}.`, informe: paso.salida };
      }
      return null;
    },
  };
};
