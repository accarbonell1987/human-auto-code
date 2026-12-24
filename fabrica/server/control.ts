import { basename } from 'node:path';

import type { Idioma } from '../compartido/idioma.ts';
import {
  crearPregunta,
  EXIGIDAS,
  REVISIONES,
  type Corrida,
  type Pregunta,
  type Proyecto,
  type Revision,
  type Riesgo,
  type Tarea,
  type TipoDeRevision,
} from '../compartido/tipos.ts';
import { crearCopiaDePaso, faltaEntregar, quitarCopiaDePaso } from './copia.ts';
import { entregaDe } from './entregas.ts';
import {
  archivosDe,
  cabeza,
  crearMerge,
  destinoDe,
  estaAlDia,
  limpiar,
  ponerAlDia,
  publicarMerge,
  restaurar,
  revertir,
  seCruzan,
  soloTareas,
  vueltaAtrasDe,
  sobreDestino,
  verificacionDe,
  yaIntegrado,
  type Github,
  type Lugar,
} from './integrar.ts';
import { cuerpoDelPr, mensajeAbuso, mensajeEvaluador, mensajeRevisor } from './mensajes.ts';
import { frenoDeProduccion, leerReceta, type Fallo, type Produccion, type Receta } from './produccion.ts';
import { leerVeredicto, type Revisores } from './revisores.ts';

export const REINTENTAR = 'Volver a intentar';

/** Cuántas veces se pone al día la rama antes de avisar que otros integran más rápido. */
const MAX_VUELTAS = 5;

export type Salida =
  | { tipo: 'corregir'; motivo: string; informe: string }
  | { tipo: 'preguntar'; pregunta: Pregunta }
  | { tipo: 'retenida'; motivo: string }
  /** Falló algo de afuera: la tarea sigue en control y se vuelve a intentar. */
  | { tipo: 'reintentar'; motivo: string }
  /** Otra persona del equipo tiene una llave que hace falta. Se vuelve a mirar en un rato. */
  | { tipo: 'esperar'; motivo: string }
  | { tipo: 'integrada' };

/** En un proyecto de equipo hay que tener las llaves. Cada pedido devuelve por qué hay que esperar, o ''. */
export type Permisos = {
  /** Deja la tarea como Integrada en su rama. */
  cerrarArchivo(carpeta: string): Promise<void>;
  /** Las de todos los cuartos que tocó el cambio, también los que no pidió. */
  cuartos(archivos: string[]): Promise<string>;
  /** La de integrar, que se conserva hasta que el control termina. */
  turno(): Promise<string>;
  /** Una última mirada al servidor antes de lo que no tiene vuelta atrás. */
  siguen(): Promise<boolean>;
};

export type Contexto = {
  corrida: Corrida;
  proyecto: Proyecto;
  /** Se vuelve a pedir: la persona puede cambiar el riesgo mientras se revisa. */
  tarea: () => Tarea;
  /** El de la persona, que también puede cambiarlo. */
  idioma: () => Idioma;
  revisores: Revisores;
  github: Github;
  produccion: Produccion;
  permisos: Permisos | null;
  senal: AbortSignal;
  /** Desde acá ya no se puede interrumpir: hay que terminar o revertir. */
  sinVueltaAtras: () => void;
  /** Cuenta un paso en la nota y el tablero, y guarda. */
  contar: (texto: string, pr?: string) => Promise<void>;
  hacer: (actividad: string) => Promise<void>;
};

const preguntar = (texto: string): Salida => ({ tipo: 'preguntar', pregunta: crearPregunta(texto, [REINTENTAR]) });

/**
 * Lleva un cambio terminado hasta la rama de destino. Se puede repetir desde
 * el principio en cualquier momento: lo aprobado para el mismo commit no se
 * vuelve a revisar, y un merge a medias se termina.
 */
