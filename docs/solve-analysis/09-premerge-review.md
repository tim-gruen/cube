# 09 — Pre-merge review (solve-analysis-v2)

This review covers the uncommitted `solve-analysis-v2` worktree on top of `main` (4bdeb45). It was a read-only review with no browser.
- `bun test`: 478 pass, 0 fail (42 files).
- `bunx tsc --noEmit -p .`: clean.

The findings come from reading the code. Every one below names the input that triggers it. Anything I could not substantiate was dropped.

## Verdict

- **No data-loss or crash blockers found.** The ~165 existing solves will load and analyse.
  - Old records without `stagesVersion`, `rotations`, `startRotation`, `hasOrientationTrack` or `pairs` are handled with `?? []` or null, and are healed in memory (`currentBoundaries`).
  - Every `computeFacts` call is inside try/catch (`useSolveInsights.factsOf`).
  - No division by MAD: thresholds are `max(k·MAD, floor)`.
  - An empty baseline gives n = 0, which the `MIN_SAMPLES` checks gate.
  - `isDNF` is always false today and there is no +2, so the DNF/penalty paths cannot be reached.
- **One must-fix before merge:** A1, a perf issue in the live solve loop.
- **The other items are should-fix.** They show wrong feedback on fairly common solves (xcross, a PLL skip with an AUF), or harden the new Merge path.

## Part A — Findings

### Must fix before merge

#### A1 — Medium (perf, live solve loop): the Session focus slot re-renders and rescans the backfill queue every animation frame
- **Where:**
  - `src/pages/SolvePage.tsx:983`: `<SessionFocusSlot newest=… />`, rendered inside `SolvePageInner`, which `useAnimationTimer` (`:570`, `:582`) re-renders every frame while a solve is timed or inspected.
  - `src/components/SessionFocusCard.tsx:53-54`: not memoized, and calls `useSolveInsights(newest)`.
  - `src/hooks/useSolveInsights.ts:272`: `pending = queue.some(q => … populationOf(q, boundariesOf(q)) …)`. This is not memoized.
- **Scenario:** the backfill is paused during a solve (`setBackfillPaused`), so `queue` stays full (up to `BACKFILL_LIMIT` = 130). That gives about 60 × 130 `populationOf` / `boundariesOf` calls a second, for the whole solve, on the path that draws the timer. The same happens to `SolveFeedback` and its full `SolveTimeline` (`SolvePage.tsx:914`, inline `onPick` arrow) while the previous summary stays up through inspection. That is the case with a spacebar or stackmat start and no scrambling move, because `holdingLastResult` stays true.
- **Fix:**
  - `React.memo` both `SessionFocusSlot` and `SolveFeedback`.
  - `useCallback` the `onPick`.
  - Compute `pending` in a `useMemo` keyed on `v` and `facts`, or keep a per-population pending count in the module.

### Should fix (wrong feedback / hardening)

#### A2 — Medium-high (wrong verdict): an xcross gives a false "slow cross" ✗ and pollutes the cross baseline
- **Where:** `logic/insights/facts.ts:173-205` builds the units.
  - When the `cross` and `f2l-1` boundaries share a `moveIndex`, `f2l-1` gets `startMove = null` and `reached = true`.
  - `baselines.ts:55` (`isSkip`) then makes it a "skip".
  - `baselines.ts:65` (`groupOf().ok` false) drops the F2L group, `f2l_between` and `f2l_inside` from that solve's verdict and from every baseline.
  - The cross unit holds the cross plus the first pair, so `verdict.ts` (stage tones, about :504-547) calls it a slow cross. It also goes into the cross median and pushes the median up.
- **Trigger:** any xcross, or a pair that happens to be solved by the last cross move. Nothing under `insights/` knows about xcross; only `SolverFacts.xcross` exists.
- **Fix:** when the two boundaries are equal, mark the cross unit `xcross`. Leave it out of the cross baseline and cross tone, or compare it with cross + f2l-1 of other solves.

#### A3 — Medium (wrong verdict): a PLL skip that needs an AUF gets a false "Final AUF" ✗
- **Where:**
  - `facts.ts:413`: in the skip branch, `post.turns = rawMoves`.
  - `facts.ts:146` (`aufGaps`) includes the look gap, so `post.costMs` contains the time spent seeing that PLL is solved.
  - It is compared with `b.auf.end` (`baselines.ts:157-158`), the median of normal final-AUF waits (about 0–100 ms).
  - The verdict's `auf:end` item (`verdict.ts:422-452`) then fires: "Final AUF 0.62 s … extra on the final AUF".
  - These skip costs also go into the `end` sample.
- **Trigger:** OLL leaves PLL solved, the user pauses about 0.5 s to notice, then turns U. That is about 1 in 72 solves × 3/4.
- **Fix:** leave skip units (`u.case?.name === "skip"`) out of the `end` sample and the `auf:end` item, or keep the look gap out of `post.costMs`. A skip already has its neutral headline mention.

