# Color, espacio y superficies

## Color
- Colores por función, no por nombre: fondo, superficie, borde, texto, texto secundario, acción, éxito, atención, error. Los componentes usan la función, nunca el valor.
- Un solo color de acción. Si todo resalta, nada resalta: en una pantalla normal ocupa menos del 10 %.
- Éxito, atención y error se reservan para eso y van siempre con texto o ícono.
- Neutros con un leve tinte del color de marca. Texto principal cerca del negro, sin llegar a él en fondos muy claros.
- Contraste mínimo: 4.5:1 en texto, 3:1 en texto grande, íconos, bordes de campos y foco. Incluye el texto secundario, el de ejemplo y el que va sobre fotos.
- Texto secundario sobre una superficie de color: derivado de ese color, no gris.
- En una paleta nueva, trabaja en OKLCH: cambiar la claridad da pasos parejos. Baja la saturación cerca del blanco y del negro.
- Gráficos: las series se distinguen también por forma, trazo o etiqueta, no solo por color.
- Claro u oscuro se decide por el lugar de uso (depósito, mostrador al sol, oficina), no por el rubro.
- Tema oscuro: no es invertir. Las superficies se aclaran al subir de nivel, los colores bajan de saturación y las sombras casi no sirven.

## Espacio
- Una escala: 4, 8, 12, 16, 24, 32, 48, 64. Fuera de ella solo con motivo.
- El espacio dice qué va junto. Dentro de un grupo, 8 a 12; entre grupos, 24 a 32. Si hace falta una línea para separar, prueba primero con más espacio.
- Más espacio encima de un título que debajo.
- Alinea a pocos ejes. Dos bordes casi alineados se ven como un error.
- Ajuste óptico: íconos y texto de un botón se centran a la vista, no solo por medida.

## Superficies
- Una tarjeta es para algo que se puede tocar, mover o comparar como unidad. Para agrupar basta el espacio o un título. Nada de tarjetas dentro de tarjetas.
- Una escala de radios: el interior es el exterior menos el espacio entre ambos.
- Borde o sombra, no ambos con fuerza. Sombra para lo que flota: menús, diálogos, avisos.
- Tres niveles de profundidad alcanzan: página, superficie, flotante.
- Sombras con desplazamiento y desenfoque suave, teñidas del fondo, con la luz siempre del mismo lado.
- Lo que flota sale de su contenedor (`<dialog>`, popover o portal): dentro de un `overflow: hidden` queda cortado. Usa una escala de `z-index`, nunca `9999`.
- El navegador también es parte del diseño: selección de texto, cursor de escritura, foco, barra de desplazamiento y subrayado, con los colores del producto.

## Prueba de los ojos entrecerrados
Mira la captura desenfocada o muy reducida. Tienen que distinguirse, en orden, lo principal, lo secundario y los grupos. Si todo pesa lo mismo, falta jerarquía; si no se ven grupos, falta espacio.

## Íconos e imágenes
- Una sola familia de íconos, con el mismo trazo y tamaño. Sin emojis como íconos.
- Un ícono sin texto solo si es universal (cerrar, buscar, menú), y siempre con nombre accesible.
- Fotos de producto con la misma proporción y fondo, espacio reservado antes de cargar y una alternativa digna si faltan.

## Señales de diseño automático
Degradados violetas, texto con degradado, brillos, vidrio esmerilado sin función, tres tarjetas iguales con ícono, etiquetas en mayúsculas sobre cada título, franjas de color al costado de las tarjetas, todo centrado y todo con el mismo radio grande. Si aparece una, justifícala o quítala.
