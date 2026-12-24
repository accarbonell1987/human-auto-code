# Componentes y librerías

Orden de búsqueda: el sistema del repositorio, una librería ya instalada, el elemento nativo de HTML y, al final, una librería nueva. No reemplaces una instalada que funciona ni agregues una por un detalle.

**No hagas a mano** diálogos, menús, listas con buscador, calendarios, avisos ni arrastre: lo difícil es el foco, el teclado y los lectores de pantalla, y no se ve en la captura.

Si hace falta una nueva, estas son un buen punto de partida en React. Antes de instalar, comprueba que siga mantenida, su licencia, su peso y que funcione con la versión del repositorio.

| Necesidad | Opción |
|---|---|
| Diálogo, menú, selección, popover sin estilo | Base UI |
| Avisos | Sonner |
| Paleta de comandos | cmdk |
| Código de verificación | input-otp |
| Listas o tablas de miles de filas | Virtuoso |
| Arrastrar y ordenar | dnd kit |
| Gráficos | Recharts |
| Resortes, gestos y salidas | Motion |
| Números que cambian a la vista | NumberFlow |

Cada componente interactivo tiene todos sus estados: normal, cursor encima, foco, presionado, deshabilitado, cargando y error. El mismo componente se ve y se comporta igual en todas las pantallas.
