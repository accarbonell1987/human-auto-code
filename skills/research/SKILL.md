---
name: research
description: Fase 2. Lanza subagentes investigadores en paralelo para resolver las preguntas técnicas y de producto de la definición, y sintetiza los resultados. Úsalo antes de especificar o cuando aparezca una duda técnica grande. In English, "research the stack".
model: opus
---

Antes de empezar, lee `${CLAUDE_PLUGIN_ROOT}/REGLAS.md` y el `CLAUDE.md` del repositorio.

1. Lee `docs/auto-code/definicion.md` y toma la sección "Preguntas para investigar". Agrega las que falten para poder elegir stack, arquitectura y servicios.
2. Agrupa en 3 a 5 preguntas independientes. Más subagentes no mejoran el resultado y multiplican el costo. Para un proyecto pequeño con stack ya definido, una o dos bastan.
3. Lanza un subagente `human-auto-code:researcher` por pregunta, todos en el mismo mensaje para que corran en paralelo. A cada uno dale:
   - la pregunta exacta y qué decisión depende de ella,
   - las restricciones relevantes de la definición,
   - el nombre del archivo que debe escribir en `docs/auto-code/research/`,
   - qué no debe investigar, para que no se solapen.
4. Cuando terminen, lee los informes completos, no solo los resúmenes. Si dos se contradicen o queda una duda que bloquea una decisión, lanza una ronda más, acotada a eso. Máximo dos rondas.
5. Escribe `docs/auto-code/research/00-sintesis.md`: decisiones recomendadas (stack, arquitectura, servicios), riesgos principales y dudas que quedaron abiertas.
6. Anota en `docs/auto-code/decisions.md` cada elección hecha a partir de la investigación.
