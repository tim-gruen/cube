# Coaching research: 15 → 12 → 10 s with CFOP

December 2026. For the people building the coach. Read section 0, the targets table (8) and the ten recommendations (9) first.

**How to read the evidence**

- **[A]** exact computation, or a meta-analysis
- **[B]** published data, but small or biased
- **[C]** opinion of a top solver or coach, or self-reported community data
- **[D]** anonymous guide, vendor claim, one person's report
- **[P]** my proposal. Most pass marks are [P]: the sources describe drills, almost never pass marks. Keep them configurable and label them "rule of thumb" in the UI.

Source ids (S1…) are listed in section 10.

## 0. What matters most

1. **F2L pauses are the biggest lever, and cross *time* probably is not for this user.** The medians in `docs/solve-analysis/01-analysis-research.md` (only 18 solves) are cross 1.39, F2L 8.20, OLL 2.14, PLL 2.64. Against the typical 12 s solve in S1 (1.5 / 6.0 / 1.9 / 2.6), F2L holds about 2.2 s of the gap, OLL 0.2 s, and cross and PLL about nothing. Recheck with more solves before ranking training. *This is our reading of one user's times, not a finding of a study.* S3 does not say that pauses matter more than turning: from 15 to 12 s both are about half of the difference (section 1.2).
2. So the cross trainer pays off mainly through what follows the cross: **planning it so well that pair 1 starts without a stop.**
3. **Rank cross solutions by ease of turning, not by length.** If the solver may choose the front, 88 % of all crosses have an optimal solution without a B move, and 99 % have one within one extra move [A, computed].
4. Practice science supports only modest rules (section 7). It gives no best session length, no best plan length and no exact success rate. Do not claim any.

## 1. Stage splits, moves, turning speed

### 1.1 Seconds per stage

Recognition is included in the stage that follows it. PLL includes the last U turn.

| Average | Source | Cross | F2L | OLL | PLL | Sum |
|---|---|---|---|---|---|---|
| 15 | S1 Zemdegs' table [C] | 2.0 | 7.5 | 2.3 | 3.2 | 15.0 |
| 15 | S2 proportions [C] | 1.8 | 7.5 | 2.5 | 3.2 | 15.0 |
| 15.2 | S3 videos, 21 solves [B] | 2.25 | 7.7 | 5.2 together | | 15.2 |
| 15.0 | S4 one solver, 25 solves [D] | 2.16 | 7.48 | 2.36 | 3.03 | 15.0 |
| 12 | S1 | 1.5 | 6.0 | 1.9 | 2.6 | 12.0 |
| 12 | S2 | 1.4 | 6.0 | 2.0 | 2.6 | 12.0 |
| 12.4 | S3, 12 solves | 1.5 | 6.7 | 4.2 together | | 12.4 |
| 10 | S1 | 1.2 | 5.0 | 1.65 | 2.15 | 10.0 |
| 10.8 | S4 one solver, ao50 | 1.31 | 5.68 | 1.72 | 2.08 | 10.8 |
| 9.9 | S3, 12 solves | 1.25 | 5.1 | 3.6 together | | 9.9 |
| 9–10 (single solves) | S5 reconstructions [B] | 14 % | 43 % | 21 % | 22 % | 100 % |
| 8 | S1 | 0.95 | 4.05 | 1.3 | 1.7 | 8.0 |
| 8.1 | S3, 8 solves, 3 videos | 1.0 | 4.3 | 2.9 together | | 8.1 |
| 7–8 (single solves) | S5 | 15 % | 47 % | 18 % | 21 % | 101 % (rounding) |

**The parts add up.** The sources agree on the shape: cross 12–15 %, F2L 43–54 %, last layer 34–43 %. The real disagreement is F2L against last layer. S5 has the larger last layer, but it holds selected good solves by very fast people, not averages.

How strong each one is:

- **S1** is the best single reference and covers every level. The numbers come from a second sheet, titled "Brainstorm Reference Chart", in the spreadsheet behind the CubeSkills tool. They are a world champion's estimates, partly based on S2, not measurements. He treats deviations under **20 %** as not very significant. Adopt that tolerance.
- **S2** averages "hundreds of solves" by sub-10 solvers. Using the same proportions at 15 s is its author's assumption.
- **S3** has measured pauses, but only in 43 of its 69 solves, by 11 of its 16 solvers. The band averages here are my own calculation from its published raw data. What it can say is in section 1.2.

### 1.2 Moves, turning speed, pauses (S3 raw data, my averages)

