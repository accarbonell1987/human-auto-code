# Movimiento

## Primero, si hace falta
Anima solo si responde a una de estas preguntas: ¿de dónde salió esto?, ¿a dónde se fue?, ¿se registró mi acción?, ¿sigue trabajando? Si no responde ninguna, no se anima.

| Frecuencia de uso | Animación |
|---|---|
| Muchas veces al día: atajos, cambiar de fila, buscar, escribir | Ninguna |
| Varias veces al día: menús, pestañas, desplegables | Mínima, 100 a 150 ms |
| A veces: diálogos, paneles laterales, avisos | Normal, 150 a 250 ms |
| Una vez: pedido confirmado, primer uso | Puede lucirse, hasta 500 ms |

Lo que se abre con el teclado aparece sin animación.

## Valores

| Elemento | Duración | Qué cambia |
|---|---|---|
| Botón al presionar | 100 ms | `scale(0.97)` |
| Color al pasar el cursor | 100 a 150 ms | color, solo con `@media (hover: hover)` |
| Menú o desplegable | 150 ms | opacidad y `scale` desde 0.96, naciendo desde el botón que lo abrió |
| Aviso (toast) | 200 ms | opacidad y desplazamiento de 8 a 16 px |
| Diálogo | 200 ms | opacidad y `scale` desde 0.96, desde el centro |
| Panel lateral u hoja inferior | 250 a 300 ms | desplazamiento completo |

- Entradas y salidas: `cubic-bezier(0.16, 1, 0.3, 1)`. Algo que ya está y se mueve: `cubic-bezier(0.65, 0, 0.35, 1)`. Giro continuo: `linear`. Nunca `ease-in` al entrar: se siente lento.
- La salida dura cerca de dos tercios de la entrada.
- Nada aparece desde `scale(0)`.
- Elementos en cadena: 30 a 50 ms entre uno y otro, con un máximo de cinco o seis. Nunca en listas largas ni al cambiar de página.
- Resortes solo para lo que se arrastra o puede interrumpirse, sin rebote visible.

## Que no moleste
- Anima `transform` y `opacity`. Para desplegar altura, usa `grid-template-rows` o el componente del sistema, y comprueba que no salte.
- Todo se puede interrumpir: si se cierra a mitad de la apertura, vuelve desde donde está.
- Nunca bloquea una acción: se puede tocar el siguiente botón sin esperar.
- Con `prefers-reduced-motion`, quita desplazamientos y escalas y deja un cambio de opacidad corto. El resultado final es el mismo.
- Nada se mueve en reposo, salvo un indicador de carga.
- Usa CSS. Una librería solo para gestos, arrastre o transiciones entre pantallas, y la que ya tenga el repositorio.

## Cómo se construye

Usa la herramienta más simple que alcance:

| Necesidad | Herramienta |
|---|---|
| Presionar, pasar el cursor, abrir y cerrar | Transición CSS |
| Aparecer al montarse | `@starting-style`, con alternativa si el navegador no lo admite |
| Movimiento fijo que no debe trabarse mientras carga la página | Animación CSS |
| Controlarlo desde código sin librería | `element.animate()` |
| Arrastre, resorte, salida al desmontar, cambio de posición entre listas | La librería del repositorio (ver `gestos.md`) |

- Lo que puede dispararse dos veces seguidas (avisos, interruptores, menús) va con transición, no con `@keyframes`: la transición sigue desde donde está y el keyframe vuelve a empezar.
- Nombra las propiedades. Nunca `transition: all`.
- Sale por donde entró: lo que sube desde abajo se va hacia abajo.
- Porcentajes en `translate` antes que píxeles: `translateY(100%)` sirve para cualquier alto.
- El origen va en el botón que abrió el menú (`transform-origin`; las librerías de componentes suelen dar la variable). Los diálogos se quedan en el centro.
- No muevas un hijo cambiando una variable CSS del padre: recalcula todo el árbol.
- En Motion, bajo carga, `transform: "translateX(100px)"` va más fluido que `x: 100`.
- Pestaña activa, revelado o relleno al mantener presionado: `clip-path: inset()` da un corte limpio sin mover el contenido.
- Un cambio entre dos estados que se ve doble mejora con un desenfoque de 2 px durante el cruce.
- Mensajes emergentes de ayuda: el primero espera; los siguientes del mismo grupo aparecen al instante.
- Mantener presionado para confirmar algo grave: relleno lineal de 1.5 a 2 s, y al soltar vuelve en 200 ms.

## Esperas
- Menos de 300 ms: no muestres nada.
- Entre 300 ms y 2 s: indicador en el lugar de la acción, por ejemplo dentro del botón.
- Más de 2 s con estructura conocida: esqueleto con la misma forma y tamaño que el contenido real.
- Más de 10 s: progreso real y opción de cancelar o seguir en otra cosa.

## Revisar lo que ya existe

Para cada animación, en este orden: ¿se puede quitar?, ¿se puede acortar?, ¿la curva y el origen son correctos?, ¿se interrumpe bien?, ¿respeta el movimiento reducido? Quitar suele ser el mejor arreglo.

Al buscar dónde falta movimiento, propón pocas y di también cuáles descartaste. Candidatas reales: botones sin respuesta al presionar, contenido que aparece o desaparece de golpe y paneles que no se sabe de dónde salieron.

Lo que se siente no se ve en el código: míralo a un cuarto de velocidad en las herramientas del navegador y repítelo varias veces. Si no pudiste, dilo.
