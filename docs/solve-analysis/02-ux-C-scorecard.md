# UX direction C — Stage scorecard

Status: concept. Mockup: `mockups/C-scorecard.html` (static, real numbers from solve 13, 14.40 s). Builds on the model in `01-analysis-research.md`; nothing here changes it.

## The idea

A solve is a line score. Seven stages (Cross, pairs 1–4, OLL, PLL), each with the same four measurements, each cell judged against the solver's own norm. The page never writes an essay; it shades the cells that are unusual and labels the single biggest win and loss. The same seven cells appear at three sizes:

| Size | Where | Content |
|---|---|---|
| Strip (7 tiny blocks) | recent list row | shade only |
| Chips (one line) | under the timer | stage + Δ total |
| Scorecard (grid) | opened solve | look / pause / turn / moves / total per stage |

Because the unit is identical everywhere, a glance at the recent list is already a trend chart.

## 1. Solve page, right after a solve

```
 SOLVES   C1234OP            next scramble: R2 U' F2 D ...
 13 14.40 ▫▫█·· ▫█                     14.40
 12 14.65 █▫█▪▫··        ▽ −0.37 vs your median 14.77 | 65 moves | turning 67 %
 11 17.49 █▫█·▪··
 ...                [Cross][ P1 ][ P2  ][ P3 ][ P4 ][ OLL ][ PLL ]
                     −0.37 −0.61 ▲+0.93 +0.06 +0.27  −0.50  ▲+0.60
                                  WORST               BEST
            BEST OLL 24 turned in 0.97 (−0.57) · WORST 1.42 look before pair 2 (+0.95), then F′ F undo
             1.02          8.41 (3.67 idle)            1.76     3.21
            [██▒████▒▒▒███▒▒▒▒█▓██▒▒▒████▒▒▒████▒▒█████▒▒██████████]   ▒ = not turning
```

- **Summary line** replaces `TPS · turns · fluency · method`: Δ to the median, moves, turning share.
- **Chip line**: seven equal-width chips, always in the same order, so position carries meaning after a few solves. Each shows the stage total's Δ to the solver's median. Shaded by distance from the norm; neutral chips are grey. Exactly one chip is tagged WORST and one BEST (only if beyond the threshold).
- **Caption**: one line that reads the two tagged chips aloud, naming the component (look or turn) that caused it, and any detected mistake. It is generated from the cells, not a separate verdict engine.
- **Budget bar** replaces `SolveTimingBar`: same stage colours and real-time x axis, but idle spans are hatched where they happened and a mistake span is cross-hatched orange. The bar's parts sum to the solve time.
- **Recent list**: each row gains the seven-block strip. Slow blocks sit slightly high, fast ones slightly low, so the pattern survives without colour.
- Tap or click on any chip or segment opens the full analysis with that row expanded. Nothing depends on hover.

What it says by kind of solve (all real solves from the export, see the mockup):

| Kind | Headline | Chips |
|---|---|---|
| PB (11.94) | green `PB by 2.58` badge, ▼ −2.84 | five blue chips; PLL still orange: "still open: PLL +0.54" |
| Ordinary (14.89) | "+0.31 · your norm" | mixed; caption ends "wins and losses cancel" |
| Slow (17.49) | ▲ +2.91 | pair 2 +2.46 tagged WORST, and pair 4 still gets BEST |
| Broken algorithm (31.34) | "not counted in your medians" | PLL chip striped "✕ broke"; other chips judged normally |
| +2 | time with `+`; Δ uses the penalised time | chips use the raw time |
| DNF | `DNF (14.40)` | chips outlined, not filled; never enter a baseline |

Tier 1 only: timestamps, stage boundaries, cached medians. Under 50 ms.

## 2. The encoding

**Rows:** Cross · Pair 1–4 (slot + case) · F2L subtotal · OLL (case) · PLL (case) · Solve total.

**Columns:**

| Column | Definition | Target reference (sub-12) |
|---|---|---|
| Look | gap before the stage's first move | 0.3 pair / 0.4 OLL / 0.5 PLL |
| Pause | idle above 0.3 s inside the stage | 0 |
| Turn | the rest: hands moving | stage target minus look |
| Moves | turns in the stage | cross optimal; pair reference; algorithm length (Tier 2) |
| Total | look + pause + turn | 1.4 / 1.58 per pair / 1.9 / 2.4 |
| Bullet bar (desktop) | bar = this solve, line = your median, diamond = target | — |

Look + Pause + Turn = Total in every row, and the Total column sums to the solve time, so the grid is the research document's partition, tabulated. The F2L subtotal row is where solve 13's story shows: turn 3.54 (▼ −1.64), look 4.65 (▲ +2.45), total 8.41 (+0.12). Hands faster, eyes slower, net zero. A stage-time table hides this.

**Three reference points per cell:** the value; the Δ under it; and a header switch `vs you | vs sub-12 ▾` that changes what the Δ and shading mean. "Vs you" is the default and the only mode that produces BEST/WORST tags. "Vs sub-12" is labelled "rule of thumb · what to train, not a verdict". The bullet bar shows both references at once for the total.

