# Per-solve analysis v2 — UX and coaching review

Reviewed: the uncommitted work on `solve-analysis-v2`, running in headless Edge against the user's 18-solve export (`act-backup-2026-12-06.json`), at 1440 × 900 and 390 × 844, dark and light.

Screenshots: `C:\Users\gruen\AppData\Local\Temp\claude\s\412117335746\scratchpad\uxreview\`. Names are `{d|p}-{dark|light}-NN-….png` (d = desktop, p = phone); `z-….png` are 2× crops.

**Counts: 4 must-fix, 12 should-fix, 10 nits.**

## How it was checked, and what was not

- The "right after a solve" view was produced by setting the Solve page's held result through React state, not by a real solve with a cube. The solve-end path (`addSolveInsights`) itself was not exercised.
- PB, broken-with-baseline and Session focus do not occur in the export as recorded. They were produced by seeding variants: solve 4 or solve 1 moved to the end, and four copies of solves 15 / 13 appended with current timestamps.
- Verdicts were cross-checked against the engine output and the raw moves of all 18 solves (`verdicts.ts`, `check.ts` in the screenshot folder).
- Not checked: a real phone, a share link, a Roux or `moveCountOnly` session, a manual (spacebar) start.
- Timing on the Analyze page is not representative: CFOP took about 50 s in a software-rendered headless browser on a loaded machine.

## The 3-second test

| Solve | Good in 3 s? | Bad in 3 s? | What next? |
|---|---|---|---|
| 13 (mixed) | yes | yes | only after opening the modal |
| 18 (mixed) | yes | yes | only in the modal |
| 14 (mixed, repeat) | yes | **no** — the cross was 1.1 s slow and is not named | no |
| 9 (good) | yes | **no** — says "nothing held you back", cross was 1.1 s slow | no |
| 10 (normal, −1.9 s) | **no** — no ✓ at all | n/a | no |
| Session focus variant | yes | **no** — the 2.1 s loss is gone from the block | card only, off-screen on phones |

The block passes when a pause or mistake item explains the solve. It fails when the loss is in a stage total, and when the topic has moved to the focus card.

---

## Must-fix

### M1. The verdict is silent about slow stages that the timeline paints orange

- **Screens:** `d-dark-07-solve-s14-repeat.png`, `p-dark-07-solve-s14-repeat.png`
- **What's wrong:** Solve 14 shows `▲ +1.11` on the cross and `▲ +0.84` on PLL in orange. The headline says "Fast F2L and OLL — but 1.0 s lost to an undone move in pair 3", and no row mentions either stage. The largest loss of the solve is unexplained.
- In 5 of the 13 judged solves a stage is toned slow and no ✗ row covers it:

  | Solve | Slow stage (timeline) | Headline |
  |---|---|---|
  | 7 | cross +1.62 | "2.1 s lost to an undone move in pair 1 again" |
  | 9 | cross +1.11 | "Smooth F2L transitions — **nothing held you back.**" |
  | 11 | cross +1.31 | "0.9 s lost to an undone move in pair 1." (solve is +2.39) |
  | 14 | cross +1.11, PLL +0.84 | as above |
  | 8 | OLL +0.42 | "Fast PLL — but 1.0 s slower turning in F2L." |

  Solve 12 is half covered: cross +1.05, the row says "Pauses during the cross +0.58".
- Solve 9 is the worst case: the sentence is false by the app's own timeline.
- **Fix:**
  1. Add a bad item `stage:<group>` when the group's tone is `slow` and the shown bad items of that group explain less than half of its delta. Title "Cross 2.47 s", seconds `+1.11`, evidence "10 moves in 2.09 s of turning, 0.38 s of pauses; your usual is 1.51 s." Rank it by `ms` like the others. Its Train target is the existing cross / OLL / PLL trainer.
  2. Never use "nothing held you back" when any group is toned slow or the solve is over the usual. Use "{G}." alone.
  3. Rule to test: every orange label on the timeline has a row, and every row has orange on the timeline.

### M2. A Session focus topic disappears from the solve's feedback

- **Screens:** `d-dark-56-solve-focus-held.png`, `p-dark-56-solve-focus-held.png`, `d-dark-57-modal-focus-full.png`
- **What's wrong:** After the fourth solve in a row with long pauses before pairs (3.45 s against a usual 1.16 s), the block reads "Fast cross and OLL." with two ✓ rows, no ✗, no pin and no highlighted waits. The 2.1 s loss is only on a small card in the left column. On a phone that card is below the fold, so nothing on the first screen says what went wrong.
- The undo of the same solve (also four in a row) is shown nowhere on the Solve page: the card holds one topic.
- This hides the user's most persistent problem exactly when it is most persistent.
- **Fix:**
  1. Keep one muted line in the block, under the ✓ rows: `Focus · Pauses before F2L pairs +2.12 (4th in a row)`. Gray text, no pin colour, tap opens the modal on that card.
  2. Headline: "Fast cross and OLL — focus topic still costs 2.1 s."
  3. Keep the waits of the focus topic outlined on the timeline.
  4. On phones, render the focus card directly under the feedback block, not in `leftAside`.
  5. If two topics reach focus, list both on the card.

### M3. Verdict texts name moves in the cube's frame, not the way the user holds it

- **Screens:** `d-dark-07-solve-s14-repeat.png` ("Undo in pair 3 (D … D')"), `d-dark-14-modal-s13-full.png` (Solve moves `F' D F' R U B U' F D F' D2 …`)
- **What's wrong:** The user solves with the white cross on the bottom. The recorded moves keep the cube's own faces (white = U), so every top-layer turn of F2L is a `D` in the data: 578 of 1,465 recorded moves are `D` / `D'`, 63 are `U` / `U'`. The replay shows the cube with yellow on top, so a move called "D'" visibly turns the top layer.
- The user reads "Undo in pair 3 (D … D')" and "Longest: 1.13 s before D'" for what was a U and a U'. The move list had this problem before; the new headline, rows and cards now put it in the first thing the user reads.
- None of the 18 solves has gyro rotations recorded, so the `heldTokens` path never applies.
- **Fix:** When a solve has no recorded rotations, letter moves for the hold with the cross face down (`frameForBottom(cross face)`): in `nameOf` for the verdict texts, in the scorecard's open row and in Solve moves. Add a small note by the move list: "Lettered with the cross on the bottom." With rotations recorded, keep `heldTokens` as today.

### M4. A top-layer turn and its return is reported as a mistake, with an algorithm drill as the remedy

- **Screens:** `d-dark-08-solve-s7-repeat-lead.png`, `d-dark-31-modal-s7-full.png`, `d-dark-36-train-undo-f2l31.png`
- **What's wrong:** 8 of the 13 undos found in the cross and F2L are a top-layer turn followed by its inverse (`D D'` in the data, U U' in the hands). Solve 6, pair 2: `D'`, 1.15 s, `D`. That is turning the top layer, searching, and turning it back. It is a look-ahead pause, not an execution slip.
- The app says "2.3 s lost to an undone move in pair 2" and offers "Train · F2L 31", which opens the algorithm drill for that case. Drilling the algorithm does not address the cause.
- This item is the headline of solves 6, 7 and 11, and the repeat that solve 7 and solve 14 are flagged for.
- **Fix:**
  1. In the cross and F2L, classify `X … X'` on the top layer (the face opposite the cross) as waiting, not as a mistake: the time goes to `f2l_inside` / `f2l_between`.
  2. If it stays a separate item, name it by what was measured: title "Top layer turned and turned back in pair 2", evidence "U' — 1.15 s — U.", confidence medium.
  3. Its Train target is "F2L from this cross" (M-level look-ahead practice), not the case's algorithm.
  4. Keep "Undo" and the algorithm drill for R / L / F / B turns and for OLL / PLL, where it is a real slip.

