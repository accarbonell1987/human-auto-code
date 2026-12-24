# Gestos y arrastre

Para hojas inferiores, carruseles, deslizar para borrar, reordenar y todo lo que se mueve con el dedo o el mouse.

## Antes
- Todo gesto tiene una alternativa visible: un botón que haga lo mismo. Nadie adivina un deslizamiento, y con teclado o lector de pantalla no existe.
- Usa un componente probado (ver `componentes.md`). Un arrastre hecho a mano solo si ninguno sirve.

## Sensación
- **Responde al tocar**, no al soltar. La acción se confirma al soltar y se cancela si el dedo se va del botón.
- **Sigue al dedo uno a uno** desde el punto donde se agarró, sin saltar al centro.
- **Se puede agarrar en movimiento.** Si se toca mientras se cierra, sigue al dedo desde donde está. Parte de la posición en pantalla, no de la final.
- **Conserva la velocidad.** Al soltar, continúa con la velocidad del dedo.
- **Va a donde apuntaba.** Elige el destino por la velocidad además de la posición: un impulso corto y rápido alcanza para cerrar.
- **Los bordes ceden.** Al pasar el límite se mueve cada vez menos, en lugar de frenar en seco.

## Implementación
- Pointer Events con `setPointerCapture`, y `touch-action` para no pelear con el desplazamiento de la página.
- Espera unos 10 px antes de decidir la dirección. Ignora un segundo dedo.
- Guarda las últimas posiciones con su hora para calcular la velocidad.
- Resorte en lugar de duración fija. En Motion: `{ type: "spring", bounce: 0, duration: 0.4 }`. Algo de rebote, hasta 0.2, solo si el gesto traía impulso.
- Destino de un impulso, con la velocidad en px/s: `posicion + (v / 1000) * d / (1 - d)`, con `d` entre 0.99 y 0.998. Se ajusta al punto de parada más cercano.
- Resistencia en el borde: `(exceso * tamano * 0.55) / (tamano + 0.55 * exceso)`.
- En dos ejes, un resorte por eje.
- Mueve solo `transform`, directo en el elemento.

## Comprobar
En un teléfono real, no solo en el emulador: impulso corto, arrastre lento, arrepentirse a mitad, agarrar mientras se mueve y usar dos dedos. Si no hubo teléfono, dilo en la entrega.
