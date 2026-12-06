# UX proposal A — Verdict-first coach

Status: concept. Builds on `01-analysis-research.md` (budget, baselines, tiers). Mockup: `mockups/A-verdict-coach.html`, real numbers from solve 13 (14.40 s) and its 18-solve session.

## The idea

Between two solves you have about three seconds and no free hand. So the app does the reading for you: **one sentence, then ✓ and ✗ rows ranked by seconds**. The timeline and the stage table stay, but as evidence for the sentence, not as the thing you have to interpret.

Rules for every verdict:

- Headline of at most 12 words. Good things first, then the biggest loss.
- At most 2 ✓ and 3 ✗. Each ✗ carries one number: seconds lost against **your own median**. Level targets never appear in a verdict (they have their own section).
- Every ✗ has two actions in the full analysis: **Show me** (replay jumps there) and **Train** (opens the matching trainer or drill).
- If nothing passes the threshold, the app says so. It does not invent a finding.

## 1. Solve page, right after the solve

The `TPS | turns | fluency | method` line is removed. Desktop:

```
[Session focus]        NEXT SCRAMBLE  R2 U' F2 D' ...            [cube]
 pair 1 pause ×4
                              14.40
 Recent solves         −0.37 vs your usual 14.77
 #13 14.40 ✗ pair pauses
 #12 14.65 ✗ cross +1.0   Fast cross and OLL — but 2.4 s extra
 #11 17.49 ✗ F2L +1.6     waiting before F2L pairs.
 #10 13.41 ✓ F2L −0.8
                       ✓ Cross 1.02 s      −0.4 │ ① Pauses before all 4 pairs  +2.4 s
                       ✓ OLL 24 1.76 s     −0.4 │ ② Undo in pair 2 (F' … F)     0.7 s
                                                │ ③ PLL V, 1.04 s to recognise +0.6 s
                            ①  ②                          ③
                       [▓▓░▓▓▒▒▓▓▒▒▒▓▒▓▓▓▒▒▓▓▓▒▒▓▓▓▓░▓▓▓▓▓▒▓▓▓▓▓]
                        '        (usual)         '     '      '
```

Phone: the same block under the timer, cut to 1 ✓ and 2 ✗ plus "1 more ✓ · 1 more ✗". The top ✗ is the only bold row. Nothing needs a tap; the first move of the next scramble dismisses it, as today. A tap on the block opens the full analysis; a tap on a row opens it at that moment.

**What it says, by situation** (all in the mockup):

| Situation | Headline | Rows |
|---|---|---|
| Good / mixed (solve 13) | "Fast cross and OLL — but 2.4 s extra waiting before F2L pairs." | 2 ✓, 3 ✗ |
| Average | "A normal solve — every stage within your usual range." | none |
| PB (solve 4, 11.94) | "New best. F2L in 5.85 s — 2.3 s under your usual." | ✓ only, plus one grey "Next: PLL Ga +0.5". No red on a PB. |
| +2 | "14.40 on the cube, +2 for the last turn." | verdict judges the 14.40 |
| DNF | "Stopped in PLL after 12.2 s. Up to there: cross and F2L as usual." | finished stages only; no time comparison; not in baselines |
| Under 5 solves | plain stage times, "Verdicts start after 5 solves — 3 to go." | mistakes only |

**Not nagging.** Three mechanisms:

1. *Threshold.* A ✗ appears only if it is at least 0.3 s and above your own median for that category. By construction a category cannot be flagged in most solves.
2. *Say it once.* When the same topic is flagged again within the session, the sentence is not repeated. It shrinks to a streak counter ("Pair 1 pause · 5th in a row") and the headline goes to the next-ranked item. A new worst value for the topic is the one exception.
3. *Promote to the session.* After three in a row the topic becomes the **Session focus** card above the recent list and leaves the per-solve rows. From then on the solve only reports progress on it ("pair 1 pause 0.4 s — streak ended").

## 2. Timeline

The bar keeps real time on the x axis and the stage colours. Changes:

- Height 10 → 14 px. Every pause over 0.3 s is drawn where it happened as a faded gap, including those inside a stage. Recognition is no longer a special head; it is just the first gap.
- **Only the gaps named in the verdict are marked** (red hatching), with numbered pins ①②③ that match the ✗ rows. Sentence and bar share one numbering, so the bar is read as a picture of the verdict.
- Above each group: seconds, plus the delta only when the stage is a ✓ or ✗.
- Below: one grey tick per stage at the point where you usually are. Overshoot is visible without numbers.
- No hover popup. Tap a segment or pin: the analysis opens at that moment.

## 3. Full analysis

