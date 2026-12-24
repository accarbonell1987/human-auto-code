# Tipografía

## Elegir
- Si el producto ya tiene fuentes, se usan esas. Cambiarlas es una decisión de marca: se propone, no se hace de paso.
- En producto alcanza con una familia de texto con buenos números y varios pesos. Una segunda, para títulos, solo si la marca la justifica.
- Decide por el uso: legible a 14 px, cifras tabulares, tildes, ñ, ã y ç, símbolo ₲ y licencia. Prueba con textos reales del producto, no con "Lorem ipsum".
- Inter, Roboto o la del sistema son correctas en una consola interna. En una tienda o un producto con marca, elígelas solo con un motivo.

## Escala
| Uso | Panel o consola | Tienda o app móvil |
|---|---|---|
| Texto base | 14 px | 16 px |
| Secundario | 12 a 13 px | 14 px |
| Título de sección | 16 a 18 px | 20 a 24 px |
| Título de pantalla | 20 a 24 px | 24 a 32 px |

- Entre cinco y siete tamaños en todo el producto. Si dos se parecen, sobra uno.
- Los campos de formulario, 16 px en móvil: con menos, iOS amplía la pantalla al tocarlos.
- Interlineado: 1.4 a 1.6 en texto, 1.1 a 1.25 en títulos.
- Líneas de lectura de 45 a 75 caracteres. Tablas y formularios no siguen esta regla.
- Dos o tres pesos. Jerarquía con peso y color antes que con otro tamaño.
- En producto, tamaños fijos en `rem`. Los que crecen con la ventana (`clamp`) son para títulos de marketing.
- Texto claro sobre fondo oscuro: un poco más de interlineado y, si la fuente es fina, un peso más.
- Con el zoom al 200 % y el texto del sistema agrandado, nada se corta ni se superpone.
- Espaciado entre letras: normal en texto, apenas negativo en títulos grandes, positivo solo en mayúsculas cortas.

## Detalles
- Cifras tabulares (`font-variant-numeric: tabular-nums`) en precios, tablas, contadores y todo número que cambie.
- Montos, fechas y números con el formato del idioma (`Intl`), nunca armados a mano.
- Texto largo: decide si corta en varias líneas o con puntos suspensivos. Si se recorta algo que importa, debe poder leerse completo sin depender del cursor.
- `text-wrap: balance` en títulos. Nada de texto justificado.

## Carga
- Fuentes servidas desde el propio producto (`next/font` en Next.js), con `swap`, una alternativa de medidas parecidas y solo los pesos usados.
- Comprueba en el navegador que se ve la fuente elegida y no la alternativa.