export const controlar = async (c: Contexto): Promise<Salida> => {
  const { corrida, proyecto, github, permisos, senal } = c;
  const lugar: Lugar = { carpeta: corrida.carpeta, repositorio: proyecto.carpeta, rama: proyecto.rama };
  const destino = await destinoDe(proyecto.carpeta);

  if (corrida.integracion) {
    const espera = await permisos?.turno();
    if (espera) return { tipo: 'esperar', motivo: espera };
    c.sinVueltaAtras();
    const pr = c.tarea().pr;
    const merge = corrida.integracion.merge || (destino === 'github' && pr ? await github.mergeDe(lugar.carpeta, pr) : '');
    if (merge && (await yaIntegrado(lugar, merge))) {
      corrida.integracion.merge = merge;
      return cerrar(c, lugar, merge);
    }
    corrida.integracion = null;
  }

  const comando = proyecto.verificacion || (await verificacionDe(lugar.carpeta));
  if (!comando) {
    return preguntar(`${proyecto.nombre} no tiene un comando de verificación, así que nada se puede integrar solo. Escríbelo en Proyectos.`);
  }

  for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta += 1) {
    senal.throwIfAborted();
    const falta = await faltaEntregar(lugar.carpeta, lugar.repositorio, lugar.rama);
    if (falta) return { tipo: 'corregir', motivo: 'El trabajo no está entregado.', informe: falta };

    await c.hacer(`Poniendo al día con ${proyecto.rama}`);
    const anterior = await cabeza(lugar.carpeta);
    await permisos?.cerrarArchivo(lugar.carpeta);
    const conflictos = await ponerAlDia(lugar);
    if (conflictos.length > 0) {
      return {
        tipo: 'corregir',
        motivo: `La rama ${proyecto.rama} cambió y hay conflictos.`,
        informe: `Integra ${destino === 'local' ? '' : 'origin/'}${proyecto.rama} en tu rama con \`git merge\` y resuélvelos sin perder ninguno de los dos cambios. Archivos:\n${conflictos.join('\n')}`,
      };
    }

    const espera = await permisos?.cuartos(await archivosDe(lugar));
    if (espera) return { tipo: 'esperar', motivo: espera };
    const commit = await cabeza(lugar.carpeta);
    if (commit !== anterior) await heredar(c, lugar, anterior, commit);
    const rechazo = await revisarCommit(c, lugar, commit, comando);
    if (rechazo) return rechazo;
    if (proyecto.despliegue.alIntegrar) {
      const freno = await frenoDeProduccion(proyecto, lugar.carpeta, commit);
      if (freno) return { tipo: 'retenida', motivo: freno };
    }

    let pr = '';
    if (destino === 'github') {
      await c.hacer('Abriendo el PR');
      const tarea = c.tarea();
      pr = await github.abrir(lugar, tarea.titulo, cuerpoDelPr(tarea, corrida, commit, c.idioma()));
      if (pr !== tarea.pr) await c.contar(`PR abierto: ${pr}`, pr);
      await c.hacer('Esperando las comprobaciones de GitHub');
      const fallaron = await github.esperarComprobaciones(lugar.carpeta, pr, senal);
      if (fallaron.length > 0) {
        return {
          tipo: 'corregir',
          motivo: 'Fallaron comprobaciones en GitHub.',
          informe: `${fallaron.join(', ')}. Mira por qué con \`gh pr checks ${pr}\` y \`gh run view --log-failed\`.`,
        };
      }
    }
    // Con la llave de integrar en la mano nadie más avanza la rama: si hay que ponerse al día, es la última vez.
    const turno = await permisos?.turno();
    if (turno) return { tipo: 'esperar', motivo: turno };
    // Mientras se revisaba pudo entrar otro cambio: lo aprobado ya no es lo que quedaría.
    if (!(await estaAlDia(lugar))) continue;
    // El riesgo pudo subir en el medio: se vuelve a mirar antes de integrar.
    if (faltantes(corrida, c.tarea().riesgo, commit).length > 0) continue;

    senal.throwIfAborted();
    // Si integrar publica, la copia va antes: después ya sería tarde.
    const publicando = proyecto.despliegue.alIntegrar ? await prepararPublicacion(c, lugar, commit) : undefined;
    if (publicando && 'motivo' in publicando) return { tipo: 'corregir', ...publicando };
    if (publicando && !(await estaAlDia(lugar))) continue;
    if (permisos && !(await permisos.siguen())) return { tipo: 'esperar', motivo: 'Una de sus llaves venció y la tomó otra persona.' };
    senal.throwIfAborted();
    c.sinVueltaAtras();
    await c.hacer(`Integrando en ${proyecto.rama}`);
    if (destino === 'github') {
      corrida.integracion = { merge: '', ...(publicando ? { publicando } : {}) };
      await c.hacer(`Integrando en ${proyecto.rama}`);
      await github.integrar(lugar.carpeta, pr, commit);
      const merge = await github.mergeDe(lugar.carpeta, pr, 6);
      if (!merge) throw new Error(`GitHub aceptó el merge de ${pr}, pero todavía no figura como integrado.`);
      corrida.integracion = { ...corrida.integracion, merge };
      return cerrar(c, lugar, merge);
    }
    const merge = await crearMerge(lugar, commit, c.tarea().titulo);
    if (!merge) continue;
    corrida.integracion = { merge, ...(publicando ? { publicando } : {}) };
    await c.hacer(`Integrando en ${proyecto.rama}`);
    await publicarMerge(lugar, merge);
    return cerrar(c, lugar, merge);
  }
  return preguntar(`${proyecto.rama} cambia más rápido de lo que se alcanza a revisar esta tarea.`);
};

