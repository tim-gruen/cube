# UX proposal B — Timeline-centric

Status: concept. Mockup: `mockups/B-timeline.html` (static, light/dark toggle top right). All numbers are real: solve #13 (14.40 s) of the 2026-12-06 export, baselines from `01-analysis-research.md`. The model (idle budget, "vs you", level target, Tier 1 / Tier 2) is taken from that document unchanged.

## The idea

A solve is 14 seconds on one axis. Every finding of the analysis is a place on that axis. So the timeline is the analysis: one strip shows where the hands turned, where they waited, which steps beat or missed your usual, and numbered pins on the moments that cost time. Text exists only as the caption of a pin.

For solve #13 this pays off at once. Its stage table says "F2L 8.41 s, +0.21, normal". The strip shows four long hollow blocks before the four pairs: 4.65 s of waiting against a usual 2.24 s, hidden by fast turning.

## 1. Solve page, right after a solve

```
                      14.40
   Level with your usual (14.37) — fast hands, long waits:
        4.65 s before pairs, usual 2.24.

 -0.37▼      +0.21                 -0.38▼   +0.57▲
            (1)            (2)        ★     (3)
 ██▯█ ▯▯▯██ ▯▯▯▯▯x███ ▯▯▯██ ▯▯▯██ ▯▯███ ▯▯▯████ ░░░░░░
 ·····|··························|······|·······| usual 14.37
 CROSS            F2L                OLL     PLL

 (1) 1.9 s stuck before pair 2. Waited 1.42 s (usual 0.48),
     turned F', turned it back.          Practise this position >
  ★  Cross 1.02 and OLL 24 in 1.76 — both 0.4 s faster than usual.
```

- **Replaces** the `TPS · turns · fluency · method` line and the current `SolveTimingBar`, in the same place and size.
- **Verdict line** (one sentence): total against the usual, plus the one thing the shape shows.
- **Caption**: at most two lines. One bad line (the pin with the most seconds; tapping pin 2 or 3 swaps it) with one drill link, one good line. Never more.
- **Recent list**: each row gains a 56 px micro-timeline on the same scale: four step blocks, coloured only where a step was beyond the threshold.

What it says per kind of solve (all in the mockup, section 1b):

