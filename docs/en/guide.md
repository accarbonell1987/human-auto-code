# Guide

[Español](../es/guia.md) · [Back to the README](../../README.md)

## Install, update, remove

```bash
# Install
claude plugin install human-auto-code --marketplace accarbonell1987/human-auto-code

# Or, before Claude Code 2.1.292
claude plugin marketplace add accarbonell1987/human-auto-code
claude plugin install human-auto-code@human-auto-code

# Update
claude plugin update human-auto-code@human-auto-code

# Remove
claude plugin uninstall human-auto-code@human-auto-code
```

Restart Claude Code after installing or updating. To try a local copy for one session, use `claude --plugin-dir <plugin-folder>`.

Commands are typed inside Claude Code, in your project's folder. You can also ask in plain words: "fix this bug" is enough for Claude to use the right one. The exceptions are `new-project` and `release`, which only start when you type them.

## Start a new product

```
/human-auto-code:new-project a booking app for my gym
```

1. **Answer the questions.** They come together, each with a recommended option. Take your time here: what stays unclear will be decided for you.
2. **Approve the feature list.** You see what each kind of user will be able to do, what is left out and where the work will stop for you. Changing it now costs no code.
3. **Review at the stops.** There are 2 to 4. At each one you get what was built, how to try it and what comes next. Say what you want changed, or tell it to go on.

The same command resumes from the pending phase. Each phase can also run alone: `define`, `research`, `specify`, `build`, `evaluate`.

If something needs you in between, such as a password or a paid service, the question is left in `docs/auto-code/BLOQUEO.md` and the work stops.

## Use it in a product that already exists

You don't need the five phases. Start by finding out what shape it is in:

```
/human-auto-code:review report only
```

Then, without `report only`, it also fixes the clear errors in a pull request and asks you only about the decisions.

```mermaid
flowchart TD
  q{What do you need?}
  q -->|Know its state| r[review]
  q -->|Add or change something| c[change]
  q -->|Something fails| f[fix]
  q -->|A better screen| i[interface]
  q -->|Less code, same behavior| s[simplify]
  r --> pr[Verified pull request]
  c --> pr
  f --> pr
  i --> br[Checked changes<br/>in your branch]
  s --> br
  pr --> m([You merge])
  m --> p[release]
```

## All the commands

Each one starts with `/human-auto-code:`.

| Command | What it does | When it asks you |
|---|---|---|
| `new-project <idea>` | Goes through the five phases | Questions, feature list and stops |
| `review [part]` | Reviews the product and fixes clear errors in a PR. With `report only`, changes nothing | Only the decisions, at the end |
| `change <what>` | Takes a change to a tested PR | Once, to confirm the scope |
| `fix <what fails>` | Reproduces the error, finds the cause, fixes it with a test | If there is more than one reasonable fix |
| `interface <screen>` | Designs or redesigns a screen and checks it on mobile and desktop | If two directions are very different |
| `interface review <path>` | Checks a screen without changing it | No |
| `interface variants <what>` | Builds three real alternatives to compare | To choose one |
| `simplify [branch]` | Removes extra code without changing what it does | No |
| `release <what> to <environment>` | Checks, shows you the plan, publishes, verifies, and can go back | Always, before publishing |
| `release prepare` | Writes your deployment document if you don't have one | To confirm it |
| `factory` | Opens the board for several projects or a team | See [The factory](factory.md) |

None of them merges a pull request on its own. `release` follows your deployment document and waits for your OK. Only the [factory](factory.md) merges by itself, in the projects you register in it.

## Fewer permission prompts

A plugin cannot approve commands for you. So that autonomous work does not stop at every step, allow what you trust in your project's `.claude/settings.json`:

```json
{
  "permissions": {
    "allow": ["Bash(./init.sh)", "Bash(./scripts/verify.sh)", "Bash(git commit *)"]
  }
}
```

Or start Claude Code with `claude --permission-mode auto`. Do it in a repository you can restore, and keep production credentials out of its reach.

## Common questions

**Does it work with my language or framework?** Yes, as long as the project can be started and tested from the command line. It uses the commands your repository already has.

**What does it add to my repository?** For a new product, `docs/auto-code/`, `init.sh` and `scripts/verify.sh`. For a loose change or fix, only the change. See [the files](how-it-works.md#the-files-it-leaves).

**Can I stop it?** Yes. Press Esc at any time. To turn off autonomous mode, delete `.auto-code/state/autonomo`.

**Can I use another workflow plugin with it?** Better not in the same project: two processes give contradicting instructions.

**It stopped and I don't know why.** Read `docs/auto-code/BLOQUEO.md` and `docs/auto-code/estado.md`. Then `/human-auto-code:new-project` continues.