/** Las que hace Claude leyendo o probando el cambio. */
type Lectura = Exclude<(typeof EXIGIDAS)[Riesgo][number], 'verificacion'>;

const faltantes = (corrida: Corrida, riesgo: Riesgo, commit: string) =>
  EXIGIDAS[riesgo].filter((tipo) => {
    const ultima = corrida.revisiones.findLast((r) => r.tipo === tipo && r.commit === commit);
    return !ultima?.aprobada || (riesgo === 'Alto' && ultima.heredada);
  });

/**
 * Si la rama de destino avanzó en otros archivos, lo que se leyó sigue igual:
 * alcanza con repetir los tests sobre la mezcla. Con riesgo Alto se revisa todo.
 */
const heredar = async (c: Contexto, lugar: Lugar, anterior: string, commit: string) => {
  const { corrida } = c;
  const { riesgo } = c.tarea();
  // Que alguien cargue o cambie una tarea no toca el código: vale todo, también los tests.
  if (await soloTareas(lugar.carpeta, anterior, commit)) {
    corrida.revisiones.push(...corrida.revisiones.filter((r) => r.commit === anterior && r.aprobada).map((r) => ({ ...r, commit })));
    return;
  }
  const valen = EXIGIDAS[riesgo]
    .filter((tipo) => tipo !== 'verificacion')
    .flatMap((tipo) => corrida.revisiones.findLast((r) => r.tipo === tipo && r.commit === anterior) ?? [])
    .filter((r) => r.aprobada);
  if (riesgo === 'Alto' || valen.length === 0 || (await seCruzan(lugar.carpeta, anterior, commit))) return;
  corrida.revisiones.push(...valen.map((r) => ({ ...r, commit, cuando: Date.now(), heredada: true })));
  await c.contar(`${lugar.rama} avanzó en otros archivos: valen las revisiones de ${anterior.slice(0, 7)} y se repiten los tests.`);
};

