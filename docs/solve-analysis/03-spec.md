# Per-solve analysis v2 — implementation spec

Status: ready to implement. Base design: A (verdict-first coach), with B's timeline encoding and C's scorecard and budget bar. Inputs: `01-analysis-research.md`, `02-ux-*.md`, `mockups/*.html`.

Three things in this folder are part of the spec:

| File | What it is |
|---|---|
| `reference/engine.reference.ts` | A working reference implementation of sections 3 and 4 (facts, baselines, verdicts, headline, level targets, timeline numbers). **Normative for numbers and strings.** If this text and the reference disagree, the reference wins; report the disagreement. |
| `reference/solves.json` | Solves 1, 4 and 13 of the export (keys `s1`, `s4`, `s13`), reduced to the fields a `SolveRecord` needs. |
| `reference/facts.json`, `reference/expected.json` | `SolveFacts` of all 18 solves, and the expected baselines, verdicts, stage tones, axis and ghost ticks for the three solves. Produced by the reference; verified to reproduce from `solves.json` + `facts.json` alone. |

Run the reference from the worktree root: `bun docs/solve-analysis/reference/engine.reference.ts <export.json> [outDir] [-v]`.

---

## 1. Scope and phasing

### 1.1 v1 (one engineer, one pass)

1. **Insight engine** (pure, `src/logic/insights/`): facts per solve (turning / waiting / mistakes partition, per-unit numbers, mistakes), baselines, verdict items, headline, level targets, timeline model.
2. **Insight cache** (`src/services/insightStore.ts`) and history glue (`src/hooks/useSolveInsights.ts`), with background backfill.
3. **Solve page**: `SolveFeedback` replaces `SolveSummary` (headline, ✓ / ✗ rows, new timeline strip); a Session focus card above the recent list.
4. **`SolveTimeline`** replaces `SolveTimingBar` everywhere.
5. **Analysis modal** redesigned: verdict cards with Show me / Train, budget bar, timeline, scorecard with `vs you | vs sub-X`, then the existing move list. Replay gets `playRange`.
6. **Analyze page**: only the shown method is computed; Roux and ZZ compute when their tab is clicked; cross colours default to the ones the user uses.
7. Tests, type-check, manual check list (section 7).

Order of work: engine + tests → store / hook → timeline + Solve page → modal → Analyze page → delete dead files.

### 1.2 Tier 2 (solver facts): decision

**In v1: cross optimal only.** It already exists in `SolveAnalysis` (`stageDistance(CFOP_TRAINERS.cross(), start, { frame })`), is proven in the browser, and is needed for the Train button of cross items. It moves into a hook and is shown as a detail, never as a verdict of its own.

**In v2: XCross availability, cheapest pair, pair efficiency, distance trace.** Reasons:
- The research timings are Bun on a desktop with warm solvers. Cold cost in a browser worker and on a phone is unverified, and one cold path measured there took 12 s.
- The research rates pair choice "low as a verdict". It needs gating rules that cannot be tuned on 18 solves.
- Everything the user asked for (fast feedback, good / bad per solve, actionable, no Roux / ZZ wait) is met by Tier 1.

The hook for v2 is fixed now so v1 does not need rework:

```ts
// src/logic/insights/types.ts
export interface SolverFacts {
  v: number;                                   // SOLVER_FACTS_VERSION, starts at 1
  cross?: { optimal: number };                 // v1
  xcross?: { length: number; slot: string };   // v2
  pairs?: { unit: string; chosen: number; cheapest: number; cheapestSlot: string; reference: number | null; backwards: number }[]; // v2
}
// src/hooks/useSolverFacts.ts
export function useSolverFacts(record: SolveRecord, boundaries: readonly StageBoundary[]): SolverFacts | null; // null while pending
```

Rule for every consumer, now and in v2: **solver facts only add a detail line or a table cell. They never add, remove or reorder a verdict item.** v1 keeps `SolverFacts` in memory only (a module `Map` by solve id).

### 1.3 Deferred (not v1)

| Item | Why |
|---|---|
| Tier 2 beyond cross optimal | 1.2 |
| Recent-list tags ("✗ pair pauses") | Needs a verdict per row; cheap, but one more surface. First follow-up. |
| "Streak ended" progress line, focus sparkline, trend chips, Stats links | Session hooks of A; need the store to have run for a while. |
| Sticky 64 px mini player on phones | v1 uses a sticky reduced-height replay (5.3). |
| B's lanes, scrubbing playhead, micro-timelines; C's chip strip and "Your form" | Excluded by the decision. |
| Verdicts for Roux / LBL beyond stage totals | The engine is generic (4.1), the CFOP-specific items are not. |
| +2 and DNF entry | The app records neither (4.9). |

---

## 2. Terms

- **Unit**: what a row of the scorecard is. CFOP: `cross`, `f2l-1` … `f2l-4`, `oll`, `pll`. The `auf` stage is folded into `pll`. Other methods: one unit per detector stage.
- **Group**: what a timeline label is. CFOP: `cross`, `f2l` (four units), `oll`, `pll`. Other methods: `stageGroupLabel(stage)`.
- **Gap** `g[i]`: time from raw move `i−1` to raw move `i`; `g[0]` is the time from timer start to the first move.
- **Turning / waiting**: each gap is split at **300 ms**. `turn = min(g, 300)`, `wait = g − turn`. The waiting part is drawn at the start of the gap: `[t[i−1], t[i] − 300]`.
- **Look**: the waiting part of the gap before a unit's first move. **Pause**: waiting inside a unit. **Turn**: the turning parts. These three use the same 300 ms rule everywhere (budget, scorecard, baselines), so they always add up. Consequence: Look is 0.3 s smaller than the old "recognition". Texts that describe one moment quote the raw gap ("1.42 s before the first move").
- **Usual**: always a median over the user's earlier solves (4.4). The **headline and the sub-line compare with the median solve time**. The **ghost ticks** are the cumulative group medians, **scaled so that the last tick equals the median solve time** (4.10). The two can therefore never show two different "usual" totals.
- **Population**: the solves that are comparable with one another (4.4).

All times are integer milliseconds in data and code. Formatting: `sec(ms, d = 2)` = `(|ms| / 1000).toFixed(d)`; `signed(ms)` = `"+"` or `"−"` (U+2212) followed by `sec`. Rows and tables use 2 decimals, headline fragments 1 decimal.

---

## 3. Data model

### 3.1 Types (`src/logic/insights/types.ts`)

Field names and shapes are exactly those of the reference (the fixtures depend on them).

```ts
export const INSIGHTS_VERSION = 1;

export type IdleCategory =
  | "other"          // after the last move, and moves outside any unit
  | "cross_pause" | "f2l_between" | "f2l_inside" | "oll_recog" | "pll_recog" | "ll_inside"
  | "step_look" | "step_inside";   // methods other than CFOP

export interface UnitFacts {
  id: string;                 // "cross" | "f2l-1" … | "oll" | "pll" | a stage id
  group: string;
  reached: boolean;           // its boundary exists
  startMove: number | null;   // RAW move index of its first move; null: no moves of its own (skip, pre-solved, not reached)
  endMove: number | null;     // RAW move index of its last move
  rawMoves: number;
  moves: number;              // collapsed count (StageTiming.moveCount, summed over its stages)
  totalMs: number;            // = lookMs + pauseMs + turnMs + mistakeMs
  gapMs: number;              // raw gap before the first move
  lookMs: number;
  pauseMs: number;
  turnMs: number;
  mistakeMs: number;          // time taken by mistakes, removed from the three above
  case?: { kind: string; name: string; slot?: string; subgroup?: string; done: boolean | null }; // from solveCases; done: matched one of the case's algorithms
  broken?: true;              // OLL / PLL algorithm fell apart (4.3)
}

export interface Mistake {
  kind: "undo" | "auf" | "broken";
  unit: string;
  fromMove: number; toMove: number;   // RAW indices, inclusive
  fromMs: number; toMs: number;
  ms: number;
}

export interface SolveFacts {
  v: number;                  // INSIGHTS_VERSION
  id: string;                 // solve id
  endedAt: number;
  timeMs: number;
  population: string;         // 4.4
  isDNF: boolean;
  units: UnitFacts[];
  budget: { turningMs: number; mistakesMs: number; idle: Record<IdleCategory, number> }; // sums to timeMs
  mistakes: Mistake[];        // by fromMs
}

export interface Stat { median: number; mad: number; n: number }
type Metric = "totalMs" | "lookMs" | "pauseMs" | "turnMs" | "moves";

export interface Baselines {
  population: string;
  n: number;                                        // solves in the window
  total: Stat;                                      // timeMs
  bestTimeMs: number | null;                        // fastest earlier solve of the population, all time
  units: Record<string, Record<Metric, Stat>>;
  groups: Record<string, Record<Metric, Stat> & { bestTotalMs: number | null }>;
  idle: Record<string, Stat>;                       // by IdleCategory
  cases: Record<string, { look: Stat; total: Stat }>; // "oll:OLL 24", "pll:V"
}

export type DrillTarget =
  | { type: "trainer"; trainer: "cross" | "f2l" | "oll" | "pll"; stage: string; caseName?: string }
  | { type: "drill"; kind: string; name: string; subgroup?: string };

export interface VerdictItem {
  id: string;                 // topic id, 4.5
  kind: "good" | "bad";
  ms: number;                 // gained (good) or lost (bad) against the personal baseline; always > 0
  confidence: "high" | "medium" | "low";
  title: string;
  evidence: string;
  phrase: string;             // headline fragment
  unit?: string;
  replay?: { fromMs: number; toMs: number; fromMove: number; toMove: number };
  drill?: DrillTarget;
  streak: number;             // solves in a row (this one included) the topic was a bad candidate; 1 = new
  show: "row" | "repeat" | "focus";
  best?: true;                // best of the window (good stage items)
}

export interface Verdict {
  state: "no-baseline" | "dnf" | "normal" | "good" | "mixed" | "bad" | "pb" | "broken";
  headline: string;
  subline: string | null;     // "−0.70 vs your usual 15.10"
  deltaMs: number | null;     // timeMs − median
  provisional: boolean;       // baseline n < 12
  good: VerdictItem[];        // ≤ 2
  bad: VerdictItem[];         // ≤ 3 (≤ 1 on a PB); items with show "focus" are not in it
  moreGood: number; moreBad: number;
  focus: { id: string; title: string; streak: number; ms: number; drill?: DrillTarget } | null;
}

export interface FocusTarget { itemId?: string; unit?: string }   // "open the analysis here"
```

