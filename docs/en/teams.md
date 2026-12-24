# Teams

[Español](../es/equipos.md) · [Back to the README](../../README.md)

> **Experimental.** Tested with several factories sharing tasks and simulated agents. Try it first in a project where a mistake is cheap.

Several people can work on the same project, each with their own computer, their own Claude account and their own factory. There is no server to install or pay for: what they share lives in the project's repository.

```mermaid
flowchart TB
  subgraph repo [The project's repository]
    t[Tasks]
    p[Rooms and people]
    k[Keys: who has what]
    r[Rules and decisions]
  end
  ana[Ana's computer<br/>factory + Claude] <--> repo
  beto[Beto's computer<br/>factory + Claude] <--> repo
  caro[Caro's computer<br/>factory + Claude] <--> repo
```

| Shared, through the repository | Stays on each computer |
|---|---|
| Tasks and their state | Claude account and its usage |
| Who is working on what | Conversations with the agents |
| Decisions, rules learned and documents | Keys, passwords and `.env` files |

## How they avoid stepping on each other

The project is divided into **rooms**: groups of folders that can change without touching the others. Only one agent works in each room at a time, whoever it belongs to. What everybody uses, such as routes or the database schema, is the **hallway**.

To start a task, a factory needs the **key** to every room the task touches. The git server decides who gets it, so two people can never hold the same one.

```mermaid
sequenceDiagram
  participant A as Ana's factory
  participant G as Repository
  participant B as Beto's factory
  A->>G: I want the key to "payments"
  G-->>A: It's yours
  B->>G: I want the key to "payments"
  G-->>B: Ana has it
  Note over B: Takes a task from another room
  A->>G: Merge my change and return the key
  B->>G: I want the key to "payments"
  G-->>B: It's yours
```

- A task gets all its keys or none.
- Changes are merged one at a time.
- If a change ends up touching another room, it waits for that key before merging.
- If a computer shuts down, another can take its task after 30 minutes, and starts it from scratch.
- A paused task, or one with a question, is still yours, but its rooms are freed.

Each board refreshes every 20 seconds, so you see who is working where with little delay.

## Set up the project

Whoever manages the project does this once:

1. Open the factory, register the project and choose **In its repository, for a team**. That creates `docs/auto-code/equipo.json`, with you as administrator.
2. Define the people and the rooms in that file. You can ask Claude: "propose the rooms for this project".

```json
{
  "version": 1,
  "personas": {
    "ana": { "nombre": "Ana", "administra": true },
    "beto": { "nombre": "Beto" }
  },
  "cuartos": {
    "payments": { "carpetas": ["src/payments"], "responde": "beto" },
    "catalog": { "carpetas": ["src/catalog", "src/search"], "responde": "ana" }
  },
  "pasillo": { "carpetas": ["src/routes.ts"], "responde": "ana" }
}
```

| Key | Meaning |
|---|---|
| `personas` | People, by GitHub username. `administra` marks an administrator |
| `cuartos` | Rooms, with their folders and who is responsible (`responde`) |
| `pasillo` | The hallway. Anything not in a room also counts as hallway |

To choose rooms, look at which files change together in recent pull requests. Without rooms, the team moves one task at a time.

## Invite someone

1. Give them write access to the repository on GitHub.
2. Add their GitHub username to `personas`.
3. They [install the plugin](guide.md#install-update-remove), clone the repository, open their factory and register the project the same way.

To remove someone, take away their access on GitHub and delete them from `personas`.

## Reviews

A [Review](factory.md#type-of-work) task takes no room, so nobody waits for it. Its report and the tasks it proposes are pushed to the repository, where the whole team sees them.

A security problem that someone could exploit today **is not pushed**. Only the person who ran the review sees it, on their board, and they decide who to share it with.

## Who can do what

| | Anyone on the team | Administrator |
|---|---|---|
| Create tasks | Yes | Yes |
| Move Low and Medium risk tasks to Ready | Yes | Yes |
| Move High risk tasks to Ready | No | Yes |
| Publish to production | No | Yes |

These rules keep order; they are not security. Anyone with write access to the repository could bypass them, so protect the important branches on GitHub.

## Current limits

- Creating or editing a task pushes a commit to the target branch. If it is protected, the team needs permission to push there.
- Deliveries, usage and reviews show only what your own computer did.
- Everyone has to use the same version of the plugin. Before 0.19 the factory does not know Review tasks and would take them as a change.

**Planned, not available yet:** a memory of lessons with their author and context, a common board with everyone's results, a warning before two changes collide, and handing a half-done task to another person.
