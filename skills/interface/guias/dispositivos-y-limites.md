# Dispositivos y casos límite

## Cada dispositivo
Adaptar es repensar la tarea, no achicar la pantalla. La función importante existe en todos.

| | Móvil | Tableta | Escritorio |
|---|---|---|---|
| Estructura | Una columna | Dos: lista y detalle | Menú lateral y varias columnas, con ancho máximo |
| Acción principal | Abajo, al alcance del pulgar | Junto al contenido | Junto al contenido |
| Opciones y filtros | Hoja inferior | Panel lateral | A la vista |
| Extra | Teclado correcto, cámara para códigos | Vertical y horizontal | Atajos, selección múltiple |

- Escribe primero el móvil y agrega con `min-width`. El corte va donde el contenido se rompe, no en un modelo de teléfono.
- Un componente que vive en lugares distintos se adapta a su contenedor (`@container`), no a la ventana.
- El tamaño no dice cómo se usa: consulta `(pointer: coarse)` y `(hover: hover)`. Nada importante depende de pasar el cursor.
- Zonas de toque de 44 px, con separación. El dibujo puede ser más chico que la zona.
- `min-height: 100dvh`, no `100vh`. Lo fijo abajo suma `env(safe-area-inset-bottom)` y no queda tapado por el teclado.
- Revisa 320, 390, 768 y 1440 px, y el teléfono en horizontal.
- El orden del teclado y del lector coincide con el orden que se ve.

## Contenido difícil
- Un nombre de 100 caracteres, una palabra sin espacios, un solo carácter, tildes y emojis, un monto de nueve cifras.
- Cero, uno, muchos y miles de elementos. Desde unos cientos, paginar o mostrar solo lo visible.
- En flex o grid, `min-width: 0` en lo que debe encogerse: es la causa habitual de que un texto largo rompa la fila.
- Nunca ancho fijo en algo con texto. Plurales y fechas con la herramienta de traducción, no concatenando.
- Una imagen que falta, que tarda o que viene con otra proporción.

## Fallos
| Situación | Qué ve la persona |
|---|---|
| Sin conexión o muy lenta | Lo ya cargado sigue ahí, con aviso y reintento |
| Sesión vencida | Vuelve a entrar y regresa al mismo lugar, sin perder lo escrito |
| Sin permiso | Qué no puede hacer y a quién pedirlo |
| Ya no existe | Lo dice y ofrece volver a la lista |
| Otra persona lo cambió | Lo avisa antes de pisar el cambio |
| Falla una parte | Esa parte muestra el error y el resto funciona |

- Diez toques seguidos en "Enviar" crean una sola cosa.
- Una búsqueda vieja que llega tarde no reemplaza a la nueva.
- Los cambios sin recargar se anuncian al lector de pantalla (`aria-live`). Al abrir un diálogo el foco entra, y al cerrarlo vuelve a donde estaba.

## Velocidad
- Metas en un teléfono modesto: contenido principal en menos de 2.5 s, respuesta al toque en menos de 200 ms, saltos por debajo de 0.1.
- Imágenes del tamaño en que se ven, en AVIF o WebP y con espacio reservado. Carga diferida para lo de abajo, nunca para la imagen principal.
- Mide antes de optimizar y arregla primero lo más lento.
