import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { extname, isAbsolute, join, normalize } from 'node:path';

import { IDIOMAS } from '../compartido/idioma.ts';
import { PRIORIDADES, RIESGOS, TIPOS as TIPOS_DE_TRABAJO } from '../compartido/tipos.ts';
import { Rechazo, type Motor } from './motor.ts';

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

const MAX_CUERPO = 200_000;

type Cuerpo = Record<string, unknown>;

const texto = (cuerpo: Cuerpo, campo: string, maximo = 200, obligatorio = true) => {
  const valor = cuerpo[campo];
  if (valor === undefined && !obligatorio) return '';
  if (typeof valor !== 'string') throw new Rechazo(`Falta ${campo}.`);
  const limpio = valor.trim();
  if (obligatorio && !limpio) throw new Rechazo(`Falta ${campo}.`);
  if (limpio.length > maximo) throw new Rechazo(`${campo} es demasiado largo.`);
  return limpio;
};

const uno = <T extends string>(cuerpo: Cuerpo, campo: string, opciones: readonly T[]): T => {
  const valor = opciones.find((opcion) => opcion === cuerpo[campo]);
  if (!valor) throw new Rechazo(`${campo} debe ser ${opciones.join(', ')}.`);
  return valor;
};

const varios = (cuerpo: Cuerpo, campo: string) => {
  const valor = cuerpo[campo] ?? [];
  if (!Array.isArray(valor) || valor.length > 50 || valor.some((v) => typeof v !== 'string')) throw new Rechazo(`${campo} debe ser una lista.`);
  return valor as string[];
};

const si = (cuerpo: Cuerpo, campo: string) => {
  const valor = cuerpo[campo];
  if (typeof valor !== 'boolean') throw new Rechazo(`Falta ${campo}.`);
  return valor;
};

const ruta = (cuerpo: Cuerpo, campo: string) => {
  const valor = texto(cuerpo, campo, 1000).replace(/^~(?=\/|$)/, homedir());
  if (!isAbsolute(valor)) throw new Rechazo('Escribe la ruta completa de la carpeta.');
  return normalize(valor);
};

const direccion = (cuerpo: Cuerpo, campo: string) => {
  const valor = texto(cuerpo, campo, 500, false);
  if (valor && !(URL.canParse(valor) && /^https?:$/.test(new URL(valor).protocol))) throw new Rechazo('Escribe la dirección completa, con https://.');
  return valor;
};

const leerCuerpo = async (pedido: IncomingMessage): Promise<Cuerpo> => {
  let crudo = '';
  pedido.setEncoding('utf8');
  for await (const parte of pedido) {
    crudo += parte;
    if (crudo.length > MAX_CUERPO) throw new Rechazo('El pedido es demasiado grande.');
  }
  try {
    const cuerpo: unknown = JSON.parse(crudo || '{}');
    if (cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo)) return cuerpo as Cuerpo;
  } catch {
    // Cae al rechazo de abajo.
  }
  throw new Rechazo('El pedido no es JSON válido.');
};

