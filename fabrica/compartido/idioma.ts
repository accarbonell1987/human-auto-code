import { EN } from './en.ts';

export const IDIOMAS = ['es', 'en'] as const;
export type Idioma = (typeof IDIOMAS)[number];

/** Un texto fijo, en español. TypeScript no deja usar uno sin traducir. */
export type Fijo = keyof typeof EN;

const llenar = (plantilla: string, datos: readonly (string | number)[]) => plantilla.replace(/\{(\d)\}/g, (_, i: string) => String(datos[Number(i)] ?? ''));

export const traducir = (idioma: Idioma, texto: Fijo, ...datos: (string | number)[]) => llenar(idioma === 'es' ? texto : EN[texto], datos);

/** Los textos con datos, del que más dice al que menos: el primero que coincide es el más preciso. */
const PATRONES = Object.entries(EN)
  .filter(([texto]) => texto.includes('{0}'))
  .map(([texto, ingles]) => {
    const orden = [...texto.matchAll(/\{(\d)\}/g)].map(([, i]) => Number(i));
    const exp = texto
      .split(/\{\d\}/)
      .map((parte) => parte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('([\\s\\S]*?)');
    return { exp: new RegExp(`^${exp}$`), ingles, orden, fijo: texto.length };
  })
  .sort((a, b) => b.fijo - a.fijo);

/** Hasta dónde se buscan frases de la fábrica en un texto: después suele venir la salida de un comando. */
const MAX_FRASES = 600;

const completo = (texto: string): string | null => {
  if (Object.hasOwn(EN, texto)) return EN[texto as Fijo];
  for (const { exp, ingles, orden } of PATRONES) {
    const partes = exp.exec(texto);
    if (!partes) continue;
    const datos: string[] = [];
    orden.forEach((lugar, i) => (datos[lugar] = mostrar('en', partes[i + 1] ?? '')));
    return llenar(ingles, datos);
  }
  return null;
};

/**
 * Un texto que armó el servidor, en el idioma de la persona. Se reconoce por su
 * forma; lo que escribió un agente o la persona no coincide y queda como está.
 */
export const mostrar = (idioma: Idioma, texto: string): string => {
  if (idioma === 'es' || !texto) return texto;
  const entero = completo(texto);
  if (entero !== null) return entero;
  // Varias frases seguidas, o una frase y la salida de un comando.
  for (const { index } of texto.slice(0, MAX_FRASES).matchAll(/(?<=[.:?])\s/g)) {
    const primera = completo(texto.slice(0, index));
    if (primera !== null) return primera + texto[index] + mostrar(idioma, texto.slice(index + 1));
  }
  return texto;
};
