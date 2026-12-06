# 07 — Fix round

The fix round for the per-solve analysis. It covers `04-review-code.md`, `04-review-ux.md`, `05-spec-addendum-mistakes.md` and `06-user-feedback.md` (items 1–5).

Where the reviews and the newer documents disagree, the newer document wins: the addendum beats the reviews, and the user feedback beats the addendum.

Verification at the end of the round:
- `bun test`: 413 pass, 0 fail, in 35 files.
- `bunx tsc --noEmit -p .`: clean.
- `bun run build`: ok.
- Visual check in headless Edge on port 5199, light and dark. The server was stopped afterwards.

## User feedback (`06-user-feedback.md`)

| # | Item | Status |
|---|---|---|
| 1 | Skips | **Done.** See the skips section below. |
| 2 | Stage colours in the timeline | **Done.** See the timeline section below. |
| 3 | Time next to the difference | **Done.** Every told group reads "1.84 ▲+0.57", time first. A narrow group shows the difference only, and its time stays in the scorecard. |
| 4 | Replay orientation | **Done.** See the replay section below. |
| 5 | Pair move efficiency | **UI done; compute owned by a second agent.** See the pair move efficiency section below. |

### Skips (item 1)
- `isSkip(u)`: a reached unit whose case is "skip", or a reached unit with no moves.
- Skipped units are left out of the unit baselines. A group containing one is left out of the group baselines, of `stageTones`, and of the stage ✓ items.
- `skipOf(f)` returns "an OLL skip", "a PLL skip" or "an LL skip". The headline uses it neutrally, for example "New best — 11.34 (was 11.94), with a PLL skip." It appears in the PB, good, normal and faster/slower headlines.
- Tests:
  - `verdict.test.ts`: the PLL skip is never a fast stage or a PB driver, and is left out of the baselines.
  - `facts.test.ts`: on a PLL skip, the look counts as AUF and not as PLL recognition.

### Timeline (items 2 and 3)
`SolveTimeline.tsx` was rewritten:
- **Fill:** each stage group uses its own colour from `stageGroupShades`, with the units of a group alternating its two shades.
- **Turning, waiting and AUF waits:** turning is the solid colour. Waiting is a 30 % tint of the same colour. An AUF's wait is a 45 % tint with a dashed top edge.
- **Mistakes:** orange hatching over the tint.
- **Slower or faster than usual:** a 3 px bar under the group in `--insight-slow` or `--insight-fast`, plus the "time ▲/▼delta" label.
- **Pins:** stay as they were.
- **Colour clash:** the old `--insight-fast` (sky-400 `#38bdf8`) was the same colour as OLL's alternate shade. It is now lime: `#a3e635` in dark, `#4d7c0f` in light. No stage colour uses lime, and the light value keeps more than 4.5:1 on white. The slow colour (orange) is not a stage colour either.
- **Checked:** solves 13, 18, 10 and 7, and the PLL skip, on the Solve page in light and dark; the modal timeline for solves 1, 9 and 13 and the PLL skip.

### Replay (item 4)
- **Orientation:** without recorded rotations, the replay holds the cube as solved: the cross colour on the bottom, via `frameForBottom(crossFace)` and `frameQuaternion`, the same frame the trainers use. For white down that gives green front, yellow top and orange right. Checked at the end of solve 9 (light) and solves 1 and 13. A gyroscope recording keeps its recorded grip, as before.
- **Free rotation:** the renderer's own drag only orbits the camera and clamps the latitude at ±85°. The replay now catches drags on the canvas in the capture phase and turns the cube itself, about the screen's vertical and horizontal axes, with no limit. A double click puts it back as held.
- **Show me:** uses the same player, so it gets the same orientation and rotation.
- Free rotation was not exercised in the headless run; it is a pointer interaction.

### Pair move efficiency (item 5)
The coordinator split this item: a second agent owns `pairEfficiency.ts`, `useSolverFacts.ts` and the worker.

