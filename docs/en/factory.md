# The factory

[Español](../es/fabrica.md) · [Back to the README](../../README.md)

A board that runs on your computer. You write tasks; it starts one agent per project, reviews what they do, merges what passes and calls you only when something needs your decision.

Use it when you have several projects, or a list of tasks you don't want to start one by one. For a single change, `/human-auto-code:change` is enough.

> **Before you register a project:** the factory merges into the branch you choose without asking you. Start with a project that has good tests and a branch that does not publish to production.

## Open it

```
/human-auto-code:factory
```

It needs Node 22.18 or newer and Claude Code signed in. The first time it takes a couple of minutes to install. It opens at `http://localhost:4750` and answers only to your computer. `/human-auto-code:factory close` closes it; agents that were working continue, and the board picks them up when you open it again.

Then, in the board:

1. **Register a project:** its folder, the branch where work is merged and the command that verifies it.
2. **Choose where its tasks live:** in Obsidian, as notes, or in the project's own repository. The second works for one person or for [a team](teams.md).
3. **Create a task**, with its [type of work](#type-of-work) and its risk, and leave it as Ready.

Open each project once with `claude` before registering it, and accept the trust prompt.

## The life of a task

```mermaid
flowchart LR
  I[Idea] -->|you decide| L[Ready]
  L -->|there is room| C[In progress]
  C --> R{Review}
  R -->|rejected| C
  R -->|approved| M[Merged]
  C -.->|a question| D[Needs your decision]
  R -.->|5 rejections| D
  D -.->|you answer| C
```

- **Idea** is only written down. Nothing starts until it is **Ready**.
- Up to three projects advance at once, with one agent building in each.
- A task can wait for another one with **Starts after**.
- Each task works in its own copy of the repository. Your folder is not touched.
- You can pause a project or everything without losing work.
- If you move a task in progress back to Idea, its agent stops. Move it to Ready and it resumes.

When an agent has a question, you see the reason and the effect of each option. On macOS you also get a notification.

### Type of work

Each task says how it is done. If you choose nothing, it is Automatic.

| Type | What the agent does | Command it follows |
|---|---|---|
| Automatic | Reads the request and decides whether it is a bug or a change | `fix` or `change` |
| Change | Adds, changes or removes something the product does | `change` |
| Bug | Finds the cause, fixes it and leaves a test | `fix` |
| Screen | Designs or redesigns a screen and tests it on mobile and desktop | `interface` |
| Simplify | Tidies the code without changing what the product does | `simplify` |
| Review | Changes nothing: delivers a report and proposes tasks | `review`, report only |

- The type is fixed once the task starts. If it does not fit, the agent asks you instead of forcing it.
- The risk still decides how much is reviewed. In Simplify, the evaluator also checks that everything behaves the same.
- For a new product or a tagged release, use the plugin's commands.

**Review** ends as **Report ready**, not as Merged. You read the report in the task. Up to ten findings become Ideas, with a suggested type and risk: nothing starts until you move them to Ready. A task waiting for a review starts when the report is ready.

### If your tasks are in Obsidian

The factory creates a template, a table and a Kanban board. The Kanban needs Obsidian 1.14 or newer. You can also write the type of work and the dependency in the note, the latter as a link, a title or a list, even from another project:

```yaml
depende: "[[Another task]]"
tipo: Error
```

The note is the original. The factory changes only its properties and adds at the end a log and, for a review, its report. Property names and values stay in Spanish inside the notes. The types are `Automático`, `Cambio`, `Error`, `Pantalla`, `Simplificar` and `Revisar`.

## How much is reviewed

You set the risk. The agent can raise it, never lower it.

| Risk | For example | What must approve |
|---|---|---|
| Low | A text, a style | The project's checks |
| Medium | New behavior | The above, plus the code reviewer and the evaluator |
| High | Money, permissions, personal data, migrations | The above, plus an abuse and rollback test |

```mermaid
flowchart TD
  a[Bring the target branch<br/>into the task] --> b[Run the project's checks]
  b --> c[Reviews for its risk,<br/>all at once]
  c -->|Rejected| back([Back to the agent])
  c -->|All approve the same commit| d[Merge through a pull request]
  d --> e[Check the target branch]
  e -->|Passes| ok([Merged])
  e -->|Fails twice| f[Revert] --> back
```

It never forces a push, and two tasks of the same project are never merged at once. When a rejection could happen again, the lesson is saved in `docs/auto-code/reglas.md`, and every agent reads it before starting.

## Production

Production starts **locked** in every project. To unlock it, the factory must make a real backup and restore it successfully.

```mermaid
flowchart LR
  a[Try it in<br/>development] --> b[Backup]
  b --> c[Restore the backup<br/>somewhere else]
  c --> d[Publish]
  d --> e{Does it respond<br/>well?}
  e -->|Yes| ok([Published])
  e -->|No| g[Go back to the<br/>previous version] --> r([Task reopened])
```

The repository says how to do each step, in `docs/auto-code/produccion.json`:

```json
{
  "version": "scripts/production/version.sh",
  "copia": "scripts/production/backup.sh",
  "restaurar": "scripts/production/restore.sh",
  "desarrollo": { "publicar": "scripts/production/dev.sh", "comprobar": "scripts/production/dev-check.sh" },
  "publicar": "scripts/production/publish.sh",
  "comprobar": "scripts/production/check.sh",
  "volver": "scripts/production/rollback.sh"
}
```

| Script | Must |
|---|---|
| `version` | Print the commit that is live now |
| `copia` (backup) | Leave the database and files in `$FABRICA_COPIA` |
| `restaurar` (restore) | Restore them in a disposable place, never in production, and fail if the data is missing |
| `publicar` (publish) | Publish `$FABRICA_COMMIT`. Leave it out if merging already publishes |
| `comprobar` (check) | Fail if `$FABRICA_COMMIT` does not respond well |
| `volver` (go back) | Return to `$FABRICA_ANTERIOR` |

`$FABRICA_REPO` is your folder, where files ignored by git live, such as `.env`. Use `"desarrollo": null` if there is no such environment.

**Read these scripts before you unlock production.** Each must touch only that project's containers and databases, and the factory cannot check that for you. If the recipe or a script changes, production locks again.

Backups are kept in `~/.human-auto-code/fabrica/copias/` and are not deleted automatically. They contain real data: protect that folder.

## Good to know

- It updates with the plugin: after updating it, type `/human-auto-code:factory` again. Your projects and tasks stay in `~/.human-auto-code/fabrica/` and are not touched.
- With several accounts in the GitHub CLI, each project uses the one that can write to its repository.
- Agents run with your Claude account, in `auto` permission mode, and without the project's MCP servers.
- Code is written with Sonnet, or Opus for High risk. Reviews and Review tasks always use Opus.
- While there is work, it keeps a Mac awake. Leave the lid open and the charger connected.
- **Deliveries**, the first screen, shows what was finished, what reached each environment and what is blocked. If something else publishes your project, give its settings an address that returns the live commit, such as `{"version": "1.4.0+0a1b2c3"}`.
- If the network or GitHub fails, it retries after 1, 3 and 10 minutes before asking you.