const revisarCommit = async (c: Contexto, lugar: Lugar, commit: string, comando: string): Promise<Salida | null> => {
  const { corrida, revisores, senal } = c;
  for (;;) {
    const faltan = faltantes(corrida, c.tarea().riesgo, commit);
    if (faltan.length === 0) return null;
    senal.throwIfAborted();
    // Los tests van primero: tardan poco, y si fallan no vale la pena leer el cambio.
    if (faltan.includes('verificacion')) {
      await c.hacer(REVISIONES.verificacion);
      const resultado = await revisores
        .verificar({ carpeta: lugar.carpeta, comando, senal })
        .finally(() => restaurar(lugar.carpeta, commit));
      await anotarRevision(c, { tipo: 'verificacion', commit, sesion: '', ...resultado });
      if (!resultado.aprobada) return { tipo: 'corregir', motivo: `Falló \`${comando}\`.`, informe: resultado.informe };
    } else {
      const rechazo = await leerALaVez(c, lugar, commit, faltan.filter((tipo) => tipo !== 'verificacion'));
      if (rechazo) return rechazo;
    }
  }
};

const anotarRevision = async (c: Contexto, revision: Omit<Revision, 'cuando'>) => {
  c.corrida.revisiones.push({ ...revision, cuando: Date.now() });
  await c.contar(`${REVISIONES[revision.tipo]}: ${revision.aprobada ? 'aprobado' : 'rechazado'} (${revision.commit.slice(0, 7)}).`);
};

/** Dónde trabaja cada uno a la vez. El evaluador usa la copia de la tarea, que ya tiene las dependencias. */
export const copiaDe = (carpeta: string, tipo: Lectura) => (tipo === 'evaluador' ? carpeta : `${carpeta}-${tipo}`);

const lista = new Intl.ListFormat('es');
const nombrar = (tipos: Lectura[]) => lista.format(tipos.map((tipo) => REVISIONES[tipo]));

/** Espera a todos aunque uno rechace: así el agente corrige todo en una sola vuelta. */
const leerALaVez = async (c: Contexto, lugar: Lugar, commit: string, tipos: Lectura[]): Promise<Salida | null> => {
  const { corrida, proyecto, senal } = c;
  const pendientes = new Set(tipos);
  const contarPendientes = () => c.hacer(nombrar([...pendientes]));
  const pedido = { tarea: c.tarea(), proyecto, commit, decisiones: corrida.decisiones, idioma: c.idioma() };
  const copias = tipos.map((tipo) => copiaDe(lugar.carpeta, tipo)).filter((carpeta) => carpeta !== lugar.carpeta);
  await contarPendientes();
  try {
    for (const carpeta of copias) await crearCopiaDePaso(lugar.repositorio, basename(carpeta), commit);
    const finales = await Promise.allSettled(
      tipos.map(async (tipo) => {
        const mensaje = { revisor: mensajeRevisor, evaluador: mensajeEvaluador, abuso: mensajeAbuso }[tipo](pedido);
        const { texto, sesion } = await conVeredicto(c, copiaDe(lugar.carpeta, tipo), commit, tipo === 'revisor' ? 'revisor' : 'evaluador', mensaje);
        const aprobada = leerVeredicto(texto)?.aprobado === true;
        pendientes.delete(tipo);
        await anotarRevision(c, { tipo, commit, aprobada, informe: texto, sesion });
        if (pendientes.size > 0) await contarPendientes();
        return { tipo, aprobada, texto };
      }),
    );
    senal.throwIfAborted();
    const rechazos = finales.flatMap((f) => (f.status === 'fulfilled' && !f.value.aprobada ? [f.value] : []));
    if (rechazos.length > 0) {
      return {
        tipo: 'corregir',
        motivo: `${nombrar(rechazos.map((r) => r.tipo))}: rechazado.`,
        informe: rechazos.map((r) => r.texto).join('\n\n---\n\n'),
      };
    }
    // Lo que sí terminó ya quedó anotado: al reintentar se repite solo lo que falló.
    for (const f of finales) if (f.status === 'rejected') throw f.reason;
    return null;
  } finally {
    for (const carpeta of copias) await quitarCopiaDePaso(lugar.repositorio, carpeta).catch(() => {});
    await restaurar(lugar.carpeta, commit);
  }
};