On my side:
- `pairEfficiency.ts` was a stub matching the agreed interface; the other agent replaces it.
- `logic/insights/pairMovesItems.ts`: `pair:moves:<unit>` ✗ items, built from the entries flagged `flag`. Each item:
  - names the case and gives the standard and shortest solutions;
  - estimates its seconds as the excess moves × the unit's time per move;
  - has Train pointing to the F2L case drill.
- **Modal:** the items are appended after the verdict cards, without numbers or pins, and are never ranked into the verdict. The scorecard's Moves cell for a pair shows "(opt 6 · alg 8)" under the count, orange when the pair is flagged, and a pulsing "(opt …)" while loading.
- **Solve page:** one late "+ Pair n (FR): 11 moves for F2L 7 · 3 extra moves" line under the rows.
- **Open point:** the UI reads `pairEfficiency` from `useSolverFacts`' return value with a structural cast, `(solverFacts as { pairEfficiency?: PairEfficiency[] | null })`. If the other agent returns it differently, adjust those two lines in `SolveAnalysis.tsx` and `SolveFeedback.tsx`.
- **Not done here:** "cache with the facts (version bump)" and measuring the cold start. Both belong to the compute side.

## Addendum (`05-spec-addendum-mistakes.md`)

All sections were ported from the prototype (`v3/facts3.ts`) into `src/logic/insights/`:
- `held.ts`: held letters.
- `pairMistakes.ts`: section 2.1.
- `algCompare.ts`: section 2.2.
- `facts.ts`: the order of the rules, the M4 top-layer search rule, the AUF facts and the `auf` idle category.
- `baselines.ts` and `verdict.ts`: the items and texts.

| Section | Status |
|---|---|
| 1.x, constants, held letters | Done. `INSIGHTS_VERSION` is 2. |
| 2.1 pair mistakes (misslot, twisted, broken; parked) | Done, with `pairMistake` units left out of the unit baselines. |
| 2.2 algorithm comparison and classifier (execution, misrecognition, restart, twoLook, unknown) | Done. |
| 2.2.4 / M4 top-layer search | Done (`TOP_MISTURN_MS` 250). |
| 3 AUF (facts, idle category, `auf:oll`, `auf:pll`, `auf:end` items) | Done. |
| 4 verdict texts | Done. |
| 6.1 fixture values | All matched. See the reference section. |
| 6.2 synthetic records A–H | Done. A–F are fixtures (`__fixtures__/synthetic.json`, generator `reference/synthetic.gen.ts`, cross on D with real stage detection); G (M4) and H (AUF) are inline synthetic tests. A was recorded with its U2 as two quarter turns 60 ms apart, as a smart cube reports it. |

Design decisions taken where the addendum was open:
- An `unknown` algorithm deviation on a unit that is not broken is no mistake: it is the user's own way.
- `twoLook` or `unknown` on a broken unit keeps the v1 broken span.
- The drill for an undo depends on where the undo is:
  - cross: the cross trainer;
  - F2L: "Train · redo this F2L";
  - LL: the case drill.
- The AUF of a PLL skip is modelled as `post` only (`turns 0`).
- A "faster but…" headline: a solve that is clearly under the usual with a ✗ lead now reads "1.9 s under your usual — but …" (UX S5).

### Reference engine
- `reference/engine.reference.ts` now has the v2 rules. It imports the pure detectors (`heldLetter`, `detectPairMistakes`, `classifyLastLayer`) from `src` instead of copying them.
- Fixtures were regenerated for solves 1, 2, 4, 7, 9, 13 and 16, into both `reference/` and `src/logic/insights/__fixtures__/`.
- Checked against the addendum's stated values, all equal:

| Solve | Value |
|---|---|
| 1 | broken PLL 58–112, 16 824 ms; move 4 L' for L2 at raw 59; final case Rb; PLL `aufMs` 347 |
| 2 | twisted BL 31–33, 589 ms |
| 4 | one undo, PLL 64–67, 767 ms; OLL recognition 500 |
| 7 | misslot FR→BR 16–19, 945 ms; cross undo 5–6 (top) |
| 9 | OLL AUF {3 turns, 761 ms, cost 461} |
| 13 | AUF 4, LL inside 51 |
| 16 | twisted FR 37–38, 811 ms, parked |

- Verdict expectations that changed from v1, with the reason:
  - Solve 1's lost time went from 20.0 s to 16.8 s, because the span now ends at the clean Rb.
  - Solve 4 has one undo instead of two: the OLL "undo" was the pair's last R' followed by OLL's first R, which are in different units.
  - The PB headline now has the old best.
  - Solve 13 as the latest gets `stage:pll` (UX M1), and its between-pairs figure is 2.4 s instead of 2.3 s, because the pair-mistake solves left the baseline window.
  - States of the 18 solves from facts alone: solves 9 and 16 are now `mixed` and solve 10 is `bad` ("1.9 s under your usual — but…").

## Code review (`04-review-code.md`)

| Item | Status |
|---|---|
| **M1** cache vs solve quota | **Done.** The cache is capped by size, newest first, at `MAX_CHARS` 300 000 characters (about 140 solves), measured on the serialized JSON. `solveStore.writeSolvesWithQuotaFallback` first removes `nact_solve_insights` and stops further cache writes for the sitting (`clearStoredFacts`), then retries, before it drops any solve. Tests: `solveStore.test.ts` "clears the insight cache before it drops any solve", and `insightStore.test.ts` for the cap, `clearStoredFacts`, and giving up after two failures. |
| **S1** after the stage heal | **Done.** `healStageBoundaries` dispatches `nact-stages-healed`, and `SolvePage` primes again. Stale records are not queued before that. |
| **S2** churn and best time | **Done.** The cap applies to storage only, not memory. The backfill queues only the newest `BACKFILL_LIMIT` (130) eligible solves, about what storage keeps. `bestTimeMs` is now all-time per population, taken from the records' times in the hook. |
| **S3** algorithm sets | **Done.** The store header has `algs`, an FNV-1a hash of the OLL, PLL, F2L and AF2L algorithm lists. It is checked on load and on every prime (`revalidateFacts`). Test included. |
| **S4** sessions | **Done.** Priming is keyed on `sessions` and on the heal event. |
| **S5** re-renders | **Done.** The backfill notifies at most every 500 ms, and when it is done. The focus card judges in its own `SessionFocusSlot`, so a step no longer re-renders the Solve page. Deferred: the optional per-record judgement cache. |
| **S6** tests | **Partly done.** Added: `useSolveInsights.test.ts` (eligibility, pruning, stale records, move-count-only), `insightDrill.test.ts`, the two baselines tests that could not fail (now through `judgeSolve`, and the newest 20 with distinct looks), the skip and AUF cases, and a malformed store entry. Not added: a Roux/LBL engine test, a fold-with-pins test, a streak chain mixing populations, and `playRange` (needs a DOM). |
| N1 ghost on a fold | Done. Ghost x goes through the axis mapping. |
| N2 pins | Done. Pins are sorted by x, and crowding uses `Math.abs`. |
| N3 PB pin in the modal | Done. The PB drops pins in the modal too, and cards past the caps have no number. |
| N4 a shared solve writes the level | Done. Read-only keeps the level choice in state only. |
| N5 move-count-only facts | Done. `addSolveInsights` skips them. |
| N6 Start/stop row | Done. A quiet "Start / stop" scorecard row appears when `idle.other > 0`. |
| N7 PLL skip counts as PLL | Done (user feedback 1). |
| N8 backfill after the page closes | Done. `stopBackfill` runs on unmount. |
| N9 store robustness | Done. Shape validation on load, and storage stops after two failed writes. |
| N10 focus card Train for the cross | **Deferred.** It needs the solver facts on the Solve page for the newest solve. |

