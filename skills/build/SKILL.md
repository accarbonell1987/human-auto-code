---
name: build
description: Fase 4. Implementa las funcionalidades pendientes de docs/auto-code/features.json hasta la próxima parada de revisión. Úsalo para construir o retomar la construcción. In English, "keep building".
model: sonnet
---

Antes de empezar, lee `${CLAUDE_PLUGIN_ROOT}/REGLAS.md`, el `CLAUDE.md` del repositorio y `docs/auto-code/estado.md`.

**Objetivo:** que cada funcionalidad pendiente cumpla todos sus criterios en la aplicación corriendo, sin romper lo ya hecho, hasta llegar a la próxima parada de revisión o al final de la lista.

**Antes de construir:** si `features.json` tiene el campo `especificacion` y dice `pendiente`, no construyas: pide la aprobación como indica el paso 8 de `human-auto-code:specify`. Si el campo no existe, el proyecto es anterior a esta regla y ya está aprobado.

**Preparación:** crea `.auto-code/state/autonomo` con la fecha y comprueba que `.auto-code/` esté en `.gitignore`. Mientras ese archivo exista, el hook de cierre no deja terminar si falla la verificación o quedan funcionalidades pendientes. Levanta el entorno con `./init.sh`.

**Prioridad:** primero lo que esté roto, después los fallos del último informe de `docs/auto-code/qa/` y después las pendientes según su `prioridad`. Tú decides cómo encarar cada una.

**Una funcionalidad está terminada cuando:**
- sus criterios, incluidos los casos de error, tienen tests automáticos;
- `./scripts/verify.sh` pasa;
- la probaste en la aplicación corriendo como indica su campo `verificacion`;
- `passes` está en `true`, hay un commit y una entrada breve en `docs/auto-code/progress.md`, con el encabezado `## AAAA-MM-DD · Fnnn` seguido de la evidencia y lo pendiente;
- `docs/auto-code/estado.md` refleja la situación actual: qué está hecho, qué sigue, problemas abiertos y cómo levantar la aplicación.

Si la funcionalidad tiene pantalla, constrúyela y compruébala con el skill `human-auto-code:interface`.

Antes de escribir código, lee `${CLAUDE_PLUGIN_ROOT}/guias/cambio-minimo.md`. Al terminar cada funcionalidad, relee tu diff y quita lo que sobra. Si toca dinero, permisos, migraciones o datos personales, pide además una revisión al subagente `human-auto-code:reviewer`, en primer plano, sin esperar a la parada.

Trabaja directo. Usa un subagente solo para salida muy larga o para partes que no compartan archivos. Para ubicar algo repartido en muchos archivos, usa el subagente `human-auto-code:reader`, que es más rápido y barato. Lo que vas a editar léelo tú.

**Si te atascas:** cuando varios enfoques distintos fallen, anota el problema en `docs/auto-code/decisions.md` y sigue con otra funcionalidad que no dependa de esa. Si falta una herramienta, una credencial o un archivo que solo el usuario puede dar, escríbelo en `docs/auto-code/BLOQUEO.md`, borra `.auto-code/state/autonomo` y termina.

**Antes de cada evaluación**, sobre lo construido desde la última aprobación y con `./scripts/verify.sh` en verde entre pasos:
1. Ejecuta `human-auto-code:simplify`.
2. Lanza un subagente `human-auto-code:reviewer` en primer plano, con el commit y la base. Corrige lo grave con su test. Una sola ronda: no lo vuelvas a lanzar.
3. Haz commit y ejecuta `human-auto-code:evaluate`. Va siempre al final, porque la aprobación vale solo para el commit que revisó.

**Paradas de revisión:** al completar una funcionalidad que figure en `paradas` de `features.json`, haz esos tres pasos con alcance de parada. Cuando apruebe, escribe en `docs/auto-code/BLOQUEO.md` qué quedó hecho, cómo probarlo y qué sigue; actualiza el tablero, borra `.auto-code/state/autonomo` y termina. Si esa era la última funcionalidad pendiente, pasa directo al alcance final. No repitas una parada ya aprobada en `docs/auto-code/qa/APROBADO.md`.

Cuando no queden pendientes, haz los tres pasos con alcance final. Omite los dos primeros si no hay código nuevo desde la última aprobación.
