# Per-solve analysis v2 — analytical model (research)

Status: concept. No app code written. Numbers marked *measured* come from the 18-solve export (`act-backup-2026-12-06.json`) and from Bun scripts in the session scratchpad (`scratchpad/v2/perf.ts`, `perf2.ts`, `cold.ts`, `budget.ts`). Bun timings on a desktop; a browser worker on a phone will be slower, so treat them as orders of magnitude.

## 0. Recommendation in one paragraph

Replace "a table of stage times" with a **time-loss budget**: every millisecond of the solve is either *turning* or *idle* (a gap above a small allowance), and every idle gap and every surplus move is assigned to exactly one category. That budget needs only the move timestamps, is computed in a few milliseconds, and reproduces the manual coach analysis almost exactly (*measured*: r = 0.92 against the hand-made pause estimates across 17 solves, mean 3.45 s vs 3.30 s per solve). On top of it sit two comparisons: **against you** (rolling personal median per stage and per case) for the good/bad verdicts, and **against a level target** for the "what to train" ranking. Solver-based facts (cross optimal, cheapest pair, pair efficiency) are cheap enough to run for every solve in the existing worker, as long as we use single-pair stage solvers and never the whole-scramble analyser. Roux and ZZ are computed only when their tab is opened.

## 1. Audit of what exists

### 1.1 Solve page, right after a solve (`SolveSummary`, `SolveTimingBar`, `CompactRecentList`)

| Element | What it shows | Verdict |
|---|---|---|
| Summary line | `TPS · turns · fluency % · method` | Four numbers with no reference point. Nothing says whether 76 % fluency or 5.1 TPS is good for this solver. Replace with verdicts. |
| `SolveTimingBar` | One segment per stage, width = time, faded head = recognition; absolute seconds per group above; details only on hover | The right base, but (a) pauses **inside** a stage are invisible, and those were 0.3–1.8 s per solve in F2L alone (*measured*); (b) no comparison to anything; (c) hover does not exist on a phone and nobody hovers between solves. |
| Recent list | `#n  time` | No quality signal per solve. Later: one dot for the biggest leak category. |
| Modal | Opens on click on the timer area, not automatically (the file header says "automatically", the code says `onCenterClick`) | Fine. The instant feedback must live in the summary, not behind the click. |

### 1.2 `SolveAnalysis` modal

Keep: replay with stage jump, case chips with the "done with" algorithm match, cross optimal badge, Practise links, share.

Problems:
- **Recognition is defined only at stage boundaries** (`stageTiming.ts`). A 720 ms stall in the middle of a pair counts as execution. The header "fluency" inherits this, so it overstates fluency.
- **No baseline anywhere.** "0.74 s PLL recognition" is not flagged, although it is the kind of number the user wants judged.
- **No ranking.** Eight rows of equal visual weight; the user has to find the problem.
- F2L rows say nothing about pair choice, efficiency or stuck pieces beyond "after n moves".
- The CFOP / LBL / Roux toggle sits at the top of a CFOP solver's analysis. Three boundary sets are computed and stored per solve (cheap, but noise). Move the toggle into an overflow.
- `solveCases` runs synchronously on every render path that needs it: 9–48 ms per solve *measured* (cached per id afterwards). Acceptable, but it is the largest synchronous cost today.

### 1.3 `AnalyzePage` (the slow part)

It fires CFOP, Roux and ZZ at once into one worker, for all six cross colours, whenever the scramble changes.

| Call (Bun, *measured*) | Cold (first call) | Warm |
|---|---|---|
| CFOP, 6 colours, optimal F2L | 12–15 s | 0.5–0.8 s |
| CFOP, white only | (same cold cost) | 0.07–0.26 s |
| CFOP, 6 colours, by algorithms | – | 0.03–0.11 s |
| Roux | 10–11 s | 0.01 s |
| ZZ | 0.15–0.2 s | 0.04–0.2 s |

So the wait is table building, not search: roughly 25 s in sequence the first time, because the worker answers requests in order and Roux queues behind CFOP. `cubecoreAnalyzer.ts` says tables are cached in IndexedDB per device; I did not verify that in a browser, and the user's complaint suggests the cold path is hit often enough to hurt.

More important than the speed: the page answers "how would a computer solve this scramble", which is not the question. It compares the solve only as a move total next to an optimal line through other cross colours.

