<img src="docs/marca/logo.svg" alt="Human-Auto-Code" width="360">

# Human-Auto-Code

**English** · [Español](README.es.md)

A Claude Code plugin that takes software from an idea to production and asks for you only when a decision is really yours.

You describe what you want. Claude asks its questions once, researches, writes a list of features for you to approve, builds them with tests, and has a separate agent try to break the result before calling it done. If you have several projects, or a team, the **factory** hands out the work and merges what passes review.

```mermaid
flowchart LR
  idea([Your idea]) --> A[1 · Define]
  A --> B[2 · Research]
  B --> C[3 · Specify]
  C --> D[4 · Build]
  D --> E[5 · Evaluate]
  E --> done([Working product])
  you1{{You answer<br/>the questions}} -.-> A
  you2{{You approve<br/>the feature list}} -.-> C
  you3{{You try it at<br/>2 to 4 stops}} -.-> D
```

## Install

You need [Claude Code](https://code.claude.com/docs/en/overview) and git. The [GitHub CLI](https://cli.github.com) is needed for pull requests, and Node 22.18 or newer for the factory.

```bash
claude plugin install human-auto-code --marketplace accarbonell1987/human-auto-code
```

With Claude Code older than 2.1.292, use two commands:

```bash
claude plugin marketplace add accarbonell1987/human-auto-code
claude plugin install human-auto-code@human-auto-code
```

## First steps

Open Claude Code in your project's folder and pick your case:

| You have | Type |
|---|---|
| An idea and an empty folder | `/human-auto-code:new-project a booking app for my gym` |
| A product that already exists | `/human-auto-code:review report only` |
| Something to add or change | `/human-auto-code:change let customers cancel a booking` |
| Something broken | `/human-auto-code:fix the total ignores the discount` |
| Several projects, or a team | `/human-auto-code:factory` |

`review report only` is a safe way to try it: it reads your product, runs it and tells you what it found, without changing code. The [guide](docs/en/guide.md) walks through every command.

## What makes it different

- **You are asked at known moments.** All questions come together, not one every ten minutes.
- **The one who writes the code does not approve it.** An independent agent uses the running app and checks each criterion. Its approval is tied to one commit: change the code and it no longer counts.
- **It cannot say "done" early.** In autonomous mode, a hook keeps Claude working while tests fail or features are missing, with limits so it does not run forever.
- **The memory is in your repository.** Decisions, progress and reviews are plain files in `docs/auto-code/`. Close the session, switch computers, and it picks up where it was.
- **Your rules win.** Your `CLAUDE.md`, code style and deployment process come first. The plugin adds the process, not the taste.

## Documentation

| Read | To |
|---|---|
| [Guide](docs/en/guide.md) | Install it, start, and know which command to use |
| [How it works](docs/en/how-it-works.md) | Understand the phases, the agents and the files |
| [The factory](docs/en/factory.md) | Run several projects from one board, up to production |
| [Teams](docs/en/teams.md) | Share a project without stepping on each other |
| [Development](docs/en/development.md) | Change the plugin itself |

## Status

The five phases and the commands for existing products are in daily use. The factory is developed and used on macOS; on Linux it is untested, and Windows is not supported. Team projects are **experimental**: they were tested with several factories and simulated agents, not yet with a full team over time.

Claude speaks to you in your language. The factory's board is in English and Spanish. The plugin's internal instructions are written in Spanish.

Agents run with your Claude account and use its quota. Autonomous work can use a lot of it, so start with something small.

## Contributing and license

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). Released under the [MIT license](LICENSE). It builds on ideas from other projects, credited in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
