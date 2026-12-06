# 08 — Final review

The final pass over the uncommitted `solve-analysis-v2` worktree. It checks `07-fix-round.md` against the code, the integration of the pair efficiency compute (second engineer) with the UI, how consistent the interface is, and the risks to user data.

No browser and no build were run. Verification after the fixes below:
- `bunx tsc --noEmit -p .`: clean.
- `bun test` on `solveStore`, `insightStore` and `useSolveInsights`: 24 pass.

Line numbers are those after the fixes.

## Summary

| Severity | Fixed | Open |
|---|---|---|
| Must | 3 | 0 |
| Should | 4 | 3 |
| Nit | 2 | 7 |

## 1. Did the fix round do what 07 claims?

Spot checks of 07's claims:

| Claim | Verdict |
|---|---|
| Storage: `solveStore` clears the insight cache before it drops any solve; the cache is capped (`MAX_CHARS` 300 000, newest first, two-failure give-up) | **True**, with one gap (S1 below, fixed). `insightStore.ts:110-150`, `solveStore.ts:117-126`. |
| Skips: no praise, no baseline pollution, PB headline | **True.** `isSkip` / `usable` / `groupOf().ok` keep skips out of unit, group and idle baselines, out of `stageTones`, and out of the `stage:*` ✓ (`baselines.ts:46-59`, `verdict.ts:411-413`). The PB headline carries `withSkip` (`verdict.ts:625`). Small gap: N7. |
| Timeline: stage colours, deltas and totals | **Partly true.** The stage fills, the tints, the hatching, the slow/fast bar and "1.84 ▲+0.57" are all there. But a narrow group dropped its *time* and kept the delta, which goes against user item 3 ("the time takes priority over hiding"). M2, fixed. |
| Replay orientation and free rotation | **True in code** (`SolveReplay.tsx` `replayHold`, capture-phase drag, double-click reset). It goes through `frameForBottom` via `crossDownFrame`. Free rotation is still unchecked by hand, as 07 says. N8. |
| Held letters | **Partly true.** The verdict texts use `heldName`. But the modal's move lists (the expanded scorecard rows and "Solve moves") still showed the raw cube letters, right under the note "Moves are lettered with the cross on the bottom." M3, fixed. |
| M4 top-layer search rule | **True.** `facts.ts:346-367`: an outer top-layer X … X' with a closing gap ≥ `TOP_MISTURN_MS` is peeled off as searching; a misturn under 250 ms stays an undo. Covered by `facts.test.ts:230-246`. |

## 2. Integration of the two parallel parts

### M1 — fixed: `useSolverFacts` could stay "loading" forever
`src/hooks/useSolverFacts.ts:63, 106`
- If the worker rejected the cross `stageDistance`, the `.catch(() => undefined)` never settled the cache. The hook then returned `null` for that solve for the rest of the sitting.
  - The scorecard pulsed "(opt …)" forever.
  - The cross Train button stayed disabled ("Working out this cross's optimal length…").
  - Any pair result already computed was hidden, because the whole result is gated on the cross.
- A pair failure set `pairEfficiencyError`, but `pairEfficiency` stayed `null`. No consumer reads the error, so the shimmer pulsed forever there too.
- **Fix:**
  - a failed cross now settles as `{ v }`, with no cross length;
  - on a pair error, `pairEfficiency` is `[]` (no cells, no items), and the error stays on the result;
  - the doc comment was updated.

### Stale results when the solve changes: no bug in the hook, one hardening fix (S2)
- Both caches are keyed by `record.id`, plus the cross face and the F2L ranges, and are read at render time by the current key. A late promise only writes its own key, and `cancelled` only guards `setState`. The previous solve's result cannot land on the next one.
- `useSolveInsights` computes `facts` synchronously from `record`, so facts and pairs always come from the same solve. `pairMovesItems` and the scorecard read the same `facts` and the same `pairEfficiency` in one render.
- **S2, fixed** (`src/pages/SolvePage.tsx:1169`): `SolveAnalysis` was not keyed. A record change kept the previous solve's state for one render: `healed` boundaries, `selectedId`, `openUnit`, `mode`. That render could call `useSolverFacts(newRecord, oldHealedBoundaries, …)`.
  - The impact was small: only the cross face is read from the boundaries, and there is no in-modal solve switch today.
  - It now has `key={analysisRecord.id}`. Moving a solve to another session keeps the same id, so the modal is not remounted.

