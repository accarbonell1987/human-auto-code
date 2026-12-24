---
name: change
description: Úsalo antes de tocar el código siempre que pidan agregar, cambiar o quitar algo que hace un producto que ya existe, aunque sea un solo campo o parezca chico. Lo lleva desde el alcance confirmado hasta un PR verificado. No es para retoques de texto o estilo, errores ni un producto nuevo. Use it before editing any code to add, change or remove a feature, however small, such as "add a discount field", "change how this works".
argument-hint: [qué quieres agregar o cambiar]
---

Cambio pedido: $ARGUMENTS

**Objetivo:** un PR que cumpla el alcance aprobado por el usuario, probado en la aplicación corriendo y con la verificación del repositorio en verde en su último commit.

Antes de responder, lee `${CLAUDE_PLUGIN_ROOT}/guias/idioma.md`: dice en qué idioma hablarle al usuario y en cuál escribir en el repositorio.

El `CLAUDE.md` del repositorio y los documentos que enlaza mandan sobre esta guía: reglas de negocio, estándar de código, idiomas, ramas, comandos de verificación, cuentas y entornos. Aquí solo está el recorrido. No necesitas leer `REGLAS.md` ni activar el modo autónomo.

Si el pedido resulta ser un error, usa `human-auto-code:fix`; si es un retoque chico, hazlo directo. Si son varias funcionalidades independientes, propón separarlas o usar `human-auto-code:specify`.

## 1. Alcance

Mira qué existe ya relacionado con el pedido y si hay una rama o un PR abierto sobre lo mismo. Si lo hay, propón construir encima.

Manda un solo mensaje con:
- qué se hace, numerado, y qué queda fuera;
- los criterios con los que se dará por terminado, incluidos los casos de error;
- lo que el repositorio exige declarar en cada cambio, como roles, auditoría, telemetría o migraciones;
- las decisiones que cambian el comportamiento, con tu recomendación.

Espera el OK antes de escribir código. Es la única aprobación hasta el PR, salvo que el alcance cambie o aparezca algo irreversible.

## 2. Construcción

Trabaja en una rama nueva desde la rama base del repositorio. Hazlo directo por defecto; usa subagentes en paralelo solo para bloques grandes que no compartan archivos, con el contrato entre ellos fijado antes.

Antes de escribir, lee `${CLAUDE_PLUGIN_ROOT}/guias/cambio-minimo.md`. Para ubicar algo repartido en muchos archivos, usa el subagente `human-auto-code:reader`, que es más rápido y barato. Lo que vas a editar léelo tú.

Si el cambio toca una pantalla, constrúyela y compruébala con el skill `human-auto-code:interface`.

Cada criterio queda cubierto por un test. Relee con más cuidado permisos, concurrencia, dinero, migraciones y datos personales: es donde un error cuesta más.

Si el repositorio tiene `docs/auto-code/`, anota las decisiones en `decisions.md`. Si no, no crees esa carpeta: van en la descripción del PR.

Con los tests en verde, y salvo que el cambio sea trivial, ejecuta `human-auto-code:simplify` sobre la rama y después lanza un subagente `human-auto-code:reviewer`, en primer plano, con el commit y la rama base. Corrige lo grave con su test. Es una sola ronda; desde aquí solo se corrige lo que falle en la prueba.

## 3. Prueba

Recorre los criterios en la aplicación corriendo, con cada rol que corresponda. Usa datos, puertos y bases que no interfieran con el entorno del usuario ni con otras sesiones.

Si el cambio es grande o toca dinero, permisos o datos existentes, pide esta prueba al subagente `human-auto-code:evaluator`: pásale el commit y los criterios, no cómo está hecho. Corrige lo que incumpla un criterio; el resto se anota.

## 4. Verificación y PR

Corre la verificación completa que define el repositorio. Si no puedes correrla en este entorno, dilo, indica el comando exacto que falta y no des el cambio por verificado.

Una aprobación vale para el commit que se probó: si cambias código después, hazlo en un commit nuevo y repite la prueba de lo afectado.

Haz push y abre el PR si las reglas del repositorio o el usuario lo permiten; si no lo dicen, pregunta. La descripción incluye la evidencia de la prueba: capturas si hay pantalla, o comando y respuesta si no la hay, sin datos personales ni credenciales. No hagas merge.

## 5. Cierre

Di "listo para mergear" solo si comprobaste que la verificación está en verde en el último commit del PR. Incluye qué cambió, cómo probarlo en dos o tres pasos, el resultado por criterio y lo que queda pendiente.