| Solve time | Cross moves | F2L | LL | Total | TPS overall | TPS while turning | Pause share | F2L pauses | LL pauses | Rotations |
|---|---|---|---|---|---|---|---|---|---|---|
| 15.2 | 6.9 | 33.5 | 31.9 | 72 | 4.8 | 7.7 | 40 % | 3.75 s | 1.7 s | 5.0 |
| 12.4 | 7.3 | 33.7 | 25.6 | 67 | 5.4 | 8.7 | 39 % | 3.0 s | 1.6 s | 3.3 |
| 9.9 | 6.5 | 30.8 | 24.0 | 61 | 6.2 | 9.3 | 31 % | 1.8 s | 1.1 s | 1.6 |
| 8.1 | 6.3 | 30.8 | 21.9 | 59 | 7.2 | 10.5 | 30 % | 1.4 s | 0.9 s | 3.5 |

Pause columns rest on only 6–12 solves per row. F2L pauses include the stop after the cross, which alone is 1.0 / 1.0 / 0.5 / 0.3 s.

- Other move counts: median 59–62 for 8–10 s solves (S5). Zemdegs averaged 58 with slices counted as one move (S6). Practical range: **55–62 at 10 s, 57–67 at 12 s, 60–72 at 15 s.**
- Speed needed is plain arithmetic: 60 moves in 15 / 12 / 10 / 8 s = 4.0 / 5.0 / 6.0 / 7.5 TPS overall, pauses included.
- S3 found **no link between F2L move count and solve time** (r = 0.05) [measured]. Coaches still recommend efficiency (S7, S8) [opinion]. Move count matters where one case is clearly wasteful [our guess].
- **Recognition against execution.** I found no public benchmark for OLL and PLL separately at these levels. Known: LL pauses together, as above. Execution only, for solves around 8 s (S5): OLL 1.13 s, PLL 1.44 s. Splitting S3's pauses roughly evenly over OLL and PLL gives the recognition targets in section 8 [P].

**Do not compare our idle seconds with S3.** S3 counts video frames with no layer moving. We count time above 300 ms between turn timestamps, which gives smaller numbers. Compare the user with their own history, and use the *ratios*: from 15 to 12 s, F2L pauses fall by about 20 %; from 15 to 10 s, by about half.

#### What S3 really says about pauses, regrips and turning

Read in full, with its raw data, on 27 December 2026. This replaces "fix pauses first", which stood here with S3 as its source.

**What was done** [measured]. 69 solves from 16 YouTube videos, one solver each, 3 to 5 solves a video, looked at frame by frame at 30 frames a second. How the videos were chosen is not said. A **pause** is any time in which no layer moves, however short. A **regrip** is a thumb that moves to another side of the cube; every cube rotation counts as two. Other fingers, and a hand that only shifts, were not counted. The survey of 1,385 people in the same paper has nothing on pauses or regrips.

| Against solve time | r in the paper | Our check: solvers drawn again, 95 % | Solves up to 20 s only | Faster and slower solves of the same person |
|---|---|---|---|---|
| Pause share | 0.72 (43 solves) | 0.32 to 0.86 | 0.51 | 0.43 |
| Regrips | 0.75 (69) | 0.64 to 0.85 | 0.76 | 0.53 |
| Turns per second, pauses included | −0.84 or −0.85 (69) | −0.91 to −0.73 | −0.80 | −0.53 |
| Rotations | 0.48 (69) | 0.22 to 0.70 | 0.59 | 0.31 |

The paper has **no partial correlations**, and its p-values treat solves of one person as independent, which they are not. Ours, on the 43 solves with pauses: regrips with the pause share held equal 0.60 (0.32 to 0.83); pause share with regrips held equal 0.49 (0.10 to 0.69). Up to 20 s: 0.77 and 0.19 (−0.16 to 0.52). So a regrip count is not just another word for pausing. It is not shown to be a cause either: whoever hesitates or takes a worse pair also regrips more.

**15 to 12 s: pauses or turning?** [measured, our calculation; different people in each row]

| Solves | n | Pauses | Turning | Regrips | Turns |
|---|---|---|---|---|---|
| 14 to 18 s (mean 16.2) | 14 solves, 5 people | 6.6 s | 9.6 s | 22 | 70 |
| 11 to 14 s (mean 12.7) | 10 solves, 6 people | 4.9 s | 7.8 s | 16 | 66 |
| 9 to 11 s (mean 9.8) | 9 solves, 4 people | 3.1 s | 6.7 s | 9 | 61 |

- First step: pauses −1.7 s (0.6 to 3.0), turning −1.8 s (0.4 to 3.0). **About equal; which is larger cannot be said.** With slightly other limits the larger one changes. Our third critique said "turning fell more than pausing": withdrawn.
- Second step: pauses −1.8 s (1.0 to 2.6), turning −1.1 s (0.4 to 2.0). Pauses may be ahead.
- Over all solves up to 20 s, one second less is 0.52 s of pauses (0.37 to 0.67) and 0.48 s of turning. Inside one person's own solves: 0.58 and 0.42.
- "Turning" here is everything that is not a pause: fewer turns, faster turns, better overlap.

