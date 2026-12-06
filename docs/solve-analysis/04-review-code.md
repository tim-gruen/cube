# Per-solve analysis v2 — code review

Scope: the uncommitted work on `solve-analysis-v2` against HEAD (engine `src/logic/insights/`, `insightStore`, `useSolveInsights`, `useSolverFacts`, `insightDrill`, the new components, `SolveAnalysis`, `SolveReplay`, `SolvePage`, `AnalyzePage`).

Checks run: `bun test` → 356 pass / 0 fail; `bunx tsc --noEmit -p .` → clean; `bun run build` → OK. Fixtures in `src/logic/insights/__fixtures__/` are byte-identical to `docs/solve-analysis/reference/`. The protected files (`MoveSequenceDisplay.tsx`, `TrainerPanel.tsx`, `TrainerSummary.tsx`, `TrainersPage.tsx`, `types/trainer.ts`) and `SharedSolveView.tsx`, `shareLink.ts`, `solveStore.ts`, `solveCases.ts` and `stageDetection/` are not touched in this worktree. Nothing imports `SolveSummary`, `SolveTimingBar` or `StageProgress` any more. Only a comment in the protected `TrainerSummary.tsx` still names `SolveSummary`, which is acceptable.

Throwaway scripts used as evidence: `C:\Users\gruen\AppData\Local\Temp\claude\s\412117335746\scratchpad\review\{size,perf,churn,edge}.ts`.

Counts: **1 must-fix, 6 should-fix, 10 nits.**

---

## Must-fix

### M1. The insight cache uses the same localStorage quota as `nact_solves`, so saving a solve can delete real solves
- `src/services/insightStore.ts:205` (`MAX_ENTRIES = 600`), `:241-264` (`write`/`flushFacts`); interacts with `src/services/solveStore.ts` `writeSolvesWithQuotaFallback`.
- Evidence (`size.ts`): a `SolveFacts` is 1,920–2,326 characters of JSON (average 2,064). At 600 entries the cache is about 1.2 M characters. A stored solve (compact form) is about 4.4–6.4 K characters, so the cache takes the room of about 270 solves. `solveStore` handles a `QuotaExceededError` by **permanently dropping the oldest 10 % of solves** and retrying. Its own comments say users already reach this quota.
- Failure scenario: a user with about 850+ solves is near the origin quota of about 5 M characters. The first sitting with this build backfills and writes about 1.2 M characters of cache. The next `saveSolve` overflows, and the oldest ~85 solves are deleted for good. Spec §3.2 says "a failed insight write must never affect `saveSolve`". Here a *successful* insight write is what causes it.
- Suggested fix (any of these):
  - Cap the cache by size, not only by count: measure the serialized string and keep it under ~250–300 K characters by dropping the oldest entries.
  - Store a compact form: units as tuples, no zero fields.
  - Before writing, skip the write when the other keys plus the payload pass a headroom threshold.
  - Let the solve history win: when `writeSolvesWithQuotaFallback` hits the quota, remove `nact_solve_insights` (and call `clearFacts`) before evicting any solve. This touches `solveStore.ts`, which the spec lists as unchanged, so it needs a decision from the spec owner. It is the most robust option.
  - Related: after a quota failure, every later flush again stringifies and tries the full ~1.2 MB and then the half (see N9).

---

## Should-fix

### S1. After a `STAGES_VERSION` bump, no solve gets a verdict for the rest of the sitting
- `src/hooks/useSolveInsights.ts:115-118` (the queue takes only `stagesVersion === STAGES_VERSION`), `src/main.tsx:15` (`healStageBoundaries` runs 4 s after start), `src/pages/SolvePage.tsx:731-736` (prime once per mount).
- Failure scenario:
  1. A cubecore update bumps `STAGES_VERSION`. `insightStore.load()` drops the whole store (correct).
  2. Every stored record is now stale, so the queue built by `primeInsights` on Solve page mount is empty.
  3. `stageHeal` patches every record 4 s later, but nothing primes again.
  4. Until the user leaves the Solve tab or switches session, `earlierFacts()` returns only the solves done since, so each solve shows "Verdicts start after 5 solves — 5 to go." although hundreds of solves exist.
  5. `pending` is false, so the modal shows no skeleton either.
  The same happens after importing a backup made by an older build.
- Fix: have `healStageBoundaries` dispatch an event when it finishes (or call a `primeInsights` callback), and have `SolvePage` re-prime with `getSolves()`. Alternatively, queue stale records in the backfill too: compute them with `currentBoundaries` in memory, without caching them.