---

## Should-fix

### S1. While earlier solves are still being read, the verdict shows different and contradictory numbers

- **Screens:** `p-dark-03-solve-s13.png`, `z-d-light-03-timeline.png` (against `d-dark-03-solve-s13.png`)
- **What's wrong:** A few seconds after the first load with imported data, solve 13 showed "−0.91 vs your usual 15.31 · n=5", Cross −1.38, and in the light run "✓ F2L 8.41 s −0.95" next to "① Pauses before F2L pairs +2.34". The settled verdict is −0.70 vs 15.10, Cross −0.49, F2L neutral. The backfill runs newest first, so an older solve is judged against the wrong end of its history. The numbers then change without notice.
- Seen on a machine under heavy load. It will recur after every import and every `INSIGHTS_VERSION` bump.
- **Fix:** Backfill the solves that ended before the shown one first. Until all of its baseline window is computed, show the timeline without deltas and the line "Comparing with your earlier solves…" (the modal already has this text for the no-baseline case only).

### S2. No legend, and hatching means two different things in one modal

- **Screens:** `d-dark-14-modal-s13-full.png`, `d-dark-04-solve-s10-normal.png`
- **What's wrong:** Solid, hollow, hatched, orange outline, the dotted rail and the ticks are never explained. Solve 10 shows a hatched block with no row that refers to it. In the modal the replay's scrubber still uses the old per-stage colours, where hatching marks recognition; 300 px to the right, hatching marks a mistake.
- **Fix:** One legend line under the modal's timeline: `■ turning  □ waiting  ▨ mistake  ┆ your usual`. Remove the hatching from the replay's segment bar, or recolour that bar gray with the same three encodings.