Decisions:
- **Drop** from the solve flow: the "Analyze" button as the main route to insight.
- **Keep the page** as a scramble explorer, but compute only the session's method; other methods load when their tab is clicked; cross colours default to the colours the user actually uses (18/18 white here).
- **Never** call `analyzeScramble` / `planPairs("optimal")` for per-solve analysis. `planPairs` costs 80–270 ms warm per call, and a four-slot optimal F2L distance did not finish in minutes.

## 2. The analytical model

### 2.1 Core: partition the solve into turning and idle

For raw moves with timestamps `t[i]`, gap `g[i] = t[i] − t[i−1]`.

- `idle[i] = max(0, g[i] − allowance[i])`, `turning[i] = min(g[i], allowance[i])`.
- Sum of all `g` = solve time, so idle + turning = solve time exactly. Nothing is counted twice.
- Allowance: 300 ms inside a stage. For the first move of a stage, the level's recognition target (section 3.2).

Why 300 ms: *measured* gap distribution over 1447 gaps is p50 120 ms, p75 200 ms, p90 440 ms, p95 650 ms. 300 ms sits in the knee; 16 % of gaps exceed it and they hold 49 % of all solve time. This is the "48 % of time in gaps ≥ 0.3 s" finding, now a definition.

Each idle gap gets one category by where it falls:

| Category | Rule | Session mean per solve (*measured*, 17 solves) |
|---|---|---|
| `cross_pause` | gap inside cross | 0.31 s |
| `f2l_between` | first move of a pair | 1.35 s |
| `f2l_inside` | other gaps in a pair | 0.75 s |
| `oll_recog` / `pll_recog` | first move of OLL / PLL | 0.40 / 0.49 s |
| `ll_inside` | other gaps in OLL / PLL | 0.14 s |

Turning time is then split by surplus moves (Tier 2): `surplus moves × median turning interval of that stage`. Categories: `cross_moves`, `f2l_pair_choice`, `f2l_inefficiency`, `ll_extra_moves`. They come out of turning time, so they cannot overlap idle.

**Mistakes take precedence.** If a span is flagged as a mistake (undo, broken algorithm), its idle and surplus moves go to `mistakes` and are removed from the other categories.

### 2.2 Metrics and detections

Cost: **S** = synchronous, under 5 ms; **W** = worker, tens of ms; Tier 1 = shown on the Solve page; Tier 2 = shown when the solve is opened (computed in the background straight after the solve).

