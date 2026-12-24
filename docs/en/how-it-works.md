# How it works

[Español](../es/como-trabaja.md) · [Back to the README](../../README.md)

Three ideas hold everything together:

1. **Files are the memory.** Each phase leaves documents that the next one reads. Nothing depends on what a conversation remembers.
2. **Whoever builds does not approve.** Another agent, with a clean context, tests the running product.
3. **Decisions have a place.** Yours come at fixed moments. The rest are made for you and written down, with how to undo them.

## From idea to product

```mermaid
flowchart TD
  idea([Idea]) --> spec[Define, research<br/>and specify]
  spec -->|feature list| ok{Do you approve<br/>the list?}
  ok -->|Changes| spec
  ok -->|Yes| build[Build one feature<br/>with its tests]
  build --> stop{Review stop?}
  stop -->|No| build
  stop -->|Yes| check[Simplify, read the code,<br/>test the running app]
  check -->|Something fails| build
  check -->|Approved| you{You try it}
  you -->|Go on| build
  you -->|All built| final[Final evaluation<br/>of everything]
  final -->|Something fails| build
  final -->|Approved| done([Finished])
```

| Phase | What happens | What it leaves |
|---|---|---|
| 1. Define | All the questions, in one round | `definicion.md` |
| 2. Research | Several agents look into the technical doubts at once | `research/` |
| 3. Specify | Features a user can perform, each with criteria that can be checked | `spec.md`, `features.json` |
| 4. Build | One feature at a time: code, tests, a try in the app and a commit | Code and `progress.md` |
| 5. Evaluate | An independent agent checks each criterion as a user would | `qa/` |

A feature is a contract. The builder can mark it as passing only with evidence, and cannot edit a criterion or weaken a test to get there.

## Who does what

```mermaid
flowchart LR
  C[Claude<br/>builds] --> S[simplify<br/>removes extra code]
  S --> R[reviewer<br/>reads the code]
  R --> E[evaluator<br/>uses the app]
  E -->|approved, for this commit| OK([Continue])
  E -->|rejected, with steps<br/>to reproduce| C
```

| Agent | Job | Can it edit code? |
|---|---|---|
| `researcher` | Answers one question with sources | No |
| `reader` | Finds where things are in many files, with a fast and cheap model | No |
| `reviewer` | Reads the new code looking for real errors | No |
| `evaluator` | Uses the app like a person and checks each criterion | No |

## What keeps it honest

When autonomous mode is on, a hook runs every time Claude tries to finish. It sends Claude back to work if the project's checks fail, if features are pending, or if the last approval belongs to an older commit.

It has limits. After 5 failed repairs in a row, or 80 continuations, it stops and explains why in `BLOQUEO.md`. Without the file `.auto-code/state/autonomo`, the hook does nothing.

## The files it leaves

```
docs/auto-code/
  estado.md         where the work stands, on one page
  definicion.md     what is being built and for whom
  spec.md           architecture, data and screens
  features.json     features, their criteria and the review stops
  decisions.md      what was decided without asking you, and why
  progress.md       log of what was done
  research/  qa/    research reports and evaluations
  tablero.json      setup of the progress page
  BLOQUEO.md        only if something needs you
init.sh             starts the app
scripts/verify.sh   lint, types and tests
.auto-code/         temporary state, outside git
```

File names stay in Spanish in every project, because the scripts read them. Their content is in your project's language.

## The progress page

Each new product has a page with its progress: features by part of the product, review stops, milestones and pull requests. Claude updates it at each stop. If your session can create artifacts it is a private link that you can share; otherwise it stays as a local file:

```bash
node <plugin-folder>/scripts/tablero.mjs    # writes .auto-code/tablero/index.html
```
