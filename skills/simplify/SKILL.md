---
name: simplify
description: Reduce y ordena el código de un cambio que ya funciona, sin alterar su comportamiento. Úsalo antes de la revisión de código, la evaluación o el PR, o cuando pidan simplificar, limpiar o quitar código de más. No busca errores. Use it to "simplify this code", "clean up before the PR".
argument-hint: [rama, commit o ruta, opcional]
---

Alcance pedido: $ARGUMENTS

**Objetivo:** que el cambio haga exactamente lo mismo con menos código y menos conceptos.

Antes de responder, lee `${CLAUDE_PLUGIN_ROOT}/guias/idioma.md`: dice en qué idioma hablarle al usuario y en cuál escribir en el repositorio.

El `CLAUDE.md` del repositorio manda sobre esta guía.

## Antes de empezar

La verificación del repositorio pasa y no hay cambios sin commit. Si falla o conoces un error, corrige eso primero: no se simplifica código roto.

Sin alcance indicado, revisa el diff desde el último commit aprobado en `docs/auto-code/qa/APROBADO.md`. Si no existe, el diff de la rama contra su base.

## Qué buscar

Revisa el diff completo con cuatro miradas, buscando también en el resto del repositorio:

1. **Reutilización:** código nuevo que repite algo del repositorio, de la librería estándar o de una dependencia instalada.
2. **Simplicidad:** opciones y abstracciones que nadie pidió, envoltorios que solo delegan, estado que se puede derivar, copias casi iguales, código muerto, `any` de escape, comentarios que repiten el código.
3. **Eficiencia:** trabajo repetido, consultas dentro de un bucle, lecturas más grandes de lo necesario.
4. **Nivel:** casos especiales agregados a código compartido, o síntomas tapados donde corresponde corregir la causa.

Pregúntate también si otra organización haría desaparecer ramas o capas enteras.

Hazlo directo. Cada hallazgo necesita `archivo:línea` y el costo concreto de dejarlo; sin eso, descártalo.

## Qué aplicar

- **Seguro** (no puede cambiar el comportamiento): aplícalo.
- **Con cuidado** (extraer, unificar, aplanar): aplícalo, corre los tests afectados y revierte lo que falle.
- **Riesgoso** (contratos públicos, esquema de datos, concurrencia, manejo de errores, código fuera del cambio): no lo apliques, anótalo.

Nunca quites validación de entradas, permisos, manejo de errores que evita perder datos, accesibilidad ni auditoría. No edites criterios ni debilites tests. Un comentario que explica un porqué se queda.

Si encuentras un error de funcionamiento, no lo escondas dentro de la limpieza: corrígelo en otro commit, con su test.

Repite una sola vez, y solo si la primera pasada aplicó cambios importantes. No encontrar nada es un buen resultado.

## Al terminar

La verificación completa pasa y la limpieza queda en un commit propio, para poder revertirla sola. Lo riesgoso va a `docs/auto-code/pendientes.md` si el repositorio tiene `docs/auto-code/`; si no, a la descripción del PR.

Informa en pocas líneas: qué se simplificó, líneas netas, errores encontrados aparte y qué quedó anotado.