### S3. Ghost ticks are hard to see; labels collide and clip

- **Screens:** `z-d-dark-14-modal-timeline.png`, `p-dark-03-solve-s13.png`, `p-dark-56-solve-focus-held.png`, `z-d-dark-53-timeline-fold.png`
- **What's wrong:**
  - The ticks are 2 × 6 px in gray on near-black. At normal size they read as dirt under the bar, and nothing ties a tick to its stage.
  - In the modal ("fit" scale) the usual time is longer than the solve, so "usual 15.10" is squeezed against the right edge, overlaps the bar and sits on top of "PLL".
  - On a phone the OLL and PLL labels touch: `▼ −0.57▲ +0.56`. "CROSS" starts left of the bar.
  - The fold's break mark on a 31 s solve is a 4 px notch.
- **Fix:**
  - Draw each ghost tick as a 1 px line through the full bar height at 40 % opacity, so "ahead / behind at this stage" is visible on the bar itself.
  - In the modal use `maxMs = max(timeMs, usual)`.
  - When two labels would overlap, drop the neutral one first, then raise the second by one line.
  - Clamp group names inside the bar.
  - Make the break mark 10 px wide and add the real duration next to it ("20.75 s").

### S4. One event, three numbers

- **Screens:** `d-dark-02-solve-latest-s18.png`
- **What's wrong:** Solve 18: the headline says "0.5 s extra to recognise OLL 34", the row `+0.51`, the timeline label over OLL `▲ +0.71`. The first two are the look against the usual look; the third is the stage total against the usual total. The user cannot tell which is the loss.
- **Fix:** Same remedy as M1: when a stage is slow, the row is the stage ("OLL 34 2.81 s +0.71") and the recognition is its evidence ("0.85 s of it before the first move, usual 0.35 s").

### S5. A clearly faster solve can show nothing good

- **Screens:** `d-dark-04-solve-s10-normal.png`
- **What's wrong:** Solve 10 is 1.9 s under the usual. It gets "1.9 s under your usual — a little faster everywhere." and an all-gray timeline with no ✓. The user asked for what was good.
- **Fix:** In the `normal` fast and slow variants, name the two largest contributors without a ✓ or ✗: "1.9 s under your usual — mostly F2L (−0.6) and cross (−0.5)." Show the deltas above those two groups in gray.

### S6. Small text is under 4.5 : 1 in both themes

- **Screens:** `d-dark-14-modal-s13-full.png`, `d-light-14-modal-s13-full.png`
- **What's wrong** (measured from computed colours):

  | Theme | Text | Ratio |
  |---|---|---|
  | dark | group names, seconds axis, "usual …", neutral differences, case names, table header (10 px, gray-500) in the modal | 3.82 |
  | dark | the same on the Solve page | 4.18 |
  | dark | `· n=12` in the switch | 2.55 |
  | light | strong-slow differences (`▲ +0.95`, 10 px on the 22 % tint) | 3.26 |
  | light | pale-slow differences (`△ +0.20`) | 3.87 |
  | light | strong-fast differences (`▼ −1.75`) | 3.72 |
  | light | `· n=12` | 3.92 |