/** Pide la revisión y la repite una vez si falla o si no dice qué commit aprueba. */
const conVeredicto = async (c: Contexto, carpeta: string, commit: string, agente: 'revisor' | 'evaluador', mensaje: string) => {
  let motivo = '';
  for (let intento = 0; intento < 2; intento += 1) {
    try {
      const respuesta = await c.revisores.revisar({ carpeta, agente, mensaje, senal: c.senal });
      const veredicto = leerVeredicto(respuesta.texto);
      if (veredicto && commit.startsWith(veredicto.commit)) return respuesta;
      motivo = veredicto ? 'revisó otro commit' : 'no dejó un veredicto';
    } catch (error) {
      c.senal.throwIfAborted();
      motivo = (error as Error).message;
    }
    await restaurar(carpeta, commit);
  }
  throw new Error(`No se pudo completar la revisión del ${agente}: ${motivo}`);
};

/** Copia de seguridad para un proyecto que se publica con solo integrar. */
const prepararPublicacion = async (c: Contexto, lugar: Lugar, commit: string) => {
  const { proyecto } = c;
  const receta = await leerReceta(lugar.carpeta, commit, true);
  if (!receta) throw new Error('Falta la receta de producción.');
  const base = { carpeta: lugar.carpeta, proyecto, commit, senal: c.senal, hacer: c.hacer };
  const anterior = await c.produccion.version(base, receta);
  const pedido = { ...base, anterior };
  const enDesarrollo = await c.produccion.probarEnDesarrollo(pedido, receta);
  if (receta.desarrollo) await registrar(c, 'desarrollo', commit, enDesarrollo);
  if (enDesarrollo) return enDesarrollo;
  return { anterior, copia: await respaldar(c, pedido, receta) };
};

const registrar = async (c: Contexto, tipo: TipoDeRevision, commit: string, fallo: Fallo | null, informe = '') => {
  const revision = { tipo, commit, aprobada: !fallo, informe: fallo ? `${fallo.motivo}\n${fallo.informe}` : informe };
  c.corrida.revisiones.push({ ...revision, cuando: Date.now(), sesion: '' });
  await c.contar(`${REVISIONES[tipo]}: ${fallo ? `falló. ${fallo.motivo}` : 'bien'} (${commit.slice(0, 7)}).`);
};

/** Ya está integrado: se verifica la rama de destino, se publica y, si algo falla, se vuelve atrás. */
const cerrar = async (c: Contexto, lugar: Lugar, merge: string): Promise<Salida> => {
  const { corrida, proyecto } = c;
  await c.hacer(REVISIONES.posterior);
  // Si la fábrica se cerró justo después de revertir, la rama pasa, pero sin este cambio.
  const revertida = (await vueltaAtrasDe(lugar, merge)) !== '';
  const fallo = revertida
    ? { motivo: 'Se revirtió en un intento anterior.', informe: '' }
    : await sobreDestino(lugar, async (commit) => (await verificarDestino(c, lugar, commit)) ?? publicar(c, lugar, commit));
  if (!fallo) {
    await limpiar(lugar, corrida.rama);
    corrida.integracion = null;
    corrida.entrega = entregaDe(corrida, merge);
    return { tipo: 'integrada' };
  }
  if ('texto' in fallo) return preguntar(fallo.texto);

  await c.hacer('Revirtiendo');
  try {
    corrida.rama = await revertir(lugar, merge, corrida.tareaId);
  } catch (error) {
    return preguntar(
      `${proyecto.rama} quedó con un cambio que falla y no se pudo revertir solo. ${fallo.motivo} ${(error as Error).message} El merge es ${merge.slice(0, 10)}.`,
    );
  }
  corrida.integracion = null;
  await c.contar(`Se revirtió en ${proyecto.rama}. Sigue en la rama ${corrida.rama}.`, '');
  return {
    tipo: 'corregir',
    motivo: `Pasó las revisiones, pero falló después de integrarlo y ya se revirtió. ${fallo.motivo} Tu cambio está ahora en la rama ${corrida.rama}, que es donde estás.`,
    informe: fallo.informe,
  };
};