`seconds` in the brief = `ms` here.

### 3.2 Storage

- Key **`nact_solve_insights`**. Value: `{ "v": 1, "stages": <STAGES_VERSION>, "facts": { [solveId]: SolveFacts } }`.
- It is a cache. It is **not** added to the backup key list in `SettingsPage` and nothing reads it but `insightStore`.
- **Only facts are stored.** Baselines and verdicts are recomputed from facts whenever they are shown (microseconds; deterministic). A past solve is judged against the solves that ended before it.
- **Recompute rules**
  - Stored `v !== INSIGHTS_VERSION` or `stages !== STAGES_VERSION` → drop the whole store. Bump `INSIGHTS_VERSION` on any change to section 4.1–4.3.
  - A record whose `stagesVersion !== STAGES_VERSION` is never cached; it is computed in memory when shown (after healing its boundaries the way `SolveAnalysis` does today) and picked up by the next backfill once `stageHeal` has patched it.
  - On prime: entries whose solve no longer exists are removed.
- **Limits**: at most 600 entries (newest by `endedAt`). Writes are debounced (1 s) and wrapped in try / catch; on a quota error drop the older half and retry once, then give up silently (memory only). A failed insight write must never affect `saveSolve`.
- No migration: there is no earlier version. `SolveRecord` and `nact_solves` are unchanged.
- Level preference: key **`nact_analysis_level`**, value `"auto" | "20" | "15" | "12" | "10"`, default `"auto"`.

```ts
// src/services/insightStore.ts
export function getFacts(id: string): SolveFacts | undefined;
export function putFacts(f: SolveFacts): void;             // memory now, storage debounced
export function pruneFacts(keep: ReadonlySet<string>): void;
export function clearFacts(): void;
```

### 3.3 History and backfill (`src/hooks/useSolveInsights.ts`)

```ts
/** Call on SolvePage mount and after a solve was deleted or moved. */
export function primeInsights(solves: readonly SolveRecord[], sessions: readonly StoredSession[]): void;
/** Call when a solve was saved: facts now (synchronous), then the store. Returns the facts. */
export function addSolveInsights(record: SolveRecord, sessions: readonly StoredSession[]): SolveFacts;
export function setBackfillPaused(paused: boolean): void;   // true while a solve is being timed or inspected
export function useSolveInsights(record: SolveRecord | null, options?: { readOnly?: boolean }): {
  facts: SolveFacts | null;      // null: unknown method, no moves, moveCountOnly caller should not ask
  baselines: Baselines | null;   // null for readOnly
  verdict: Verdict | null;
  pending: boolean;              // earlier solves still being backfilled
};
```

- **Eligible for baselines**: solves whose session is not the Custom Scrambles session (`CUSTOM_SCRAMBLES_SESSION_NAME`) and not `moveCountOnly`. A solve in such a session is still judged, against the eligible history.
- **Backfill**: eligible solves without current facts, newest first, at most 200 per prime; one `computeFacts` per `requestIdleCallback` (fallback `setTimeout(…, 0)`); skipped while paused. After each solve, dispatch a window event (`nact-insights`) that the hook listens to.
- `readOnly` (shared solve): facts are computed in memory, never stored; `earlier = []`.
- The Tier 1 path at solve end reads no storage: `addSolveInsights` → `computeFacts` (10–50 ms, dominated by `solveCases`) → `buildVerdict` from facts in memory.

---

## 4. Algorithms

Pure functions, no React, no storage. Files: `facts.ts`, `baselines.ts`, `verdict.ts`, `levels.ts`, `timelineModel.ts`. Constants (all in the reference):

| Constant | Value | | Constant | Value |
|---|---|---|---|---|
| `TURN_ALLOWANCE_MS` | 300 | | `MIN_LOSS_MS` | 500 |
| `BASELINE_WINDOW` | 50 solves | | `BAD_MADS` / `GOOD_MADS` | 2 / 1 |
| `CASE_WINDOW` | 20 occurrences | | `MIN_UNDO_MS` / `MIN_AUF_MS` | 500 / 400 |
| `MIN_SAMPLES` | 5 | | `STAGE_FLOOR_MS` | cross 250, f2l 600, oll 250, pll 250, other 300 |
| `PROVISIONAL_BELOW` | 12 | | `TURN_FLOOR_MS` | f2l 800 (no other group) |
| `MIN_CASE_SAMPLES` | 3 | | `MOVES_NOTICE` | f2l 4 |
| `BROKEN_EXTRA_MOVES` / `BROKEN_MIN_MS` | 6 / 5000 | | `SITTING_GAP_MS` | 30 min |
| `FOCUS_AFTER` | 3 | | `STREAK_LOOKBACK` | 10 |
| `AXIS_FACTOR` | 1.25 | | | |

### 4.1 Units and gap splitting — `computeFacts(record): SolveFacts`

```
boundaries = record.roux | record.lbl | record.cfop   (by record.method; "unknown" → return null in the app)
timings    = computeStageTimings(detector.stages, boundaries, record.moves)     // existing, unchanged
cases      = method == CFOP ? solveCases(record, "CFOP", boundaries) : {}        // existing, unchanged
t[i]       = record.moves[i].relativeMs

units: CFOP → cross, f2l-1..4, oll, pll(= stages pll + auf); else one per stage
  startMove = first startMoveIndex of its stages that have moves; endMove = last endMoveIndex
  moves     = Σ moveCount of its stages
unitOf(i)   = the unit with startMove ≤ i ≤ endMove, else none
gap(i)      = i == 0 ? t[0] : t[i] − t[i−1]
for each raw move i:
  turn = min(gap(i), 300); wait = gap(i) − turn
  first = (unitOf(i) exists and i == unit.startMove)
tail = max(0, record.timeMs − t[last])           → idle.other, all of it waiting
```

**Stage boundaries index the RAW move list** (`record.moves`), never `reducedMoves`. Every index in `SolveFacts`, `Mistake` and `replay` is a raw index.

### 4.2 Category of a waiting part

| Where the gap ends | first move of the unit | other moves |
|---|---|---|
| no unit (before, after, between) | `other` | `other` |
| cross | `cross_pause` (the time from timer start to the first move: 0 with a cube start, the pick-up with a manual start) | `cross_pause` |
| F2L pair | `f2l_between` | `f2l_inside` |
| OLL | `oll_recog` | `ll_inside` |
| PLL (+ AUF) | `pll_recog` | `ll_inside` (the gap before the AUF too) |
| any unit, other methods | `step_look` | `step_inside` |

### 4.3 Mistakes and precedence