**For one person going from 15 to 12 s it can say:** solvers at 12 s pause less *and* turn for less time, by about the same amount, and move their thumbs less. **It cannot say:** what they practised, what came first, what a regrip costs in seconds, or that taking regrips away makes anybody faster. Nobody was followed over time.

| Statement | Basis |
|---|---|
| Pauses and turning time are both lower at 12 s than at 15 s | measured, few people |
| Regrips go with solve time at least as clearly as pause share does | measured, few people |
| "Above 15 s, reduce regrips and rotations, and pauses" | opinion of the authors, drawn from the correlations |
| "From 20 to 10 s about 6.2 s come from less pausing" | the authors' calculation between different people |
| F2L is where most improvement is; look ahead first | expert opinion (Zemdegs, quoted in S3; S7) |
| F2L pauses first for this user | our guess, from this user's own times against S1 |

### 1.3 Where the time goes

| Step | Cross | F2L | OLL | PLL |
|---|---|---|---|---|
| 15 → 12 (S1) | −0.5 | **−1.5** | −0.4 | −0.6 |
| 12 → 10 (S1) | −0.3 | **−1.0** | −0.25 | −0.45 |

F2L is half of each step. In S3, about 0.7 of the 1.0 s F2L gain (15 → 12) and 1.2 of the 1.6 s gain (12 → 10) is fewer pauses [measured, our calculation]. That is F2L alone; over the whole solve, pauses and turning share the first step about equally (section 1.2). These compare different people, not one person improving.

## 2. Training that pays most

### 2.1 Order

This order is our guess, from S1's stage times and what coaches advise. No study compared orders. S3 gives no reason to leave turning and regrips until 12 s: at 15 s they differ as much as pauses do.

| | 15 → 12 | 12 → 10 |
|---|---|---|
| 1 | F2L pauses: tracking the next pair | Cross+1 on most solves |
| 2 | Cross blind in one go, then first pair on easy scrambles | "Knowing" the next pair, not only tracking it |
| 3 | The 3–5 last-layer cases that cost the most, and any gaps in full OLL | OLL prediction, PLL recognition, final AUF |
| 4 | Wasteful F2L cases, back slots | Regrips, fewer rotations, turning speed |

Supporting community data [C], S9 (1,400 answers, self-reported, English-speaking online cubers):

- **First pair planned "most of the time": sub-17 7 %, sub-15 21 %, sub-13 26 %, sub-10 70 %, sub-9 92 %.** Cross+1 is therefore a sub-10 skill. Start it at 15 s, but do not make it a condition for sub-12.
- Full cross planned most of the time: 94 % already at sub-20.
- Full OLL known: sub-15 73 %, sub-12 90 %, sub-10 87 %. Full PLL: about 95 % at sub-15.

### 2.2 Protocols

Drill ideas are sourced. **Doses and pass marks are [P]** unless stated.

**A. Cross in one go** (S2, S10, S11: plan everything, eyes closed, execute)
- Dose: 15 scrambles, 8–10 min. No planning limit at first.
- Pass: correct, no gap over 0.4 s, at most 7 moves (8 to begin with, or one more than the shortest way where that is longer). Block passed at 12 of 15, in two sessions.
- Progress: limit 30 → 15 → 10 s. Difficulty by optimal length 4 → 5 → 6 → 7, then random. Then require at most optimal + 1.

**B. Cross+1** (S8, S10, S12, S13)
- Plan cross and first pair without a time limit, close eyes, execute, retry the same scramble on failure. S13's tip: follow a **corner that ends in the U layer** first, then its edge.
- Progress: start with optimal 2–3 move crosses, then 4, 5, 6. Next: 15 s limit.
- Pass, for two pairs in one go: both solved, no gap over 0.4 s between them. Looking before each pair (S7) is another drill, there the wait may be longer. 7 of 10 at one length moves up.
- Expected effort: the only progress record I found is one person (S13 [D], averaging 15.9 s). For 4-move crosses they needed about **1,000 attempts, at a couple of hours a day for a week,** to get planning under 15 s. Failures fell from about 70 % to 10 % (their estimate). Tell the user it takes weeks.

**C. Tracking drill, untimed** (S7, Zemdegs)
- Find pair 1 and its moves. Before turning, find pair 2. Turn pair 1 while watching only pair 2. Repeat. Requirement: each pair can be solved without looking at it.
- Dose: 8–10 solves, 10 min. Pass: 3 of 4 transitions under 0.4 s at any turning speed.

**D. Metronome** (S7, S8, S14)
- One turn per beat from cross to the end of F2L.
- The sources disagree on the start: 60 bpm, plus 20 when a solve has no missed beat (S8), or the user's current pace (S14). S2 calls it less useful above about 200 bpm. S14 adds an occasional solve at goal speed.
- [P] Start at 60 % of the user's own F2L pace (moves ÷ seconds × 60; 32 moves in 8.2 s ≈ 235 bpm, so about 140). Plus 10–20 bpm after two solves in a row with at most one missed beat. Dose 6–8 solves.

