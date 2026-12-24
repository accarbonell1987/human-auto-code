---
name: release
description: Lleva a un entorno remoto un cambio ya aprobado. Revisa que esté listo, muestra el plan, publica con el procedimiento del repositorio, comprueba que funciona y sabe cómo volver atrás.
argument-hint: '[qué] a [entorno] | preparar (prepare)'
disable-model-invocation: true
effort: high
---

Publicar: $ARGUMENTS

**Objetivo:** la versión correcta funcionando en el entorno pedido, comprobada con uso real, y una vuelta atrás conocida antes de empezar.

Antes de responder, lee `${CLAUDE_PLUGIN_ROOT}/guias/idioma.md`: dice en qué idioma hablarle al usuario y en cuál escribir en el repositorio.

Si falta el entorno o qué versión va, pregúntalo. Nunca supongas producción.

## 1. Procedimiento

Cada proyecto se despliega distinto. Esta guía pone los controles; los comandos salen siempre del repositorio: su `CLAUDE.md`, su documento de despliegue y sus workflows o scripts. No inventes otro camino ni entres a un servidor por una vía distinta de la que indican.

Si no hay un documento de despliegue, o el pedido es `preparar` o `prepare`, créalo antes de publicar nada:
1. Lee workflows, scripts, Dockerfiles y configuración. No ejecutes nada remoto.
2. Pregunta en un solo mensaje lo que el código no dice.
3. Escríbelo en `docs/operacion/despliegue.md`, o donde el repositorio guarde esos documentos, en menos de 80 líneas y sin secretos. Enlázalo desde el `CLAUDE.md`.
4. Muéstralo y espera el OK. Con ese pedido, termina aquí.

El documento responde, por cada entorno:

| Dato | Ejemplo |
|---|---|
| Dónde corre y su dirección | Contenedores en un VPS, Lambda, hosting administrado |
| Cómo se publica | Push a una rama, script, comando |
| Con qué cuenta o credencial | Solo el nombre, nunca el valor |
| Qué se exige antes | Verificación, respaldo, aviso a alguien, horario |
| Migraciones | Quién las corre y en qué momento |
| Cómo se comprueba | Dirección de salud, versión, camino principal |
| Cómo se vuelve atrás | Comando y qué pasa con los datos |
| Qué no se toca | Otros sistemas en el mismo servidor, accesos prohibidos |

Si el documento existe pero le falta uno de estos datos, dilo en el plan. Si contradice a los scripts, detente y pregunta.

## 2. ¿Está listo?

Comprueba y reporta, sin cambiar nada:
- el commit exacto que va, qué cambia respecto de lo publicado hoy y si arrastra algo que nadie pidió;
- la verificación en verde en ese mismo commit;
- migraciones: si son compatibles con la versión que está corriendo y si se pueden deshacer;
- variables y secretos nuevos: que existan en el destino, solo por nombre, sin mostrar valores;
- el respaldo que exige el repositorio, y uno de la base si hay una migración que borra o transforma datos;
- que no haya otro despliegue en curso.

Si algo falla, no publiques: di qué falta y quién puede resolverlo.

## 3. Plan y aprobación

Manda un solo mensaje con:
- **destino:** entorno, servidor o servicio, y cuenta o credencial que se usa;
- **qué va:** commit y resumen en lenguaje de usuario;
- **pasos:** los comandos exactos, en orden, y cuál no tiene vuelta atrás;
- **impacto:** si se corta el servicio, cuánto y a quién afecta;
- **vuelta atrás:** el comando y qué pasa con los datos nuevos;
- **comprobación:** qué vas a mirar y qué haría que vuelvas atrás.

Espera el OK. Vale para ese commit, ese destino y esos pasos: si algo cambia, vuelve a pedirlo. Si el plan incluye volver atrás ante una falla, el OK también lo cubre.

## 4. Publicar

Haz primero el respaldo y comprueba que existe y no está vacío. Ejecuta los pasos aprobados y espera a que terminen de verdad.

Si un paso falla, detente. No improvises en el servidor, no repitas una migración a medias ni saltes un control para que pase.

## 5. Comprobar

Que el despliegue termine en verde no alcanza:
- la versión que responde es la que enviaste;
- los servicios están sanos y los registros no traen errores nuevos;
- el camino principal del producto y lo que cambió funcionan en el entorno.

En producción usa solo lecturas o los datos de prueba previstos. No crees compras, no envíes correos ni toques datos de clientes.

Si algo importante falla, aplica la vuelta atrás aprobada y comprueba que el servicio se recuperó. Investiga después, en local, con `human-auto-code:fix`.

## 6. Cierre

Di qué versión quedó, dónde, qué comprobaste, qué no pudiste comprobar y cómo volver atrás. Si algo fue distinto de lo escrito, corrige el documento de despliegue en el mismo momento, en una rama.