### Move counts: consistent
`PairEfficiency.movesUsed` is `UnitFacts.moves` from the same `facts` object the scorecard's Moves cell shows (`pairEfficiency.ts:195`). The cache key includes the unit ranges, so a healed solve gets fresh numbers.

### Prewarm and scrambles in the shared worker (S3, fixed)
- The worker is one thread with FIFO messages (`cubecore/solve/client.js`, `worker.js`).
- The first scramble is queued at t=0 (`prepareScrambles`). The prewarm comes at ≥ 6 s plus idle, so it never delays the first scramble.
- It could delay these by the whole table build (~1 s on a desktop, "a few seconds" on a phone) when they land in that window:
  - the background refill of the *next* scramble;
  - the first solve's cross-optimal.
- The prewarm also rebuilt the tables on every visit, because a `stageDistance` call never reads the IndexedDB table store.
- **Fix** (`src/services/pairEfficiencySolver.ts:63`): the prewarm now calls `warmUp(pairSolverStages())`.
  - `warmUp` goes through `preloadStageTables`, so later visits load the tables from IndexedDB (9 × 331 776 bytes ≈ 3 MB).
  - Between its tables, the worker's `await`s let other requests run (a scramble, a cross length). No request waits for the whole build any more.
  - The tables are keyed by piece identity, so the four-slot stage covers every `pairStage(done, slot)`.
  - Not measured in a browser (no browser was allowed in this pass).

### S4 — open: "cache with the facts (version bump)" was not done
- `useSolverFacts` keeps both results in memory only ("never stored"), and `SOLVER_FACTS_VERSION` is unused for storage. User item 5 asked to cache them with the facts.
- Warm, the compute is under 1 ms per pair, so this mainly costs worker time on each reload. Persisting would add about 300 B per solve to a quota-bound key.
- **Recommendation:** leave it in memory and update the spec, or add an optional `pairs` field to `SolveFacts` under the existing cap.

### Nits, open
- N1: `pairErrors` is never cleared, so a failed solve is not retried until reload. This contradicts the comment "a later open may try again" (`pairEfficiencySolver.ts:46`).
- N2: the cold-start cost was not measured in a browser; only Bun's 0.9 s figure exists.

## 3. Consistency of the interface

- **Pins and numbering match.**
  - Solve page: `BadRow n = i + 1`.
  - Modal: `n = i + 1` for `i < verdict.bad.length`, with no number past the caps.
  - Timeline pins: `n = i + 1` over `verdict.bad`.
  - Late items have neither a pin nor a number in either place.
- **Colours** are the same tokens everywhere (`--insight-fast` lime, `--insight-slow` orange): rows, cards, the focus card, the scorecard and the timeline.

| # | Status | Finding |
|---|---|---|
| S5 | **open** | Late `pair:moves` items look different in the two places. Solve page (`SolveFeedback.tsx:188-196`): a grey "+" marker, the title, the *phrase* ("4 extra moves in pair 2"), "· n more", and no seconds. Modal (`VerdictCards.tsx:143`): a full card with "+0.62 s" in orange and the evidence. On a PB the modal passes `neutral={pb}`, so *every* late card says "Next:" next to the verdict's own "Next:". Suggestion: drop "Next:" from late cards on a PB, and show the grey seconds on the Solve-page line. |
| N3 | open | Solve page ✓/✗ rows show "−0.52" / "+0.52" without " s"; the modal shows "−0.52 s" (`SolveFeedback.tsx:66, 93` vs `VerdictCards.tsx:45, 83`). 07 marks UX nit 2 (" s") as done. |
| N4 | open | The focus card's button says "Train" (`SessionFocusCard.tsx:43`); the modal says "Train · <label>" for the same drill (`resolveDrill().label`). |
| N5 | open | The Solve page's focus line reads "N solves in a row, X s this solve"; the card reads "N solves in a row · X s this solve". |
| N6 | **fixed** | `SolveFeedback`'s header said "no solver"; it now names the late pair line. The `style.css` comment said "sky / orange"; it now says "lime / orange". |