#### A4 — Medium (perf): `timings` is rebuilt every render of `SolveAnalysis`, so the replay re-runs its focus and segments effects on each move
- **Where:**
  - `src/components/SolveAnalysis.tsx:~470`: `const timings = computeStageTimings(...)` has no `useMemo`.
  - It is passed as `moveCountOnly ? [] : timings` (about :822), a new array every render.
  - In `src/components/SolveReplay.tsx`, the effect at about :600 resets `player.segments` and the effect at about :630 runs `refreshFocus(true)` and re-assigns `mask`. Both have `timings` in their deps.
- **Scenario:** during playback or scrubbing, `onCurrent → setCurrent` re-renders the modal on every move, and a backfill notify fires every 500 ms. Each render re-assigns the player's segments and mask, so the player can stutter or reset its focus.
- **Fix:** `useMemo` `timings`, `cases` and `ownCases` on `[method, boundaries, record.moves]`. Use a module-level `EMPTY` array instead of `[]`.

#### A5 — Medium (wrong drawing): the timeline draws undos differently from what the facts count
- **Where:**
  - `logic/insights/timelineModel.ts:114-122` marks only `toMove` as `"all"` (mistake), and `fromMove` as `"turn"`.
  - `facts.ts` (about :491) counts every gap from `fromMove + 1` to `toMove` as mistake time.
- **Trigger:** an undo longer than two moves, e.g. `R U U' R'` in F2L. The middle gaps are in `mistakesMs` but drawn as turning or waiting. Their waits can even be tagged with the `f2l_inside` ✗ pin.
- **Fix:** mark `fromMove + 1 … toMove` as `"all"` for undos too, as the non-undo loop just above already does.

#### A6 — Low-medium (data safety, new Merge path): a malformed solve in a merged file can make `getSolves()` throw everywhere
- **Where:**
  - `src/logic/backupMerge.ts:50` accepts any object with a string `id`.
  - `SettingsPage.mergeData` writes it straight into `nact_solves`.
  - `solveStore.hydrateSolve` (`solveStore.ts:67`, `:77`) then calls `stored.moves.map` and `stored.scramble.trim()` without a guard.
  - `readJson` only catches parse errors, so one record without `moves` or `scramble` makes every `getSolves()` throw. The Solve page, Stats and Analysis all break until the key is fixed by hand.
- **Trigger:** a hand-edited or foreign JSON file, or a backup from a very early build. Files exported by this app are fine.
- **Fix:** in `mergeBackup`, keep only solves with `Array.isArray(moves)`, `typeof scramble === "string"` and `typeof timeMs === "number"`, and report them as "skipped (invalid)". Consider making `hydrateSolve` tolerant too (`moves ?? []`, `scramble ?? ""`).
- **Also:** on `QuotaExceededError`, the merge fails without first freeing the insight cache (up to 300 K chars). `writeSolvesWithQuotaFallback` does free it. Call `clearStoredFacts()` and retry once before reporting "not enough storage".

#### A7 — Low-medium (wrong PB): the all-time best counts solves without moves, under a different population key
- **Where:** `src/hooks/useSolveInsights.ts:159-165` (`primeInsights`).
  - The `times` loop does not filter `s.moves.length > 0`; the backfill queue does, at :168.
  - The loop also uses `boundariesOf(s)`, the stored boundaries. The facts use `currentBoundaries(s)`.
- **Trigger:** a spacebar or stackmat solve with no cube moves (`cfop = []`) lands in the "…|manual" population and can set the PB bar for cube solves started with the spacebar, which suppresses a real "New best".
- **Fix:** filter `s.moves.length > 0` and use `populationOf(s, currentBoundaries(s))`.

#### A8 — Low (wrong attribution): a rotation is assigned to a gap by time instead of by `RotationRecord.after`
- **Where:** `facts.ts:435`, `const j = t.findIndex((x) => x >= s.toMs)`.
- **Trigger:** the gyro's rotation ends just after the next move started. For example, moves at 900, 1350 and 1500 ms and a y with `fromMs` 1000 / `toMs` 1400 give `j = 2` instead of 1. Overlap is then 50 ms instead of about 350 ms, and the regrip can move to the wrong gap or unit. `rotations.ts` `MATCH_MS = 400` shows the two clocks really do disagree by that much.
- **Fix:** use `s.after` (already on `RotationSpan`). Fall back to the time lookup only when it is out of range.