| # | Metric | Definition / computation | Cost | Tier | Reliability | Advice |
|---|---|---|---|---|---|---|
| 1 | Idle budget | 2.1 | S | 1 | High. Timer starts on first move, so inspection is not in it. | Depends on the category. |
| 2 | Stage time vs you | recog + exec per stage, delta to personal median | S | 1 | High | "Good F2L", "slow PLL" |
| 3 | Pair transition | first-move gap per pair, including pair 1 after the cross and pair 4 | S | 1 | High. A y rotation hides in this gap (0.15–0.4 s). | Look ahead during the previous pair; plan pair 1 in inspection. |
| 4 | Inside-pair stall | gaps > 300 ms inside a pair; with Tier 2, the pair's remaining distance at the stall | S (+W) | 1 (+2) | Medium. If the face set changes across the stall (R/U then F/U), label "probable regrip or rotation". | Stall with ≤ 3 moves left = lost the next pair, not a hard case. |
| 5 | Cross pause | idle inside cross; cross exec vs median | S | 1 | High | Plan the whole cross in inspection. |
| 6 | LL recognition per case | first-move gap of OLL / PLL vs own median for that case, fallback to all cases | S (needs `solveCases`, 10–50 ms) | 1 | High. With few samples, compare to the all-case median. | Drill recognition of that case. |
| 7 | Pre-AUF fumble | leading U-layer turns of a stage that net to fewer turns than played (`U U U'`), or ≥ 3 raw U turns before a pair or alg | S | 1 | High; U and D are exact without gyro. | Decide the AUF before moving. |
| 8 | Undo / misturn | `X` then `X'` on the same face, not inside a matched algorithm; exclude `R L'`-type slice pairs | S | 1 | Medium. A deliberate `R U R' … R` is not an undo; require adjacency. | Shown as a marker, cost = both moves + adjacent idle. |
| 9 | Broken algorithm | OLL / PLL with `done == null` **and** moves ≥ case algorithm + 6, or stage passes through "F2L broken" then a different case | S | 1 (flag), 2 (detail) | High for the flag. Solve 1: PLL 62 moves, 19.8 s. | Drill that algorithm; exclude the stage from baselines. |
| 10 | Execution speed per stage | moves ÷ turning time (idle removed), vs own median | S | 2 | High | Only reported when it is the outlier: "PLL Na at 11 TPS" as a positive. |
| 11 | Cross efficiency | moves − optimal (`stageDistance(cross)`) | W, < 1 ms warm, 55 ms table | 2 | High | ≥ +3: practise cross at that length. |
| 12 | XCross available | min over slots of `f2lStage([slot])` distance from the scramble | W, 0–2 ms | 2 | High. Do **not** use `CFOP_TRAINERS.xcross` tables: 3 s per slot cold (*measured* 12 s for four). | Only shown when ≤ cross optimal + 1 (solve 3: XCross 7, cross played 7). |
| 13 | Pair choice | per unsolved slot at pair start: `f2lStage([...done, slot])` distance; chosen vs cheapest | W, about 50 distances per solve, 1–36 ms total | 2 | **Low as a verdict.** Optimal length is not human ease; a 1-move difference is noise. Flag only if ≥ 2 moves cheaper **and** the cheaper pair is a standard case with both pieces visible in U. | Session finding: 22/72. Scan for free pairs before digging one out. |
| 14 | Pair efficiency | moves vs reference = standard algorithm + pre-AUF for the recognised case, else optimal + 2 | W | 2 | Medium. Flag at ≥ +3 over reference. | Learn the algorithm for that case (link to the case). |
| 15 | Distance trace | chosen pair's distance after each move; count moves that increase it | W (in the 50 calls above) | 2 | High | Feeds 4 and 14: "went backwards twice". |
| 16 | Stuck-piece handling | `isTrappedF2L` at pair start + whether a free pair was cheaper (13) | S + W | 2 | Medium | 9/15 stuck pairs were taken while a cheaper free pair existed. |
| 17 | Slot bias | time and moves per slot | S | session | High per session, meaningless per solve | BL slowest: drill back slots. |
| 18 | Effect on other pairs | distance of the other pairs before → after | W | drop for v1 | Interesting, rarely actionable | – |

Constraint to respect in every sentence the app writes: without gyro, R / L / F / B letters are "as held with a fixed front". U and D are exact. `record.rotations` exists for cubes that report them; when present, attribute rotation time precisely and drop the "probable".

### 2.3 What is deliberately not a metric

Overall TPS and "fluency %" as headline numbers (they are consequences), full optimal solutions, other cross colours for a fixed-colour solver, move count totals without a stage, two-pair or whole-F2L optimal orders.

## 3. Baselines

### 3.1 Personal ("vs you")

- **Population:** same method, same starting stage, not DNF, timed sessions only. Across sessions, not per session, because a new session would otherwise have no baseline.
- **Window:** last 50 qualifying solves for stage metrics; last 20 occurrences for case metrics (cases recur every 20–60 solves, so a time window would starve them).
- **Statistic:** median and MAD. Robust enough that a 31 s outlier needs no special handling. Stages flagged as broken (metric 9) are left out of their stage's baseline.
- **Minimum samples:** 5 for a stage verdict (labelled provisional below 12); 3 for a case, otherwise fall back to the median of the whole kind (all OLLs).
- **Verdict threshold:** a stage is good or bad when it differs from the median by more than `max(1 MAD, floor)`, floor = 0.25 s for cross / OLL / PLL and 0.6 s for F2L. *Measured* on the 18 solves this marks about 5 bad and 4 good per stage, roughly the outer quartiles, which is the right rate: most stages stay unmarked.

*Measured* personal medians, for reference: cross 1.39 s (MAD 0.37), F2L 8.20 s (1.02), OLL 2.14 s (0.28), PLL 2.64 s (0.26).

### 3.2 Level targets (rules of thumb, labelled as such in the UI)

These are my estimates from common coaching guidance, not from a dataset. They should be shown as "typical for a sub-X solve" and be editable.

