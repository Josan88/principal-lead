# Triage: finding the highest-leverage work

Goal: a short ranked queue in which every item has evidence, then the top item picked. Budget about 10–15 tool calls. Start with the cheap, high-yield checks and stop gathering once you have a clear T0 or T1 item.

## 1. Gather evidence (cheapest first)

### Every project

- **Purpose.** README, CLAUDE.md, STATE.md *Mission*. Name the one to three core flows (software) or headline claims (research). Everything else is ranked by how much it matters to those.
- **Signals already lying around.** Failing tests or CI (`python -m pytest -x -q`, `npm test`, the project's own test command), build errors, recent error logs and crash traces, `git log` for recent "fix", "revert" or "wip" commits, TODO/FIXME/HACK in core paths (not across the whole tree), open issues.
- **Smoke the core flow.** Run the main entry point the way a user would: start the app and hit the main endpoint, run the CLI on an example, run training on a tiny subset for one step. A broken core flow is T0.

### Software: silent failures

- Swallowed errors: `except: pass`, an `except Exception` that only logs, empty `catch {}`, `.catch(() => {})`, `|| true` or `2>/dev/null` in scripts.
- Defaults that hide missing config: `os.getenv("KEY", "")`, fallbacks to empty or zero for values that must exist.
- Unawaited promises, ignored return codes, unchecked `subprocess` results.
- Tests that can't fail: no assertions, assertions on mocks, everything mocked, `skip`/`xfail` on core tests, test files the runner never collects.
- Boundaries: unvalidated input on the core flow, injection (SQL, shell, path traversal), secrets committed to the repo.
- Data integrity: writes without transactions, migrations without a way back, timezone, encoding or locale assumptions.

### Research and ML: results that may be wrong

**Leakage first.** It invalidates everything downstream, so check it before anything else.

- Preprocessing fitted before the split: scaler, imputer, PCA, feature selection, vocabulary or TF-IDF, SMOTE or oversampling, augmentation. Look for `fit` / `fit_transform`, or mean and std computed over the full dataset, ahead of the train/test split or outside the cross-validation pipeline.
- The same entity in train and test: subject, patient, device, session, recording, near-duplicate images or texts. These need a grouped split.
- Temporal leakage: random splits on time series, overlapping windows across splits, centred rolling features, backfilling.
- Target leakage: features derived from the label or from information recorded after the outcome.

**Evaluation bugs.**

- Model selection, early stopping, threshold or hyperparameter tuning done on the test set.
- Model left in training mode during evaluation (`model.eval()`, `torch.no_grad()` missing).
- `drop_last=True` or shuffled order misaligning labels and predictions; metrics computed on a subset.
- Accuracy alone on imbalanced data; wrong averaging (micro vs macro).

**Cheap detectors.**

- Train on shuffled labels: accuracy well above chance means leakage or an evaluation bug.
- Hash rows or files across splits to find duplicates.
- One feature that explains nearly everything is a target-leakage suspect.

**Claims and comparisons.**

- Claim audit: list every claim in the draft, README or abstract and match each to a run in EXPERIMENTS.md or a results file. A claim with no run behind it is T1.
- Baselines: a trivial one (majority class, mean predictor), a simple one (linear model, small network), prior work where relevant.
- One ablation per claimed component.
- At least three seeds, with spread, for every reported number.

**Reproducibility.** Can a reported result be regenerated from a clean checkout with one documented command? Are environment, data version and config saved next to each result?

**Domain checks, where they apply.**

- Deployment parity (embedded/TinyML, mobile, serving): the same test set evaluated after quantization or conversion; preprocessing identical between training code and device or server code; memory and latency measured on the target rather than assumed.
- Explainability: explanations should change when model weights or labels are randomized (the sanity checks of Adebayo et al., 2018); faithfulness tests such as deletion and insertion; stability across seeds.

## 2. Rank

| Tier | Meaning | Examples |
|---|---|---|
| T0 | Wrong or broken now | normalization fitted on all data before the split; core endpoint returns 500; build broken; API key in the repo |
| T1 | Unproven or blocking | headline number from a single seed; claimed component never ablated; failing tests; crash on common input; the results table the next chapter needs |
| T2 | Real progress | next roadmap feature; a planned experiment; a slow path users feel; tests around critical untested code; one-command reproduction |
| T3 | Nice to have | setup notes a new contributor needs; clearer error messages |
| — | Not eligible | formatting, renames, comment polish, moving files, dependency bumps without a reason, blanket type hints, refactoring working code |

Tie-breaks inside a tier: unblocks other work, then confidence that it's real, then lower effort. A refactor is eligible only as a step of a ranked task ("split this function so the leakage fix can be tested"), never as a task of its own.

Two questions settle borderline cases:

- Would the project owner notice or care if this were never done?
- Does it change a result, a user outcome, or a decision?

If both answers are no, it isn't eligible.

## 3. Write the queue

Up to about ten items in STATE.md, each with its tier, one line of evidence, rough effort (S/M/L) and whether it needs the user. Drop items that have sat at T3 for several sessions; they aren't going to matter.