const json = (respuesta: ServerResponse, codigo: number, datos: unknown) => {
  respuesta.writeHead(codigo, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  respuesta.end(JSON.stringify(datos));
};

export const crearServidor = (motor: Motor, estaticos: string) => {
  const oyentes = new Set<ServerResponse>();

  const avisar = () => {
    const datos = `data: ${JSON.stringify(motor.instantanea())}\n\n`;
    for (const oyente of oyentes) oyente.write(datos);
  };

  /**
   * El tablero lanza agentes, así que solo le habla su propia página: el Host
   * frena a un dominio ajeno que apunte a 127.0.0.1 y el Origin, a otra web.
   */
  const esPropio = (pedido: IncomingMessage) => {
    const host = pedido.headers.host ?? '';
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)) return false;
    if (pedido.method === 'GET') return true;
    return (
      pedido.headers.origin === `http://${host}` &&
      (pedido.headers['content-type'] ?? '').startsWith('application/json')
    );
  };

  const api = async (pedido: IncomingMessage, url: URL): Promise<unknown> => {
    const partes = url.pathname.split('/').slice(2).map(decodeURIComponent);
    const id = partes[1] ?? '';
    const cuerpo = pedido.method === 'GET' || pedido.method === 'DELETE' ? {} : await leerCuerpo(pedido);
    switch (`${pedido.method} ${partes[0]}${partes.length > 1 ? '/:id' : ''}${partes[2] ? `/${partes[2]}` : ''}`) {
      case 'GET estado':
        return motor.instantanea();
      case 'POST boveda':
        return motor.elegirBoveda(ruta(cuerpo, 'ruta'));
      case 'POST pausa':
        return motor.pausar(si(cuerpo, 'pausada'), texto(cuerpo, 'proyecto', 40, false));
      case 'POST idioma':
        return motor.cambiarIdioma(uno(cuerpo, 'idioma', IDIOMAS));
      case 'POST limite': {
        const limite = Number(cuerpo.limite);
        if (!Number.isInteger(limite) || limite < 1 || limite > 10) throw new Rechazo('El límite va de 1 a 10.');
        return motor.cambiarLimite(limite);
      }
      case 'POST proyectos':
        return motor.registrarProyecto({
          nombre: texto(cuerpo, 'nombre', 60, false),
          carpeta: ruta(cuerpo, 'carpeta'),
          rama: texto(cuerpo, 'rama', 200),
          fuente: 'fuente' in cuerpo ? uno(cuerpo, 'fuente', ['obsidian', 'repositorio']) : 'obsidian',
          persona: texto(cuerpo, 'persona', 60, false),
          grupo: texto(cuerpo, 'grupo', 60, false),
          verificacion: texto(cuerpo, 'verificacion', 300, false),
          despliegue: { alIntegrar: si(cuerpo, 'alIntegrar'), documento: texto(cuerpo, 'documento', 300, false) },
        });
      case 'PATCH proyectos/:id':
        return motor.cambiarProyecto(id, {
          ...('verificacion' in cuerpo ? { verificacion: texto(cuerpo, 'verificacion', 300) } : {}),
          ...('alIntegrar' in cuerpo ? { alIntegrar: si(cuerpo, 'alIntegrar') } : {}),
          ...('desarrollo' in cuerpo ? { desarrollo: direccion(cuerpo, 'desarrollo') } : {}),
          ...('produccion' in cuerpo ? { produccion: direccion(cuerpo, 'produccion') } : {}),
        });
      case 'POST proyectos/:id/produccion':
        return si(cuerpo, 'permitida') ? motor.habilitarProduccion(id) : motor.bloquearProduccion(id);
      case 'DELETE proyectos/:id':
        return motor.quitarProyecto(id);
      case 'POST tareas':
        return motor.crearTarea({
          proyecto: texto(cuerpo, 'proyecto', 60),
          titulo: texto(cuerpo, 'titulo', 120),
          detalle: texto(cuerpo, 'detalle', 50_000, false),
          estado: uno(cuerpo, 'estado', ['Idea', 'Lista']),
          prioridad: uno(cuerpo, 'prioridad', PRIORIDADES),
          riesgo: uno(cuerpo, 'riesgo', RIESGOS),
          tipo: 'tipo' in cuerpo ? uno(cuerpo, 'tipo', TIPOS_DE_TRABAJO) : 'Automático',
          depende: texto(cuerpo, 'depende', 200, false),
          persona: texto(cuerpo, 'persona', 60, false),
          cuartos: varios(cuerpo, 'cuartos'),
        });
      case 'PATCH tareas/:id':
        return motor.cambiarTarea(id, {
          ...('estado' in cuerpo ? { estado: uno(cuerpo, 'estado', ['Idea', 'Lista']) } : {}),
          ...('prioridad' in cuerpo ? { prioridad: uno(cuerpo, 'prioridad', PRIORIDADES) } : {}),
          ...('riesgo' in cuerpo ? { riesgo: uno(cuerpo, 'riesgo', RIESGOS) } : {}),
          ...('tipo' in cuerpo ? { tipo: uno(cuerpo, 'tipo', TIPOS_DE_TRABAJO) } : {}),
          ...('persona' in cuerpo ? { persona: texto(cuerpo, 'persona', 60, false) } : {}),
        });
      case 'POST tareas/:id/respuesta':
        return motor.responder(id, texto(cuerpo, 'respuesta', 5000));
      case 'POST tareas/:id/leido':
        return motor.marcarLeido(id);
      case 'DELETE tareas/:id/respuesta':
        return motor.deshacerRespuesta(id);
      default:
        throw new Rechazo('No existe.');
    }
  };

  const archivo = async (url: URL, respuesta: ServerResponse) => {
    const pedido = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\]|\.\.)+/, '');
    const nombre = extname(pedido) ? pedido : 'index.html';
    try {
      const contenido = await readFile(join(estaticos, nombre));
      respuesta.writeHead(200, {
        'content-type': TIPOS[extname(nombre)] ?? 'application/octet-stream',
        'cache-control': nombre.startsWith('assets') ? 'max-age=31536000, immutable' : 'no-cache',
        'content-security-policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
        'x-content-type-options': 'nosniff',
      });
      respuesta.end(contenido);
    } catch {
      respuesta.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      respuesta.end('No existe.');
    }
  };

  const servidor = createServer(async (pedido, respuesta) => {
    if (!esPropio(pedido)) return json(respuesta, 403, { error: 'Pedido no permitido.' });
    try {
      const url = new URL(pedido.url ?? '/', 'http://localhost');
      if (!url.pathname.startsWith('/api/')) return await archivo(url, respuesta);
      if (url.pathname === '/api/eventos') {
        respuesta.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
        respuesta.write(`data: ${JSON.stringify(motor.instantanea())}\n\n`);
        oyentes.add(respuesta);
        pedido.on('close', () => oyentes.delete(respuesta));
        return;
      }
      json(respuesta, 200, (await api(pedido, url)) ?? {});
    } catch (error) {
      if (error instanceof Rechazo) return json(respuesta, 400, { error: error.message });
      console.error(error);
      json(respuesta, 500, { error: error instanceof Error ? error.message : 'Error inesperado.' });
    }
  });

  return { servidor, avisar };
};
