# Cómo trabaja

[English](../en/how-it-works.md) · [Volver al README](../../README.es.md)

Tres ideas sostienen todo:

1. **Los archivos son la memoria.** Cada fase deja documentos que la siguiente lee. Nada depende de lo que recuerde una conversación.
2. **Quien construye no aprueba.** Otro agente, con el contexto limpio, prueba el producto en marcha.
3. **Las decisiones tienen su lugar.** Las tuyas llegan en momentos fijos. Las demás se toman por ti y quedan escritas, con la forma de deshacerlas.

## De la idea al producto

```mermaid
flowchart TD
  idea([Idea]) --> spec[Definir, investigar<br/>y especificar]
  spec -->|lista de funcionalidades| ok{¿Apruebas<br/>la lista?}
  ok -->|Cambios| spec
  ok -->|Sí| build[Construir una<br/>funcionalidad con sus tests]
  build --> stop{¿Es una parada?}
  stop -->|No| build
  stop -->|Sí| check[Simplificar, leer el código,<br/>probar la aplicación]
  check -->|Algo falla| build
  check -->|Aprobado| you{Lo pruebas tú}
  you -->|Sigue| build
  you -->|Todo construido| final[Evaluación final<br/>de todo]
  final -->|Algo falla| build
  final -->|Aprobado| done([Terminado])
```

| Fase | Qué pasa | Qué deja |
|---|---|---|
| 1. Definir | Todas las preguntas, en una sola tanda | `definicion.md` |
| 2. Investigar | Varios agentes resuelven a la vez las dudas técnicas | `research/` |
| 3. Especificar | Funcionalidades que un usuario puede hacer, con criterios que se pueden comprobar | `spec.md`, `features.json` |
| 4. Construir | Una funcionalidad por vez: código, tests, prueba en la aplicación y commit | Código y `progress.md` |
| 5. Evaluar | Un agente independiente comprueba cada criterio como lo haría un usuario | `qa/` |

Una funcionalidad es un contrato. Quien construye solo puede marcarla como cumplida con evidencia, y no puede editar un criterio ni debilitar un test para lograrlo.

## Quién hace qué

```mermaid
flowchart LR
  C[Claude<br/>construye] --> S[simplify<br/>quita lo que sobra]
  S --> R[reviewer<br/>lee el código]
  R --> E[evaluator<br/>usa la aplicación]
  E -->|aprobado, para este commit| OK([Sigue])
  E -->|rechazado, con los pasos<br/>para reproducirlo| C
```

| Agente | Trabajo | ¿Puede editar código? |
|---|---|---|
| `researcher` | Responde una pregunta con fuentes | No |
| `reader` | Ubica cosas en muchos archivos, con un modelo rápido y barato | No |
| `reviewer` | Lee el código nuevo y busca errores reales | No |
| `evaluator` | Usa la aplicación como una persona y comprueba cada criterio | No |

## Qué lo mantiene honesto

Con el modo autónomo activo, un hook corre cada vez que Claude intenta terminar. Lo manda de vuelta a trabajar si falla la verificación del proyecto, si quedan funcionalidades pendientes o si la última aprobación es de un commit anterior.

Tiene topes. Después de 5 arreglos fallidos seguidos, o de 80 continuaciones, se detiene y explica por qué en `BLOQUEO.md`. Sin el archivo `.auto-code/state/autonomo`, el hook no hace nada.

## Los archivos que deja

```
docs/auto-code/
  estado.md         dónde quedó el trabajo, en una página
  definicion.md     qué se construye y para quién
  spec.md           arquitectura, datos y pantallas
  features.json     funcionalidades, sus criterios y las paradas
  decisions.md      qué se decidió sin preguntarte, y por qué
  progress.md       bitácora de lo hecho
  research/  qa/    informes de investigación y evaluaciones
  tablero.json      configuración de la página de avance
  BLOQUEO.md        solo si algo te necesita
init.sh             levanta la aplicación
scripts/verify.sh   lint, tipos y tests
.auto-code/         estado temporal, fuera de git
```

Los nombres de los archivos son iguales en todos los proyectos, porque los leen los scripts. Su contenido va en el idioma del proyecto.

## La página de avance

Cada producto nuevo tiene una página con su avance: funcionalidades por parte del producto, paradas de revisión, hitos y pull requests. Claude la actualiza en cada parada. Si tu sesión puede crear artefactos, es un enlace privado que puedes compartir; si no, queda como archivo local:

```bash
node <carpeta-del-plugin>/scripts/tablero.mjs    # escribe .auto-code/tablero/index.html
```