**E. Two-look F2L** (S7), from about 12 s: plan two pairs, solve them blind, look once, repeat. 5 solves. Pass 3 of 5.

**F. F2L cases and back slots**
- Pick at most 3 cases with moves ≥ reference + 3 **and** at least 3 occurrences. 10 repetitions each, then mixed. S2 and S10: most cases in 8 moves or fewer.
- Back slots: fast solves put pair 1 in the back right most often, 35 % (S5). That may be a result of skill, not a cause. Coaches teach it because pairs in front are easier to see (06, section 6) [C]. An option, not a rule.
- S5: a rotation costs about 0.10 s per pair; adding a third or fourth face to turn costs about 0.21 s. "Never rotate" is not supported for F2L. S3 does find fewer rotations and regrips among faster solvers.

**G. Last layer**
- Rank cases by *seconds lost × frequency*. Drill the worst 3–5. Keep recognition and execution apart.
- Recognition: show the case, measure to the first turn, cases mixed. Execution: known case, repeated, then mixed.
- Zemdegs also practises regrips before an algorithm, using last slot + last layer scrambles (S15). So drill from the last pair, not only from a ready case.
- If OLL is still two-look, complete it: 2–3 new cases a day, reviewed with spacing.
- Prediction (S7): before the last pair, predict the edge orientation, later the whole OLL. Treat it as a stretch goal before about 11 s [P].
- Do not suggest COLL, OLLCP or avoiding dot OLLs for time savings here. S5: dot OLLs cost only about 0.16 s, influencing the last slot costs about 0.27 s, and COLL or OLLCP showed no clear gain.

**H. Finger tricks:** calm hands, standard tricks, better algorithms, repetition (S15). The cube cannot see fingers, so link to a video and measure only the result.

**I. Consistency:** no source gives a tested protocol. Count disasters and their causes instead (section 3).

**Timed or untimed?** Zemdegs spends at least half his practice on plain timed solves, and more deliberate practice when technique needs changing (S16 [C]). In S9, people who mostly time their solves are faster, which does not show cause. [P] Use about 50 % drills and 50 % timed solves.

## 3. What the smart cube can measure

| Skill | Metric | Pass mark [P] for sub-12 | How it misleads |
|---|---|---|---|
| Cross planning | Largest gap inside the cross | ≤ 0.4 s in 80 % | A regrip or rotation is also a gap. A slow, even cross can hide unplanned moves. |
| Planning time | Scramble finished → first turn | ≤ 15 s | Phone calls, resting, untouched cube. Drop values over 60 s, use the median, say "about". |
| Cross efficiency | Moves − optimal | median ≤ +1 | Optimal can be awkward. Extra moves may prepare pair 1. |
| Cross+1 | Gap from last cross turn to first pair turn; **time to cross + first pair done** | gap ≤ 0.5 s; time ≤ 24.5 % of the average (2.9 s at 12) (S2) | XCross, or a pair finished early. Show the combined time, not only the gap. |
| Lookahead | Idle time in F2L; gap before pairs 2, 3, 4 | 20 % under own baseline | Slow even turning scores perfectly. Always show it beside F2L time. Rotations look like pauses: subtract them using the gyroscope. |
| Metronome | Beats hit, longest gap | ≤ 1 missed beat | A double turn may report as two turns. Bluetooth delay: use the cube's own clock. |
| Case efficiency | Moves − reference, per case and slot | ≤ +2 | Pair choice and cancelled moves. Never judge on one solve. |
| OLL / PLL recognition | Last turn of the stage before → first turn that belongs to the algorithm; AUF shown apart | section 8 | Thinking during an AUF, or a slow last F2L turn. Prediction makes it near zero, which is a success. |
| Execution | First to last turn of the algorithm, turns per second | own best quarter | Different algorithms differ in length. Compare the same algorithm only. |
| Finger tricks | Gap per pair of turns, e.g. `R→F` | find the slowest 3 | Shows *where*, never *why*. |
| Rotations | Count from gyroscope | trend only | Drift, tilts, and turning the whole cube by habit. |
| Consistency | Share of solves over median × 1.25; spread between quarters | ≤ 10 % | Deleted or abandoned solves flatter it. Count them. |

**Rules for every number**