### S2. Above 600 eligible solves, every prime recomputes facts it then throws away, and older populations and the all-time best disappear from memory
- `src/services/insightStore.ts:235-239` (`capped` deletes from **memory**, not just from what is written), `src/hooks/useSolveInsights.ts:115-118`.
- Evidence (`churn.ts`, 700 eligible clones of s13): primes 1–3 compute 200 each until storage holds 600. **Primes 4, 5 and 6 each compute the same 100 oldest solves again.** The next flush evicts them, and so does the one after that. Every Solve page mount, session switch, delete and move repeats this: 100 × 10–50 ms of idle work and 100 `nact-insights` re-renders, for nothing.
- Consequences beyond CPU:
  - (a) A minority population, for example 50 Roux solves older than the newest 600 CFOP ones, is recomputed into memory and deleted again at the next flush (1 s later). Roux verdicts then flip to "no-baseline".
  - (b) `bestTimeMs` is "fastest of **all** earlier solves", but it is computed only over the cached ≤ 600. Once the real PB falls out of the window, a solve that is not a PB can get a false "New best…" headline.
- Fix: never queue solves the cap would evict. Compute the cap on the eligible list, newest 600, and queue only within it. Do the eviction on the stored copy only, or cap per population. Keep `bestTimeMs` per population in a tiny separate record (`{ population → best }`) so it stays all-time, or document that it covers 600 solves.

