import { toast } from '@heroui/react';
import { useEffect, useState } from 'react';

import type { Instantanea } from '../../compartido/tipos.ts';
import { mostrar, tr } from './idioma.ts';

/** El estado completo llega por eventos cada vez que algo cambia. */
export const useFabrica = () => {
  const [datos, setDatos] = useState<Instantanea | null>(null);
  const [conectado, setConectado] = useState(true);
  useEffect(() => {
    const eventos = new EventSource('/api/eventos');
    eventos.onmessage = (evento) => {
      setDatos(JSON.parse(evento.data) as Instantanea);
      setConectado(true);
    };
    eventos.onerror = () => setConectado(false);
    return () => eventos.close();
  }, []);
  return { datos, conectado };
};

const pedir = async (metodo: string, ruta: string, cuerpo?: unknown) => {
  const respuesta = await fetch(`/api/${ruta}`, {
    method: metodo,
    headers: { 'content-type': 'application/json' },
    ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
  }).catch(() => {
    throw new Error(tr('La fábrica no responde. Comprueba que siga abierta.'));
  });
  const datos = (await respuesta.json()) as { error?: string };
  if (!respuesta.ok) throw new Error(datos.error ? mostrar(datos.error) : tr('No se pudo completar.'));
};

const enCurso = new Set<string>();

/** Una acción del tablero: el mismo pedido no se envía dos veces a la vez y, si falla, dice por qué. */
export const accion = async (metodo: string, ruta: string, cuerpo?: unknown) => {
  const clave = `${metodo} ${ruta}`;
  if (enCurso.has(clave)) return false;
  enCurso.add(clave);
  try {
    await pedir(metodo, ruta, cuerpo);
    return true;
  } catch (error) {
    toast.danger((error as Error).message);
    return false;
  } finally {
    enCurso.delete(clave);
  }
};

/** Para los formularios que muestran que están esperando. */
export const useAccion = () => {
  const [esperando, setEsperando] = useState(false);
  const enviar = async (...pedido: Parameters<typeof accion>) => {
    setEsperando(true);
    try {
      return await accion(...pedido);
    } finally {
      setEsperando(false);
    }
  };
  return { enviar, esperando };
};
