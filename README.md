# principal-lead

A Claude Code skill that runs a project the way a principal engineer or research lead would. At the start of a session it picks up unfinished work from the project's own log, without asking. When nothing is in progress, it looks for the work that matters most instead of cosmetic tidy-ups: broken core flows, silent bugs, data leakage, evaluation errors, and claims with no run behind them. It does one piece, proves it worked, and updates the log for the next session.

## How it works

- **Notes live in the project.** `.lead/STATE.md` holds the active task, a ranked queue and anything waiting on you. `.lead/LOG.md` is the history, and research projects also get `.lead/EXPERIMENTS.md`. The notes are written as the work happens, so a session that ends mid-task can still be resumed.
- **A session-start hook** checks whether the session's project has `.lead/STATE.md`. If the project is registered, it tells Claude to resume when your first message is a greeting or "continue". A specific request always comes first.
- **Triage ranks by consequence:**
  - **T0, wrong or broken now:** leakage, evaluation bugs, a broken core flow, security problems.
  - **T1, unproven or blocking:** single-seed claims, missing baselines or ablations, failing tests.
  - **T2:** real progress.
  - **T3:** nice to have.

  Formatting, renames and refactoring working code are not eligible unless you ask, and every queue item has to cite evidence.
- **Done means proven.** Each task records a check that fails before the change and passes after it.

## Install

Requires Claude Code (or Antigravity, see below) and Node.js 16 or later.

1. Install the skill:

   ```sh
   npx skills add Josan88/principal-lead -g
   ```

   Or copy this repository to `~/.claude/skills/principal-lead/`.

2. Add the session-start hook. This command prints the settings snippet with the right path for your machine:

   ```sh
   node "$HOME/.claude/skills/principal-lead/scripts/lead.js" hook-config
   ```

   Merge the snippet into `~/.claude/settings.json`. If you already have `SessionStart` hooks, add the new entry to that array instead of replacing it. The hook takes effect in sessions started afterwards.

### Antigravity

The skill also loads in Google Antigravity, which uses the same `SKILL.md` format.

1. Copy this repository to `~/.gemini/config/skills/principal-lead/`, or to `<project>/.agents/skills/principal-lead/` for one project.
2. Print the hook entry and merge it into `~/.gemini/config/hooks.json` (or `<project>/.agents/hooks.json`):

   ```sh
   node "$HOME/.gemini/config/skills/principal-lead/scripts/lead.js" hook-config --antigravity
   ```

Differences from Claude Code:

- Antigravity's docs don't describe skill arguments, so say "principal-lead status" or "principal-lead plan" in a message instead of passing them.
- The project registry stays at `~/.claude/principal-lead/projects.txt`.
- The wording was written and tested with Claude models; behaviour with Gemini models is untested.

## Use

1. In a project, run `/principal-lead` once. It registers the project, creates `.lead/`, keeps `.lead/` out of git through `.git/info/exclude`, triages, and does the first piece of work.
2. In later sessions, say "hi" or "continue" and it resumes.
3. `/principal-lead status` reports the state without changing anything. `/principal-lead plan` re-triages without doing any work.

Registered projects are listed in `~/.claude/principal-lead/projects.txt`, outside any repository. A cloned repository that happens to contain `.lead/` therefore never starts autonomous work on its own.

```sh
node "$HOME/.claude/skills/principal-lead/scripts/lead.js" status       # this project's setup
node "$HOME/.claude/skills/principal-lead/scripts/lead.js" list         # registered projects
node "$HOME/.claude/skills/principal-lead/scripts/lead.js" unregister   # stop auto-resume here; the notes stay
```

## Defaults and guardrails

Each project sets these in the Policy section of `.lead/STATE.md`:

- `commit: never` leaves changes uncommitted for you to review. `commit: branch` commits each verified piece to a `lead/<slug>` branch and never pushes.
- `units_per_session: 1` means one verified piece of work per session, then a short report.
- `max_unattended_job: 30m` means longer jobs need your approval.
- `protected:` lists paths it must not touch without asking.

It always asks before:

- pushing or opening pull requests;
- deleting or overwriting data or results;
- running long or paid jobs;
- adding dependencies;
- changing a research question, metric, dataset split or paper claim.

Claude Code's own permission prompts still apply.

## Limits

- **It starts on your first message.** A session-start hook can add context but can't begin a turn, so fully unattended runs need something like a scheduled `claude -p "continue"`.
- **Run one autonomous session per project at a time.** Sessions in git worktrees share the main checkout's notes.
- **Testing has been limited.** It was tested on small fixture projects: resuming an unfinished task, triaging a planted leakage bug, and a plain question that must not start the loop. It hasn't yet been tried across many real repositories.

## License

MIT
