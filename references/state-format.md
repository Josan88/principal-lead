# The .lead/ files

Up to three small files in `.lead/` at the project root. They are the project's memory between sessions, so write them for a reader with no context: you, next time.

## STATE.md: the current truth, read at every start

Keep it under about 100 lines.

```markdown
# Lead state: <project>
Last updated: <YYYY-MM-DD HH:MM> · <short note>

## Mission
<1–3 lines: what the project is for, the next milestone, any deadline> (inferred, please confirm)

## Policy
- commit: never              # never | branch
- units_per_session: 1
- max_unattended_job: 30m    # longer jobs need the user's yes
- protected: <paths never modified without asking, e.g. data/raw/, paper/submitted/>
- reviewer: none             # none | claude | agy, optionally followed by a model; see the loop's review step

## Active task
- Task: <title>
- Why: <T0–T3>: <evidence: file:line, failing command, missing run>
- Done when: <a check that would fail if the work were wrong>
- Status: in_progress | blocked | waiting_on_user
- Next step: <the exact next action>
- Touched files: <paths>
- Running jobs: <pid or job id · command · output path · started at> | none

## Queue
| # | Task | Tier | Evidence | Effort | Needs user? |
|---|------|------|----------|--------|-------------|

## Waiting on you
- <question or approval>: recommendation: <your pick and why>

## Decisions
- <YYYY-MM-DD> <decision>: <why>
```

When nothing is in progress, write `## Active task` followed by `none`.

## LOG.md: history, newest first

Read only the top two or three entries when orienting.

```markdown
## <YYYY-MM-DD HH:MM>: <one-line summary>
- Did: <what changed>
- Evidence: <command and result, metric, test output>
- Review: <verdict · .lead/reviews/<file> · findings you disagreed with and why> | none
- Files: <paths>
- Not done / caveats: <honest gaps>
- Next: <the next step>
```

## EXPERIMENTS.md: research projects only

```markdown
| ID | Date | Hypothesis | Change vs baseline | Seeds | Result (mean ± std) | Commit | Command / config | Output | Verdict |
|----|------|------------|--------------------|-------|---------------------|--------|------------------|--------|---------|
```

Write the row with *Hypothesis* and *Command / config* filled in before running, with *Verdict* set to `planned`. Fill in *Result* and *Verdict* (`supports`, `refutes` or `inconclusive`) afterwards. Keep negative and inconclusive results: they stop the same experiment being run twice.

## Keeping them small

- Finished tasks move from STATE.md to LOG.md.
- When LOG.md passes about 300 lines, move older entries to `.lead/archive/LOG-<year>.md`.
- `.lead/reviews/` keeps each review request and answer; old ones can be deleted, since the LOG records the verdicts.
- One home per fact: link to issues, specs and result files instead of copying them.
- No secrets, tokens or personal data in any of these files.