- **Fix:** Use gray-400 for all 10–11 px text. In light mode drop the tint of strong cells to 14 % or set the difference in the body text colour and keep only the symbol coloured. Raise the differences from 10 px to 11 px.

### S7. Train lands on a trainer with no goal, and there is no way back

- **Screens:** `d-dark-32-train-f2l-from-cross.png`, `d-dark-58-focus-train-destination.png`, `d-dark-34-train-recognise-oll34.png`, `d-dark-35-train-this-cross.png`
- **What's wrong:** All Train links open the right place (see "What works well"). But "Train · F2L from this cross" opens a plain F2L attempt behind a 21-move setup scramble, labelled only "THIS CASE FROM YOUR SOLVE". Nothing says the point is the pauses before pairs. After the attempt there is no link back to the analysis.
- **Fix:** Pass a goal line with the request and show it under that label: "From your 14.40 solve: 3.45 s of stops before pairs. Goal: no stop before a pair — turn slowly enough to keep going." Add "← Back to the solve". Rename the button "Train · redo this F2L".

### S8. "Show me" on a broken algorithm replays two minutes

- **Screens:** `d-dark-27-modal-s1-full.png`
- **What's wrong:** The replay range of "PLL Ab fell apart" is 11.3 s to 31.3 s. By the `playRange` rule (1 s lead-in, half speed, three passes) that is about 128 s. Derived from the range and the rule; not timed.
- **Fix:** For ranges over 4 s: one pass at 1×, starting 1 s before the first move of the stage.

### S9. Phone modal: fixed chrome takes almost half the screen; small tap targets

- **Screens:** `p-dark-13-modal-s13.png`, `p-dark-17-modal-s13-scrolled-stages.png`
- **What's wrong:**
  - Header, sticky replay and the pinned footer (Move to session, Delete solve) take about 355 of 844 px. The destructive button is permanently under the thumb.
  - `CFOP · LBL · Roux` and "Explore this scramble →" are 16 px tall; `vs you` / `vs sub-15` are 25 px; the modal's own buttons are 30 px.
- **Fix:** On phones put the footer at the end of the scrolling content. Collapse the replay to its transport row (about 56 px) once the content scrolls, and expand it on Show me. Give every control a 40 px hit area.

### S10. `vs sub-X`: every Look is strong orange, every Turn strong blue, and the targets are not shown

- **Screens:** `d-dark-23-modal-s13-sub12-full.png`
- **What's wrong:** At sub-12 a pair's Look target is 0, so each pair shows its own value again as the difference (`0.72 ▲ +0.72`). Turn's target is Total − Look, so Turn reads `▼ −2.16` for F2L and `▼ −2.94` for the solve while the solve is 2.4 s over. Pause shows `+0.00` in every row. Pair moves show `7 −0.5`. The table never says what the target is.
- **Fix:** Show the target, not only the difference: `0.72 / 0.0`, `8.41 / 6.3`. Leave Pause without a difference in this mode. Drop the per-pair Moves target; keep F2L and solve. Add one sentence above the table from the same numbers: "Against sub-12: turning is fast enough (8.76 s); the 4.4 s is in looks."

### S11. A PB does not look like one, and its "Next:" card has a pin that matches nothing

- **Screens:** `d-dark-50-solve-pb.png`, `d-dark-52-modal-pb-full.png`
- **What's wrong:** "New best." is plain white text. It does not say what the old best was. The Solve page drops the pins but still paints PLL orange (`▲ +0.53`) and the hatching. The modal's timeline shows pin ① in orange while the card is the unnumbered neutral "Next:".
- **Fix:** "New best — 11.94 (was 13.41)." in `--insight-fast`. On a PB render slow groups neutral gray with their delta in gray, on both surfaces, and drop the pin in the modal too or number the card.

### S12. The repeat label is cut off

- **Screens:** `d-dark-07-solve-s14-repeat.png`
- **What's wrong:** The row reads "Undo in pair 3 (D … D') 2nd in a …". The streak, which is the point of the row, is what gets truncated.
- **Fix:** Put the label in its own non-shrinking span before the seconds, and let the title truncate instead. Shorter text: "2nd ×".

