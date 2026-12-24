import { mostrar as conIdioma, traducir, type Fijo, type Idioma } from '../../compartido/idioma.ts';

const crearFormatos = (idioma: Idioma) => ({
  larga: new Intl.DateTimeFormat(idioma, { weekday: 'long', day: 'numeric', month: 'long' }),
  corta: new Intl.DateTimeFormat(idioma, { day: 'numeric', month: 'short' }),
  fecha: new Intl.DateTimeFormat(idioma, { dateStyle: 'medium', timeStyle: 'short' }),
  reloj: new Intl.DateTimeFormat(idioma, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  lista: new Intl.ListFormat(idioma),
  compacto: new Intl.NumberFormat(idioma, { notation: 'compact', maximumFractionDigits: 1 }),
});

let actual: Idioma = 'es';
let deEste = crearFormatos(actual);

/** Lo fija App antes de dibujar. Al cambiar se dibuja todo de nuevo, así que nadie más tiene que enterarse. */
export const fijarIdioma = (idioma: Idioma) => {
  if (idioma === actual) return;
  actual = idioma;
  deEste = crearFormatos(idioma);
};

export const formatos = () => deEste;
/** Un texto del tablero. */
export const tr = (texto: Fijo, ...datos: (string | number)[]) => traducir(actual, texto, ...datos);
/** Un texto que llega del servidor: una pregunta, un aviso, el historial. */
export const mostrar = (texto: string) => conIdioma(actual, texto);
