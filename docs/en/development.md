# Development

[Español](../es/desarrollo.md) · [Back to the README](../../README.md)

For those who want to change the plugin. Start with [CONTRIBUTING.md](../../CONTRIBUTING.md).

The instructions for Claude, the code comments and the factory's internal states are in Spanish. Commands and agents have English names.

## What is where

| Path | What it is |
|---|---|
| `REGLAS.md` | Rules of the workflow. The five phases read it when they start |
| `skills/` | One folder per command |
| `agents/` | `researcher`, `reader`, `reviewer` and `evaluator`. None edits code |
| `guias/idioma.md` | Which language to use with the person and in the project, and what is never translated |
| `guias/cambio-minimo.md` | How to write the smallest complete change |
| `skills/interface/guias/` | Interface criteria, in seven guides read as needed |
| `hooks/`, `scripts/stop-gate.sh` | The hook that prevents finishing early |
| `scripts/aprobacion.sh` | Says whether the last approval is valid for the current code |
| `scripts/tablero.mjs` | Generates the progress page |
| `scripts/revisar-pantalla.mjs` | Opens screens in a browser, takes screenshots and looks for visible and accessibility errors |
| `fabrica/`, `scripts/fabrica.sh` | The factory, and what installs, updates and opens it |

`define`, `research` and `specify` ask for Opus, and `build` for Sonnet. That applies when you type the command yourself. If Claude chains the phases, the conversation's model is used.

## Try your changes

```bash
claude --plugin-dir <plugin-folder>
```

Do it in a sample repository, not in a real one.

## Checks

```bash
claude plugin validate .
node --test scripts/*.test.mjs
cd fabrica && npm ci && npm run verify
```

The screen test is skipped if Playwright is not installed. `npm run verify` runs types, tests and build.

## Inside the factory

A Node server with no database and a React board. Every three seconds it looks at the tasks and decides what comes next.

```mermaid
flowchart LR
  src[Tasks<br/>Obsidian or repository] --> motor[motor.ts<br/>the cycle]
  motor --> cola[cola.ts<br/>what starts]
  motor --> ag[agentes.ts<br/>Claude Code]
  motor --> con[control.ts<br/>reviews and merging]
  con --> gh[integrar.ts<br/>git and GitHub]
  con --> pro[produccion.ts<br/>backups and releases]
  motor --> web[web.ts<br/>the board]
```

| File in `fabrica/` | Responsibility |
|---|---|
| `compartido/tipos.ts` | Contract between server and board |
| `compartido/en.ts` | Texts in English. A board text without translation does not compile |
| `server/copia.ts` | Each task's working copy, in `<repo>/.claude/worktrees/fabrica-<id>` |
| `server/revisores.ts` | Runs the reviews |
| `server/equipo.ts`, `plano.ts`, `llaves.ts` | Team tasks, rooms and keys |
| `server/conectores/` | External services. Each one can provide Tasks, Inbox or Notices |
| `server/entregas.ts` | Which tasks reached each environment |
| `web/` | The board, with HeroUI 3 and Recharts |

- An agent and the factory talk through files in `.auto-code/fabrica/`, inside the working copy.
- The note is the original of a task. The factory changes only its properties and adds a log at the end.
- Team keys are git references under `refs/fabrica/`. They are created only if they don't exist and renewed every five minutes; the server decides who wins.

Open it from your copy with `fabrica/abrir.sh`. To try it without touching your real data or using Claude:

| Variable | Changes |
|---|---|
| `FABRICA_CARPETA` | Where it keeps its state |
| `FABRICA_PUERTO` | The port |
| `FABRICA_CLAUDE` | The Claude command, for example a simulated agent |
| `FABRICA_GH` | The GitHub command |

## Release a version

Raise `version` in `.claude-plugin/plugin.json`, run the checks and then `scripts/empaquetar.sh`, which leaves the zip in `dist/`.
