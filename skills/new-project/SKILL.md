---
name: new-project
description: Punto de entrada de Human-Auto-Code. Convierte una idea en software terminado recorriendo definición, investigación, especificación, construcción y evaluación. Retoma desde la fase pendiente si el proyecto ya empezó.
argument-hint: [idea en una o varias frases]
disable-model-invocation: true
---

Antes de empezar, lee `${CLAUDE_PLUGIN_ROOT}/REGLAS.md` y el `CLAUDE.md` del repositorio.

Idea del usuario: $ARGUMENTS

Recorre las fases en orden. Antes de cada una, mira qué archivos existen para saber dónde retomar:

| Si falta… | Ejecuta el skill |
|---|---|
| `docs/auto-code/definicion.md` | `human-auto-code:define` |
| informes en `docs/auto-code/research/` | `human-auto-code:research` |
| `docs/auto-code/spec.md` o `docs/auto-code/features.json` | `human-auto-code:specify` |
| la aprobación del usuario (`especificacion: "pendiente"` en `features.json`) | `human-auto-code:specify`, paso 8 |
| alguna funcionalidad con `passes: false` | `human-auto-code:build` |
| una última entrada `final` en `docs/auto-code/qa/APROBADO.md` | `human-auto-code:evaluate` |

Reglas del recorrido:
- El usuario interviene en tres momentos: responde las preguntas de `define`, aprueba la lista de funcionalidades al final de `specify` y revisa en cada parada. Espera su respuesta en cada uno.
- Fuera de eso no pidas aprobación. Sigue las reglas de REGLAS.md sobre cuándo decidir y cuándo detenerse.
- Si existe `docs/auto-code/BLOQUEO.md` con algo sin resolver, muéstraselo al usuario y espera antes de continuar.

Al terminar, entrega un resumen corto: qué se construyó, el enlace del tablero de avance (`artifact.url` en `docs/auto-code/tablero.json`), cómo ejecutarlo, qué decisiones tomaste sin consultar (`docs/auto-code/decisions.md`) y qué quedó fuera.