### S3. Cached facts depend on the user's algorithm sets, but the cache never invalidates for them
- `src/logic/insights/facts.ts:308-320` (`refMoves` → `drillCase` → `loadAlgGroup`), `:339` (`solveCases`, whose `done` matches the user's `algList`, `solveCases.ts:266-282`), `:380-386` (broken rule); `src/services/insightStore.ts:224` (keyed only by `v` / `stages`).
- Failure scenario:
  1. The user did a PLL with an algorithm that is not in their set (`done === false`), long enough to pass the broken rule. The facts are cached with `pll.broken = true` and `case.done = false`.
  2. The user adds that algorithm to their set.
  3. Reopening the solve, the verdict (from the cache) still says "PLL Ab fell apart", while the scorecard in the same modal, which runs `solveCases` fresh (`SolveAnalysis.tsx:417-418`), shows "done with …". The unit also stays out of every baseline.
  Deleting or editing algorithms causes the same staleness in the other direction.
- Fix: put an algorithm-set fingerprint in the store header (for example a hash of the OLL/PLL/AF2L groups' `algList`s, or a version counter bumped by the alg-group registry on save) and drop the store when it changes. Or keep `case.done` and `broken` out of the cached part and work them out when the solve is judged.

### S4. Changing sessions doesn't re-prime, so deleted solves keep counting
- `src/pages/SolvePage.tsx:222-230` (`handleDeleteSession`), `:731-736` (prime only on mount), `:411-412` and `:1197-1199` (moving a solve to a new session primes with the old `sessions`); `src/hooks/useSolveInsights.ts:111-121`.
- Failure scenarios:
  - (a) Delete a **non-active** session from the `SessionPicker`. The provider key doesn't change, so nothing remounts and nothing prunes. The deleted solves stay in `eligible` and in the cache, and they keep shaping baselines and streaks until the next remount. Records already in the queue are even computed and written again.
  - (b) Turning `moveCountOnly` on for the active session (not part of `providerKey`) leaves its solves eligible.
  - (c) "Move to a new session" calls `handleMoveSolve` with a `sessions` list that doesn't yet contain the new session, so a new move-count-only session isn't recognised.
- Fix: prime in an effect keyed on `sessions` (and on a solves revision), not only on mount: `useEffect(() => primeInsights(getSolves(), sessions), [sessions])`.

### S5. Each backfill step re-renders the whole Solve page and repeats the verdict in every hook
- `src/pages/SolvePage.tsx:741-742` (`useSolveInsights` called in `SolvePageInner`), `src/hooks/useSolveInsights.ts:97-100` (`notify()` after every single step), `:169-182`.
- Each step runs `computeFacts` and then fires `nact-insights`. That re-renders the entire `SolvePageInner` tree (TrainerPanel, the recent list, and the expanded table when it is open, which calls `recordFluency` per row without memoising, `SolvePage.tsx:1052`). It also re-runs `buildBaselines` + `judgeSolve` (3–10 ms over 600 facts, measured in `perf.ts`) in every mounted hook (`SolvePage`, `SolveFeedback`).
- With up to 200 steps per prime this adds up to seconds of render work just after mount, against manual check 1 ("no jank"). The work is also done twice: right after a solve, the same record is judged in both `SolveFeedback` and `SolvePage`.
- Fix: move the focus card's hook into a small child component (for example a `SessionFocusSlot`). Combine notifications: notify when the queue empties, or at most every ~500 ms or every 20 steps. Optionally keep the last judgement per record in a small cache keyed by `(record.id, version)`.

### S6. The tests don't cover the glue code, and some of them can't fail
- No tests at all for:
  - `primeInsights` / `addSolveInsights` / `setBackfillPaused`: eligibility for Custom Scrambles and move-count-only sessions, pruning, stale `stagesVersion`, pause and resume, `pending`;
  - `insightDrill.resolveDrill`: null cases, the disabled cross, labels;
  - `SolveReplay.playRange`: cancelling on a manual seek or pause, restoring rate and markers.
  These are exactly where S1, S2 and S4 live.
- Tests that can't fail:
  - `baselines.test.ts` "never the solve itself, nor later ones": the test filters `earlier` itself before calling `buildBaselines`, which doesn't filter by time. It can't fail. Test the exclusion through `judgeSolve` / `buildVerdict` with the judged solve and a later one inside `earlier`.
  - "a case keeps its newest 20": all 30 copies are identical, so it only checks `n === 20`, not *which* 20. Give the copies different `lookMs`.
- Missing cases worth adding:
  - OLL skip, PLL skip with only an AUF, and an LL skip through `candidates`, `stageTones` and the baselines;
  - an AUF fumble on the AUF of a PLL skip;
  - a Roux or LBL record through the engine (`edge.ts` shows it runs, but nothing checks it);
  - a store entry that parses but is malformed;
  - a timeline fold where pins and blocks fall inside the folded unit;
  - a streak chain that mixes in other populations or a DNF.

---

## Nits

- **N1. Ghost ticks on a folded axis (reported deviation).** `src/logic/insights/timelineModel.ts:176`. The ticks sit at `ms / maxMs` while the blocks after the fold point are compressed, so on a folded Solve-page strip the "usual" ticks for later groups no longer line up with the bar's time scale. The reference defines no x for ghosts, and folds happen only on slow solves, so this is acceptable. Consider hiding the ghost rail when `fold` is set, or mapping the ticks through `shown()`.
- **N2. Pins that are far apart can be raised.** `src/components/SolveTimeline.tsx:110-116`. Pins come in `verdict.bad` order, not in x order, and the crowding test uses a signed `px - lastPx`. A pin to the *left* of the previous one, for example ② at x = 0.1 after ① at x = 0.8, always counts as crowded and is raised. Sort by x, or use `Math.abs`.
- **N3. PB in the modal: an orange pin ① has no numbered card.** `SolveAnalysis.tsx:427` builds the timeline with pins, but `VerdictCards.tsx:134` renders that item as a neutral "Next:" with no number. `SolveFeedback` strips pins and item ids on a PB (`SolveFeedback.tsx:92`); do the same in the modal. Related: the "Show n more" extra cards are numbered 4, 5… with orange circles but have no pins.
- **N4. A shared solve can write to localStorage.** `SolveAnalysis.tsx:435-443`. Changing the level in a shared, read-only view writes `nact_analysis_level`. Spec §6.3 and manual check 13 say a share link writes nothing. When `readOnly`, keep the choice in state only.
- **N5. Facts are computed for move-count-only solves that never show them.** `SolvePage.tsx:711` / `useSolveInsights.ts:124-131`. `addSolveInsights` runs `computeFacts` (10–50 ms) and caches the result for move-count-only and Custom Scrambles solves too, which takes quota (see M1). The move-count-only case is pure waste, because no insight is ever shown for it (reported deviation). Skip it when the session is `moveCountOnly`.
- **N6. Scorecard unit rows don't add up to the solve time with a manual stop.** `StageScorecard.tsx:139-148`. Only the Solve row includes `idle.other`, which holds the stop tail and any moves outside every unit. With a spacebar or timer stop, Cross + pairs + OLL + PLL is short of the solve time by the tail. Spec 5.3 says "the Total column sums to the solve time". Add a quiet "Start / stop" row when `other > 0`, or change the claim.
- **N7. Spec level, same in the reference: a PLL skip with only an AUF counts as PLL.** `facts.ts:347-349` (the `pll` unit = `pll` + `auf`) and `verdict.ts:318-338`. With a PLL skip the `pll` unit is just the AUF. It counts as a PLL sample (pulling the PLL median down, and putting the AUF look into `pll_recog`), and it can earn "✓ Fast PLL / PLL 0.40 s", which is luck. Flag this for the spec owner, for example to exclude units whose case is `skip` from stage goods and from the group baseline.
- **N8. The backfill keeps going after the Solve page closes.** `SolvePage.tsx:739` (`setBackfillPaused(false)` on unmount). The remaining queue then runs on other pages, including during trainer attempts, which `setBackfillPaused` never covers. Clear the queue, or keep the backfill paused, on unmount.
- **N9. Store robustness.** `insightStore.ts:224-226` checks only `v` on each entry. An entry that parses but has the wrong shape (for example without `units`) would throw in `buildBaselines` during render. After a quota failure, every later flush tries the full write and the half again; spec says "give up silently". Set a `storageDisabled` flag after the second failure and stop writing.
- **N10. The focus card's Train is hidden for cross topics (reported deviation).** `SolvePage.tsx:743-746` passes `null` solver facts, so a cross drill is always disabled and the button is hidden. That is acceptable for v1, but `cross_pause`, the most likely focus topic for beginners, can then never be trained from the card.

---

## The reported deviations

| Deviation | Verdict |
|---|---|
| `computeFacts` → null for `unknown` / no moves | OK — the spec itself says "return null in the app". |
| `addSolveInsights` returns `SolveFacts \| null` | OK. |
| `judgeSolve` added (verdict + cut items) | OK — `buildVerdict` wraps it and its output matches `expected.json`. |
| `SolveReplayRef.seekTo` | OK — needed for `initialFocus`; it ends a running loop first. Checked against `cube-player`: `seek()` fires no `pause`, and `load()` is synchronous, so parking the replay on open works. |
| `flushFacts` / `reloadFacts` | OK as helpers. `reloadFacts` drops a pending write; keep it for tests. |
| Ghost ticks at unfolded ms / maxMs | Acceptable, see N1. |
| Pin number = position in `verdict.bad` | Matches spec 4.10. Row and pin numbers agree on the Solve page; see N3 for the modal on a PB. |
| Focus card's Train hidden for cross | Acceptable, see N10. |
| Move-count-only solves get no insights | Matches spec 5.1 / 5.3; facts are still computed, see N5. |

## Checked and fine

- **Budget arithmetic:** `turning + mistakes + Σ idle = timeMs` and `look + pause + turn + mistake = total` hold for all 18 fixture facts. They also hold for Roux, LBL, a negative gap and a first move at −50 ms (`edge.ts`). The Solve row of the scorecard adds up.
- **Engine:**
  - `facts.ts`, `baselines.ts` and `verdict.ts` follow the reference line for line: precedence broken > AUF > undo, the slice caveat, thresholds, caps, PB cap, streak walk with the 30-minute gap, `show` row / repeat / focus, headline order.
  - Baselines use only solves that ended before the judged one, exclude DNF and other populations, and use a 50-solve window and 20 per case.
- **No NaN** for tiny samples, 0-move stages, skips or a baseline of n < 5: every division has a floor or a `max(1, …)`, and `edge.ts` found no non-finite numbers.
- **RAW indexing:** boundaries, mistakes, replay ranges, `renderMoves` (`displayItems` is inclusive, as before) and `seekToStage` all use raw indices. `playRange` works in ms.
- **Frames:** `useSolverFacts` keeps the old cross-distance call with `frame: frameForBottom(face)` exactly. `insightDrill` passes `caseState` and `bottom` as `practiseFor` did. No analyser, `planPairs` or xcross call in the solve flow or the modal.
- **Tier 1:** after `saveSolve`, only `computeFacts` runs (s13 cold 49.6 ms in Bun on the desktop, then about 10 ms) plus the judgement (3–10 ms over 600 facts). No storage read on that path, because the store was loaded when the page primed.
- **Analyze page:** each effect is gated by `activated`. Tabs that aren't activated show no number or spinner. A new scramble resets `activated` to the tab shown. `defaultCrossColours` matches the spec.
- **Regressions:** history clicks and the expanded table clear the focus and open the modal. "Explore this scramble" still calls `openAnalyze`. A share link computes facts in memory only and writes nothing to the insight store (apart from N4).
- **React:** hooks are called unconditionally; memo dependencies are correct; the async work in `useSolverFacts` checks `cancelled` before setting state; the `SolveReplay` listeners are removed on unmount.
