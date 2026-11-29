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

1. Put this repository in `~/.agents/skills/principal-lead/` (where `npx skills add` installs it), or in `<project>/.agents/skills/principal-lead/` for one project. Antigravity loads global skills from real folders there; in testing it ignored a junction in `~/.gemini/config/skills` that pointed to a folder elsewhere. Link `~/.claude/skills/principal-lead` to the same folder to share it with Claude Code.
2. Print the hook entry and merge it into `~/.gemini/config/hooks.json` (or `<project>/.agents/hooks.json`):

   ```sh
   node "$HOME/.agents/skills/principal-lead/scripts/lead.js" hook-config --antigravity
   ```

Differences from Claude Code:

- Antigravity's docs don't describe skill arguments, so say "principal-lead status" or "principal-lead plan" in a message instead of passing them.
- The project registry stays at `~/.claude/principal-lead/projects.txt`.
- To have Claude review Gemini's work, set `reviewer: claude` in the Policy (see "Second opinion from another model").
- The wording was written and tested with Claude models; behaviour with Gemini models is untested.

## Use

1. In a project, run `/principal-lead` once. It registers the project, creates `.lead/`, keeps `.lead/` out of git through `.git/info/exclude`, triages, and does the first piece of work.
2. In later sessions, say "hi" or "continue" and it resumes.
3. `/principal-lead status` reports the state without changing anything. `/principal-lead plan` re-triages without doing any work. `/principal-lead review` asks a second model to review the current changes.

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
- `reviewer: none` turns off the second-opinion review. `claude` or `agy` turns it on (see below).

It always asks before:

- pushing or opening pull requests;
- deleting or overwriting data or results;
- running long or paid jobs;
- adding dependencies;
- changing a research question, metric, dataset split or paper claim.

Claude Code's own permission prompts still apply.

## Second opinion from another model

A model checking its own work tends to miss the same mistakes twice. With a reviewer set, each piece of work is reviewed by a separate model run before it's logged as done. For example, Gemini can run the loop in Antigravity while Claude reviews, or the other way round.

Set it in the Policy section of `.lead/STATE.md`. A model name after the CLI name is optional:

```markdown
- reviewer: claude                     # Claude Code reviews (use when Gemini runs the loop)
- reviewer: agy gemini-4-neon-high     # Antigravity CLI reviews (use when Claude runs the loop)
```

What happens before close-out:

- `lead.js review` sends the reviewer the mission, the active task, and full diffs and contents for the files the task lists under *Touched files*, including new files. Every other uncommitted change (usually your own work in progress) is listed by name only, which keeps requests small. If the task lists no files, everything is sent.
- The reviewer checks, in order: correctness and leakage, whether the done-when check would really fail without the fix, whether claimed results are backed by runs, scope creep, and whether the task was worth doing.
- It ends with a verdict: `PASS`, `CHANGES REQUESTED` or `CAN'T JUDGE`.
- The agent fixes the findings it agrees with, rereviews at most once, and logs any disagreement for you to settle.
- Requests and answers are saved under `.lead/reviews/`.

The reviewer is set up to read the project without changing it:

- **Claude** runs with `--restricted` and only the Read, Grep and Glob tools. It skips your settings, hooks and MCP servers, and has a $1 cap per review (`--budget` changes it).
- **agy** runs in plan mode. In testing, plan mode kept it from writing files; without plan mode it wrote them without asking. Plan mode is an agent mode rather than a hard permission, and Antigravity's CLI has no spending cap flag.
- **Either way**, `lead.js` checks the working tree before and after. If any project file changed during the review, the result is "no review", and you're told to look at `git status`.

Files that look like secrets (`.env`, keys, credentials) get extra protection:

- If they're new, they're listed by name in the request, but their contents aren't included.
- The reviewer is told not to open them.
- The Claude reviewer is blocked from them outright by permission deny rules.
- `agy` has no such control, so for it the instruction is the only guard.

A review that can't run (CLI missing, timeout, no verdict) is reported as no review, never as a pass.

Run one by hand, for example to see exactly what would be sent:

```sh
node "$HOME/.claude/skills/principal-lead/scripts/lead.js" review --dry-run          # print the request, send nothing
node "$HOME/.claude/skills/principal-lead/scripts/lead.js" review claude             # review the uncommitted changes
node "$HOME/.claude/skills/principal-lead/scripts/lead.js" review agy --base main    # review everything since main
```

The Gemini CLI isn't supported as a reviewer. Its headless plan mode can switch itself to auto-approve, and for unpaid accounts it has been replaced by the Antigravity CLI.

## Limits

- **It starts on your first message.** A session-start hook can add context but can't begin a turn, so fully unattended runs need something like a scheduled `claude -p "continue"`. Nobody is there to answer permission prompts in such a run, so include `"Bash(node *principal-lead*lead.js*)"` in its `--allowedTools`. Otherwise setup and reviews are blocked. The skill quotes the script's path, so a pattern like `lead.js *`, with a space after the file name, won't match.
- **Run one autonomous session per project at a time.** Sessions in git worktrees share the main checkout's notes.
- **Testing has been limited.** It was tested on small fixture projects: resuming an unfinished task, triaging a planted leakage bug, and a plain question that must not start the loop. It hasn't yet been tried across many real repositories.

## License

MIT