- Turn timestamps mark finished turns. A gap therefore contains the next turn's own time (about 0.1 s) and is never pure thinking.
- Merge double turns, and count a slice as one move or say otherwise. The cube reports M as two face turns, so our counts exceed published STM counts.
- The cube cannot tell a pause to *search* from one to *regrip*. Write "pause", not "you did not look ahead".
- **Noise.** If single solves spread by about 1.5–2 s (assumption; use the user's own spread), two blocks of 50 solves must differ by about **0.6–0.8 s** before the change is clear. An ao5 or ao12 proves nothing. Pass rates are noisy too: 12 of 15 is compatible with a true rate of 55–93 %. Hence "in two sessions".
- One PLL case comes up about 3 times in 50 solves (1 in 18), most OLL cases about once (1 in 54). Case advice from solves alone needs hundreds of solves. Drill data fills the gap faster, but recognition in a drill is easier than in a solve, so store them apart.

## 4. Cross facts

**Optimal length, one fixed colour, all 190,080 positions** [A] (S17; I recomputed it with a full search and got identical counts)

| Moves | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|---|
| Positions | 1 | 15 | 158 | 1,394 | 9,809 | 46,381 | 97,254 | 34,966 | 102 |
| % | 0.00 | 0.01 | 0.08 | 0.73 | 5.16 | 24.40 | 51.16 | 18.40 | 0.05 |

- Average **5.81** (a double turn counts as one move). Either of two opposite colours: 5.39. Any colour: 4.81.
- 30 % are solvable in 5 or fewer, 82 % in 6 or fewer. A trainer set to "4 moves" shows cases that come up in 1 of 19 solves: good for learning, wrong for judging the level.
- XCross, white, best of four slots: average optimal 7.35 (S18). For a slot fixed in advance: 7.98.
- **Good human crosses:** 6.2 moves and 1.20 s for elite solves (S5); 6.5 at 10 s, about 7 at 12–15 s (S3). So good practice is **about optimal + 1**. "8 or fewer" (S8, S10) is a minimum standard, not a goal.
- **Planning time:** I found no measured distribution. Known: 15 s is the competition limit; sub-20 solvers say they plan the full cross (S9). Guides that say "12–14 s" give no data [D]. In S9, 70 % of fast learners do *not* hold themselves strictly to 15 s in practice, against 57 % of slow learners. That is only a correlation, but it fits the advice to train without a limit (S8, S12). Goals [P]: cross in 15 → 10 → 8 s, leaving 5 s or more for pair 1.

## 5. Which cross is easy to turn

**Exact cost of avoiding faces** [A, own full search over all 190,080 positions, cross on D]. "Free front" means the solver picks the best of the four fronts in inspection, which costs no solving time.

| Faces used | Avg length, free front | Optimal length still possible | Within +1 move | Same, front fixed: optimal / +1 |
|---|---|---|---|---|
| all six | 5.81 | 100 % | 100 % | 100 % / 100 % |
| no B | 5.94 | **88 %** | **99 %** | 44 % / 83 % |
| no B, no U | 6.10* | 74 % | 97 % | 30 % / 55 % |
| no B, no L | 6.71* | 36 % | 77 % | 11 % / 36 % |

\* Averaged over the 99.8 % of positions that can be solved this way.

**So choosing the front is the strongest tool.** Name it as the first step: "hold blue in front, then …".

There is also plenty to choose from. In a random sample of 1,500 positions, the median position has 5 optimal solutions and about 140 more that are exactly one move longer. Only 20 % have a single optimum. **Score all solutions up to +1, then cut to the limit, never the other way round.**

**What makes it fast**

| Factor | Evidence |
|---|---|
| No rotation during the cross | S5: about +0.22 s for 5–7 move crosses. The clearest effect. |
| Number of different faces | S5: only +0.04 s per extra face in the cross. Small. |
| Double turns, D and B turns, regrips | S19 cost model, below |
| B turns are slow | Common opinion. **S5 does not confirm it:** elite crosses containing B were no slower (1.17 s, against 1.19 s with R). They choose when to use it, so for a 15 s solver keep a moderate penalty and calibrate it. |
| Wide turns | S5: crosses with f, d or b were slower. Few cases. |

**Cost model to start from** (S19, a widely used algorithm speed calculator; its author combined an earlier calculator with own tests [C]). Unit = one index-finger U flick:

- wrist turn R or L: 0.8
- U, F: 1.0
- D, B with the ring finger: 1.4; pushed instead of flicked: × 1.3
- half turn: × 1.65
- same finger used again too soon: up to +2.25
- regrip: at least +1, up to about 3
- rotation: 3.5

The two hands' wrist positions must be tracked: `R` then `R` again, or `R2` after `R`, forces a regrip. The model was built for algorithms known by heart, not planned crosses.

**Suggested effort [P]:** S19 costs plus 1.0 for each B, +3.5 for a rotation inside the solution and 0 for one before it. Use a bonus of −0.5 when the last turns leave the hands in the normal grip. A longer solution should win only by a clear margin (about 1 unit). Then **calibrate from the user's own crosses:** the median gap for each pair of consecutive turns shows which are slow for *them*. Fall back to S19 below about 15 samples per pair.

Zemdegs' own example supports this direction: `R U' R' U R U' R'` (7 turns) beats the shorter `F' U2' F R U2' R'` (S15).

## 6. Other smart cube apps

Reviews are thin. Complaints below come from public issue lists and single forum posts, so they show *that* something bothers people, not how many.

| App | Worth copying | Missing, or complained about |
|---|---|---|
| **Cubeast** (S20) | Recognition / execution per phase, link to share a solve, exercises per skill, external timers | No statistics per OLL / PLL case, no gyroscope use, shown algorithm differs from the one used, no recognition time for block steps despite long pauses. (Forum extracts, some several years old.) |
| **Acubemy** (S8, S21) | Goal time → the split holding you back; spaced repetition; **"what each fix would save"**: moves, turning speed, pauses. Largest claimed dataset (25M+ solves), benchmarks not published | Their October 2026 article announced cross and metronome training as still to come |
| **Cubedex** (S22) | Fast algorithm drills, learning status per case | Requested: recognition time per case (since added), session summary of all cases at a glance, **last layer with yellow on top**, hiding the solution |
| **csTimer** (S23) | Reliable, free, automatic splits by phase | Requested: use without looking at the screen: **a sound for "scrambled", "disconnected", "out of sync", "solve finished"**. Many reports are about connecting. |
| **Sub-X** (S24) | Splits against goal pace, pauses and turning apart, **every claim shows how many solves it rests on**, metronome, cross+1 planning timer | Predicts dates and AI text from few solves: we should not |

What this means for us:

- Nobody I found links *diagnosis → drill with pass mark → proof that solves improved*. That is the gap. (I read descriptions and issue lists. I did not use the apps.)
- Yellow on top, hands-free control and clear sounds are real requests, and match our user.
- Trust breaks first on lost turns, wrong cases and wrong step ends. If detection is unsure, say nothing.

## 7. Practice science

| Question | What is supported | What to build |
|---|---|---|
| Blocked or mixed? | Mixed practice helps retention overall, but the benefit is **almost negligible outside the laboratory** (S25 [A]). For transfer: 0.55 overall, 0.34 and not significant in applied settings (S26 [A]). A 2025 comment calls the broad claims overstated and the studies weak (S27). | Learn a new case in a short block (5–10 times), then mix. Do not sell mixing as proven to be better. |
| How often feedback? | A registered analysis of 37 studies found less feedback slightly better at best: 0.21 after a day, 0.06 at once, difference not significant (S28 [A]). Another in 2022 found no reliable effect and weak studies (S29). | No scientific reason to hide feedback, none to show more. Show pass / fail each time and one sentence at the end of the block. |
| Spread out? | Spaced beats massed: 0.46 over 63 studies (S30 [A]). Task type matters. One older review found the opposite for short single movements. | Several shorter days beat one long day. Within a session waits between tries have no support: one 2025 trial with a movement sequence found 2 s better than 30 s a day later (T45 in 06). |
| Pauses in a session | Short breaks lift performance at once but add no lasting learning (S31 [B], five experiments) | Offer breaks for freshness. Do not promise learning. Never judge progress by the first solves after a break. |
| Slow practice | Piano practice **below** maximum speed raised maximum speed, still present two months later (S32 [B], one study, finger sequences) | Twelve beginners, and the other half did not practise at all: it shows slow practice beats none, not that it beats fast. It does not speak against slow solves, no more. |
| Best difficulty | The "one ideal difficulty" idea has mixed evidence (S33). An "85 % rule" for this is not established. | 70–85 % success as a practical range [P] |
| Does practice type matter? | Deliberate practice explains about 26 % of differences in games (S34 [A], disputed both ways) | It matters, but does not guarantee sub-10. |

**Not found:** research on a 15 or 45 minute session, or on the best length of a plan, for cubing or a close skill. Zemdegs never followed a strict schedule and advises against forced practice (S16 [C]).

**Sessions [P]**

| | 15 min | 30 min | 45 min |
|---|---|---|---|
| Warm-up, not judged | 3 solves | 5 solves | 5 solves |
| Main focus (one skill) | 8 min | 12 min | 15 min |
| Second focus | – | 5 min, last-layer cases | 10 min |
| Timed solves, apply one cue | 5 solves | 12 solves | 20 solves |

- Keep one main focus for **1–2 weeks**, and re-evaluate after about 100 timed solves. That is long enough for the noise in section 3, not a scientific optimum.
- Test the skill at the start of the *next* session. Performance at the end of a drill overstates learning.
- A missed day changes nothing. No streak pressure.

## 8. Recommended targets

Medians over at least 50 solves. Times from S1, rounded. Treat ±20 % as normal.

| | 15 | 12 | 10 | Basis |
|---|---|---|---|---|
| Cross | 2.0 s | 1.5 s | 1.2 s | S1 |
| Cross + first pair done | 3.7 s | 2.9 s | 2.5 s | S2 (24.5 %) |
| F2L without cross | 7.5 s | 6.0 s | 5.0 s | S1 |
| OLL incl. recognition | 2.3 s | 1.9 s | 1.65 s | S1 |
| PLL incl. recognition, AUF | 3.2 s | 2.6 s | 2.15 s | S1 |
| **Sum** | **15.0** | **12.0** | **10.0** | |
| Cross moves (over optimal) | ≤ 8 (+2) | ≤ 7 (+1) | 6–7 (+≤1) | S3, S5, [P] |
| F2L moves | ≤ 34 | ≤ 32 | ≤ 30 | S3, [P] |
| Total moves | 60–72 | 57–67 | 55–62 | S3, S5, S6 |
| TPS overall | 4–4.8 | 4.8–5.5 | 5.5–6.2 | S3, arithmetic |
| F2L idle, against today | baseline | −20 % | −50 % | S3 ratios |
| Gap cross → pair 1 | ≤ 0.8 s | ≤ 0.5 s | ≤ 0.3 s | [P], S3 direction |
| Gap between pairs | ≤ 0.6 s | ≤ 0.45 s | ≤ 0.3 s | [P] |
| OLL recognition | ≤ 0.7 s | ≤ 0.6 s | ≤ 0.45 s | [P], from S3 LL pauses |
| PLL recognition | ≤ 0.9 s | ≤ 0.8 s | ≤ 0.6 s | [P], from S3 LL pauses |
| Cross planned in | ≤ 15 s | ≤ 10 s | ≤ 8 s | [P] |
| First pair planned | sometimes | ≥ 30 % | ≥ 70 % | S9 |
| Full OLL / PLL | PLL yes | both | both | S9 |
| Solves over median × 1.25 | ≤ 15 % | ≤ 10 % | ≤ 8 % | [P] |

Compared with the current level table in `docs/solve-analysis/01-analysis-research.md`, sub-12 there has F2L 6.3 and PLL 2.4. S1 has 6.0 and 2.6. I would adopt S1, because it can be cited.

## 9. The ten recommendations that would change the product most

1. **Rank training by seconds to gain**: the user's stage time − the target, with S1 as the target and a 20 % tolerance. On today's small sample that says F2L, not cross.
2. **Build the lookahead drill**: tracking drill and metronome, judged by gaps between pairs *and* F2L time together. It targets half of the way to 12, and the existing analysis lists it as the biggest missing drill.
3. **Make "cross + first pair" the cross trainer's headline**, with a ladder by optimal cross length (2 → 6), no time limit first, and retry on the same scramble.
4. **Coach solutions with a chosen front.** Search all four fronts, score everything up to optimal + 1, show the easiest first and state the reason: "blue in front: no B turn, no regrip".
5. **Learn the user's own slow turns** from the gaps between turn pairs, and use them in that ranking.
6. **"What would it save?"** One line per solve block: fewer pauses, fewer moves, faster turning, each in seconds. Only the largest becomes today's focus.
7. **Close the loop.** Every block has a pass mark, counts only in two sessions, and is followed by "in timed solves: before / after, over n solves". If the difference is inside the noise, say so.
8. **Last layer by seconds × frequency**, recognition and execution apart, drilled from the last pair, yellow on top, 3–5 cases at a time.
9. **Practise without the screen**: distinct sounds for ready, passed, failed, disconnected. Next attempt by a turn on the cube.
10. **Label every number**: measured, typical, or rule of thumb, with the number of solves. No date forecasts, no verdict from an ao5, silence when detection is unsure.

## 10. Sources and gaps

| Id | Source | Strength |
|---|---|---|
| S1 | Feliks Zemdegs, [CFOP Solve Splits Tool](https://www.cubeskills.com/blog/cfop-solve-splits-tool); numbers from sheet 2 of the [linked spreadsheet](https://docs.google.com/spreadsheets/d/1jI56qznJAdqdTXqN9MyuQilijZNi7AIyLQpLjzbLqeA/copy) | C, expert estimate |
| S2 | "speedpicker", [CFOP training that yields systematic progress](https://www.speedsolving.com/threads/a-method-of-cfop-speedcubing-training-that-yields-systematic-progress.39406/) (2012) | C |
| S3 | Boyce & Storm, [What separates the fastest solvers from the rest?](https://emerginginvestigators.org/articles/21-189/pdf) (2022), [raw data](https://github.com/KeplerBoyce/speedcubing-analysis). Read in full | B, 69 solves of 16 people, pauses in 43 solves of 11, student journal |
| S4 | [Collecting data to see how speedcubers improve](https://www.speedsolving.com/threads/collecting-data-to-see-how-speedcubers-improve-with-cfop.67049/) | D, single self-reports |
| S5 | Basilio Noris, [Learning from the Pros](https://basilio.dev/cubing/recons), [full PDF](https://basilio.dev/cubing/recons/ReconStats-v0.pdf) (2021), 4,718 reconstructions, median 8.16 s | B, large but picked for good solves |
| S6 | Zemdegs, [What are the limits?](https://www.cubeskills.com/blog/what-are-the-limits) | C |
| S7 | Zemdegs, [Lookahead Progression Framework](https://www.cubeskills.com/blog/lookahead-progression-framework) | C, best lookahead source |
| S8 | Acubemy, [The Three Pillars of Speed](https://acubemy.com/blog/how-to-improve-at-3x3) (2026) | C/D, vendor |
| S9 | [r/Cubers Megasurvey 2022](https://basilio.dev/cubing/megasurvey6/CubingMegasurvey2022.pdf), PDF pages 15, 56, 59, 63 | C, 1,410 self-reports |
| S10 | [How to be sub-10 with CFOP](https://www.speedsolving.com/threads/how-to-be-sub-10-with-the-cfop-method.93567/) (2024) | D |
| S11 | [Cubefreak: cross](https://cubefreak.net/speed/cfop/cross.php) | C |
| S12 | J Perm, [CFOP cross](https://jperm.net/3x3/cfop/cross) | C |
| S13 | Peter Naimoli, [Learning Cross+1](https://naimoli.com/peter/posts/cross-plus-one/) (2026) | D, one person, but counted |
| S14 | [Cubefreak: lookahead](https://cubefreak.net/speed/articles/lookahead.php) | C, aimed at sub-20 |
| S15 | Zemdegs, [Improving turning speed](https://www.cubeskills.com/blog/improving-turning-speed) | C |
| S16 | Zemdegs, [Cubing practice tips](https://www.cubeskills.com/blog/cubing-practice-tips) | C, "based on my opinion" |
| S17 | Lars Vandenbergh, [Cross study](https://cubezone.be/crossstudy.html) | A |
| S18 | Lars Vandenbergh, [XCross study](https://cubezone.be/xcrossstudy.html) | A |
| S19 | trangium, [Movecount Coefficient](https://trangium.github.io/MovecountCoefficient/), [source code](https://trangium.github.io/algSpeed.js), [thread](https://www.speedsolving.com/threads/movecount-coefficient-calculator-online-tool-to-evaluate-the-speed-of-3x3-algorithms.79025/). Check for a licence before copying code. | C |
| S20 | [Cubeast](https://www.cubeast.com/), [thread](https://www.speedsolving.com/threads/cubeast-a-speedcubing-timer-for-bluetooth-cubes-with-support-for-all-bluetooth-cubes-all-timers-and-all-major-solving-methods.77406/) † | D |
| S21 | [Acubemy](https://acubemy.com/), [Play Store page](https://play.google.com/store/apps/details?id=com.acubemy.acubemy) | D, vendor |
| S22 | [Cubedex issues](https://github.com/poliva/cubedex/issues): 13, 21, 22 | D |
| S23 | [csTimer issues](https://github.com/cs0x7f/cstimer/issues): 401 and the Bluetooth list | D |
| S24 | [Sub-X](https://subx.guru/) | D, vendor |
| S25 | [Mixed practice and retention](https://pmc.ncbi.nlm.nih.gov/articles/PMC11237090/) (2024), 54 studies | A |
| S26 | [Mixed practice and transfer](https://pmc.ncbi.nlm.nih.gov/articles/PMC11349744/) (2024), 34 studies | A |
| S27 | [Critical comment](https://link.springer.com/article/10.1007/s10648-025-10043-1) (2025) † | expert criticism |
| S28 | [Feedback frequency](https://scapps.org/jems/index.php/1/article/view/2529), 37 studies | A |
| S29 | McKay et al. (2022), [preprint](https://doi.org/10.31234/osf.io/v2cp7) † | A |
| S30 | Donovan & Radosevich (1999), [PDF](https://www.gwern.net/docs/spaced-repetition/1999-donovan.pdf); for the exception, [Lee & Genovese (1988)](https://www.gwern.net/doc/psychology/spaced-repetition/1988-lee.pdf) † | A |
| S31 | [Short breaks and offline learning](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12595466/) (2025) | B |
| S32 | Furuya et al., [Transfer of piano practice](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4228459/) (2013) | B |
| S33 | [Critical review of the challenge point idea](https://core.ac.uk/download/232524686.pdf) † | review |
| S34 | Macnamara et al. (2014), [abstract](https://pubmed.ncbi.nlm.nih.gov/24986855/) † | A, disputed |

† Known only from search extracts or the abstract, not read in full. For S25, S26, S28, S31 and S32 I read the abstract on the paper's page. The Speedsolving threads S2, S4 and S10 were read on their first page only; the site then blocked automated access.

**Could not find**

- Splits by level from a large smart cube dataset. Acubemy has the data but does not publish it.
- Separate OLL and PLL recognition times at 15, 12 or 10 s.
- A measured distribution of planning times.
- Any controlled study of a cubing drill. All drill advice is experience.
- How many solves or hours it takes from 15 to 12. Do not let the app promise one.
- Representative user reviews of the other apps.
- YouTube videos were not watched. J Perm's and Zemdegs' advice comes from their written pages only.