| Target | Cross | F2L | OLL | PLL + AUF | Pair transition | OLL recog | PLL recog | F2L moves | Total moves |
|---|---|---|---|---|---|---|---|---|---|
| sub-20 | 2.5 s | 11.0 s | 3.0 s | 3.5 s | 0.6 s | 0.8 s | 1.0 s | 36 | 65 |
| sub-15 | 1.8 s | 8.0 s | 2.3 s | 2.9 s | 0.4 s | 0.6 s | 0.7 s | 32 | 60 |
| sub-12 | 1.4 s | 6.3 s | 1.9 s | 2.4 s | 0.3 s | 0.4 s | 0.5 s | 30 | 57 |
| sub-10 | 1.2 s | 5.2 s | 1.6 s | 2.0 s | 0.2 s | 0.3 s | 0.4 s | 28 | 55 |

The target is the next band below the user's current average of the last 50 (14.9 s → sub-12). Against sub-12 the user's medians read: cross on target, F2L +1.9 s, OLL +0.25 s, PLL +0.25 s. That is the same conclusion as the manual report, from four numbers.

Use: personal baseline decides **good / bad this solve**. Level target sets the allowances in the budget and decides **what to train**. Never mix them in one sentence.

## 4. From metrics to verdicts and a ranked list

1. **Headline** (one line): total vs personal median, and the single largest deviation. "14.40 — F2L transitions cost 3.4 s, 2.1 s more than usual."
2. **Good** (at most 2): stages or cases better than baseline by the threshold, a stage personal best, zero idle in a stage, a case executed faster than its own median. Positive items are mandatory when they exist; the user asked for them.
3. **Bad** (at most 3): budget categories ranked by `seconds lost this solve`, each shown only if ≥ 0.3 s and above the user's own median for that category. Each has seconds, the evidence (click jumps the replay to the moment) and one drill.
4. **Confidence gate:** Tier 2 items with low reliability (pair choice) can never be item 1 and are worded as a question ("FL was 3 moves cheaper — did you see it?").

| Category | Drill that exists today | Gap |
|---|---|---|
| Cross pause / moves | `openTrainer({type:"cross", level: optimal, caseState, virtual:true})` — already wired | – |
| XCross missed | XCross trainer at that length and slot | – |
| Pair 1 transition | XCross trainer (forces planning the first pair) | A "cross + first pair plan" mode would be more direct. |
| Pair transitions / inside stalls | Slots trainer (`type:"f2l"`, `variant:"free"`) started from this solve's state after the cross | No slow-turning / metronome lookahead drill. Biggest missing drill, since it targets the biggest leak. |
| Pair inefficiency on a case | `openDrill({group:"f2l" | "advanced-f2l", subgroup, caseName})` — already wired | – |
| OLL / PLL recognition | OLL / PLL trainer in Recognize mode with `caseName` | – |
| Broken or slow algorithm | `openDrill({group:"oll" | "pll", caseName})` | – |
| Whole solve | "Use this scramble" (exists) | – |

## 5. Two tiers on the Solve page

### Tier 1 — instant (≤ 50 ms after the last move, readable in 2–3 s)

Inputs: move log, stage boundaries (already on the record), cached baselines. No solver. Cost: budget and stage deltas under 5 ms; `solveCases` 10–50 ms *measured* — if that proves too slow on a phone, show the lines that do not need a case name first.

Replaces the `TPS · turns · fluency · method` line with:
- **One verdict line**, the headline of section 4.
- **Up to two chips**: best thing and worst thing ("PLL −0.5 s", "pair 1 look 1.5 s"). A stage personal best gets its own marker.
- Detected mistakes as one chip ("OLL pre-AUF fumble 0.45 s", "PLL algorithm broke").

**Timeline encoding** (the bar stays the centrepiece):
- The x axis stays real time. Stage colour stays.
- **Every idle span is drawn where it happened**, as a hollow / dark notch in the stage's colour, including spans in the middle of a stage. Recognition is no longer a special faded head; it is just the idle span at the start of a segment. The bar then literally shows how much of the solve was not turning.
- **Above each stage group:** the delta to the personal median ("F2L +1.1"), coloured only when beyond the verdict threshold; neutral grey otherwise. Absolute seconds move to a second line or to tap.
- **Below the bar:** a thin tick per group at the personal median's end position (a ghost of the usual solve), so "longer than usual" is visible as overshoot.
- Mistakes: a small marker on the bar at the move.
- Tap (not hover) on a segment opens the modal at that stage.
- Do not colour every segment red or green; at most three marked elements per solve.

### Tier 2 — deep (worker, started immediately after the solve, shown when opened)

