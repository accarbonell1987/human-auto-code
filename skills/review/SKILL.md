---
name: review
description: Revisa entero un producto que ya existe (funcionamiento, código y pantallas), corrige los errores claros en un PR y pregunta solo las decisiones. Úsalo al empezar a usar Human-Auto-Code en un proyecto hecho. Para un error puntual está fix. In English, "review the whole product".
argument-hint: '[parte del producto, opcional] | solo informe (report only)'
effort: high
---

Alcance pedido: $ARGUMENTS

**Objetivo:** saber en qué estado real está el producto, dejar corregido lo que está claramente mal y que el usuario decida solo lo que le toca.

Antes de responder, lee `${CLAUDE_PLUGIN_ROOT}/guias/idioma.md`: dice en qué idioma hablarle al usuario y en cuál escribir en el repositorio.

Sin alcance indicado, es todo el producto. Con `solo informe` o `report only`, haz las partes 1 a 3 y no cambies código.

El `CLAUDE.md` del repositorio manda sobre ramas, comandos, cuentas y entornos. Trabaja solo en local, con datos de prueba: nunca contra producción ni con credenciales reales. No necesitas activar el modo autónomo.

## 1. Conocer el producto

- Mira si hay una rama, un PR o cambios sin commit de otra persona o agente. Si alguien está trabajando en el repositorio, dilo y espera el OK antes de seguir.
- Trabaja en una rama nueva desde la rama base del repositorio.
- Averigua cómo se levanta y cómo se verifica con lo que el repositorio ya trae. Corre la verificación y anota lo que ya fallaba: eso también es un hallazgo.
- Deduce del código, los documentos y los tests quién usa el producto y sus flujos principales, entre 5 y 12. Escribe cada uno como un criterio observable, con su caso de error. Son una deducción tuya: donde el código y los documentos se contradigan, no elijas, anótalo como decisión.

Si no logras levantar la aplicación, sigue con la revisión de código y di con claridad que nada se probó en uso.

## 2. Revisar

Cada revisor recibe el commit y su encargo, no tus sospechas. Lánzalos en primer plano:

1. **Funcionamiento:** un subagente `human-auto-code:evaluator` con los flujos como criterios de un cambio suelto.
2. **Código:** un subagente `human-auto-code:reviewer` en modo zona por cada zona de riesgo que exista: permisos y sesiones, dinero, datos personales, migraciones y datos, integraciones externas. Cinco como máximo; pueden ir en paralelo.
3. **Pantallas:** si las hay, la parte 3 de `human-auto-code:interface` sobre las tres a cinco principales, sin corregir todavía.

Revisa también las instrucciones del repositorio para agentes (`CLAUDE.md`, `.claude/`). Si mandan usar otro flujo de trabajo, están desactualizadas o contradicen el código, es un hallazgo: propón el cambio, no lo hagas sin el OK.

## 3. Una sola lista

Junta todo, quita repetidos y comprueba tú cada hallazgo grave antes de creerlo. Ordénalos por daño a quien usa el producto y sepáralos:

- **Claro:** el resultado correcto no admite discusión y el arreglo no cambia nada acordado.
- **Decisión:** cambia el comportamiento, un contrato entre partes, permisos, dinero o migraciones, toca datos ya guardados, o hay más de una salida razonable.
- **Mejora:** no es un error. Diez como máximo, solo anotadas.

Un problema de seguridad que se pueda aprovechar hoy en producción va primero y se avisa enseguida.

## 4. Corregir lo claro

De lo más grave a lo menos, con las partes 1 a 3 de `human-auto-code:fix`: reproducir, causa, test que falla, arreglo. Un commit por error. Si al corregir aparece una decisión, déjalo y pásalo a esa lista.

Detente en quince errores corregidos, o antes si el PR deja de poder leerse; el resto queda anotado para otra vuelta.

Después lanza una vez el `reviewer` sobre el diff de la rama y vuelve a probar con el `evaluator` los flujos afectados. Si alguno rechaza, corrige y pide al `evaluator` una última pasada, solo sobre esas correcciones. Desde la primera revisión, las correcciones van en commits nuevos: no reescribas los ya revisados, porque los informes apuntan a ellos. No uses `simplify`: esta revisión no reordena código que funciona.

## 5. Entregar

- Deja `docs/auto-code/estado.md`, en menos de 60 líneas: qué es el producto, cómo se levanta y se verifica, los flujos con su resultado, problemas abiertos y qué sigue. Si ya existe, actualízalo. Va en el mismo PR.
- Las decisiones y mejoras van en `docs/auto-code/pendientes.md`.
- Corre la verificación completa y abre el PR si las reglas del repositorio o el usuario lo permiten; si no lo dicen, pregunta. Incluye la evidencia de cada arreglo. No hagas merge.

Cierra con un solo mensaje: en qué estado está el producto, qué se corrigió, **qué no se pudo probar**, el último veredicto del `reviewer` y del `evaluator` con su commit, tal como lo dieron, y las decisiones, cada una con su efecto en lenguaje de usuario y tu recomendación. Cuando respondan, lleva cada una con `human-auto-code:fix` o `human-auto-code:change`; sus respuestas ya valen como aprobación del alcance. Si el último veredicto fue `rechazado`, dilo en la primera línea y no presentes el PR como listo.