A gap, or a part of it, that belongs to a mistake goes to `budget.mistakesMs` and `unit.mistakeMs` and is **removed** from turning and from its idle category. Precedence when rules overlap: **broken > AUF fumble > undo > normal**. Each gap is marked `"all"` (turning and waiting are the mistake's) or `"turn"` (only its turning part).

1. **Broken algorithm** (CFOP, units `oll`, `pll`). All of:
   - the unit has a real case (`name` not `skip` / `other`) and `case.done === false` (its moves matched none of the case's algorithms);
   - the stage's collapsed move count (`timings[oll|pll].moveCount`, without the AUF) ≥ `refMoves + 6`, where `refMoves` = the shortest algorithm of the case in the user's set (`drillCase(kind, name).algList`, parsed with `parseAlg` after replacing `(` `)` by spaces, rotations `x y z` not counted);
   - the unit's time ≥ 5000 ms.

   Then `unit.broken = true`; every gap of the unit **after its first move** is marked `"all"`. The first gap stays recognition. Mistake: `fromMove = startMove`, `toMove = endMove`, `ms = t[endMove] − t[startMove]`. A broken unit is left out of every baseline.
   The `done === false` condition is what keeps slice-heavy algorithms safe: Z perm is 20 face turns against a 7-move reference in this export and is not flagged, because it matched.
2. **AUF fumble** (CFOP, units `oll`, `pll`, not broken; needs the cross face = `detail` of the `cross` boundary). The top layer is the face opposite the cross face (`OPPOSITE_FACE`). Take the leading run of top-layer turns of the unit (`k` raw moves). `net` = sum of quarter turns mod 4; `needed = [0, 1, 2, 1][net]`. If `k ≥ 2` and `quarter turns played > needed`: the gaps between those moves (`startMove + 1 … startMove + k − 1`) are marked `"all"`. `ms = t[startMove + k − 1] − t[startMove]`.
   Not applied to F2L pairs: turning U while looking for a pair is a pause, not a slip; a `U U'` there is caught by rule 3.
3. **Undo**: raw moves `i`, `i + 1` on the **same face**, quarter turns that cancel (`X` then `X'` or the reverse), adjacent in the raw list. Skip the pair if gap `i + 1` is already marked or gap `i` is marked `"all"`. Then gap `i + 1` is marked `"all"` and gap `i` is marked `"turn"` (if unmarked). `ms = min(gap(i), 300) + gap(i + 1)`; `fromMs = t[i] − min(gap(i), 300)`; `toMs = t[i + 1]`; unit = `unitOf(i + 1) ?? unitOf(i)`. Pairs do not overlap: after a match continue at `i + 2`.
   **Slice caveat**: a slice turn arrives as two face turns on opposite faces (`R L'`). Opposite faces never satisfy "same face", so a slice is never an undo; `M` followed by `M'` contains a true adjacent `X X'` and is one. Do not extend the rule to "same axis" or to non-adjacent moves.

Result checks (tested): `turningMs + mistakesMs + Σ idle == timeMs`; for every unit `lookMs + pauseMs + turnMs + mistakeMs == totalMs`.

`idleSpans(record, facts)` returns, for every gap over 300 ms, `{ move, unit, fromMs: t[i−1], toMs: t[i] − 300, mistake, first }` — the hollow blocks of the timeline.

### 4.4 Baselines — `buildBaselines(population, earlier): Baselines`

- **Which solves count**
  - `population = "${method}|${number of boundaries with moveIndex < 0}|${startMethod == "cube-move" ? "cube" : "manual"}"`. So: same method, same starting point (a cross-solved start is its own population), same kind of timer start. **Across sessions**, not per session; a new session has a baseline from its first solve.
  - Not DNF. Session eligible (3.3). Ended **before** the solve being judged — a solve is never in its own baseline.
  - There is no +2 in the app, so nothing to exclude (4.9).
- **Window**: the newest 50 such solves for everything except cases; cases use the newest 20 occurrences of the case in the whole population.
- **Statistic**: median (even count: mean of the two middle values, rounded) and MAD (median of absolute deviations, **not** scaled). No outlier trimming: median and MAD already carry a 31 s solve.
- **Per unit and per group**: `totalMs, lookMs, pauseMs, turnMs, moves`. A unit counts if reached, has moves and is not broken. A group counts if all its units are reached, none is broken and at least one has moves. `groups[g].bestTotalMs` = the minimum in the window.
- **Per idle category**: `budget.idle[c]` of the solves where the category's steps were done and none of them broke (`cross_pause`: cross; `f2l_*`: F2L; `oll_recog`: OLL; `pll_recog`: PLL; `ll_inside`: both).
- **Per case** (`oll:<name>`, `pll:<name>`): `lookMs` and `totalMs` of the unit.
- `total` = `timeMs` of the window; `bestTimeMs` = fastest of **all** earlier solves of the population.
- **Minimum samples**: 5 for anything judged "vs you" (`MIN_SAMPLES`); a baseline with `n < 12` is **provisional** (sub-line shows `· n=7`; scorecard shading is capped, 5.4). A case needs 3 occurrences, otherwise the OLL / PLL kind as a whole is the reference and the text says "First time you had this case." / "Seen once before." / "Seen n times before."

### 4.5 Candidates and thresholds — `candidates(record | null, facts, baselines)`

Which items pass depends on facts and baselines only (the record is read for move names and times; with `null` the texts stay empty — used for streaks).

`passesBad(x, s)` = `x ≥ max(500, 2 × s.mad)`. `passesGood(x, s)` = `x ≥ max(500, 1 × s.mad)`.

**Bad** (✗). `ms` is always the loss against the user's own median. Partition-based, so no second is counted twice.

| id | Needs | Condition | `ms` | confidence |
|---|---|---|---|---|
| `mistake:broken:<unit>` | — | unit broken | `totalMs − units[unit].totalMs.median` (floor 0) with a baseline, else the mistake's `ms` | high |
| `mistake:undo` | — | Σ undo `ms` ≥ 500 | that sum (one item per solve; text and replay from the costliest) | medium |
| `mistake:auf` | — | Σ AUF fumble `ms` ≥ 400 | that sum | high |
| `f2l_between` | baseline n ≥ 5 | `passesBad(idle − median, idle stat)` | `idle − median` | medium (a y rotation without gyro is a pause too) |
| `f2l_inside` | same | same | same | medium |
| `cross_pause` | same | same | same | high |
| `oll_recog`, `pll_recog` | same | `passesBad(unit.lookMs − ref.median, ref)`; `ref` = the case's `look` if n ≥ 3, else the category | same | high |
| `ll_inside` | same | as `f2l_between` | same | high |
| `turn:f2l` | groups n ≥ 5 | `turnMs − median ≥ max(2 × MAD, 800)` | that difference | medium |

`turn:f2l` reads "F2L: n more moves than usual" when the group has ≥ 4 more moves than the median, else "Slow turning in F2L". There is no turning item for cross, OLL or PLL: without the optimal length (cross) or enough samples of the same case (OLL / PLL) it would mostly report luck.

**Good** (✓).

| id | Condition | `ms` |
|---|---|---|
| `stage:<group>` | `ref.median − totalMs ≥ max(1 × ref.mad, STAGE_FLOOR_MS[group])`; `ref` = the case's `total` for OLL / PLL with n ≥ 3, else the group's `totalMs`. `best: true` if the group has n ≥ 12 and this is below `bestTotalMs`. | the gain |
| `f2l_between` | `passesGood(median − idle, stat)` and not bad | the gain |

If both `stage:f2l` and good `f2l_between` pass, keep the larger.

Mistake items need no baseline; everything else needs `baselines.n ≥ 5`.

Why bad needs 2 MADs and good 1: one MAD on each side is, by definition, half of all values. With the research doc's 1 MAD for both, **0 of the 13 judged solves in the export came out without a ✗, and 9 had three**. With the values above the 13 solves give 15 ✗ and 12 ✓ in total, never more than two ✗ in one solve, two solves with only ✓ and one with nothing. Praise is deliberately the cheaper of the two.

### 4.6 Ranking and caps

- Bad: `mistake:broken:*` first, then `ms` descending, ties by id. Good: `ms` descending.
- No item in v1 has confidence `low`. The rule for v2 stands: a `low` item is never ranked first and is worded as a question.
- Shown: at most **2 good, 3 bad**; on a PB at most **1 bad**, rendered neutral with the prefix "Next:". `moreGood` / `moreBad` count what the caps cut.

### 4.7 Streaks and anti-nag

For each bad candidate, walk back through the earlier solves of the same population, newest first (at most 10): stop at a gap of more than 30 minutes between neighbours, or at the first solve where the topic id is not among the bad candidates (computed with that solve's own baseline). `streak` = 1 + solves walked.

| streak | `show` | Solve page | Modal | Headline |
|---|---|---|---|---|
| 1, or any `mistake:broken:*` | `row` | full row | full card | normal fragment |
| 2 … 3 | `repeat` | one line: title, "2nd in a row", seconds; no evidence | full card with a streak chip | still leads if it ranks first, in short form: "… again (2nd solve in a row)" |
| ≥ 4 | `focus` | removed from the rows and pins; shown on the Session focus card | card listed last, under "Session focus" | never mentioned |

`verdict.focus` = the focus item with the longest streak (ties: larger `ms`).

### 4.8 Headline — `buildVerdict({ rec, facts, earlier, nameOf? }): Verdict`

`earlier` = facts of the eligible solves; those that ended at or after `facts.endedAt` are ignored. `rec` may be null (texts that need move names and the replay ranges are then left empty). `nameOf(rawIndex)` gives a move's display name (default: the raw move; the modal passes the lettering of its move list, i.e. `heldTokens` when rotations were recorded).

Sub-line (whenever `baselines.n ≥ 5`): `"{signed(delta)} vs your usual {sec(median)}"`, plus `" · n={n}"` while provisional.

States are tested in this order. `G` = the good fragments joined (in stage order; "Fast cross and OLL", "Smooth F2L transitions and fast PLL"), `B` = the fragment of the first shown bad item, `again` = `" again ({ordinal} solve in a row)"` if that item is a repeat.

| # | State | Condition | Headline |
|---|---|---|---|
| 1 | `dnf` | `isDNF` | `DNF — not counted in your averages.` No rows, no sub-line. |
| 2 | `broken` | a broken item is shown | with baseline: `{Case} fell apart — on pace for about {sec(timeMs − ms, 1)} until then.` Without: `{Case} fell apart: {sec(ms, 1)} s lost.` |
| 3 | `no-baseline` | `n < 5` | `Verdicts start after 5 solves — {5 − n} to go.` Mistake rows only. |
| 4 | `pb` | `timeMs < bestTimeMs` | top good is a stage: `New best. {Label} in {sec(total)} s — {sec(ms, 1)} s under your usual.`; top good is `f2l_between`: `New best. Only {sec(idle)} s waiting before pairs — {sec(ms, 1)} s under your usual.`; no good: `New best — {sec(−delta, 1)} s under your usual.` |
| 5 | `mixed` | ≥ 1 good and ≥ 1 bad shown | `{G} — but {B}{again}.` |
| 6 | `bad` | only bad | `{B capitalised}{again}.` |
| 7 | `good` | only good | `{G} — nothing held you back.` (`{G}.` if a focus topic exists) |
| 8 | `normal` | nothing shown | `−delta ≥ max(1 × MAD, 500)`: `{sec(delta, 1)} s under your usual — a little faster everywhere.`; `delta ≥ max(2 × MAD, 500)`: `{sec(delta, 1)} s over your usual — a little slower everywhere, no single cause.`; else `A normal solve — every stage within your usual range.` |

Fragments, titles and evidence (exact strings; `{d}` = `sec(ms, 1)`, `{case}` = `caseTitle` or the group word):

| id | phrase | title | evidence |
|---|---|---|---|
| `stage:<g>` | `fast {cross|F2L|OLL|PLL}` | `{Cross|F2L|case} {sec(total)} s` | `{sec(gain)} s faster than your usual {sec(median)} s[ for this case (n={n})].[ Your best {g} in the last {n} solves.]` |
| `f2l_between` good | `smooth F2L transitions` | `Smooth F2L transitions` | `{sec(idle)} s of waiting before pairs, your usual is {sec(median)} s.` |
| `f2l_between` bad | `{d} s extra waiting before F2L pairs` | `Pauses before F2L pairs` | `{look1} · {look2} · {look3} · {look4} s = {sec(idle)} s, your usual is {sec(median)} s.` |
| `f2l_inside` | `{d} s extra pauses inside F2L pairs` | `Pauses inside F2L pairs` | `Longest: {sec(gap)} s in pair {n}, before {move}. {sec(idle)} s in all, your usual is {sec(median)} s.` |
| `cross_pause` | `{d} s extra pauses in the cross` | `Pauses during the cross` | `{sec(idle)} s of waiting inside the cross, your usual is {sec(median)} s. Longest: {sec(gap)} s before {move}.` |
| `oll_recog`, `pll_recog` | `{d} s extra to recognise {case}` | `{case}: slow to recognise` | `{sec(gapMs)} s before the first move ({sec(lookMs)} s of it waiting); your usual for this case is {sec(median)} s (n={n}).` or `…; your usual for {OLL|PLL} is {sec(median)} s. First time you had this case.` |
| `ll_inside` | `{d} s extra pauses inside {case}` | `Pauses inside {case}` | `Longest: {sec(gap)} s before {move}. {sec(idle)} s in all, your usual is {sec(median)} s.` |
| `turn:f2l` | `{n} extra moves in F2L` or `{d} s slower turning in F2L` | `F2L: {n} more moves than usual` or `Slow turning in F2L` | `{moves} moves in {sec(turn)} s of turning; your usual is {median moves} moves in {sec(median turn)} s.` |
| `mistake:undo` | `{d} s lost to an undone move in {pair n|the cross|case}` | `Undo in {…} ({X} … {X'})` | `{X} — {sec(gap)} s — {X'} back.[ {k} undone moves, {sec(sum)} s in all.]` |
| `mistake:auf` | `{d} s lost to an AUF fumble` | `AUF fumble before {case}` | `{moves played} before the first real move: {sec(ms)} s.` |
| `mistake:broken:<u>` | `{case} fell apart` | `{case} fell apart` | `{moves} moves in {sec(total)} s — the algorithm is {ref} moves. Not counted in your {OLL|PLL} average.` |

Wording rule: say what was measured ("pause", "waiting"), never why ("did not look ahead").

`replay` per item: the gap it names (`fromMs` = start of the gap, `toMs` = the move that ended it), the mistake's span, or for `turn:f2l` the whole group. For `f2l_between` it is the pair with the largest look. Good items have none.

### 4.9 +2 and DNF

`SolveRecord` has `isDNF` but the app never sets it (`onSaveAsDNF` discards), and there is no penalty field. Therefore:
- DNF: implement state 1 and the exclusion from baselines (it can arrive through an imported backup or a share link). No "stopped in PLL after 12.2 s" text.
- +2: not implemented. If a penalty is added later, the rule is: judge the raw time, headline prefix `"{raw} on the cube, +2. "`, baselines use raw times. Do not add a penalty feature in this work.

### 4.10 Timeline model — `buildTimeline(record, facts, baselines, verdict, scale)`

```ts
export interface TimelineModel {
  maxMs: number;                                   // the right edge of the axis
  fold: { unit: string; realMs: number; shownMs: number } | null;
  usualMs: number | null;
  blocks: { unit: string; group: string; kind: "turn" | "wait" | "mistake"; fromMs: number; toMs: number; x0: number; x1: number; itemId?: string }[];
  groups: { id: string; label: string; x0: number; x1: number; totalMs: number; deltaMs: number | null; tone: "neutral" | "fast" | "slow" | "broken" }[];
  ghost: { group: string; ms: number; x: number }[];
  pins: { n: number; itemId: string; x: number }[];
}
```

- **Axis** (`axis()`): `scale: "usual"` (Solve page) → `maxMs = round(1.25 × total.median)`; with no baseline or `scale: "fit"` (modal) → `maxMs = timeMs`. The fixed scale makes bar length mean time from one solve to the next, and puts the "usual" end tick at 80 %.
- **Fold** (only `"usual"`, only when `timeMs > maxMs`): fold one unit — the broken one, else the unit with the largest `totalMs − its median`. `shownMs = maxMs − (timeMs − unit.totalMs)`. If `shownMs < max(1000, the unit's median)`, do not fold; use `maxMs = timeMs`. Inside a folded unit time is compressed linearly; it gets a break mark and its real duration as its label.
- **x**: `x(ms)` = displayed ms ÷ `maxMs`, in 0 … 1, after applying the fold.
- **Blocks**: per unit in time order — `wait` for every idle span (4.3), `mistake` for mistake spans (for a broken unit: everything after its first move), `turn` for the rest.
- **Group tone** (`stageTones()`): `slow` if `delta ≥ max(2 × MAD, floor)`, `fast` if `−delta ≥ max(1 × MAD, floor)`, `broken` if a unit broke, else `neutral`; `floor = STAGE_FLOOR_MS`. `deltaMs` null without n ≥ 5.
- **Ghost ticks** (`ghostTicks()`): `c_k` = cumulative sum of the groups' median totals; `tick_k = round(c_k × total.median ÷ c_last)`. The last tick is the median solve time exactly. None without a baseline.
- **Pins**: one per shown bad item that has a `replay`, numbered in the order of `verdict.bad` (1 = the top row), at `x(replay.fromMs)`. A block gets `itemId` when it belongs to a shown bad item: `f2l_between` → the first-gap waits of all pairs; `f2l_inside`, `cross_pause`, `ll_inside` → the inner waits of those units; `*_recog` → that unit's first wait; mistakes → their mistake blocks.

### 4.11 Level targets (`levels.ts`)

Rules of thumb from the research doc, shown only in the scorecard's `vs sub-X` mode and labelled as such.

| Level | Cross | F2L | OLL | PLL + AUF | Gap before a pair | before OLL | before PLL | F2L moves | Total moves |
|---|---|---|---|---|---|---|---|---|---|
| sub-20 | 2.5 s | 11.0 s | 3.0 s | 3.5 s | 0.6 s | 0.8 s | 1.0 s | 36 | 65 |
| sub-15 | 1.8 s | 8.0 s | 2.3 s | 2.9 s | 0.4 s | 0.6 s | 0.7 s | 32 | 60 |
| sub-12 | 1.4 s | 6.3 s | 1.9 s | 2.4 s | 0.3 s | 0.4 s | 0.5 s | 30 | 57 |
| sub-10 | 1.2 s | 5.2 s | 1.6 s | 2.0 s | 0.2 s | 0.3 s | 0.4 s | 28 | 55 |

- `autoLevel(medianMs)` = the first of 20, 15, 12, 10 with `level × 1000 ≤ median`, else 10. Median 14.89 s → sub-12; 15.5 s → sub-15. Without a baseline: sub-20.
- Scorecard cells in level mode: Total = the table (a pair = F2L ÷ 4; solve = `level` s). Look = `max(0, gap target − 300)` (a pair at sub-12: 0). Pause = 0. Turn = Total − Look. Moves: F2L and solve from the table, a pair = F2L moves ÷ 4 (one decimal), others none.

---

## 5. UI

### 5.0 Shared rules

- **Tokens.** Add to `src/style.css`, next to the accent variables:

  ```css
  :root            { --insight-fast: #38bdf8; --insight-slow: #fb923c; }   /* sky-400, orange-400 */
  [data-theme="light"] { --insight-fast: #0369a1; --insight-slow: #c2410c; } /* sky-700, orange-700 */
  ```

  Tints: `color-mix(in srgb, var(--insight-slow) 14%, transparent)`. Everything else uses the existing gray scale and `white/N` overlays (`text-gray-400`, `bg-white/[0.06]`, `border-white/10`), which flip with the theme. No other raw hex in the new components; no green / red.
- **Colour is never alone.** Fast: `▼` and `−`. Slow: `▲` and `+`. Good row: `✓`. Bad row: a numbered pin. Waiting: hollow shape. Mistake: hatching.
- **Tap, not hover.** No hover popups. `title` attributes are allowed as extras only.
- **Phones** = below Tailwind `sm`. Minimum row height 32 px; Train buttons exist only in the modal.
- Numbers: `font-mono tabular-nums`.

### 5.1 Solve page: `SolveFeedback` (replaces `SolveSummary`)

File `src/components/SolveFeedback.tsx`. Rendered in `TrainerPanel`'s `summary` slot, exactly where `SolveSummary` is today (under the scramble). `TrainerPanel` wraps that slot in one `<button>` (`Tap`) that opens the analysis; `TrainerPanel` must not change.

```ts
interface SolveFeedbackProps {
  record: SolveRecord;
  moveCountOnly?: boolean;
  onPick?: (target: FocusTarget) => void;   // called on tap of a row, pin or block, BEFORE the click bubbles to Tap
}
```

Because the slot is already a button, rows, pins and blocks are plain `div` / `span` elements with `onClick` and **no `stopPropagation`**: `onPick` stores the target, the bubbling click opens the modal. No nested buttons.

Layout, `w-full max-w-2xl`, centred, `gap-3`:

```
            −0.70 vs your usual 15.10                                  sub-line, text-sm mono, gray-400
  Fast cross and OLL — but 2.3 s extra waiting before F2L pairs.      headline, text-lg font-semibold text-white, text-balance, centred
  ✓ Cross 1.02 s            −0.49  │ ① Pauses before F2L pairs  +2.29   two columns ≥ sm (✓ left, ✗ right)
  ✓ OLL 24 1.76 s           −0.38  │ ② Undo in pair 2 (F' … F)  +0.82
  [ SolveTimeline variant="strip" ]
```

- Row: marker, title, seconds right-aligned. ✓ rows: `✓` and seconds in `--insight-fast` with `−`. ✗ rows: pin number in a 16 px circle and seconds in `--insight-slow` with `+`. The first ✗ row is `font-semibold text-white`; the others `text-gray-200`.
- `repeat` rows: title + a small "2nd in a row" label (gray-400) + seconds.
- PB: the single bad row is neutral gray, prefixed "Next:", no pin colour.
- `moreGood` / `moreBad` > 0: one line `1 more ✓ · 2 more ✗`, text-xs gray-500.
- **Phones**: one column; at most 1 ✓ and 2 ✗, the rest counted in the "more" line; headline `text-base`, wraps to two or three lines.
- **States**
  - `moveCountOnly`: only `"{moveCount} turns · {method}"` (today's line for such sessions); no timeline.
  - `facts === null` (unknown method or no moves): `"{tps} TPS · {moveCount} turns"` and nothing else.
  - `no-baseline`: headline, mistake rows if any, timeline without ghost and without deltas (absolute seconds above the groups).
  - `pending` (backfill running): render with the baseline available so far; it re-renders when the hook reports changes. No spinner.
  - Method other than CFOP: sub-line, headline from the generic items (`stage:<group>` goods, the `normal` variants), timeline.
- Nothing animates in, nothing opens by itself. The first move of the next scramble dismisses it, as today.

**Session focus card** — `src/components/SessionFocusCard.tsx`, in `leftAside` above `CompactRecentList` (wrap both in a `flex flex-col gap-4`; `leftAside` is `SolvePage`'s own slot):

```ts
interface SessionFocusCardProps { focus: NonNullable<Verdict["focus"]>; onTrain?: () => void }
```

Shown when the newest solve of the session has `verdict.focus` and ended less than 30 minutes ago. Content: label "SESSION FOCUS" (10 px uppercase, `--insight-slow`), the title, "5 solves in a row · 1.6 s this solve", a `btn-secondary` "Train" (hidden without a drill). Border and tint from `--insight-slow` (35 % / 7 %).

**`SolvePage.tsx` changes**
- Import and render `SolveFeedback` instead of `SolveSummary`; pass `onPick={(t) => (pendingFocusRef.current = t)}`; `onCenterClick` reads and clears the ref and sets `analysisFocus` together with `analysisRecord`. Pass `initialFocus={analysisFocus}` to `SolveAnalysis`.
- Mount: `primeInsights(getSolves(), sessions)`. After `saveSolve(record)`: `addSolveInsights(record, sessions)`. After delete / move: prime again. Effect: `setBackfillPaused(state.phase === "active" || state.phase === "inspecting")`.
- `hintText`, the recent list, the expanded table (including its Fluency column and `fluency.ts`) stay as they are.

### 5.2 `SolveTimeline` (replaces `SolveTimingBar`)

File `src/components/SolveTimeline.tsx`.

```ts
interface SolveTimelineProps {
  model: TimelineModel;
  variant: "strip" | "full";        // strip: Solve page; full: modal (taller, seconds axis)
  selectedItemId?: string | null;   // outlines that item's blocks and pin
  onPick?: (target: FocusTarget) => void;
}
```

Top to bottom:

1. **Labels** (18 px): per group, centred on it. Neutral: absolute seconds, `text-gray-400`. Fast: `▼ −0.49` in `--insight-fast`, semibold. Slow: `▲ +0.57` in `--insight-slow`, semibold. Broken: `✕ 20.75`. A neutral label is hidden when its group is narrower than 7 % of the bar; fast / slow / broken labels are always shown.
2. **Pin row** (16 px, only if there are pins): circles 16 px, `--insight-slow` fill, number in `text-gray-950`, at `x`. A pin closer than 18 px to the previous one is raised by 10 px.
3. **Bar**: strip 14 px, full 20 px; `rounded`; track `bg-white/[0.06]`.
   - `turn` block: solid. `bg-gray-400` for a neutral group; `--insight-fast` / `--insight-slow` for a fast / slow group.
   - `wait` block: hollow — transparent fill, 1.5 px inset border in the same colour as the group's turn blocks at 70 % opacity. With `itemId` (named by a ✗ row): border `--insight-slow`, 2 px.
   - `mistake` block: `repeating-linear-gradient(135deg, var(--insight-slow) 0 3px, transparent 3px 6px)`.
   - Units are separated by a 1 px gap in the page background; every block is at least 2 px wide.
   - Fold: a zigzag break mark (two 2 px slanted bars in the page background) in the middle of the folded unit.
4. **Ghost rail** (8 px, only with ghost ticks): a 1 px dotted line (`border-gray-600`), a 2 × 6 px tick per group boundary (`bg-gray-500`), the last one 3 × 8 px, followed by `usual 15.10` (10 px, gray-500).
5. **Group names** (14 px): `CROSS F2L OLL PLL`, 10 px uppercase semibold gray-500, centred on the group. Other methods: `stageGroupLabel`.
6. `full` only: a seconds axis with a tick every 3 s.

Interaction: a tap on a pin → `onPick({ itemId })`; on a block or label → `onPick({ unit })`. Tap targets are the full component height in that column and at least 24 px wide; a tap between two narrow blocks takes the nearer one. No hover state beyond the cursor.

`SolveTimingBar.tsx` is deleted. `stageGroups.ts` and `cubeColors.ts` stay (the replay's segment bar still uses them). The per-stage hues and cube colours no longer appear on the timeline.

### 5.3 Analysis modal (`SolveAnalysis.tsx`, rewritten)

Props: today's, plus `initialFocus?: FocusTarget`. Everything about share, move to session, delete, use scramble, Escape handling, the self-heal effect and `z-[80]` stays.

**Frame**: desktop as today (`max-w-5xl`, replay column `sm:w-[26rem]` left, content right). Phones: full-screen sheet (outer `p-0 sm:p-4`, card `rounded-none sm:rounded-2xl h-full`); the replay column is `sticky top-0 z-10` with the modal background and the cube limited to `h-44`; the content scrolls under it.

**Header**: time (or `{moveCount} moves`), then `"{signed(delta)} vs your usual {median}"` when there is a baseline, then the small line `{moveCount} moves · {tps} TPS · rotations · cube label` (the fluency % is removed). Right: notice, Share, close.

**Left column**: replay, scramble, "Use this scramble". The "Analyze" button moves to "Other views" (item 5 below).

**Right column, in order:**

1. **Verdict** — `src/components/analysis/VerdictCards.tsx`

   ```ts
   interface VerdictCardsProps {
     verdict: Verdict;
     selectedId: string | null;
     onShow: (item: VerdictItem) => void;                    // Show me
     trainFor: (item: VerdictItem) => { label: string; onClick: () => void; disabled?: boolean } | null;
     pending?: boolean;
   }
   ```

   Headline (`text-lg font-semibold text-white`). ✓ rows as on the Solve page, each with its evidence in `text-xs text-gray-400`. Each ✗ is a card (`rounded-xl border border-white/10 p-3`; selected: border `--insight-slow`): pin number, title, `+2.29 s` right; evidence (`text-sm text-gray-300`); a streak chip for repeats ("2nd solve in a row"); actions `▶ Show me` (if `replay`) and `Train · …` (if a drill resolves), both `btn-secondary`. All shown items appear here regardless of the Solve page's phone cap; items beyond the caps are behind a "Show n more" toggle. The focus item, if any, is last under the label "Session focus".
   - `pending`: headline replaced by a skeleton line "Comparing with your earlier solves…"; mistake cards are already there.
   - `readOnly` (shared): no headline, no sub-line, no Train buttons; mistake cards and Show me only; a note "Shared solve — no comparison with your own solves."
   - `no-baseline`: the headline text of state 3.

2. **Where the seconds went** — `src/components/analysis/BudgetBar.tsx`

   ```ts
   interface BudgetBarProps { facts: SolveFacts; baselines: Baselines | null }
   ```

   Summary line: `Turning 8.76 s · Waiting 4.82 s · Mistakes 0.82 s` (Mistakes omitted at 0). One stacked bar, 10 px, widths ∝ ms, summing to the solve time: Turning (`bg-gray-400`), then each non-zero idle category as a hollow segment in solve order, then Mistakes (hatched). Under it a table of the non-zero categories, largest first: label, seconds, and with n ≥ 5 the difference to the median with `▲ +` / `▼ −`, coloured only when `passesBad` / `passesGood`. Labels: `cross_pause` "Pauses in the cross", `f2l_between` "Before F2L pairs", `f2l_inside` "Inside F2L pairs", `oll_recog` "OLL recognition", `pll_recog` "PLL recognition", `ll_inside` "Inside OLL / PLL", `other` "Start / stop", `step_look` "Before steps", `step_inside` "Inside steps".

   Then `SolveTimeline variant="full"` with `scale: "fit"`.

3. **Stages** — `src/components/analysis/StageScorecard.tsx`

   ```ts
   interface StageScorecardProps {
     record: SolveRecord;
     facts: SolveFacts;
     baselines: Baselines | null;
     mode: "you" | "level";
     level: number;                          // 20 | 15 | 12 | 10
     onModeChange: (m: "you" | "level") => void;
     onLevelChange: (level: number | "auto") => void;
     cases: Record<string, StageCase>;
     solverFacts: SolverFacts | null;
     openUnit: string | null;                // one row open at a time
     onOpenUnit: (unit: string | null) => void;   // also seeks the replay to the unit's start
     renderMoves: (unit: UnitFacts) => ReactNode; // the existing MoveText for the unit's raw range
     onOpenCase: (c: StageCase) => void;
     practiseFor: (stage: string) => { onClick: () => void; title: string } | undefined; // existing
   }
   ```

   - Header: `Stages`, then the switch **`vs you · n=12 | vs sub-12 ▾`** (segmented control like today's method toggle; the level part opens a small list: Auto, sub-20, sub-15, sub-12, sub-10; stored in `nact_analysis_level`). In level mode a caption: "Rule of thumb — what to train, not a verdict." This switch affects this table only.
   - Rows: Cross · Pair 1–4 (slot and case chip) · **F2L** subtotal · OLL (case) · PLL (case; includes the AUF) · **Solve**.
   - Columns: **Look | Pause | Turn | Moves | Total**. Each cell: the value, and under it the difference to the reference in 10 px (`+0.93`). A unit with mistakes shows `✕ 0.82` next to its name; Look + Pause + Turn + ✕ = Total in every row, and the Total column sums to the solve time. Cross: Look is `—` with a cube start.
   - Shading, **vs you**: `z = Δ ÷ max(MAD, floor)`; floors: Total 250 (cross, OLL, PLL), 300 (a pair), 600 (F2L, solve); Look 200; Pause 200; Turn as Total; Moves 1.

     | z | Cell |
     |---|---|
     | ≤ −2 | tint `--insight-fast` 22 %, `▼`, bold |
     | −2 … −1 | tint 10 %, `▽` |
     | −1 … +1 | no fill, gray difference |
     | +1 … +2 | tint `--insight-slow` 10 %, `△` |
     | ≥ +2 | tint 22 %, `▲`, bold |

     Reference n < 5: no shade, dashed cell border, tag `n=3`. n 5–11: capped at the pale step. OLL / PLL rows use the case's own numbers when it has n ≥ 3 and say so (`n=4` next to the case), else the kind's, with "first time" / "seen once".
   - Shading, **vs sub-X**: Δ to the target of 4.11; pale at `|Δ| ≥ floor`, strong at `≥ 2 × floor`; cells without a target show no difference.
   - Open row: the unit's moves (`renderMoves`, with the replay's current move framed as today), the case chip (opens `CaseAlgorithmsModal`), "done with …" / "own way", the "after n moves" note, `Practise →`, and for the cross the optimal badge from `solverFacts` (`optimal ✓` / `optimal 6 (+1)` / `optimal …` while pending). All of this is today's `StageTimingRow` content, moved.
   - Phones: columns Stage · Look · Turn · Total; Pause is shown inside the stage cell as `⏸ 0.22`, Moves in the open row.
   - `moveCountOnly`: this component is not used; see "Other views".

4. **Solve moves** — unchanged.

5. **Other views** (a quiet row at the end, `text-xs`): `View stages as: CFOP · LBL · Roux` and `Explore this scramble →`.
   - A method other than `record.method`, and every `moveCountOnly` solve: render today's plain per-stage list (keep `StageTimingRow` for this) instead of sections 1–3. It needs boundaries only; **nothing is solved or computed for Roux or ZZ in this modal**.
   - `Explore this scramble →` calls `openAnalyze` as today; title: "Solutions for this scramble. Roux and ZZ are computed only when you open their tab."

**Show me** — `SolveReplayRef` gains:

```ts
/** Replay a stretch: from 1 s before `fromMs` to 0.3 s after `toMs`, at half speed, three times, then pause. */
playRange: (fromMs: number, toMs: number) => void;
stopRange: () => void;
```

Implementation on the `<cube-player>`: remember `rate`; `pause()`; `rate = 0.5`; `markers = [{ time: fromMs, label: "" }, { time: toMs, label: "" }]`; `seek(max(0, fromMs − 1000))`; `play()`. On `timeupdate`, when `currentTime ≥ toMs + 300`: seek back and continue, up to three passes, then `pause()`, restore `rate`, set `markers = null`. A `pause` or seek that did not come from this loop cancels it and restores `rate` and markers. `seekToStage` is unchanged.

`onShow(item)`: select the card, select its pin on the timeline, `playRange(item.replay.fromMs, item.replay.toMs)`, and on phones scroll the replay into view. Tapping a pin or a wait block on the modal's timeline does the same; tapping a turn block or a label opens that unit's scorecard row and calls `seekToStage`.

`initialFocus`: `itemId` → as `onShow` for that item, without auto-play (seek to `max(0, fromMs − 1000)` only); `unit` → open that scorecard row and seek to it. Nothing plays by itself when the modal opens.

**Train** — `src/services/insightDrill.ts`:

```ts
export function resolveDrill(target: DrillTarget, record: SolveRecord, boundaries: readonly StageBoundary[], solverFacts: SolverFacts | null): { label: string; run: () => void; disabled?: boolean } | null;
```

| Target | Call | Label |
|---|---|---|
| trainer `cross` | `crossCaseOf(record, boundaries)` → `openTrainer({ type: "cross", level: clamp(optimal, 1, 8), bottom: face, virtual: true, caseState: start })`. Disabled until `solverFacts.cross` is known. | `Train · this cross` |
| trainer `f2l` | `stageStartOf(record, "f2l-1", boundaries)` → `openTrainer({ type: "f2l", variant: "free", slots: ["FR", "FL", "BR", "BL"], bottom: face, virtual: false, caseState: start })` | `Train · F2L from this cross` |
| trainer `oll` / `pll` | `stageStartOf(record, unit, boundaries)` → `openTrainer({ type, caseName, bottom: face, virtual: true, caseState: start })` | `Train · recognise {case}` |
| drill | only if `drillCase(kind, name)` exists: `caseLocation(kind, kind === "af2l" ? subgroup : undefined)` → `openDrill({ group, subgroup, caseName: name })` | `Train · {caseTitle}` |

Returns null when the state or the case cannot be found, and always for `readOnly`. The caller closes the modal first, as `practiseFor` does today. `trainerNav.ts`, `drillNav.ts` and `TrainersPage` are used as they are.

**Removed from the modal**: the CFOP / LBL / Roux toggle at the top (→ Other views), `StageProgress` dots, `SolveTimingBar`, the fluency number, the inline cross-optimal effect (→ `useSolverFacts`).

### 5.4 Analyze page (`AnalyzePage.tsx`)

- **Only the shown method is computed.** Keep one effect per method, but each runs only if its method is in `activated: Set<Method>`. Initial value: `{ method }` (the tab shown: Roux if the request's solve is Roux, else CFOP). Clicking a tab adds its method. A new scramble (submit, Random, a new request) resets `activated` to the tab then shown.
- Tabs of methods that are not activated show no number and no spinner; `title`: "Computes when opened — the first time builds its tables (about 10 s)". Once computed for the current scramble and options, a method keeps its result while tabs are switched.
- **Cross colours default** to what the user uses: `defaultCrossColours(solves)` (new, exported from `src/logic/insights/crossColours.ts`, pure) over the newest 50 CFOP solves' `cross` boundary `detail`: only `U` → `"white"`; a subset of `{U, D}` → `"whiteYellow"`; otherwise or no solves → `"all"`. Used as the initial `options.colours`. The user can still pick any option.
- The page comment and the empty-state text are updated ("press Analyze" → "Explore this scramble"). Nothing else changes.

### 5.5 Files

| File | Change |
|---|---|
| `src/logic/insights/{types,facts,baselines,verdict,levels,timelineModel,crossColours}.ts` | new |
| `src/logic/insights/*.test.ts`, `src/logic/insights/__fixtures__/{solves,facts,expected}.json` | new (fixtures copied from `docs/solve-analysis/reference/`) |
| `src/services/insightStore.ts` (+ test), `src/services/insightDrill.ts` | new |
| `src/hooks/useSolveInsights.ts`, `src/hooks/useSolverFacts.ts` | new |
| `src/components/SolveFeedback.tsx`, `SolveTimeline.tsx`, `SessionFocusCard.tsx`, `analysis/{VerdictCards,BudgetBar,StageScorecard}.tsx` | new |
| `src/components/SolveAnalysis.tsx` | rewritten as in 5.3; props extended by `initialFocus` |
| `src/components/SolveReplay.tsx` | `playRange`, `stopRange` |
| `src/pages/SolvePage.tsx` | 5.1 |
| `src/pages/AnalyzePage.tsx` | 5.4 |
| `src/style.css` | two tokens |
| `src/components/SolveSummary.tsx`, `SolveTimingBar.tsx`, `StageProgress.tsx` | **deleted** (no other importers; a few comments elsewhere name them — update those outside the protected files) |
| `SharedSolveView.tsx`, `CompactRecentList.tsx`, `cubecoreSolver.ts`, `cubecoreAnalyzer.ts`, `drillNav.ts`, `trainerNav.ts`, `analyzeNav.ts`, `solveCases.ts`, `stageTiming.ts`, `fluency.ts`, `stageGroups.ts`, `solveStore.ts` | unchanged |

---

## 6. Constraints

1. **Do not touch** `src/components/MoveSequenceDisplay.tsx`, `src/components/TrainerPanel.tsx`, `src/components/TrainerSummary.tsx`, `src/pages/TrainersPage.tsx`, `src/types/trainer.ts`. They have uncommitted work in the main checkout. Everything in this spec fits `TrainerPanel`'s existing `summary`, `onCenterClick` and `leftAside` props and the existing `TrainerRequest`.
2. **Keep CFOP stage detection and `solveCases` as they are.** Call them; do not change their behaviour or signatures. `computeStageTimings` stays (the replay and the plain stage list use it).
3. **Share links keep working.** `SharedSolveView` renders `SolveAnalysis` with `readOnly`; that path writes nothing (no `patchSolve`, no insight store), computes facts in memory, shows no personal comparison and no Train buttons. `shareLink.ts` is not changed.
4. **Stage boundaries index the RAW move list.** The replay is fed raw moves; `playerIndexRef` maps raw indices to player steps. `playRange` works in milliseconds and needs no index mapping.
5. **Frames.** A solver gets the state through `reframe` (or the worker's `{ frame }` option); checks and recognisers get it through `view`. The only solver call in v1 is the existing cross distance with `frame: frameForBottom(face)`; keep it exactly.
6. **Never in the solve flow or the modal**: `cubecoreAnalyzer()` (any method), `planPairs`, `CFOP_TRAINERS.xcross` tables.
7. **Main thread**: at solve end only `computeFacts` for the new solve and `buildVerdict`. Backfill is idle-time and paused while timing.
8. **No new dependencies.** The timeline, budget bar and scorecard are plain elements with Tailwind classes and inline widths; no chart library.
9. Storage failures are swallowed inside `insightStore`; they must not surface in `saveSolve` or in rendering.
10. Texts are English, built in `verdict.ts` only, so they can be tested and later translated in one place.

---

## 7. Test plan

### 7.1 Fixtures

Copy `docs/solve-analysis/reference/{solves,facts,expected}.json` to `src/logic/insights/__fixtures__/`. Load them with `readFileSync` + `JSON.parse` in the tests. Every test file starts with `import "../../testSetup";`.

Two scenarios per solve (both in `expected.json`):
- **`asRecorded`**: `buildVerdict({ rec, facts, earlier: allFacts })` — judged against the solves before it, as the app would have.
- **`asLatest`**: `buildVerdict({ rec, facts: { ...facts, endedAt: Number.MAX_SAFE_INTEGER }, earlier: the other 17 facts each with endedAt: 0 })` — judged against all the others, with no streaks.

Tests assert `toEqual` against `expected.json` and, so that a failure is readable, the key values below literally.

### 7.2 Unit tests (`bun test`)

**`facts.test.ts`**
- For `s1`, `s4`, `s13`: `computeFacts(solve)` equals the entry with the same id in `facts.json`; `idleSpans` equals `expected[k].idleSpans`.
- Partition, for every entry of `facts.json`: `turningMs + mistakesMs + Σ idle === timeMs`; per unit `lookMs + pauseMs + turnMs + mistakeMs === totalMs`.
- Solve 13: budget `turning 8755, mistakes 820, cross_pause 84, f2l_between 3452, f2l_inside 0, oll_recog 492, pll_recog 741, ll_inside 55`; one mistake `{ kind: "undo", unit: "f2l-2", fromMove: 15, toMove: 16, fromMs: 3938, toMs: 4758, ms: 820 }`; pair looks `724, 1116, 780, 832`; `pll` unit covers raw moves 51–71.
- Solve 1: `pll.broken === true`, `pll.moves === 63`, `mistakesMs === 19993`, mistake `{ kind: "broken", fromMove: 53, toMove: 129 }`; no undo is reported inside the broken unit.
- Solve 4: two undo mistakes (`oll` 912 ms, `pll` 255 ms), `mistakesMs === 1167`.
- Synthetic records (hand-built moves and boundaries):
  - gap of exactly 300 ms → no waiting; 301 ms → 1 ms;
  - `R L'` (a slice) is not an undo; `R R'` is; `R R' R` is one undo, not two; `R U R'` is none;
  - AUF fumble: `U U'` and `U U U` at the start of OLL are; `U U` (a U2) and a single `U` are not; the same runs at the start of a pair are not AUF fumbles;
  - precedence: an `X X'` inside a broken PLL adds no undo and no extra milliseconds;
  - manual start (solve 13 with `startMethod: "spacebar"` and every time shifted by 800 ms): `population === "CFOP|0|manual"`, `cross.lookMs === 500`, `idle.cross_pause === 584`, everything else as before;
  - a skipped unit (two stages completed by one move): `startMove === null`, `totalMs === 0`, sums still hold;
  - a record with no `pll` boundary: later units `reached: false`, their moves' waiting in `idle.other`.

**`baselines.test.ts`**
- `median([])` = 0; even count rounds the mean; `stat` returns the unscaled MAD.
- Solve 13 `asRecorded`: `n = 12`, `total = { median: 15100, mad: 1634 }`, `bestTimeMs = 11935`, `groups.cross.totalMs.median = 1511`, `groups.f2l.totalMs = { median: 7937, mad: 991 }`, `groups.oll.totalMs.median = 2144`, `groups.pll.totalMs = { median: 2819, n: 11 }` (solve 1's broken PLL is excluded), `idle.f2l_between = { median: 1160, mad: 405 }`.
- A solve is not in its own baseline; DNF, other populations and later solves are ignored; the window is the newest 50; a case keeps its newest 20.

**`verdict.test.ts`**

| Solve, scenario | State | Headline | Sub-line | Items (`id`, `ms`) |
|---|---|---|---|---|
| 13 `asRecorded` | `mixed` | `Fast cross and OLL — but 2.3 s extra waiting before F2L pairs.` | `−0.70 vs your usual 15.10` | ✓ `stage:cross` 492, `stage:oll` 383 · ✗ `f2l_between` 2292, `mistake:undo` 820 |
| 13 `asLatest` | `mixed` | same headline | `−0.49 vs your usual 14.89` | ✓ `stage:oll` 426, `stage:cross` 405 · ✗ `f2l_between` 2336, `mistake:undo` 820 |
| 4 `asRecorded` | `no-baseline` | `Verdicts start after 5 solves — 2 to go.` | null | ✗ `mistake:undo` 1167 |
| 4 `asLatest` | `pb` | `New best. F2L in 5.85 s — 2.6 s under your usual.` | `−2.96 vs your usual 14.89` | ✓ `stage:f2l` 2557 (`best`) · one ✗ `mistake:undo` 1167, to be rendered as "Next:" |
| 1 `asRecorded` | `broken` | `PLL Ab fell apart: 20.0 s lost.` | null | ✗ `mistake:broken:pll` 19993 |
| 1 `asLatest` | `broken` | `PLL Ab fell apart — on pace for about 13.2 until then.` | `+16.69 vs your usual 14.65` | ✓ `stage:f2l` 1615, `stage:oll` 372 · ✗ `mistake:broken:pll` 18091 |

Further assertions:
- Solve 13 `asRecorded`, item `f2l_between`: title `Pauses before F2L pairs`, evidence `0.72 · 1.12 · 0.78 · 0.83 s = 3.45 s, your usual is 1.16 s.`, `replay = { fromMs: 2822, toMs: 4238, fromMove: 14, toMove: 15 }`, drill `{ type: "trainer", trainer: "f2l", stage: "f2l-1" }`. Item `mistake:undo`: title `Undo in pair 2 (F' … F)`, evidence `F' — 0.52 s — F back.`, drill `{ type: "drill", kind: "af2l", name: "AF2L 11", subgroup: "front-right" }`.
- From `facts.json` alone (`buildVerdict({ rec: null, facts, earlier: allFacts })` — the record is only needed for move names and replay ranges): the 18 solves in order give the states `broken, no-baseline ×4, mixed, bad, mixed, good, normal, bad, bad, mixed, mixed, bad, good, mixed, mixed`. Solve 7 leads with a repeat (`mistake:undo`, `streak 2`, `show: "repeat"`); solve 10 is `normal` with a headline starting `1.9 s under your usual`.
- Synthetic: a topic that is a candidate in four consecutive solves less than 30 minutes apart has `show: "focus"` in the fourth, is absent from `bad`, and is `verdict.focus`; a 31-minute gap resets the streak to 1.
- Synthetic: `isDNF` → state `dnf`, and that solve does not enter later baselines.
- Caps: never more than 2 good and 3 bad; on a PB at most 1 bad.

**`timelineModel.test.ts`**
- Solve 13 `asRecorded`: `maxMs = 18875`, no fold, ghost `1583, 9900, 12146, 15100`, tones `cross fast (−492), f2l neutral (+471), oll fast (−383), pll neutral (+392)`, pins: 1 at `x(2822)`, 2 at `x(3938)`; the four first-gap waits of the pairs carry `itemId: "f2l_between"`.
- Solve 1 `asLatest`: `maxMs = 18314`, `fold = { unit: "pll", realMs: 20745, shownMs: 7721 }` (`expected.json` holds `unit` and `shownMs`), tone of `pll` = `broken`, the last block ends at `x = 1`.
- Solve 4 `asRecorded` (no baseline): `maxMs = timeMs`, no ghost, all tones neutral with `deltaMs: null`.
- Block `x` values are monotonic and within 0 … 1; `Σ (toMs − fromMs)` of a group's blocks = its total.

**`levels.test.ts`**: `autoLevel(14892) = 12`, `autoLevel(15500) = 15`, `autoLevel(25000) = 20`, `autoLevel(9000) = 10`; pair cells at sub-12: Total 1575, Look 0, Turn 1575, Moves 7.5.

**`crossColours.test.ts`**: all `U` → `white`; `U` and `D` → `whiteYellow`; any other face → `all`; none → `all`.

**`insightStore.test.ts`** (with `testSetup`): round trip; a stored `v` or `stages` that differs drops everything; `pruneFacts`; the 600-entry cap keeps the newest; a `setItem` that throws leaves memory usable and does not throw.

### 7.3 Type-check and build

`bun run build` (`tsc && vite build`) passes; `bun test` passes including the existing suites.

### 7.4 Manual check list

Solve page (desktop and a 375 px wide viewport, dark and light):
1. Import the export (`act-backup-2026-12-06.json`), open Solve: no jank; after a moment the recent list is unchanged and a new solve shows headline, rows and timeline at once.
2. A solve with fewer than 5 earlier ones (new session method, e.g. Roux): "Verdicts start after 5 solves — n to go.", timeline without ghost.
3. Tap a ✗ row → the modal opens with that card selected and the replay parked a second before the moment. Tap elsewhere on the block → the modal opens plain.
4. The first move of the next scramble dismisses the block; a solve in progress shows no stutter (backfill paused).
5. A `moveCountOnly` session shows only "n turns · method".
6. Session focus card appears after the same ✗ topic four times in a row, and the topic leaves the rows.

Modal:
7. Open solve 13 from the list: headline and items as in 7.2; pins ① ② on the timeline at the pair-2 gap and the undo; budget bar sums to 14.40; scorecard rows add up.
8. Show me on ① loops the stretch at half speed three times and stops; dragging the scrubber cancels it and the speed is back to 1×.
9. Train on ① opens Steps → Slots with this solve's cross; on a PLL recognition item it opens the PLL trainer in Recognize mode on that case; on the undo it opens AF2L 11 in Algorithms.
10. `vs you | vs sub-12` changes only the scorecard; the level choice survives a reload.
11. Solve 1: "PLL Ab fell apart …", the PLL row marked ✕, the modal's timeline fitted to 31.34 s (no fold). The fold itself is covered by the unit test; on the Solve page it shows after any solve longer than 1.25 × the usual.
12. Other views → Roux shows the plain stage list; the network / worker panel shows no analyser activity.
13. A share link (`#s=…`) opens: replay, mistake cards, budget, timeline, scorecard without differences; nothing is written to `localStorage` (compare before / after).
14. Phone: full-screen sheet, the replay stays visible while scrolling, Show me scrolls it into view.

Analyze page:
15. Open with a scramble: only the CFOP tab shows a spinner and then a length; Roux and ZZ tabs are empty until clicked; clicking Roux computes Roux only.
16. With the export loaded the cross colour option starts on "White".
17. Changing the scramble while on the ZZ tab computes ZZ only.

---

## 8. Acceptance criteria

- [ ] `bun test` and `bun run build` pass.
- [ ] `computeFacts`, `buildBaselines`, `buildVerdict`, the timeline functions reproduce `facts.json` and `expected.json` exactly for solves 1, 4 and 13 in both scenarios.
- [ ] For every solve, turning + waiting + mistakes equals the solve time, in the data, in the budget bar and in the scorecard.
- [ ] Right after a solve the Solve page shows the sub-line, the headline, at most 2 ✓ and 3 ✗ and the new timeline, with no user action and without a solver or storage read on that path; `computeFacts` + `buildVerdict` take under 50 ms on the desktop (log a `console.debug` above that in dev).
- [ ] The headline compares with the median solve time; the last ghost tick equals that same number.
- [ ] Waiting is drawn where it happened, also inside a stage, as hollow blocks; mistakes hatched; groups are gray unless beyond the threshold; pins carry the numbers of the ✗ rows.
- [ ] No information depends on colour alone or on hover.
- [ ] A topic flagged again within 30 minutes shrinks to a streak line; after three in a row it moves to the Session focus card.
- [ ] Every ✗ card with a replay range has Show me; every ✗ card whose drill resolves has Train, and Train opens an existing trainer or drill on this solve's state or case.
- [ ] The scorecard has Look / Pause / Turn / Moves / Total for the cross, each pair, F2L, OLL, PLL and the solve, the difference to the median, `n=` for small samples, and a `vs you | vs sub-X` switch that affects nothing else.
- [ ] Opening the modal or finishing a solve never starts a Roux or ZZ computation or the scramble analyser. The Analyze page computes only the shown method; others on tab click.
- [ ] `nact_solve_insights` is versioned, capped, absent from backups, and safe to delete at any time (everything reappears).
- [ ] Share links open and write nothing.
- [ ] None of the five protected files is modified (`git diff --stat` shows none of them).
- [ ] `SolveSummary.tsx`, `SolveTimingBar.tsx`, `StageProgress.tsx` are gone and nothing imports them.
- [ ] Light and dark theme: all new text reaches 4.5:1 on its background; the two insight colours come from the tokens.

---

## 9. Where this spec departs from the inputs, and why

| Input | Spec | Reason |
|---|---|---|
| Research: good / bad at 1 MAD, ✗ from 0.3 s | bad at 2 MADs and ≥ 0.5 s, good at 1 MAD | Measured on the export: with 1 MAD no judged solve was free of ✗ and most had three (4.5). |
| Research: allowance for a stage's first move = the level's recognition target | 300 ms for every gap; level targets live only in the scorecard's level mode | One rule makes budget, scorecard and baselines add up, and keeps "vs you" free of opinion-based numbers. |
| A / C: "Look" as the raw gap | Look = the gap minus 300 ms | Same reason; single-moment texts still quote the raw gap. |
| Research: stage totals as bad verdicts | bad items come from the partition only (pauses, F2L turning, mistakes) | A slow stage and the pause that caused it would both be listed. Stage totals still colour the timeline and produce ✓. |
| Research: pre-AUF fumble before pairs too | OLL / PLL only | Before a pair it is searching, already counted as a pause; `U U'` there is an undo. |
| Research: broken = unmatched and ≥ algorithm + 6 moves | plus ≥ 5 s | Protects an unmatched but deliberate longer algorithm. |
| Research: baselines over "the last 50" | the 50 solves **before** the one judged | Otherwise a PB lowers its own bar and history changes when re-opened. The mockup numbers (computed over all 18) differ slightly from the fixtures for this reason. |
| A: a repeated topic gives the headline to the next item | a repeat still leads the headline, in short form | Solve 7 of the export: hiding a 2.1 s loss behind a 0.5 s one misreports the solve. From the fourth in a row it leaves the headline (focus card). |
| A: +2 and DNF headlines | DNF minimal, +2 not built | The app records neither (4.9). |
| B: fixed 0–18 s axis | `1.25 × the median solve time` | Same idea, not tied to one user's level. |
