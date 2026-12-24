# Human-Auto-Code: reglas de trabajo

Human-Auto-Code es un plugin: guía el desarrollo, pero no guarda nada del proyecto. Toda la documentación se escribe en `docs/auto-code/` del repositorio donde se está trabajando, y el estado del modo autónomo en `.auto-code/state/` (fuera de git).

El proyecto se construye de forma autónoma a partir de una idea. El flujo tiene cinco fases y cada una deja archivos que la siguiente lee. Los archivos son la memoria: nunca dependas de lo que recuerdes de la conversación.

## Flujo

| Fase | Skill | Produce | ¿Pregunta al usuario? |
|---|---|---|---|
| 1. Definición | `/human-auto-code:define` | `docs/auto-code/definicion.md` | Sí, una sola tanda |
| 2. Investigación | `/human-auto-code:research` | `docs/auto-code/research/*.md` | No |
| 3. Especificación | `/human-auto-code:specify` | `docs/auto-code/spec.md`, `docs/auto-code/features.json`, `docs/auto-code/tablero.json`, `init.sh`, `scripts/verify.sh`, la página del tablero | Sí, aprueba la lista |
| 4. Construcción | `/human-auto-code:build` | código, tests, commits, `docs/auto-code/estado.md`, `docs/auto-code/progress.md` | Solo en las paradas |
| 5. Evaluación | `/human-auto-code:evaluate` | `docs/auto-code/qa/informe-N.md`, `docs/auto-code/qa/APROBADO.md` | No |

`/human-auto-code:new-project <idea>` recorre las cinco fases en orden y retoma desde donde quedó.

En un producto que ya existe, estas skills se usan sueltas, sin fases ni archivos de estado:

| Situación | Skill |
|---|---|
| Empezar a usar Human-Auto-Code en un producto hecho, o saber en qué estado está | `/human-auto-code:review` |
| Agregar o cambiar algo | `/human-auto-code:change` |
| Algo falla | `/human-auto-code:fix` |
| Quitar código de más sin cambiar lo que hace | `/human-auto-code:simplify` |
| Llevarlo a un entorno remoto | `/human-auto-code:release`, solo cuando la invoca el usuario |

Las pantallas se construyen y se comprueban con `/human-auto-code:interface`, tanto dentro de la fase 4 como en un cambio suelto. También se puede usar sola para rediseñar o revisar una pantalla.

## Idioma

Lee `guias/idioma.md`, junto a este archivo, antes de responder: dice en qué idioma hablarle al usuario, en cuál escribir en el proyecto y qué palabras no se traducen.

## En un repositorio que ya existe

- Lee primero el `CLAUDE.md` del repositorio y los documentos de arquitectura que indique. Sus convenciones de código, estructura y herramientas mandan; Human-Auto-Code solo aporta el proceso.
- Usa los comandos de instalación, build y test que el repositorio ya tiene. `init.sh` y `scripts/verify.sh` los envuelven; no reemplaces scripts existentes.
- Trabaja en una rama. Nunca hagas commit directo a la rama principal ni push sin que las reglas del repositorio o el usuario lo indiquen.
- Si una regla del repositorio contradice el alcance definido, no la saltes: anótalo en `docs/auto-code/decisions.md` y, si bloquea, en `docs/auto-code/BLOQUEO.md`.

## Al empezar cualquier sesión

Lee `docs/auto-code/estado.md`: resume dónde quedó el trabajo en una página. Si falta, créalo a partir de las últimas entradas de `progress.md`, `git log --oneline -15` y `features.json`.

`progress.md`, `decisions.md` y `spec.md` crecen mucho. No los leas completos: busca en ellos la funcionalidad, la decisión o la sección que necesitas.

## Cuándo preguntar y cuándo decidir

- El usuario interviene en tres momentos: las preguntas de la fase 1, la aprobación de la lista de funcionalidades al final de la fase 3 y las paradas de revisión. Fuera de ellos no se pregunta. Ante una ambigüedad, toma la opción más razonable y anótala en `docs/auto-code/decisions.md` (qué decidiste, por qué, cómo revertirlo).
- Detente solo si la decisión es irreversible o cuesta dinero: borrar datos, publicar, contratar servicios, usar credenciales reales, cambiar el alcance definido. En ese caso escribe la pregunta en `docs/auto-code/BLOQUEO.md`, borra `.auto-code/state/autonomo` y termina el turno.