| Solve | Strip | Caption |
|---|---|---|
| Ordinary (#12, 14.65) | one orange step | "Cross 2.40 s, 1.0 slower than usual. The rest as usual." |
| Nothing beyond thresholds | all grey | "As usual." No pins. |
| Best / PB (#4, 11.94) | badge, blue F2L | Only the good line: "F2L in 5.85 s, 2.35 faster than usual." The slow PLL stays orange, with no text. |
| Broken algorithm (#1, 31.34) | PLL folded with a break mark | "PLL Ab fell apart. Until then you were on pace for about 13.2." + Drill Ab |
| +2 | hatched 2 s block at the end | "13.47 + 2." Verdicts use 13.47. |
| DNF | grey strip, mistake marks only | "DNF — not counted." |

Against nagging: at most three pins and two stars per solve; a pin needs ≥ 0.3 s lost **and** to be above your own median for that moment; grey is the default colour; nothing animates or opens by itself; the first move of the next scramble clears everything, as today.

## 2. Timeline encoding

| Property | Encoding |
|---|---|
| x axis | Real time. Solve page and recent list: **fixed scale 0–18 s** (about 1.25 × the median), so bar length is the time and consecutive solves compare by eye. Full analysis: fitted to the solve, with a seconds axis. |
| Turning / waiting | Solid block / hollow outline. A shape difference, so it survives colour blindness and greyscale. Every gap ≥ 0.3 s is drawn where it happened, also in the middle of a step. |
| Step verdict (vs you) | Grey = within threshold. **Blue + ▼ + signed number** = faster than your median, **orange + ▲ + signed number** = slower. Blue/orange instead of green/red; the sign and arrow carry the same information without colour. The per-stage hues are dropped. |
| Ghost | A dotted rail under the bar with a tick at each step boundary of your median solve and a heavier end tick ("usual 14.37"). A bar that passes its tick is behind. In the full view the ghost is a lane of its own, with connectors: a connector leaning right means behind at that boundary. |
| Level target | Not on the Solve page. In the full view: a dashed outline lane ("sub-12, 12.00"). The header switch "vs you / vs sub-12" recolours the steps; the two are never mixed. |
| Pins | Numbered circles in order of time lost, on the moment. The waiting span of a pinned moment gets the orange outline. Stars mark good steps. ✕ marks a move taken back. |
| Labels | Deltas above, step names below. Marked labels are always shown and pushed apart; a grey label is dropped when its step is narrower than the text. |
| Tiny steps | AUF is folded into PLL. Blocks get a 2 px minimum. Tap targets are the full height of the strip and at least 24 px wide; a tap between two narrow blocks takes the nearer one. |
| Outliers | Over 18 s: the broken step (metric 9) is folded to a fixed 4 s width with a break mark and its real duration as the label; everything else keeps the common scale. |
| Interaction | Tap, never hover. Solve page: tap a pin → caption swaps; tap a block → full analysis opens with that step selected. Full view: tap or drag scrubs the replay; arrow keys step through pins. |

## 3. Full analysis

```
┌ 14.40 · solve #13 · CFOP          [vs you | vs sub-12]  Share  ⋯  ✕ ┐
│ Level with your usual. Turning 9.67 s · waiting 4.73 s, usual 3.45  │
├─────────────────────────────────────────────────────────────────────┤
│ pins        (1) 1.9 s stuck…      (2) 1.13 s wait…  ★  (3) PLL late │
│ This solve  ██▯█ ▯▯██ ▯▯▯▯x██ ▯▯▯██ ▯▯▯██ ▯▯███ ▯▯▯████             │
│ Moves/ref   7/6   7/8    9/7    8/8   8/8   10     17      (Tier 2) │
│ Your median ▬▬▬ ▯▬▬▬ ▯▬▬▬ ▯▬▬▬ ▯▬▬ ▯▬▬▬ ▯▬▬▬▬  14.37   + connectors │
│ sub-12      ┄┄┄ ┄┄┄┄┄┄┄┄┄┄┄┄┄┄ ┄┄┄ ┄┄┄┄  12.00                      │
│ Each turn   |||| ||| ||||||||  | ||||||| ||||||| ||||||||||         │
│             0 s      3        6        9        12        15        │
├──────────────┬──────────────────────────────────────────────────────┤
│  replay cube │ (1) Pair 2 · BL · stuck piece              1 / 3  >  │
│  ⏮ ▶ ⏭ 0.5×  │  zoomed strip:  ▯ 1.42 s ▯ F' ▯ 0.52 ▯ F↺ U F' U' …  │
│              │  distance trace: 5 ↑6 5 ↑6 5 4 3 2 1 0               │
│              │  · 1.42 s before the first move, usual 0.48          │
│              │  · FR was 4 moves away (U R U R'). Did you see FR?   │
│              │  wait before pair 2, last 13 solves ··•·|··· ● one-off│
│              │  [Practise from this position] [Slots trainer] [▶]   │
│              │ Moments, in order of time lost: (1) (2) (3) ★ ★      │
│              │ ▸ All stages as a table   ▸ Other methods, explorer  │
└──────────────┴──────────────────────────────────────────────────────┘
```

Hierarchy: the timeline (always visible) → the selected moment → the list of moments → the table. Opening a solve selects pin 1 and parks the replay there. The replay is slaved to the timeline: the white playhead crosses all lanes, "Replay 2.8–5.7 s" loops the selected span at half speed.

**Tier 2, progressively.** The strip, pins from Tier 1 and the ghost are there at once. The "Moves / ref" lane shows grey placeholders, and the detail card a line "Checking the other pairs…", until the worker answers (the phone frame in the mockup shows this state). Tier 2 can add facts to an existing pin and can add a pin; it never reorders or removes one while the user looks at it. Low-confidence items (pair choice) are worded as questions and never become pin 1.

**Method comparison.** Off the default path. The ⋯ menu holds "LBL / Roux view of this solve" and "Explore this scramble", which opens the session's method only; Roux and ZZ compute when their tab is opened. A settings switch removes other methods entirely.

## 4. Session-level hooks

- **Recent list** micro-timelines: a row of orange PLL blocks is a trend seen without opening anything.
- **Every pin carries its own history**: a dot strip of the same measure over the last solves, with this solve highlighted and a tag. Pair-2 wait 1.42 s against twelve values of 0.06–0.90 s → "one-off". PLL look over 1.0 s in 4 of 13 → "habit".
- **Pattern line** next to the timer area: "A wait over 1 s before a pair in 5 of 13 solves: #2 #3 #7 #8 #13."
- **Stacked timelines** (linked from the pattern line; not mocked): all solves of the session under each other, aligned at 0 or at a chosen step start.

## 5. Layouts and themes

- **Desktop Solve page**: three columns as today; the strip is 640 px under the timer; the pattern line sits in the right column.
- **Phone Solve page**: strip at full width (328 px), grey labels dropped, caption wraps to two lines, micro-timelines right-aligned in the recent rows.
- **Phone full analysis**: full-screen sheet; the timeline is sticky at the top with three lanes (solve, median, turns); pin labels become numbers; the detail card pages horizontally through the moments; the replay shrinks to a row.
- **Themes**: every colour is a token. Dark: sky-400 / orange-400 on the neutral greys; light: sky-700 / orange-700, both above 4.5:1 on their background.

## 6. Known weaknesses

- **It has to be read.** A sentence is understood faster than a new chart. The verdict line and caption cover the first weeks; if they do all the work, the strip is decoration.
- **Density on a phone.** 14 s in 328 px is 23 px per second. A 0.35 s hesitation is 8 px; two pins closer than 1 s collide.
- **Findings without a moment fit badly.** "Cross was 1 move over optimal", pair choice, slot bias have no natural x position; they end up as lane text or inside a card, second-class.
- **The fixed scale wastes width** on fast solves and needs the fold for slow ones; the fold breaks "length = time" exactly on the solves where time matters.
- **The ghost is a sum of step medians** (14.37), not the median solve time (14.77 in this export). One of the two "usual" numbers has to be chosen and explained.
- **Dropping the stage hues** loses a familiar look, and cube-coloured slots (`stageCubeColors`) no longer fit on the bar.
- **Rotations** without gyro appear as waiting. The strip shows them as fact; only the caption can say "probable rotation".
- **Cost**: label collision, folding, tap targets and scrubbing make this an expensive component to build and test.
