# Desarrollo

[English](../en/development.md) · [Volver al README](../../README.es.md)

Para quien quiere cambiar el plugin. Empieza por [CONTRIBUTING.es.md](../../CONTRIBUTING.es.md).

Las instrucciones para Claude, los comentarios del código y los estados internos de la fábrica están en español. Los comandos y agentes tienen nombre en inglés.

## Qué hay en cada lugar

| Ruta | Qué es |
|---|---|
| `REGLAS.md` | Reglas del flujo. Las cinco fases las leen al empezar |
| `skills/` | Una carpeta por comando |
| `agents/` | `researcher`, `reader`, `reviewer` y `evaluator`. Ninguno edita código |
| `guias/idioma.md` | Qué idioma usar con la persona y en el proyecto, y qué nunca se traduce |
| `guias/cambio-minimo.md` | Cómo escribir el cambio completo más chico |
| `skills/interface/guias/` | Criterio de interfaz, en siete guías que se leen según la tarea |
| `hooks/`, `scripts/stop-gate.sh` | El hook que impide terminar antes de tiempo |
| `scripts/aprobacion.sh` | Dice si la última aprobación vale para el código actual |
| `scripts/tablero.mjs` | Genera la página de avance |
| `scripts/revisar-pantalla.mjs` | Abre pantallas en un navegador, saca capturas y busca errores visibles y de accesibilidad |
| `fabrica/`, `scripts/fabrica.sh` | La fábrica, y lo que la instala, la actualiza y la abre |

`define`, `research` y `specify` piden Opus, y `build`, Sonnet. Vale cuando escribes tú el comando. Si Claude encadena las fases, se usa el modelo de la conversación.

## Probar tus cambios

```bash
claude --plugin-dir <carpeta-del-plugin>
```

Hazlo en un repositorio de ejemplo, no en uno real.

## Comprobaciones

```bash
claude plugin validate .
node --test scripts/*.test.mjs
cd fabrica && npm ci && npm run verify
```

El test de pantallas se omite si no hay Playwright. `npm run verify` corre tipos, tests y compilación.

## La fábrica por dentro

Un servidor de Node sin base de datos y un tablero en React. Cada tres segundos mira las tareas y decide qué sigue.

```mermaid
flowchart LR
  src[Tareas<br/>Obsidian o repositorio] --> motor[motor.ts<br/>el ciclo]
  motor --> cola[cola.ts<br/>qué empieza]
  motor --> ag[agentes.ts<br/>Claude Code]
  motor --> con[control.ts<br/>revisiones e integración]
  con --> gh[integrar.ts<br/>git y GitHub]
  con --> pro[produccion.ts<br/>copias y publicación]
  motor --> web[web.ts<br/>el tablero]
```

| Archivo en `fabrica/` | Responsabilidad |
|---|---|
| `compartido/tipos.ts` | Contrato entre servidor y tablero |
| `compartido/en.ts` | Textos en inglés. Uno del tablero sin traducir no compila |
| `server/copia.ts` | La copia de trabajo de cada tarea, en `<repo>/.claude/worktrees/fabrica-<id>` |
| `server/revisores.ts` | Corre las revisiones |
| `server/equipo.ts`, `plano.ts`, `llaves.ts` | Tareas de equipo, cuartos y llaves |
| `server/conectores/` | Servicios externos. Cada uno puede cumplir Tareas, Entrada o Avisos |
| `server/entregas.ts` | Qué tareas llegaron a cada entorno |
| `web/` | El tablero, con HeroUI 3 y Recharts |

- El agente y la fábrica se hablan por archivos en `.auto-code/fabrica/`, dentro de la copia de trabajo.
- La nota es el original de la tarea. La fábrica cambia solo sus propiedades y agrega un registro al final.
- Las llaves de equipo son referencias de git en `refs/fabrica/`. Se crean solo si no existen y se renuevan cada cinco minutos; quién gana lo decide el servidor.

Ábrela desde tu copia con `fabrica/abrir.sh`. Para probarla sin tocar tus datos reales ni gastar Claude:

| Variable | Cambia |
|---|---|
| `FABRICA_CARPETA` | Dónde guarda su estado |
| `FABRICA_PUERTO` | El puerto |
| `FABRICA_CLAUDE` | El comando de Claude, por ejemplo un agente simulado |
| `FABRICA_GH` | El comando de GitHub |

## Publicar una versión

Sube `version` en `.claude-plugin/plugin.json`, corre las comprobaciones y después `scripts/empaquetar.sh`, que deja el zip en `dist/`.
