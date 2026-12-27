# Simulated learners: is the coach right?

We have no solves of real people over time, so nobody could say whether following the coach pays. This is a made-up solver whose real weaknesses are known, in front of the real coach. It finds mistakes in the coach's logic. It cannot prove that the coach makes anybody faster.

- `src/testing/human.ts`: a solver as uneven as a real one, made from hidden skills
- `src/testing/learner.ts`: the skills get better with fitting practice, and fade without it
- `src/testing/coachRun.ts`: solves in, plan out, practise it, repeat, with the app's own code
- `bun scripts/coach-real.ts`: the solvers next to published numbers
- `bun scripts/coach-sim.ts neutral | planted | weeks | follow <from seed> <to seed>`: everything below. The same seed gives the same result.

## How real the solver is

We found no large public set of solves with turn times. Three small sources are usable. Only the summaries here are kept, no data of theirs is in the repository.

- **H**: [a public report on 1,000 smart-cube solves of one solver of 19.3 s](https://github.com/hamproductions/smartcube-coach). No licence, so numbers only.
- **A**: [Azad & Bilen, 3,522 solves of one solver of about 25 s](https://arxiv.org/abs/2612.06477), CC BY 4.0.
- **B**: [Boyce & Storm, 69 reconstructed solves from 16 videos](https://github.com/KeplerBoyce/speedcubing-analysis). No licence, so our own summary only.

The solver was fitted to H. "Before" is `syntheticHistory`, which the tests use. It is unchanged, and gives the same solves for the same seed as before.

| At 19.3 s | Real (H) | Before | New solver |
|---|---|---|---|
| Spread between solves | 17.6 % | 11.7 % | 15.5 % |
| Time between quarter turns, 10 / 50 / 90 % | 61 / 150 / 538 ms | 60 / 161 / 573 | 60 / 145 / 472 |
| Gaps over 0.3 s a solve | 17.2 | 11.9 | 15.5 |
| Solves with a turn made and taken back | 85 % | 26 % | 87 % |
| Such turns a solve | 2.03 | 0.31 | 2.03 |
| F2L moves, mean (10 to 90 %) | 37.6 (30 to 45) | 33.8 (28 to 40) | 36.6 (30 to 43) |
| Cross, mean and spread | 2.83 ± 2.48 s | 2.44 ± 0.38 | 2.63 ± 1.45 |
| First / last pair | 2.88 / 2.19 s | 2.51 / 2.49 | 2.77 / 2.34 |
| OLL, mean and spread | 2.63 ± 0.95 s | 2.95 ± 0.52 | 2.80 ± 0.95 |
| PLL, mean and spread | 3.33 ± 1.50 s | 3.78 ± 0.65 | 3.36 ± 0.97 |

The new solver still has fewer very bad crosses and PLLs than the real one, and more gaps over 1.2 s (1.6 a solve instead of 0.9). For faster solvers H is scaled with our own level table, which is a rule of thumb.

## What a learner is

About 180 hidden numbers: stops in the cross, its moves, the wait before the first pair and before each slot, stops inside pairs, turns too many, turning speed, seeing and turning each last-layer case, each F2L case, the last U turn, mistakes. Tiredness exists but is set to zero in all the runs below.

**All learning rates are assumptions.** They are drawn anew for each learner:

- A minute of a fitting drill closes 0.2 to 3 % of what is left, and each kind of drill suits a learner 0.4 to 2.5 times as well. For 15 % of the pairings it does nothing.
- A timed solve closes 0.008 to 0.04 % of every skill. The middle is near what H shows: 23.4 to 18.7 s in 3,500 solves.
- 1 to 8 % of what is not settled yet is lost in a day without practice.
- Which drill reaches which skill (`reaches`) is our judgement.

## Results

### 1. Does it name the weakness?

One weakness was added to an otherwise ordinary solver of 14, 16 or 19 s. 15 solves a day, a plan every day, 8 seeds each. Measured before the two-week rest was added (commit `7862368`), because a resting weakness is not named on purpose.

| Weakness | 0.6 s a solve: named at 390 solves | 1.2 s: named at 390 | 1.2 s: solves until named (median) |
|---|---|---|---|
| Stops in the cross | 8 of 8 | 7 of 8 | 30 |
| Too many cross moves | 0 | 8 | 30 |
| First pair | 6 | 8 | 45 |
| Waits between pairs | 6 | 7 | 30 |
| One slot seen late | 6 | 8 | 45 |
| F2L turning | 6 | 7 | 45 |
| Mistakes | 7 | 8 | 45 |
| Six PLLs badly known | 0 | 8 | 105 |
| Last U turn | 0 | 5 | 80 |
| Seeing OLL and PLL | 0 | 5 | 105 |
| Turns for nothing before a pair | 2 | 3 | 150 |
| **Stops inside pairs** | 1 | **1** | mostly never |

"Named" is: today's plan is about it. "Solves until named": named three days in a row. For "one slot" and "turns for nothing" the last column has 3 seeds only.

The plan changed its subject 0 to 4 times in 25 days with a weakness of 1.2 s, except for seeing OLL and PLL (7) and turns for nothing (4), and 1 to 6 times with one of 0.6 s.

### 2. What does it say when there is nothing?

24 solvers without a planted weakness, after 390 solves: 16 were told of at least one.

| Claim | Solvers | Why |
|---|---|---|
| "You often make turns for nothing" | 13 of 24 | It counts as a habit from 35 % of F2Ls on. In a solver with the mistakes of H it is about half. |
| "You stop inside the cross for 0.7 s" | 10 of 24 | The table calls about 0.3 s typical. H stops for 0.75 s and more. |
| Other | 3 | One case each of OLL, PLL and mistakes |

On the Solve page the same happens to "You waited inside the cross", which showed in 7.5 % of looks. Its question is answered yes in 31 % of solves of a solver without the weakness, where the code assumes 10 %. For stops inside an algorithm it is 19 % instead of 5 %, for undone turns 59 % instead of 40 %.

### 3. Does following it pay?

27 learners with uneven skills, 56 days of 30 minutes, everybody the same time. How many seconds they gained on their mean solve:

| Plan | Gained | Share of the best possible | Different subjects |
|---|---|---|---|
| Only timed solves | 1.64 s | 56 % | 0 |
| Always the largest stage gap | 1.73 s | 59 % | 1.5 |
| A drill drawn at random each day | 2.24 s | 72 % | 24 |
| **The coach** | **2.54 s** | **82 %** | 4.8 |
| Oracle that knows the skills and the rates | 3.09 s | 100 % | 6 |

The coach beat only solving in 24 of 27, the stage gap in 23, the random drill in 22 (by 0.30 ± 0.07 s, standard error). It holds for slow, middling and fast drill rates: coach 2.26 / 2.83 / 2.45 s, random 1.80 / 2.38 / 2.41 s. With fast rates the coach is no better than chance: variety is worth as much as knowing the weakness.

84 % of all days went to three subjects: F2L turning (39 %), F2L moves (30 %) and the cross (15 %). OLL and PLL together got 6 %.

### 4. Does it notice improvement, and does it get stuck?

A weakness of 1.3 s, 56 days, 2 to 3 seeds each.

- **The drill works:** the plan stays 1 to 13 days longer after the weakness is as good as gone (under 0.3 s), then moves on. Its numbers look back 50 and 200 solves. For F2L turning it never really leaves.
- **The drill does nothing:** before, the same drill came on up to 56 of 56 days. Now it is two weeks on and one week off, 41 days in all.

### 5. Are the marks fair?

| Block | Blocks | Tries passed | Blocks passed |
|---|---|---|---|
| Cross | 222 | 65 % | 14 % |
| Cross with first pair | 20 | 54 % | 5 % |
| F2L with fewer moves | 451 | 58 % | 25 % |
| Fast F2Ls | 596 | 66 % | 40 % |
| Lookahead | 76 | 72 % | 75 % |
| One PLL | 80 | 93 % | 100 % |
| Solves without a mistake, before | 263 | 15 % | **0 %** |
| Solves without a mistake, now | 297 | 16 % | 39 % |

This assumes that people are as quick in a drill as in a solve.

### 6. Do the pages contradict each other?

On 128 days the Solve page named a pattern. On 93 of them the plan was about something else. Mostly a wait inside the cross (37) or a stop inside an algorithm (30) next to a plan about F2L. No sentence was wrong by itself. "What you practised" never said "slower" at the end of the eight weeks.

## Fixed here

1. **The F2L patterns threw** when "after a long pair" was the strongest pattern and timed solves were among the F2Ls: the next question met a first pair, which has no pair before it. The coach page would have failed for that user. Seeds: `weeks 2`, `follow 2`. (`logic/f2lPatterns/patterns.ts`)
2. **A drill that did nothing was the plan for ever.** The two-week limit only ended the preference, and the largest weakness was picked again. Now it rests for a week. The gain for the learners is small: 0.06 ± 0.03 s in 19 pairs. (`logic/coach/plan.ts`)
3. **"Solves without a mistake" asked for 6 in 10**, where 85 % of real solves have a turn taken back. Now it asks for one more than usual. (`logic/coach/plan.ts`)

## Open, too big or not certain enough to change here

| Finding | Where | See it |
|---|---|---|
| Stops inside pairs are sent to the lookahead drill. Without a proven finding, waiting always means "looking ahead". The table also puts 25 % of F2L waiting inside pairs, where it is about 45 % in the new solver. | `plan.ts` `subjectsOf`, `levels.ts` | `planted 1 1`, "inside pairs" |
| Late recognition rarely becomes the plan, because the reach of F2L turning (a third of a large gap) hides it. OLL and PLL get 6 % of the days. | `plan.ts` `subjectsOf` | `planted 5 5`, "seeing OLL, PLL" |
| Typical values are too strict for cross stops and turns taken back. | `levels.ts`, `patterns.ts` `WASTE`, `solveFeedback/patterns.ts` `base` | `neutral 1 24` |
| Marks let 6 in 10 through and ask for 7 or 8 in 10, so most days end in "not passed". | `plan.ts` `REACHED`, `NEED` | `weeks 1 27` |
| One PLL is too easy: every block was passed. | `plan.ts` `draftBlock` | `weeks 1 27` |
| The plan and the Solve page name different weaknesses on 3 of 4 such days. | `solveFeedback/session.ts` `standing` | `weeks 1 27` |

Before typical values are changed, a second source would be good: H is one person.

## What this cannot tell

- Whether real practice works, or how fast. Every learning number is assumed. Differences between plans are worth more than their seconds.
- Whether a drill trains what we think. The coach and the learner share our idea of that, which favours the coach over the baselines.
- Anything about people unlike H. Pauses, mistakes and recognition of faster solvers are scaled, not measured.
- Tiredness and warm-up, whole-cube turns, the gyroscope and how the cube is held, planning time, skips, multi-slotting: not simulated or switched off.
- The patterns of the cross trainer (`crossTraining/habits`): not run here. Its own tests cover false alarms.
- Boredom. The random plan's variety might suit people better or worse than the numbers say.