## UX review (`04-review-ux.md`)

| Item | Status |
|---|---|
| **M1** slow stage not explained | **Done.** A `stage:<group>` ✗ item appears when the stage is slow and its items explain less than 50 % of it (for example "PLL V 3.21 s"). |
| **M2** focus topic vanishes | **Done.** A muted "Session focus: …" line in `SolveFeedback`. |
| **M3** held letters | **Done.** Every text names moves as held, with the cross on the bottom (`heldName`), unless rotations were recorded. The modal says "Moves are lettered with the cross on the bottom." |
| **M4** top-layer search | **Done** (addendum rule). |
| S1 contradictory numbers while backfilling | **Done.** `pending` now means "an earlier solve of this population is still queued". While pending, both surfaces say "Comparing with your earlier solves…", hide the rows, and draw the timeline without differences or pins. Broken and DNF verdicts still show. |
| S2 legend, hatching | **Done.** A legend line under the modal timeline. The replay's segment bar no longer hatches recognition. |
| S3 ticks and labels | **Done.** Ghost ticks are 1 px lines through the bar at 40 %. `maxMs = max(time, usual)` in the modal. Labels are placed left to right: a neutral one gives way, a told one is raised a row. Group names are clamped inside the bar. The break mark is 10 px wide, with "≈ 20.75 s". |
| S4 one event, three numbers | **Done.** A slow OLL or PLL with a recognition item becomes the stage row, with the recognition in its evidence. |
| S5 faster solve shows nothing | **Done.** "mostly F2L (−0.6) and cross (−0.5)", with gray deltas on those groups, and "N s under your usual — but …". |
| S6 contrast | **Done.** 10–11 px text is gray-400; scorecard differences are 11 px; strong tints are down to 14 % and pale ones to 7 %; "n=" is now "· 12 solves". |
| S7 trainer goal and back link | **Partly done.** Only the rename, "Train · redo this F2L". The goal line and "← Back to the solve" need `TrainerPanel` or `TrainersPage`, which are protected. |
| S8 long Show me | **Done.** Broken and algorithm replays start 1 s before the divergence and last at most 4 s. Any range over 4 s plays once at 1×. |
| S9 phone modal | **Partly done.** On phones the footer now sits at the end of the content. Deferred: collapsing the sticky replay on scroll, and 40 px hit areas. |
| S10 vs sub-X | **Done.** Cells show the target ("▲ / 6.30"). Pause and AUF have no target, and pairs no Moves target. One sentence above the table, from the solve row. |
| S11 PB | **Done.** The headline is in `--insight-fast` with "(was …)". Slow groups are neutral, there are no pins, and the card is the neutral "Next:". |
| S12 repeat label cut off | **Done.** "2nd ×" in a span that does not shrink; the title truncates instead. |
| Nits | Done: 1 (early estimate), 2 (" s"), 4 (no dashed cells, "No comparison yet."), 5 ("… again"), 6 ("One more in PLL, X s in all"), 7 (two lines reserved), 9 (one symbol, weight for the step). Not done: 3 (the phone header line), 8 (drill tabs highlighted, drill page), 10 (lower-case Roux list). |

## Other changes
- `BudgetBar` has an "AUF turns" category, and hides categories under 10 ms.
- `insightDrill` handles a pair mistake: "Train · pair FR from here" opens the F2L trainer for that slot, from the state where the pair started.
- The skip label in the timeline: a skipped group has no blocks, so no label is drawn. The headline carries the skip.

## Open issues
- Pair move efficiency waits on the second agent's `useSolverFacts`: the field name, and the cache with a version bump.
- A Roux/LBL engine test and a fold-with-pins test are still missing.
- Free rotation of the replay has not been checked by hand.