Opened by tapping the result. Desktop: modal as today, content left, replay right. Phone: full-screen sheet; the replay becomes a sticky mini player (64 px cube, scrubber) that follows "Show me".

Order:

1. **Verdict.** Headline, ✓ rows, ✗ cards. Each ✗ card: title, seconds, one or two sentences of evidence in plain numbers ("1.02 · 1.42 · 1.08 · 1.13 s = 4.65 s, your usual is 2.20 s"), `▶ Show me · 2.8 s`, `Train · F2L from this cross`, and a trend chip where one exists.
2. **Where the time went.** One bar: turning 9.67 s / pauses over 0.3 s 4.73 s. Under it the annotated timeline.
3. **Stages.** Today's table with a "vs you" column and move counts against a reference. F2L opens into its four pairs.
4. **What to train.** The only place with level targets ("Pause before a pair 1.16 s · target 0.3 · typical sub-12"), labelled rule of thumb, level editable.
5. **⋯ menu.** Explore this scramble (CFOP only), view stages as LBL, Roux and ZZ, move, delete.

**Show me.** The replay jumps to one second before the moment, plays through at 0.5× and loops, with a caption ("F′ — nothing for 0.52 s — F back"). The stretch is marked on the scrubber and the moves are highlighted in the move list. The selected ✗ card stays outlined.

**Train.** Mapped as in the research doc: pair pauses → Slots trainer from this solve's state after the cross; undo on a case → `openDrill` for AF2L 11; PLL recognition → PLL trainer, Recognize mode, case V; cross → Cross trainer at the optimal length.

**Progressive results.** Tier 1 verdicts are on screen at once. Tier 2 normally finishes before the tap; if not:

- Tier 2 only **adds**: a detail line inside an existing card, a cell in the table. It never reorders, replaces or removes a card you may already be reading.
- Pending places show a short skeleton with a label ("checking whether an easier pair was free…").
- Low-confidence facts arrive as a question in a blue-edged note, never as a ✗ of their own: "Did you see it? The front-right pair was 4 moves away (U R U R′)."

**Roux / ZZ.** Off. Nothing is computed for them after a solve or when the analysis opens. They are two entries in the ⋯ menu, labelled "computes on click, about 10 s the first time". A setting can hide them. The Analyze page computes the session's method only.

## 4. Session hooks

- **Trend chips** on ✗ cards, from the stored insight records: "pair 1 pause: 4th solve in a row" (real: 0.92, 0.81, 0.68, 1.02 s in solves 10–13), "V twice this session, both slow (0.93, 1.04 s; your PLLs 0.75)".
- **Session focus card**: one topic at a time, the one with the longest streak or the largest summed loss, with a five-solve sparkline and a Train button. It replaces the repeated sentence (section 1).
- **Recent list**: each row gets its top verdict item as a three-word tag ("✗ pair pauses", "✓ F2L −0.8", "—"). The list becomes a scan of what went wrong, not only of times.
- Chips link to Stats, filtered to that category.

## 5. Layouts and themes

- Desktop: recent list and focus left, verdict centre under the timer, cube right. ✓ and ✗ in two columns.
- Phone: one column; timer, headline, three rows, slim bar, focus, recent list. Minimum row height 32 px; Train buttons only in the full analysis, so nothing is hit by accident with a cube in hand.
- Colour: the app stays neutral gray. Green and red are used only for ✓ / ✗ text, pins and the hatched gaps. Both have darker light-theme values (`#047857`, `#be123c`). Meaning never rests on colour alone: ✓, numbered pins and signs carry it too.

## 6. Known weaknesses

- **A wrong sentence costs more than a wrong number.** "Waiting before pairs" may be a y rotation (no gyro on 18/18 solves). Wording must stay at what was measured ("pause"), and "probable rotation" must lower the rank.
- **Template fatigue.** There are perhaps 15 sentence shapes. After 200 solves they will be read as wallpaper, whatever the anti-nag rules do. The numbers change; the words do not.
- **The cap hides things.** Five rows at most means the fourth problem is never mentioned on the Solve page. People who like scanning a full table get less at first glance than today.
- **"Nothing stood out" on about 4 in 10 solves** can feel empty, and it may tempt us to lower thresholds, which would bring the nagging back.
- **Cold start and small samples.** No verdict under 5 solves; case verdicts are provisional for a long time (0–3 samples per OLL / PLL case in 18 solves).
- **Reading takes longer than seeing.** A sentence needs about two seconds of attention; a familiar picture needs less once learned. This direction bets on the sentence.
- **Text needs translating and space.** Headlines wrap to two lines on a phone; other languages will be longer.
- **Ranking by seconds favours F2L pauses almost every time**, because that is where the time is. The session-focus promotion is the only thing that lets items two and three reach the headline.