## 4. User data

- `solveStore.writeSolvesWithQuotaFallback`:
  - **S1, fixed** (`solveStore.ts:117-126`): the cache was cleared only if its key was already in storage. A debounced cache write (1 s, up to 300 000 characters) that was still *pending* survived the quota error. The loop then dropped the oldest 10 % of solves, and a second later the cache wrote itself into the freed room. Now the first quota error always calls `clearStoredFacts()`, which cancels the timer and disables cache writes for the sitting. It retries at once only if the key was there. Existing test still green.
- `insightStore`:
  - validated on load (version, stages, algs fingerprint, shape);
  - every write in try/catch;
  - halves once, then disables itself and removes its key;
  - never part of a backup. No risk to solves.
- `patchSolve` / `patchSolves`:
  - unchanged in behaviour;
  - the stage heal now only adds an event dispatch;
  - the modal's self-heal `patchSolve` is pre-existing and skipped for `readOnly`.
- No new migration touches `nact_solves`. `INSIGHTS_VERSION` 2 drops the old cache whole, which is safe because it is only a cache.
- `nact_analysis_level` is the only new user-preference key; a shared solve never writes it.

## Other findings

| # | Status | Finding |
|---|---|---|
| M2 | **fixed** | `SolveTimeline.tsx:96-102, 128`: on a narrow group the time now stays, the difference shrinks to its arrow ("1.84 ▲"), and the label has a tooltip with both ("1.84 ▲+0.57"). User item 3. |
| M3 | **fixed** | `SolveAnalysis.tsx:362-368`: without recorded rotations, the move tokens are lettered with the cross on the bottom (`crossDownFrame` + `heldLetter`), as the verdict texts and the note at `:695` already said. The mapping is one-to-one and keeps the raw indices, so collapsing runs and framing the current move are unchanged. Roux (no cross face) keeps its raw letters. |
| S6 | open | The replay's own move readout (`SolveReplay.tsx:276`, `plainTokens`) still uses the raw letters, while the cube is now drawn cross-down. Mapping the tokens the same way before `playbackItems` would align it; check that the player's move labels come from those items. |
| N7 | open | `verdict.ts:635-640`: the "mixed" and "bad" headlines ("1.9 s under your usual — but …") do not add `withSkip`; the PB, good and normal ones do. This is allowed by item 1 ("may"), but uneven. |
| N8 | open | Free rotation of the replay and the cross-down hold have still not been checked by hand on a phone (touch: pointer capture plus `stopPropagation` in the capture phase). |
| N9 | open | A pair whose case is not recognised (a piece stuck in another slot) has no Train link, because `caseId` is null (`pairMovesItems.ts:48`). This is acceptable, but an F2L-slot trainer drill from the pair's start (as `insightDrill` already does for pair mistakes) would fit. |

## Fixed in this pass (files)
- `src/hooks/useSolverFacts.ts`: a failed cross settles; a pair error gives `[]`.
- `src/components/SolveTimeline.tsx`: time first on narrow groups, plus a tooltip.
- `src/components/SolveAnalysis.tsx`: held letters in the move lists.
- `src/services/solveStore.ts`: the cache is always disabled on the first quota error.
- `src/pages/SolvePage.tsx`: `key` on `SolveAnalysis`.
- `src/services/pairEfficiencySolver.ts`: the prewarm through `warmUp` (IndexedDB, interleaved).
- `src/components/SolveFeedback.tsx`, `src/style.css`: comments.

## Follow-up: the open items closed (desktop only)

The coordinator asked for the open items to be fixed. No browser and no build were run.
- `bunx tsc --noEmit -p .`: clean.
- `bun test` (full suite, once): **420 pass**, 0 fail, 36 files. That is 419 plus the new stored-pairs test.