Cross optimal, XCross availability, per-pair options and cheapest pair, pair reference lengths and distance traces, remaining distance at each stall, per-case history. *Measured* per solve with warm solvers: replay < 1 ms, cross + XCross distances about 2 ms, about 50 pair distances 1–36 ms, solver construction for all 15 slot subsets about 1 ms, cross table 55 ms once. In practice this finishes before the user can click, so the modal opens complete; but it must not block the main thread or the next scramble, hence the worker (`cubecoreSolver().stageDistance(stage, physState, {frame})`). Gotcha from the earlier work: solvers need the reframed state, recognisers the viewed state; the worker's `frame` option covers the first.

The modal's order becomes: verdicts and ranked list → annotated timeline → stage table (now with baseline deltas and F2L pair details) → replay. Roux / LBL views and the scramble explorer sit behind an explicit action.

## 6. Storage, aggregation, performance budget

Store a derived, versioned **insight record** per solve in its own localStorage key (`nact_solve_insights`, keyed by solve id, `ANALYSIS_VERSION`), not on `SolveRecord`: it is a cache, can be dropped and rebuilt from the move log, and keeps backups compatible. Roughly 0.5–1 kB per solve:

- per stage: recog, exec, moves, idle inside, turning time, case, matched algorithm, flags;
- per pair: slot, case, stuck piece, chosen optimal, cheapest available and its slot, reference length, backwards moves, probable rotation;
- cross: optimal, best XCross length and slot;
- budget by category; mistakes (kind, move index, seconds); target level used.

That is sufficient for every session-level finding of the manual report: idle share, transition per pair index, pair-choice rate, weak cases, slot bias, case recognition tables, mistake rate. Baselines are a rolling aggregate over these records, recomputed incrementally on save.

| When | What | Budget |
|---|---|---|
| Solve ends, main thread | budget, stage deltas, mistakes, verdict line | ≤ 50 ms |
| Solve ends, worker | Tier 2 facts, write insight record | ≤ 200 ms, not blocking |
| History opened | backfill missing insight records in the worker, newest first | background |
| Explicit click | scramble explorer for the session's method | 0.1–0.8 s warm |
| Explicit click on another method's tab | Roux / ZZ | cold cost paid only then |

## 7. Risks and false positives

- **Rotations look like lookahead failures.** Without gyro a y rotation is an idle gap. Use the face-set change heuristic, say "probable", and keep the pair-transition allowance at the level target rather than zero.
- **Optimal is not human.** Never present an optimal pair solution as "you should have done this"; show the standard algorithm, and optimal only as a length.
- **Pair choice** is the easiest place to be confidently wrong. Gate it as in metric 13 and prefer reporting it at session level.
- **Small samples.** 18 solves give 0–3 occurrences per OLL / PLL case. Fall back to kind-level medians and say "first time seen" rather than "slow".
- **Undo detection** must skip slice pairs (`R L'`), wide-move artefacts and U-layer adjustments that are part of an algorithm match.
- **Stage detection edge cases:** skipped stages, two pairs finished by one move, cross solved on another face than usual. Verdicts must tolerate zero-move stages.
- **Timer starts on the first move:** cross "recognition" is always 0; do not show it. Inspection quality can only be inferred from cross pauses and the pair-1 transition.
- **Targets are opinion.** Label them, make the level selectable, and never mark a solve "bad" by target alone.
- **Negativity.** A 12 s personal best still has 2 s of idle. The headline is always relative to the user's own baseline, and good items come first.
- **Not verified:** analyser table caching in a real browser; Tier 1 timing on a phone; the level-target numbers against real solver data.

## 8. Priorities

**Must have**
1. Idle / turning partition with categories (2.1) and intra-stage pauses on the timeline.
2. Personal baselines per stage and per LL case; good / bad verdicts; verdict line on the Solve page.
3. Mistake detection (undo, pre-AUF fumble, broken algorithm) with precedence in the budget.
4. Cross optimal + pair efficiency vs reference + cheapest pair, via single-pair stage solvers in the worker.
5. Ranked "top 3" with seconds and a drill link.
6. Roux / ZZ off the default path.

**Nice to have**
Level targets and selectable level; XCross hint; remaining distance at stalls; insight store with backfill; leak dot in the recent list; per-slot statistics; lookahead drill.

**Drop**
Whole-scramble optimal comparison in the solve flow; six-colour analysis for a fixed-colour solver; fluency % and overall TPS as headline numbers; effect-on-other-pairs; two-pair or full-F2L optimal planning.