**Shading scale** (five steps), z = Δ ÷ max(MAD, floor), floors 0.25 s for cross/OLL/PLL and 0.3 s per pair, 0.2 s per look cell:

| z | Meaning | Mark |
|---|---|---|
| ≤ −2 | much faster | strong blue, ▼, bold |
| −2…−1 | faster | pale blue, ▽ |
| −1…+1 | your norm | no fill, grey Δ |
| +1…+2 | slower | pale orange, △ |
| ≥ +2 | much slower | strong orange, ▲, bold |

Blue/orange instead of green/red: distinguishable under the common colour-vision deficiencies, and it avoids "red = you failed" on a solve that is merely average. Colour is never the only channel: arrow direction, filled vs hollow arrow, the sign, and bold weight repeat it. In the strips, vertical offset and filled vs outlined blocks do the same.

**Level target:** the band below the average of the last 50 solves (14.9 → sub-12); changed from the header dropdown, remembered. Per-pair targets are the F2L target ÷ 4.

**Small samples:**
- stage with n < 5: value shown, dashed outline, no shade, tag `n=3`;
- n 5–11: shading capped at the pale step;
- case with fewer than 3 occurrences: compared with all OLLs/PLLs, tagged `first time seen` or `n=1` next to the case name (solve 13: OLL 24 and V perm);
- the header always shows the baseline size (`vs you n=16`).

## 3. Full analysis

Order, top to bottom (desktop: replay in a fixed left column, the rest scrolls):

1. **Header**: time, Δ, reference switch, Share, `⋯`.
2. **Where the seconds went**: the budget bar, then loss categories as a ranked mini-table (seconds, Δ to the usual amount). Solve 13: looks before pairs 3.45 (▲ +2.10), PLL recognition 0.54, undo 0.52, OLL recognition 0.39, extra cross move 0.15.
3. **Scorecard**. One row open at a time. The open row shows:
   - the stage's moves with pause pills inline (`⏸ 1.42  F′  ⏸ 0.52  F↺  U F′ …`), pill width by duration;
   - the case, moves vs shortest and reference, the distance trace;
   - "Easier pair" from the solver, worded as a question: "FR was a 4-move pair (F2L 4): U R U R′. Did you see it?";
   - this stage's last solves as a strip;
   - actions: Replay from here · Drill slots from this position (`openTrainer`) · Drill the case (`openDrill`).
4. **Your form** (section 4).
5. Solve moves.

**Replay**: selecting a row seeks the replay to that stage's start; a pause pill seeks to that moment. While playing, the current row is highlighted.

**Progressive loading**: every timing cell is Tier 1 and present at open. Tier 2 facts (moves reference, shortest, easier pair, cross optimal) show a shimmer in their own slots and fill in; they never move a timing cell or change a shade, so the grid does not jump. Budget rows from the solver carry a `solver` tag.

**Roux / ZZ**: off. Not computed, not stored. `⋯` (and a "Not computed unless asked" block under the replay) offers "Roux / LBL view of this solve" and "Scramble explorer (CFOP only)"; other methods are enabled in Settings › Analysis. The CFOP/LBL/Roux toggle leaves the top of the modal.

## 4. Session hooks

- **Recent-list strips**: read down a column to see a stage's run of form.
- **Your form**: a stage × solve matrix in the modal, current solve framed, with one generated pattern line ("pair 1 and pair 2 are most often your worst stage; looks before pairs were the largest idle category in 18 of 18 solves") and a link to session stats.
- **In each open row**: that stage's strip plus one sentence ("slower than usual in each of the last 4 solves").
- Session stats can reuse the grid with medians as values: a season scorecard.

## 5. Layouts

- **Desktop**: 6 data columns + bullet bar; replay left at 250 px.
- **Phone**: chip line stays seven across (label 9 px, Δ 10.5 px, tested at 375 px). The scorecard keeps Stage · Look · Turn · Total; Pause folds into the stage cell as `⏸ 0.22 · undo`, Moves and the bullet bar move into the open row. The modal becomes a full-screen sheet with the replay as a sticky 64 px strip. The recent list becomes a horizontal row of time + strip.
- **Light/dark**: two token sets for the five shades (translucent on dark, solid tints on light); stage colours unchanged.

## 6. Known weaknesses

- **It shows, it does not tell.** A newcomer sees 40 numbers. The caption and tags mitigate this, but the direction assumes a user who likes stats sheets.
- **Per-pair baselines are by pair index**, not by case or slot, so a hard case in pair 2 reads as "slow". Case-level baselines need hundreds of solves.
- **Shading every unusual cell** breaks the research document's "at most three marks" rule; noisy early on, when MADs are unstable. The n-gates only partly fix this.
- **Two modes, one palette.** Target mode can make an excellent solve look orange. The label helps; some users will still read it as a verdict.
- **Fixed seven chips** assume CFOP. Roux needs its own row set; skipped stages and two pairs solved by one move need an empty-cell convention.
- **Phone density.** Three columns of two-line cells is the limit; the Pause column, which holds the most novel signal, is the one that gets folded away.
- **Advice is weak.** Drill links exist per row, but nothing ranks what to practise across solves; that is left to session stats.