| Item | Status | What changed |
|---|---|---|
| S5: late `pair:moves` items | **fixed** | **Solve page** (`SolveFeedback.tsx`): late items are now ✗ rows after the verdict's own rows, in the same column. Each row has an empty slot where the number would be, the title, and "+0.62 s" in orange. It is clickable and opens the analysis at that item. There is no pin; the phrase line and "· n more" are gone. **Modal** (`VerdictCards.tsx`): unnumbered cards with Show me and Train, as before. **PB, both places:** only the first verdict ✗ says "Next:". Every other ✗, late items included, is gray with no label, so a PB shows no orange (`BadCard` has a new `muted` prop; `BadRow` shows "Next:" only for `n === 1`). |
| S6: the replay's move readout | **no change needed** (the S6 finding was wrong) | `<cube-player>` shows no move letters of its own: its template has only the progress bar, the stage labels with move *counts*, and the controls. Its readout is `onCurrent` framing the modal's move lists, and those already use held letters (M3). Its recording must keep the physical moves, because the moves it applies come from those tokens; relettering them would turn the wrong faces. |
| N3: " s" | **fixed** | Solve-page rows now read "−0.52 s" and "+0.52 s", as in the modal. |
| N4: Train label | **fixed** | The focus card uses the modal's convention, `resolveDrill().label` ("Train · this cross", "Train · F2L 7", …), through a new `trainLabel` prop. |
| N5: focus wording | **fixed** | The Solve page's focus line now reads "N solves in a row · X s this solve", like the card. |
| N7: skip in the headlines | **fixed** | `verdict.ts`: the "mixed" and both "bad" headlines now add `withSkip`, like the PB, good and normal ones, e.g. "Fast F2L, with a PLL skip — but …" and "1.9 s under your usual, with a PLL skip — but …". |
| S4: pair results stored | **fixed** | See the details below. |
| N1: a failed pair computation is never retried | **fixed** | `useSolverFacts`: a key that failed on an earlier open is tried once more the next time a view of that solve mounts (the Solve page feedback or the modal), then left alone (`pairRetried`). While it fails, `pairEfficiency` is `[]`. |
| N8: free rotation by hand | open | Needs a browser. Out of scope here. |
| N9: no Train for an unrecognised pair | open | Unchanged: no case, no case drill. |

### Pair results stored with the cached facts (S4)
- **The field:** `SolveFacts.pairs?: { key, list: PairEfficiency[] }` (`types.ts`). It is optional, so the format did not need a version bump:
  - an older cache entry simply lacks it, and older code ignores it;
  - bumping `INSIGHTS_VERSION` would only have thrown away everyone's cache and invalidated the v2 fixtures.
- **Versioning:** the pair numbers' own version is in the key: `pairEfficiencyKey` now starts with `p${PAIRS_VERSION}` (`pairEfficiencySolver.ts`). The key also names the F2L ranges and the cross face, so stored results go stale on a heal or a pair-logic change and are worked out again.
- **The write:** when a pair computation finishes, `insightStore.attachPairs(id, …)` copies the result into the facts and schedules the usual debounced write.
  - It writes only if the solve's facts are cached; a shared or stale-detection solve's facts are never stored.
  - The size cap still applies: `newestWithin` measures each entry's JSON, pairs included (about 0.8 K extra per solve that has them).
- **The read:** `cachedPairEfficiency(key, facts)` falls back to the stored list when the key matches, so after a reload the cells and items appear without a worker call.
- **Load validation:** a malformed `pairs` is dropped and the facts are kept.
- **Test:** `insightStore.test.ts`, "pair efficiency is kept with cached facts…".

### Files changed in this follow-up
`src/components/SolveFeedback.tsx`, `src/components/analysis/VerdictCards.tsx`, `src/components/SessionFocusCard.tsx`, `src/logic/insights/verdict.ts`, `src/logic/insights/types.ts`, `src/services/insightStore.ts` (+ test), `src/services/pairEfficiencySolver.ts`, `src/hooks/useSolverFacts.ts`.