#### A9 — Low (storage hygiene): IndexedDB export and load use two transactions
- **Where:** `src/services/orientationTracks.ts:allOrientationTracks` (about :78-90) reads `getAllKeys()` and `getAll()` in two separate `withStore` transactions.
- **Trigger:** a put or delete between the two reads, e.g. a solve saved while the tracks load at startup, or an export racing a delete.
  - If the lengths differ, it silently returns `{}`. The export then has no tracks, and `solveTracks` treats every gyro solve as having no track for the sitting.
  - One delete plus one put keeps the lengths equal but shifts them, so tracks get attached to the wrong solve ids, and the export carries that.
- **Fix:** issue both requests in one transaction, or use a cursor.

#### A10 — Low (race): `resetSolveTracks` during an in-flight load is undone
- **Where:** `src/services/solveTracks.ts:37-52` and `:73-79`.
- **Trigger:** an import, merge or "Clear history" while `allOrientationTracks()` is still pending. The old promise then sets `encoded` to the stale map.
  - Imported gyro solves look track-less.
  - Their facts can be cached without `rotation`. The `factsOf` guard `spans && !hit.rotation` re-computes them later, so it self-heals on reload.
- **Fix:** add a generation counter and ignore a stale resolve.

#### A11 — Low (bloat / CPU): the cache cap is smaller than the backfill window
- **Where:**
  - `insightStore.MAX_CHARS` is 300 000.
  - Facts are about 2.1 K, plus about 0.8 K with `pairs` (08-final-review), so about 100 solves fit.
  - `BACKFILL_LIMIT` is 130 (`useSolveInsights.ts:55`).
- **Effect:** solves 100–130 are recomputed and re-evicted every sitting, and their pair-efficiency worker jobs re-run when opened. No data risk.
- **Fix:** set `BACKFILL_LIMIT` to about 90, or drop `pairs` before the size cut for the oldest entries.

#### A12 — Low (storage hygiene): orphan tracks
- **Import of an older backup:** a backup made before this branch overwrites records with ones that lack `hasOrientationTrack`. Their IndexedDB tracks survive the prune (the ids still exist), but `deleteSolve` only deletes a track when the flag is set (`solveStore.ts:185`), so the tracks are never deleted.
- **Quota "not saved":** when the quota branch refuses to save a solve (`solveStore.ts:129-135`), the solve's track was already written (`SolvePage.tsx:718`).
- **Fix:** delete tracks unconditionally by id (deleting a missing key is cheap). Optionally prune orphans in `primeInsights`.

#### A13 — Low (wrong order on old data): records with a page-clock `endedAt`
- **Which records:** those saved before 825ebae have `endedAt < 1e12`.
- **Where:** `verdict.ts` (streaks and the 30-minute sitting, about :593-622) and `baselines.ts:119` order by `endedAt`. Among these records, "earlier" and the baseline window mix up solves from different page loads.
- **Merge:** `backupMerge` also sorts them to the front. That is fine for quota eviction, but they lose their relative order with dated solves.
- **Fix:** leave records with `endedAt < 1e12` out of "earlier" and streak logic, or order them by array index.

#### A14 — Low (UX bugs)
- **AnalyzePage, stuck on empty results:** `AnalyzePage.tsx:245`, `if (draft !== scramble) resetFor(method)`. A draft that differs only by whitespace clears the results, but `valid` (trimmed) does not change, so no effect recomputes. The tab shows empty lines with no spinner. Compare `draft.trim() !== scramble.trim()`.
- **Escape while a step compare is open:** `SolveAnalysis.tsx:~679` closes the whole modal. It should close the compare first.
- **Move-count-only sessions:** `SolveFeedback.tsx:124` still runs `useSolverFacts`, which sends a cross `stageDistance` job to the shared worker after each solve. Skip it when `moveCountOnly`.
- **Decoded track samples:** `samplesCache` keeps them for every backfilled gyro solve for the app's lifetime, a few MB. Cache the samples only for the replay (`trackOf` from `useSolveTrack`).

#### A15 — Judgement calls
- **Rotation budget, worst-pair lookup:** `verdict.ts:278-279`. The `f2l_between` worst-pair pin can point at a gap whose wait was a regrip, because `longest()` excludes `rotatedAt` but this lookup does not.
- **Case baselines:** OLL/PLL cases use their own baseline from n = 3 with confidence "high" (`verdict.ts:380-382`). "Medium" below about 8 samples would be more honest.
- **Budget overshoot:** `facts.ts:488` clamps `idle.other` at 0. When the last move is after `timeMs` (shared solves round move times to 10 ms in `shareLink.ts:173`), the parts add up to slightly more than `timeMs`: up to about 5 ms, cosmetic.

### Checked and fine
- **`solveStore` quota fallback:**
  - the insight cache is cleared and disabled before any solve is dropped;
  - dropped solves' tracks are deleted, and the slice indices are correct;
  - `patchSolves` re-reads storage, so the stage heal cannot overwrite a solve saved meanwhile;
  - the stage heal's event re-primes the insights.