const verificarDestino = async (c: Contexto, lugar: Lugar, commit: string): Promise<Fallo | null> => {
  const { proyecto, revisores } = c;
  // Ya pasó antes de empezar a publicar.
  if (c.corrida.integracion?.publicando && !proyecto.despliegue.alIntegrar) return null;
  const comando = proyecto.verificacion || (await verificacionDe(lugar.carpeta));
  let final = await revisores.verificar({ carpeta: lugar.carpeta, comando });
  if (!final.aprobada) final = await revisores.verificar({ carpeta: lugar.carpeta, comando });
  const fallo = final.aprobada ? null : { motivo: `En ${proyecto.rama} falló \`${comando}\`.`, informe: final.informe };
  await registrar(c, 'posterior', commit, fallo, final.informe);
  return fallo;
};

/** Copia y comprueba la copia. Que falle no es culpa del cambio: lo resuelve la persona. */
const respaldar = async (c: Contexto, pedido: Parameters<Produccion['respaldar']>[0], receta: Receta) => {
  const { fallo, copia } = await c.produccion.respaldar(pedido, receta);
  await registrar(c, 'copia', pedido.commit, fallo, copia);
  if (fallo) throw new Error(`No se publicó. ${fallo.motivo} ${fallo.informe.slice(-500)}`);
  return copia;
};

/**
 * Lleva la rama de destino a producción. Devuelve un fallo del cambio, que
 * vuelve al agente, o un texto para la persona si producción quedó mal.
 */
const publicar = async (c: Contexto, lugar: Lugar, commit: string): Promise<Fallo | { texto: string } | null> => {
  const { corrida, proyecto, produccion } = c;
  const { alIntegrar } = proyecto.despliegue;
  const freno = await frenoDeProduccion(proyecto, lugar.carpeta, commit);
  const receta = await leerReceta(lugar.carpeta, commit, alIntegrar);
  if (!receta && !alIntegrar) return null;
  if (freno || !receta) {
    await c.contar(`Integrada, sin publicar. ${freno}`);
    return null;
  }
  const integracion = corrida.integracion ?? { merge: commit };
  const anterior =
    integracion.publicando?.anterior ?? (await produccion.version({ carpeta: lugar.carpeta, proyecto, commit, hacer: c.hacer }, receta));
  const pedido = { carpeta: lugar.carpeta, proyecto, commit, anterior, hacer: c.hacer };

  // Si se cerró a mitad de una publicación no se publica dos veces: se mira cómo quedó.
  const yaPublicado = integracion.publicando !== undefined;
  if (!integracion.publicando) {
    const enDesarrollo = await produccion.probarEnDesarrollo(pedido, receta);
    if (receta.desarrollo) await registrar(c, 'desarrollo', commit, enDesarrollo);
    if (enDesarrollo) return enDesarrollo;
    const copia = await respaldar(c, pedido, receta);
    corrida.integracion = { ...integracion, publicando: { anterior, copia } };
  }
  const fallo = await produccion.publicar(pedido, receta, yaPublicado);
  await registrar(c, 'produccion', commit, fallo);
  if (!fallo) return null;
  const atascado = await produccion.volver(pedido, receta, corrida.integracion?.publicando?.copia ?? '');
  if (atascado) {
    return { texto: `Producción de ${proyecto.nombre} necesita atención ahora. ${fallo.motivo} ${atascado.motivo} ${atascado.informe.slice(-500)}` };
  }
  await c.contar('Producción volvió a la versión anterior y responde bien.');
  return fallo;
};