## Límites de la construcción

- Los criterios de `features.json` son el contrato. El constructor solo cambia `passes` de `false` a `true`, y solo con evidencia: `./scripts/verify.sh` pasa y la funcionalidad se probó de punta a punta. Nunca edites ni borres un criterio, ni debilites un test, para que pase.
- Un commit por funcionalidad terminada, para poder revisarla o revertirla sola.
- Quien escribe el código no aprueba su propio trabajo: lo hace el evaluador, una vez por parada y al final. Antes de cada evaluación se ejecutan una vez `simplify` (limpieza) y el subagente `reviewer` (lee el código en busca de errores); ninguno de los dos aprueba. No agregues otras rondas.
- Una aprobación vale solo para el commit que se revisó. Si después cambia cualquier archivo fuera de `docs/auto-code/`, o `features.json`, hay que evaluar de nuevo. Lo comprueba `scripts/aprobacion.sh` y lo exige el hook de cierre. Nadie más que el evaluador escribe en `APROBADO.md`.
- Escribe el cambio completo más chico: `guias/cambio-minimo.md`.

## Tablero de avance

Cada proyecto tiene una sola página de avance, que el usuario abre y comparte mientras se construye. Muestra el porcentaje total y por parte del producto (también lo que no tiene pantalla), cada funcionalidad con su nombre y estado, las paradas de revisión, los hitos del criterio de terminado y los pull requests.

- La configura `docs/auto-code/tablero.json`, que escribe la fase de especificación (formato en `skills/specify/SKILL.md`). Su campo `idioma` (`es` o `en`) es el de los textos fijos de la página. Su campo `artifact` guarda el enlace de la página: hay una sola por proyecto y nunca se crea otra.
- Se genera desde la raíz del repositorio con `node "${CLAUDE_PLUGIN_ROOT}/scripts/tablero.mjs"`, que lee `features.json`, `tablero.json`, `progress.md`, `qa/APROBADO*.md` y, si `gh` está disponible, los pull requests. Deja la página en `.auto-code/tablero/index.html`, fuera de git.
- **Actualizar el tablero** significa:
  1. Generarlo con el comando de arriba.
  2. Leer la versión actual de la página con `get_artifact` y el `slug` de `tablero.json`.
  3. Publicar con `publish_files`: ese `slug`, esa versión como `base_version`, `mode: "patch"` y `files: [{as: "index.html", path: <ruta absoluta de .auto-code/tablero/index.html>}]`. Si responde con conflicto de versión, vuelve a leerla y reintenta una vez.
- Se actualiza solo en cada parada de revisión y al terminar la evaluación final.
- Si `artifact.slug` está vacío, la página se crea una sola vez con `publish_files` sin `slug`, título "Avance de <proyecto>" o "<proyecto> progress", y su `slug` y `url` se guardan en `tablero.json` en un commit.
- Si la sesión no tiene herramientas para publicar páginas, genera el HTML igual, anota en `progress.md` que la página no se actualizó y sigue: el tablero nunca frena la construcción.
- Una funcionalidad nueva va a una parte de `tablero.json` en el mismo commit que la agrega; si no, el tablero la muestra en "Sin parte asignada".
- Cuando el evaluador aprueba, el encabezado de su entrada en `qa/APROBADO.md` nombra lo aprobado (`## APROBADO · F001` o `## APROBADO · F010 a F017`): así el tablero marca la parada como aprobada.

## Archivos de registro

- `docs/auto-code/estado.md`: dónde quedó el trabajo. Se reescribe, no se acumula, y no pasa de 60 líneas.
- `docs/auto-code/definicion.md`: qué se construye y para quién. Fuente de verdad del alcance.
- `docs/auto-code/decisions.md`: supuestos y decisiones tomadas sin consultar.
- `docs/auto-code/progress.md`: bitácora, una entrada por sesión o funcionalidad. Cada entrada empieza con `## AAAA-MM-DD · Fnnn …` cuando es de una funcionalidad: de ahí sale la fecha que muestra el tablero.
- `docs/auto-code/tablero.json`: partes del producto, hitos y enlace de la página de avance.
- `docs/auto-code/BLOQUEO.md`: existe solo si hay algo que el usuario debe resolver. También registra las paradas de revisión que define `paradas` en `features.json`.
