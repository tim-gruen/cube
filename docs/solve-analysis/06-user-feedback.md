# User feedback from testing the preview (v1 snapshot)

1. **PLL skip praised as a best.** After a PLL skip the headline read "New best. PLL in 0.52 s — 1.8 s under your usual".
   - Skips (OLL skip, PLL skip, LL skip, also an AUF-only PLL) must be detected.
   - A skip is never a ✓ "fast stage", a stage best, or a PB driver. The headline may mention it neutrally, e.g. "PLL skip".
   - Skipped units are excluded from the per-stage baselines. When a skip helped a PB, the headline should still credit the real stages, or say "with a PLL skip".
   - The code review (N-items) noted the same: "Fast PLL" on a skip.
2. **The timeline lost its at-a-glance stage colours.** In the old bar each step had its own colour, so you could see instantly which part was cross, F2L, OLL or PLL. The new timeline is grey by default.
   - The user wants both: the stage identity colours back, plus the problem indicators: slow/fast deltas, pins, and the turning-vs-waiting distinction.
   - A suggested combination:
     - stage colour fills the turning blocks (the existing stage palette from `src/components/cubeColors.ts` / `stageGroups.ts`, as the old `SolveTimingBar` used it);
     - waiting is a hatched or lighter tint of the same stage colour;
     - slow/fast is shown by the delta label above the group with ▲/▼ plus an outline or underline in `--insight-slow` / `--insight-fast`, not by recolouring the fill;
     - pins stay as they are.
   - Make sure the stage palette and the slow/fast colours don't clash; check light and dark.
3. **The step's total time is missing when a delta is shown.** When a stage on the timeline is marked slow or fast, the label shows only the delta (e.g. "▲ +0.57") and the stage's own time disappears.
   - Always show the stage's total time; show the delta in addition. For example, "1.84 ▲+0.57" or two lines: the time, then the delta, coloured.
   - Narrow stages may abbreviate, but the time takes priority over hiding. A tap or tooltip gives the full detail.
4. **The replay in the solve detail view always shows white on top, and it can't be turned.** The camera rotation is limited.
   - The user always solves with yellow on top (white cross on the bottom).
   - The replay (`SolveReplay` / cubecore `<cube-player>`) should be oriented the way the solve was held: the cross colour on the bottom (`detail` of the `cross` boundary, via `frameForBottom`), with the same front face the app uses elsewhere (green front for white bottom).
   - Check how other views (trainers, the live cube on the Solve page) set the orientation and reuse that, e.g. a player orientation or setup-rotation option.
   - Also remove or loosen the rotation limit so the user can turn the cube freely, if the player supports it.
   - Apply this to the Show me replay too.
5. **No feedback on whether an F2L pair took more moves than needed.** This was deferred to v2 in `03-spec.md` (Tier 2, behind `useSolverFacts`); the user wants it now.
   - For each pair, compare the moves used (collapsed) with:
     (a) the optimal for that slot from the exact state at the pair's start: a single-pair `stageSolver(f2lStage([...doneSlots, slot]))` on `reframe(state, frame)`. The research doc measured 1–36 ms per solve warm. Do NOT use xcross tables, `planPairs`, or multi-pair distances; they are slow.
     (b) the standard algorithm length for the recognised case (`recognizeF2L` on `view(...)` + 1 for pre-AUF), when the case is a known one.
   - Show it in the scorecard as a moves column, "11 (opt 6 · alg 8)", and as a ✗ verdict item when a pair used ≥ 4 more moves than the standard algorithm (or, without a std alg, ≥ 5 more than optimal). The item names the case, shows a short optimal or standard solution, and links Train to that case.
   - Compute lazily, off the critical path:
     - in the analysis modal, through the existing `useSolverFacts` hook (worker if one exists, else idle-time after first paint, with a loading shimmer);
     - on the Solve page, the result may appear a moment later as an extra line, without reordering the existing items.
   - Measure cold-start cost in the browser; if the first solver build takes more than about 1 s, prebuild it at idle time after the app loads.
   - Cache the results with the facts (version bump).