---

## Nits

1. `d-dark-04-solve-s10-normal.png` — "· n=9" is jargon. Use "· early estimate (9 solves)".
2. `d-dark-53-solve-broken-fold.png` — "on pace for about 13.2 until then." lacks the unit; every other figure has " s".
3. `p-dark-13-modal-s13.png` — the header wraps to "−0.70 vs your usual / 15.10". Put the sub-line on its own line on phones.
4. `d-dark-27-modal-s1-full.png` — one dashed cell (Solve total) in an otherwise plain table. With no baseline, show no dashed cells and one caption: "No comparison yet."
5. `p-dark-07-solve-s14-repeat.png` — on phones the three-line headline and the row under it say the same thing. Shorten the headline's repeat form to "… again."
6. `d-dark-52-modal-pb-full.png` — the card "Undo in OLL 9" says "2 undone moves, 1.17 s in all", but the second undo is in PLL. Say "… one more in PLL, 1.17 s in all."
7. `d-dark-03-solve-s13.png` against `d-dark-07-solve-s14-repeat.png` — a two-line headline moves the timer and the cube down by 28 px. Reserve two lines.
8. `d-dark-36-train-undo-f2l31.png` — the drill for F2L 31 opens with the "Advanced F2L / Front Right" tabs highlighted.
9. `d-dark-14-modal-s13-full.png` — the scorecard's `△ ▽ ▲ ▼` at 10 px are hard to tell apart. One symbol with weight (pale / bold) is enough, since the tint already carries the step.
10. `d-dark-26-modal-s13-roux-full.png` — the plain list uses lower-case `fb sb cmll lse` and the old "recog / exec" heading next to a modal that now says Look / Turn.

## Compared with the old analysis

Nothing essential was lost.

- Gone by design: the fluency %, the stage dots, the per-stage colours on the bar.
- Kept but one tap deeper: the stage's moves, "done with … / own way", the cross's optimal length and "Practise →" are in the scorecard's open row (`d-dark-25-modal-s13-cross-open.png`). The optimal badge is the only place the cross's efficiency shows; M1's cross row should quote it.
- "Analyze" is now the 16 px text link "Explore this scramble →" at the very end. Fine for this user.
- "Recognition" became "Look", which is 0.3 s smaller. Nothing tells a returning user why the numbers dropped; one tooltip on the column header would do.

## What works well

- The block is fast to read when a pause or a mistake explains the solve: sub-line, one sentence, numbered rows, pins with the same numbers (`d-dark-03-solve-s13.png`).
- Numbers add up everywhere checked: the budget line, the scorecard rows and the Solve row sum to the solve time.
- Solve 13's verdict matches the raw moves: gaps of 1.02, 1.42, 1.08 and 1.13 s before the pairs; `F'`, 0.52 s, `F` at the start of pair 2.
- Wording stays with what was measured ("waiting", "pauses"). No rotation is called a pause; no claim about look-ahead.
- The broken PLL is handled well: "PLL Ab fell apart — on pace for about 13.2 until then", ✓ rows for the good F2L and OLL, the folded bar (`d-dark-53-solve-broken-fold.png`).
- Show me works: the card and its pin are selected, the replay runs at 0.5× between markers and is back at 1× and paused after three passes. A tap on a ✗ row opens the modal with the replay parked at 1.82 s, one second before the gap (`d-dark-12-modal-s13-from-row-tap.png`, `d-dark-18-modal-s13-showme.png`).
- Every Train link opened a matching trainer with this solve's state: F2L from this cross, AF2L 11 alone, OLL 34 in Recognize, the cross at "optimal 7", PLL Ab.
- Roux and ZZ are not computed until clicked: both tabs stay empty with "Computes when opened…", CFOP alone shows 53; clicking Roux computes Roux only (40), ZZ still empty. The cross colour starts on "White" (`d-dark-41-analyze-cfop-done.png`, `d-dark-42-analyze-roux-clicked.png`).
- The `vs you | vs sub-X` switch changes only the scorecard, and the level is stored (`nact_analysis_level = 12`).
- Fast and slow never rely on colour alone, and the light theme holds up apart from S6 (`d-light-14-modal-s13-full.png`).
