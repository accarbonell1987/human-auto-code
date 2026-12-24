---
name: evaluate
description: Fase 5. Lanza al evaluador independiente sobre lo nuevo en una parada de revisión, o sobre todo el producto al final, y gestiona las correcciones. Úsalo al llegar a una parada, al terminar la construcción o para auditar lo construido. In English, "evaluate what was built".
effort: high
---

Antes de empezar, lee `${CLAUDE_PLUGIN_ROOT}/REGLAS.md` y el `CLAUDE.md` del repositorio.

Comprueba que `./scripts/verify.sh` pasa y que no hay cambios sin commit.

**Elige el alcance:**
- **Parada:** las funcionalidades terminadas que no figuran en `docs/auto-code/qa/APROBADO.md`, más las aprobadas cuyo comportamiento pudo cambiar según el diff desde el último commit aprobado.
- **Final:** todas las funcionalidades y el criterio de terminado de `docs/auto-code/definicion.md`.
- **Corrección:** solo los fallos del informe anterior y lo que sus arreglos pudieron afectar.

Lanza un único subagente `human-auto-code:evaluator`, en primer plano, y espera su resultado sin terminar el turno: si lo terminas antes, el hook de cierre te mandará a seguir construyendo. Pásale el commit, el alcance, la lista de funcionalidades y, si es una corrección, la ruta del informe anterior. No le cuentes cómo está hecho el código ni le digas que funciona.

**Con el resultado:**
- Si aprobó, actualiza el tablero y termina. En el alcance final, comprueba con `"${CLAUDE_PLUGIN_ROOT}/scripts/aprobacion.sh" "$PWD" final` que la aprobación vale para el código actual: el hook de cierre exige lo mismo. Desde ahí, cualquier cambio fuera de `docs/auto-code/` la anula.
- Si hay fallos, corrígelos reproduciendo cada uno y agregando un test que lo cubra. Después haz commit y pide una evaluación con alcance de corrección. En el alcance final, si la corrección aprueba, su entrada en `APROBADO.md` también lleva `final`: nombra todas las funcionalidades y dice qué se probó en cada ronda.
- Si tras dos correcciones siguen los fallos, escribe en `docs/auto-code/BLOQUEO.md` cuáles son y qué intentaste, borra `.auto-code/state/autonomo` y termina.

Las observaciones que no incumplen un criterio no bloquean: anótalas en `docs/auto-code/pendientes.md` y no las arregles en esta ronda. Si crees que un fallo contradice `definicion.md`, regístralo en `decisions.md` con la razón y pide al evaluador que lo revise.
