---
name: fix
description: Úsalo siempre que algo de un producto que ya existe falle o dé un resultado incorrecto, aunque el arreglo parezca de una línea. Reproduce el error, encuentra la causa, deja un test que lo cubre y comprueba el arreglo en la aplicación corriendo. No es para agregar funciones ni cambiar el comportamiento acordado. Use it for any bug, such as "fix this bug", "the total is wrong", "it stopped working".
argument-hint: [qué falla, dónde y qué esperabas]
effort: high
---

Error: $ARGUMENTS

**Objetivo:** que el error no vuelva. Eso exige haberlo visto fallar, conocer la causa, un test que falle sin el arreglo y la prueba en la aplicación.

Antes de responder, lee `${CLAUDE_PLUGIN_ROOT}/guias/idioma.md`: dice en qué idioma hablarle al usuario y en cuál escribir en el repositorio.

El `CLAUDE.md` del repositorio manda sobre ramas, comandos, cuentas y entornos. No necesitas leer `REGLAS.md` ni activar el modo autónomo.

## 1. Reproducir

Provoca el error en local por el mismo camino que la persona: la misma pantalla, el mismo rol y datos parecidos. Lee el mensaje completo, los registros y los cambios recientes en esa zona.

Si no logras reproducirlo, no adivines un arreglo. Di qué probaste y pide el dato que falta, o agrega el registro que lo mostraría la próxima vez. Si solo ocurre en un entorno remoto, limítate a leer, con el acceso que permita el repositorio.

Si está dañando algo en producción ahora, dilo primero y propón cómo frenarlo: volver a la versión anterior, apagar la función o bloquear la operación. La causa se busca después. Aplicar esa medida requiere el OK del usuario.

## 2. Encontrar la causa

Sigue el dato desde el síntoma hasta el punto donde deja de ser correcto. Tienes la causa cuando explica todo lo observado, incluido por qué a veces no falla, y puedes provocar y evitar el error a voluntad.

Busca el mismo patrón en otros lugares; si son muchos archivos, con el subagente `human-auto-code:reader`. Si el comportamiento es el que se acordó y lo que se quiere es otro, no es un error: dilo y propón `human-auto-code:change`.

## 3. Corregir

- Escribe primero el test y míralo fallar por la razón correcta.
- Sigue `${CLAUDE_PLUGIN_ROOT}/guias/cambio-minimo.md`.
- Arregla en el origen, con el cambio más chico que lo resuelve. No tapes el síntoma con un `try/catch`, un valor por defecto o un reintento.
- No aproveches para reordenar código ajeno al error. Lo que encuentres se anota.
- Si el error dejó datos incorrectos guardados, dilo aparte: cuántos, cómo detectarlos y cómo corregirlos. No los modifiques sin el OK del usuario.

Pregunta antes de seguir si el arreglo cambia un contrato entre partes, una migración, permisos o dinero, o si hay más de una salida razonable.

## 4. Comprobar y entregar

Repite el camino del paso 1, prueba lo que usa el mismo código y corre la verificación del repositorio. Si toca una pantalla, compruébala con la parte 3 de `human-auto-code:interface`.

Si el arreglo toca dinero, permisos, migraciones o datos personales, pide una revisión al subagente `human-auto-code:reviewer`, en primer plano, con el commit y la rama base. Corrige lo grave; es una sola ronda.

Haz el commit en una rama. Abre el PR si las reglas del repositorio o el usuario lo permiten; si no lo dicen, pregunta. Incluye en el PR la evidencia: cómo fallaba antes y cómo responde ahora. No hagas merge.

Entrega en pocas líneas: qué fallaba y por qué, qué cambiaste, el test que lo cubre, cómo comprobarlo y lo que quedó pendiente. Si algo no se pudo comprobar, dilo.