- **`insightStore`:**
  - versioned by insights, stages and algorithm fingerprint;
  - shape-validated on load;
  - every write is in try/catch;
  - its key `nact_solve_insights` does **not** match the export prefix `nact_solves`, so it is not in backups, as documented.
- **Orientation tracks:**
  - kept off `nact_solves`;
  - bounded by solve length at 20 Hz;
  - a missing or unreadable track becomes `null`, and the Gyro toggle is hidden;
  - the backup key `nact_orientation_tracks` matches no localStorage prefix, so import does not write it to localStorage.
- **React:**
  - listeners, rAF loops, timers and workers all have cleanups;
  - async results guard against unmount;
  - `SolveAnalysis` is keyed by record id;
  - `useOrientationTrack` unsubscribes and checks the timer start;
  - `dragGuard` releases on pointerup, pointercancel and blur;
  - StepCompare's capture-phase keys stop Space from arming the timer.
- **Budget arithmetic:** turning + mistakes + Σidle equals the solve time for every gap, including the rotation split and negative gaps. The one exception is the clamp in A15.

## Part B — What to improve next

These are ranked by value to a ~14 s CFOP solver on desktop with a GAN gyro cube, who wants to know what was good or bad and what to train.

| # | Improvement | Why (value) | Size | Risk |
|---|---|---|---|---|
| 1 | **Fix A2 + A3 (xcross and PLL-skip AUF), then recognise xcross as a positive.** Add "xcross in N moves", and in inspection "an xcross was available in ≤ N" from `SolverFacts.xcross`. | False ✗s on good solves destroy trust in the feedback. xcross is the next skill step at 14 s. | S (fixes) + M (xcross hint) | Low; changes facts, so bump `INSIGHTS_VERSION`. |
| 2 | **Stage trend view: rolling ao12 per stage** (cross, F2L, OLL+recog, PLL+recog, pauses, rotations) against the baseline, plus a "biggest lever" ranking. Session focus based on a rolling window, not a strict streak of 4. | A single solve against a median is noisy. A trend over 12–50 solves shows what to train. The Session focus card currently needs 4 flags in a row, and its 30-minute check never hides it on an idle page. | M | Low (reads cached facts). |
| 3 | **Pair choice and lookahead verdicts:** "solved the 9-move pair while a 5-move one was available", and F2L pause split into between and inside pairs over the session. Add a Train link for unrecognised pairs: an F2L-slot drill from the pair's start state (N9). | F2L lookahead is the biggest gap at 14 s. `SolverFacts.pairs` already has `cheapest`, `chosen` and `backwards`, but they only show as detail lines. | M | Medium: pair choice depends on pieces visible from the solver's view. Keep it phrased as a hint. |
| 4 | **Step compare for OLL / PLL:** your execution against your chosen algorithm (alg-set aware), with regrips and fumbles marked, plus recognition time per case over history ("your slowest-recognised PLLs: Gb, Ja"). Feed the worst cases into the trainer. | LL recognition is about 25–30 % of a 14 s solve. Per-case recognition stats make LL drilling concrete. | M–L | Medium: needs the alg-set mapping and the merged-boundary offset fix (#7). |
| 5 | **LL rotations and the rotation scope:** count y before OLL / PLL (now invisible, because `ownedBy` returns null for OLL / PLL), with an item like "y before PLL 0.4 s, AUF-recognise instead". Make the header "5 y rotations" and the budget "4×" use one scope, or label them ("4 in F2L + 1 in LL"). Draw rotation time in the timeline strip. | The gyro is the user's distinctive data. The header and budget disagree today, and a y before PLL is a classic 14 s habit. | S–M | Low. |
| 6 | **Make the drill one tap from the Solve page:** a "Train →" on the first ✗ row of `SolveFeedback` (`resolveDrill`), and the trainer's goal line and back link once the trainer files can be touched. | It closes the loop between feedback and practice without opening the modal. | S (the button); the trainer part is blocked | Low. |
| 7 | **Polish and consistency:** <ul><li>the rare one-turn offset in compare at merged boundary moves;</li><li>"Yours" text in compare vs the gyro view: show held letters in both;</li><li>`collapseRun` "U2'" vs "X2" elsewhere: pick one notation app-wide, or label it;</li><li>Escape closes the compare first (A14);</li><li>a phone fallback for step compare: "11 moves vs opt 7 · `R U R'…`" as text in the scorecard row.</li></ul> | Small trust and readability gains. | S each | Low. |
| 8 | **Perf hygiene before history grows:** the A1 and A4 memoization, `BACKFILL_LIMIT` ≤ cache capacity (A11), and a cap on the decoded-sample cache. | With 1000+ solves the backfill and storage pressure grow. Keeping the live loop flat matters most. | S | Low. |
