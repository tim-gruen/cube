# Simulated learners: is the coach right?

We have no solves of real people over time, so nobody could say whether following the coach pays. This is a made-up solver whose real weaknesses are known, in front of the real coach. It finds mistakes in the coach's logic. It cannot prove that the coach makes anybody faster.

- `src/testing/human.ts`: a solver as uneven as a real one, made from hidden skills
- `src/testing/learner.ts`: the skills get better with fitting practice, and fade without it
- `src/testing/coachRun.ts`: solves in, plan out, practise it, repeat, with the app's own code
- `bun scripts/coach-real.ts`: the solvers next to published numbers
- `bun scripts/coach-check.ts names | calm | plans | cured [plain | other]`: is a weakness named, what is said without one, does the plan pay, does the review see a cure. `bun scripts/coach-sim.ts`: does the plan let go. The same seed gives the same result.
- **What holds now is in "Second round: diagnosis".** "Results" are the numbers of the first round, for comparison. They were made with an older coach and the scripts of commit `7862368`.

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

## Results of the first round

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
| F2L in fewer turns | 451 | 58 % | 25 % |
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

## Open

| Finding | Where |
|---|---|
| One PLL gets a day for what three cost, and the coach drills PLLs far more than pays | `plan.ts` `subjectsOf` |
| Rare but very long stops in the cross are never named | `coach/stats` `habit` |
| Marks let 6 in 10 through and ask for 7 or 8 in 10, so most days ended in "not passed" (first round, not measured again) | `plan.ts` `REACHED`, `NEED` |
| Most normal values rest on one person | `insights/normal.ts` |

## Second round: diagnosis

`bun scripts/coach-check.ts names | calm | plans [plain | other]` asks everything in this part. Each is one command: `plans` took 4 to 7 minutes, `names` 7 to 9, `calm` 2.

### Two solvers

A coach that is right about one made-up solver may only have learned that solver. So there is a second one (`src/testing/otherHuman.ts`). `plain` is the solver above, with which the rules were made. `other` was held back:

| | plain | other |
|---|---|---|
| How much it waits, and where | from H | from B: more in F2L, less in the cross |
| How long one wait is | spread around a usual one | 40 % are no wait at all, the others have a long tail |
| Stops inside the cross or a pair | in 55 % of them, anywhere | in 35 %, longer, mostly in the first half |
| From solve to solve | turning ± 6 %, waiting ± 20 % | turning ± 4 %, waiting ± 30 % |
| Next pair | the first it sees | the one of two with fewer turns |
| Turns taken back, large mishaps | as H | half as many, twice as many |

After its first run no number was changed, but a bug in the logic that it showed was: "many of your solves go badly wrong" hid the exact weakness behind it. The numbers below are from after that fix, so `other` is no longer quite unseen.

### Is it given its right name?

One weakness on an otherwise ordinary solver of 12, 15 or 18 s, 6 solvers a line, 300 solves. The table counts how often what the coach says first is the right name, before → **after**. Before is `coach` at `abccc27`, after is `9371a8a`, with the session of the day in it. "Turns taken back" counts as "mistakes" or "turns for nothing".

**plain**

| Weakness | 0.3 s | 0.6 s | 1.2 s | Named instead, at 1.2 s | Solves until named, at 1.2 s |
|---|---|---|---|---|---|
| stop in the cross | 6 → **0** | 6 → **3** | 5 → **6** | nothing 1 → – | 50 → 75 |
| wait, first pair | 5 → **6** | 5 → **6** | 6 → **6** | – → – | 50 → 50 |
| waits before pairs | 0 → **0** | 0 → **0** | 2 → **4** | cross 1, one slot 1, turns for nothing 2 → one slot 1, nothing 1 | 200 → 150 |
| one slot late | 5 → **6** | 5 → **6** | 6 → **6** | – → – | 50 → 50 |
| stops in pairs, anywhere | 0 → **0** | 0 → **0** | 2 → **6** | turns for nothing 3, nothing 1 → – | 200 → 100 |
| stops in pairs, early | 0 → **0** | 0 → **0** | 0 → **6** | one slot 1, turns for nothing 2, nothing 3 → – | – → 100 |
| stops in pairs, late | 0 → **0** | 0 → **1** | 2 → **6** | cross 2, turns for nothing 1, nothing 1 → – | 200 → 100 |
| stops in five cases | 0 → **0** | 0 → **4** | 0 → **6** | cross 1, one slot 1, turns for nothing 1, mistakes 1, nothing 2 → – | – → 75 |
| slow F2L turning | 0 → **1** | 0 → **2** | 0 → **6** | cross 2, turns for nothing 1, nothing 3 → – | – → 100 |
| late OLL | 1 → **0** | 4 → **6** | 5 → **6** | cross 1 → – | 50 → 50 |
| late PLL | 0 → **0** | 4 → **6** | 5 → **6** | cross 1 → – | 50 → 50 |
| late OLL and PLL | 0 → **0** | 1 → **3** | 4 → **6** | cross 1, turns for nothing 1 → – | 75 → 50 |
| six slow PLLs | 1 → **0** | 4 → **5** | 6 → **6** | – → – | 75 → 100 |
| last U turn | 0 → **0** | 3 → **6** | 6 → **6** | – → – | 50 → 50 |
| turns taken back | 6 → **1** | 6 → **6** | 6 → **6** | – → – | 50 → 50 |
| All, of 90 | 24 → **14** | 38 → **54** | 55 → **88** | | |

**other**

| Weakness | 0.3 s | 0.6 s | 1.2 s | Named instead, at 1.2 s | Solves until named, at 1.2 s |
|---|---|---|---|---|---|
| stop in the cross | 0 → **0** | 0 → **0** | 0 → **0** | nothing 6 → nothing 6 | – → – |
| wait, first pair | 3 → **3** | 4 → **4** | 6 → **6** | – → – | 75 → 75 |
| waits before pairs | 2 → **3** | 3 → **6** | 5 → **6** | nothing 1 → – | 100 → 75 |
| one slot late | 3 → **2** | 5 → **4** | 6 → **6** | – → – | 75 → 75 |
| stops in pairs, anywhere | 1 → **0** | 1 → **0** | 5 → **2** | nothing 1 → nothing 4 | 100 → 300 |
| stops in pairs, early | 1 → **0** | 3 → **1** | 3 → **4** | one slot 1, turns for nothing 1, nothing 1 → nothing 2 | 75 → 100 |
| stops in pairs, late | 0 → **0** | 4 → **0** | 6 → **6** | – → – | 75 → 150 |
| stops in five cases | 3 → **0** | 3 → **1** | 6 → **4** | – → nothing 2 | 100 → 100 |
| slow F2L turning | 1 → **2** | 1 → **3** | 0 → **6** | nothing 6 → – | – → 75 |
| late OLL | 1 → **1** | 4 → **5** | 1 → **6** | nothing 5 → – | 75 → 75 |
| late PLL | 0 → **1** | 1 → **3** | 1 → **6** | nothing 5 → – | 300 → 75 |
| late OLL and PLL | 0 → **0** | 1 → **5** | 3 → **6** | nothing 3 → – | 150 → 50 |
| six slow PLLs | 2 → **1** | 4 → **3** | 6 → **6** | – → – | 75 → 100 |
| last U turn | 0 → **0** | 0 → **5** | 6 → **6** | – → – | 75 → 50 |
| turns taken back | 2 → **0** | 6 → **0** | 6 → **6** | – → – | 50 → 50 |
| All, of 90 | 19 → **13** | 40 → **40** | 60 → **76** | | |

What the solver should practise, for stops inside pairs of 1.2 s (early, late, five cases): the right exercise came for 0 of 18 before and 18 of 18 now with `plain`, 3 and 14 of 18 with `other`.

- **0.3 s a solve** is mostly not named, on purpose. It is inside what is normal for somebody of the same average. Only comparisons of a person with themselves find it: the first pair, one slot, a few algorithms.
- **A stop in the cross** of `other` is never named. That solver stops in one cross of three, for more than 4 s. The rule cuts off the longest stops, because one disaster is no habit. We left it.
- **Stops inside pairs** of `other` are named less often than before at 0.6 s (2 of 24 instead of 11). "The pauses in your F2L" used to be one finding for two weaknesses, so it was reached sooner.

### What it says when there is nothing

60 solvers without a weakness, after 300 solves. The target is at most 1 in 20 for each statement.

| Statement | plain, before → after | other, before → after |
|---|---|---|
| You often make turns for nothing | 40 % → 0 | 0 → 0 |
| You stop inside the cross | 33 % → 0 | 0 → 0 |
| Mistakes cost you … | 10 % → 0 | 0 → 0 |
| The waits before your pairs (before: the pauses in your F2L) | 0 → 0 | **13 % → 13 %** |
| Many solves go badly wrong | 0 → 0 | **12 % → 10 %** |
| You take a harder pair while an easy one is ready | new: 5 % | 0 |
| Every other statement | at most 3 % | at most 3 % |
| **Nothing is named** | 27 → **54 of 60** | 50 → **50 of 60** |

The two that miss the target are a matter of opinion for `other`: it does wait longer before its pairs than H, and it does have twice the large mishaps.

Over many looks there are more: the back left slot was named for 7 of 60 at one of 7 looks. In `plain` that slot really is a little later than the others.

### What is normal

`src/logic/insights/normal.ts` keeps two numbers for each part, as shares of the solve: the usual one, and the one that about nineteen in twenty ordinary solvers should stay under. For stops in the cross about one real solver in eight is over it. A finding has to be beyond the second, and its size is counted from the first.

| Part | Usual / most | At 12 s | At 15 s | At 18 s | Rests on |
|---|---|---|---|---|---|
| Stops in the cross | 3.7 / 5.5 % | 0.4 / 0.7 s | 0.6 / 0.8 | 0.7 / 1.0 | H and B |
| Waits before pairs | 6.8 / 10 % | 0.8 / 1.2 | 1.0 / 1.5 | 1.2 / 1.8 | H alone |
| Stops inside pairs | 5.3 / 7.5 % | 0.6 / 0.9 | 0.8 / 1.1 | 1.0 / 1.4 | H alone |
| Seeing the OLL | 2.7 / 3.9 % | 0.3 / 0.5 | 0.4 / 0.6 | 0.5 / 0.7 | H alone |
| Seeing the PLL | 3.1 / 4.3 % | 0.4 / 0.5 | 0.5 / 0.6 | 0.6 / 0.8 | H alone |
| Turning the top into place | 1 / 2.2 % | 0.1 / 0.3 | 0.2 / 0.3 | 0.2 / 0.4 | H alone, the spread is a guess |
| Mistakes | 4.8 / 5.8 % | 0.6 / 0.7 | 0.7 / 0.9 | 0.9 / 1.0 | H alone |

**H is one person of 19 s.** That their shares hold for somebody of 12 s is an assumption. B is 69 solves of 16 people, taken from videos. It is the only source we have for how far people differ: pauses in the cross 4.7 ± 4.0 % of the solve, before F2L 6.0 ± 2.4 %, in F2L 23.2 ± 5.4 %, in the last layer 11.7 ± 2.3 %. Those are whole pauses, while the table counts only what is over a normal turn, so the numbers are not the same. "Most" follows how far people differ in B, except for the last two lines, where it is a guess. Findings that compare a person with their own rest of the solve need none of this. They are the only ones that work from 0.3 s a solve on.

### Which stop inside a pair

`src/logic/f2lPatterns/halts.ts` looks at where the longest stop of each pair is.

| Where | What the user hears | Exercise | Basis |
|---|---|---|---|
| In a few cases (a third of all the time lost) | "You stop inside some pairs, most of all F2L 9 and F2L 25" | that case alone, `pair-stop` | rule of thumb |
| After the first turns | "mostly within their first three turns" | find both pieces and decide the whole pair before its first turn, `pair-stop` | rule of thumb |
| Before the last turns | "mostly before their last three turns" | hold the cube so that no hand lets go, whole pair in one go without a clock, `pair-end` | rule of thumb |
| Anywhere | how long the stops are | as after the first turns | rule of thumb |

A place is named only when it is beyond chance (1 in 100) and makes up half of the stops.

### One ranking for the plan and the Solve page

`logic/coach/plan` `subjectsOf` ranks, once a day, for the plan. `services/planAhead` makes that plan when the site opens. The Solve page asks `services/coachSubject` and has no opinion of its own:

- `subjectNow()`: what today's plan is about. "nothing": the plan is solves alone. Null: no plan yet, or too few solves.
- `onSubject(fn)`: told when the plan changes.

The page's own patterns may only speak about that subject. About others it says only that something has become better.

### Does following it pay, again

24 learners, 56 days of 30 minutes, seconds won on the mean solve, with everything in `coach` at `75002b2` merged: the session, lookahead, cross and last layer.

| Plan | plain | other |
|---|---|---|
| Only timed solves | 1.59 | 1.84 |
| Always the largest stage gap | 1.68 | 2.42 |
| A drill drawn at random each day | 2.10 | 2.62 |
| **The coach** | **2.04** | **2.80** |
| Oracle | 2.95 | 3.64 |
| The coach beat the random drill in | 11 of 24 | 18 of 24 |

**The better diagnosis does not show here.** With `plain` the coach won 2.02 s before this round. In this simulation it is as good as a random drill with one solver and a little better with the other. In the first round it was 0.30 s better, with other seeds and an older coach. Two reasons we can see:

- These learners are uneven everywhere. There is no one weakness to find, so variety is worth much.
- The coach spends 22 to 27 % of its days on one PLL, the oracle 0 to 1 %. `subjectsOf` credits a drill for one case with what the three dearest cases cost. Crediting it with its own case alone gave 2.08 instead of 2.03 s with `plain` before the last merge, which is too little to be sure. Not changed.

### After the second critique

The plan was changed: one algorithm takes five minutes at most and never the day, every set of solves has a mark, fast F2Ls only when the check-up names the hands. Same study, seconds won per solve in 56 days:

| Solvers | Kind | Before | The coach now | Random drill | Random drill without fast F2Ls |
|---|---|---|---|---|---|
| 1 to 24 | plain | 2.04 | 2.09 | 2.10 | 2.05 |
| 1 to 24 | other | 2.79 | 2.71 | 2.62 | 2.57 |
| 25 to 72 | plain | not run | 2.11 | 1.95 | 1.90 |
| 25 to 72 | other | not run | 2.71 | 2.44 | 2.39 |

- **On the first 24 plain solvers it is a tie.** The other solver lost 0.08 s there against the plan before.
- **On 48 new ones it is ahead**, by 0.16 ± 0.06 and 0.27 ± 0.09 s (standard error). These 48 were added after the first 24 had been seen.
- **It wins by choosing, not by avoiding one drill.** The random drill was allowed fast F2Ls, which the coach no longer gives. Without them it does 0.05 s worse, and over all 72 the coach is ahead of it by 0.16 ± 0.05 s (53 of 72) and 0.26 ± 0.07 s (52 of 72).
- Days on a single PLL: 26 % before, none now (plain).
- Two variants were tried on solvers 25 to 72. A focus of 7 days instead of 14 gained 0.03 and 0.04 s, too little to change a rule for. A second F2L part beside the first gained nothing. Neither was adopted. A third (counting a stuck weakness at half its worth) was stopped before it had a result.
- Solvers 1 to 72 are used up for choosing. A new plan has to be confirmed once on 73 to 144.
- "Before" is measured with the simulator's fix (the easier steps of the lookahead drill were not practised in it), so it differs a little from the table above.

This lead comes from a simulator whose learners share the coach's idea of what a drill trains. It says nothing yet about people.

## Third round: does the review see a cure?

`coach/review` compares the timed solves before and after a subject was practised. The critic found that it judged the turning drill by the turning of the whole solve and called a drill that had worked "stuck". So: one fault for every kind of subject the plan can choose (`testing/cured`), practised on five evenings a week with 8 to 15 solves each, 100 solves before (400 for a single PLL). After the first evening the fault is gone, half gone, or as before.

40 solvers of each kind, `plain` and `other` (held back) taken together, in percent. Three numbers are 1 / 2 / 4 weeks. `bun scripts/coach-check.ts cured [plain | other]` gives each kind alone.

| Fault practised | Cured: "better" before the change | Cured: "better" now | of these at 2 weeks, plain and other | Half cured: "better" now | Not cured: "better" now | "Stuck" at 2 weeks though cured | though half cured |
|---|---|---|---|---|---|---|---|
| stops in the cross | 77 / 83 / 86 | 48 / 46 / 47 | 73, 18 | 9 / 9 / 10 | 2 / 0 / 0 | 18 → 2 | 69 → 5 |
| too many turns in the cross | 73 / 93 / 92 | 100 / 100 / 100 | 100, 100 | 93 / 99 / 97 | 0 / 2 / 0 | 8 → 0 | 50 → 0 |
| wait before the first pair | 98 / 100 / 100 | 84 / 93 / 93 | 100, 85 | 41 / 51 / 48 | 0 / 2 / 2 | 0 → 0 | 30 → 0 |
| the same, one corner first | 49 / 64 / 62 | 84 / 93 / 93 | 100, 85 | 41 / 51 / 48 | 0 / 2 / 2 | 37 → 0 | 79 → 0 |
| wait before the second pair | 97 / 100 / 99 | 85 / 90 / 89 | 100, 80 | 34 / 39 / 47 | 0 / 2 / 0 | 0 → 0 | 30 → 9 |
| waits before all pairs | 86 / 86 / 83 | 80 / 89 / 87 | 100, 78 | 24 / 40 / 40 | 0 / 2 / 3 | 16 → 0 | 47 → 2 |
| wait before one slot | 72 / 74 / 73 | 82 / 89 / 87 | 100, 78 | 22 / 33 / 38 | 0 / 0 / 2 | 27 → 0 | 60 → 3 |
| one slot slow | 92 / 93 / 93 | 67 / 80 / 75 | 90, 70 | 16 / 21 / 19 | 0 / 0 / 0 | 8 → 0 | 52 → 14 |
| both back slots slow | 89 / 92 / 97 | 69 / 84 / 89 | 93, 75 | 12 / 22 / 25 | 0 / 3 / 0 | 8 → 0 | 49 → 0 |
| stops inside pairs | 7 / 6 / 9 | 72 / 72 / 77 | 100, 43 | 19 / 17 / 27 | 0 / 3 / 0 | 96 → 0 | 99 → 5 |
| stops before the last turns | 49 / 68 / 62 | 88 / 94 / 98 | 100, 88 | 32 / 43 / 36 | 2 / 2 / 0 | 33 → 0 | 94 → 3 |
| too many turns in F2L | 87 / 97 / 93 | 85 / 94 / 94 | 88, 100 | 20 / 29 / 31 | 0 / 0 / 0 | 4 → 2 | 58 → 0 |
| slow turning in F2L | 97 / 97 / 99 | 88 / 96 / 96 | 93, 98 | 24 / 37 / 35 | 0 / 0 / 0 | 4 → 0 | 33 → 12 |
| seeing the OLL late | 92 / 95 / 95 | 74 / 77 / 83 | 100, 53 | 23 / 33 / 34 | 3 / 0 / 0 | 5 → 0 | 40 → 8 |
| seeing the PLL late | 85 / 89 / 88 | 72 / 75 / 73 | 100, 50 | 18 / 22 / 29 | 0 / 0 / 0 | 12 → 3 | 53 → 13 |
| mistakes | 100 / 100 / 100 | 98 / 100 / 99 | 100, 100 | 48 / 53 / 64 | 0 / 2 / 0 | 0 → 0 | 20 → 2 |
| turns taken back in F2L | 9 / 4 / 4 | 87 / 99 / 98 | 98, 100 | 26 / 35 / 42 | 0 / 2 / 0 | 97 → 0 | 99 → 18 |
| wait before the last turn | 100 / 100 / 100 | 100 / 100 / 100 | 100, 100 | 39 / 49 / 53 | 0 / 0 / 0 | 0 → 0 | 20 → 26 |
| one PLL slow | 0 / 0 / 8 | 2 / 24 / 60 | 33, 15 | 2 / 7 / 19 | 0 / 0 / 0 | 0 → 0 | 0 → 0 |
| one PLL goes wrong | 0 / 0 / 31 | 9 / 56 / 86 | 63, 48 | 2 / 7 / 12 | 0 / 0 / 0 | 0 → 0 | 0 → 0 |
| a slow sequence | 18 / 21 / 19 | 99 / 100 / 100 | 100, 100 | 58 / 73 / 74 | 4 / 2 / 2 | 81 → 0 | 92 → 0 |
| **all** | 65 / 69 / 71 | 75 / 83 / 87 | 92, 74 | 28 / 36 / 39 | 1 / 1 / 0 | 21 → 0 | 51 → 5 |

"Stuck" where nothing had changed: 85 % at two weeks before, 52 % now. The others are told "That is too close to tell yet."

### What was wrong, and what changed

- **Four kinds of drill were judged by something they do not change:** the turning drill (whole turning), stops inside pairs and before the last turns (turning time, which leaves stops out), and turns taken back in F2L (turning time, which leaves mistakes out). The steps with one corner or one edge fell through to the whole solve.
- **Now the block's entry decides** (`coach/measure`): the sequence against the turns around it, the stops inside pairs, what mistakes in that stage cost, the wait before that slot or that pair, the number of turns in the cross or in F2L. "Waits before all pairs" counts the waits between pairs, no longer the first one and the stops inside.
- **"Stuck" needs proof.** It is said only when a gain worth having can be ruled out: 0.3 s a solve, 1.5 turns, 15 % for a sequence (ours). Before, it meant "not proven better".
- **"Better" and "worse" are said at 1 in 100, not 1 in 20**, because the review is read every evening (below). The price: over all faults a cure is seen in 83 % after two weeks. At 1 in 50 it was 91 %.
- **A single case is compared from 6 times on, not 15**, and the coach says how often it still has to come up.

### Read every evening

100 people of each kind who do not change, 28 evenings with 8 to 15 solves, the review read on each (`bun scripts/coach-check.ts calls [plain | other]`). So many hear "better" or "worse" at least once. How far a day is off (±2 or ±5 %) is a guess.

| | plain, ±2 / ±5 % | other, ±2 / ±5 % |
|---|---|---|
| One exercise, 1 in 50 on every evening | 25 / 27 | 29 / 30 |
| **One exercise, now** (mean of 21 subjects) | 7 / 7 | 8 / 8 |
| The highest subject now | 11 / 17 | 13 / 22 |
| The last seven days, 1 in 20 on every evening | 70 / 86 | 76 / 82 |
| **The last seven days, now** | 4 / 13 | 3 / 8 |

- **One rule for both:** `stats.ts` `compare` and `clearly`. An exercise at 1 in 100, the average of whole solves at 1 in 1000: a good or bad day moves all solves of an evening at once.
- **Where else it decides:** the check of the lookahead drill (its F2L as a whole at 1 in 1000), of the exercises after the cross, the session summary, turns per F2L, "the rest of the solve", and "your last pair got slower" in the last-layer drill. For the lookahead check, 300 made-up people who do not change, days 3 % apart, read from day 14 to 41: 65 of 100 heard a change before, 34 that they got slower; now 10 and 2. A change of 0.3 s in the waiting was still seen in all of them within those weeks. Comparing two algorithms keeps 1 in 20: it is asked once, not every evening.
- **Outliers are cut at the same limits on both sides.** Each side had its own before, and that alone made many of the false ones: at 3 in 1000, 7 to 10 people heard one, with common limits 2 to 3. So the limit could be looser for the same calm.
- **Judging only at 15, 30, 60, 120 solves** was tried: at the same calm it sees a cure no sooner. Not taken.
- **What it costs.** Half of the full cures are still seen on the third evening, the first on which anything is compared, and 9 of 10 by the eighth (plain). With the held-back solver, whose times scatter more, 66 % after one week and 78 % after four. Half a cure is seen by half of the plain solvers on the ninth evening, by most of the others not within four weeks.
- Slow turning in F2L stays at 17 and 22 when days differ by 5 %: it moves with the day like a whole solve.

### What it still cannot tell

- **One slow PLL** in a quarter after two weeks, in 60 % after four. Until then it says that it cannot tell.
- **With the held-back solver** ten kinds stay under 8 of 10 after two weeks: the two single PLLs, and above all stops in the cross (18 %), stops inside pairs (43 %) and a late OLL or PLL (about half). They are told "too close to tell", almost never "stuck".
- **A fault half cured** is seen in about 4 of 10. It was called stuck in 51 %, now in 5 %. The worst are the wait before the last turn (26 %) and turns taken back (18 %): there half a cure is less than what we call worth having.
- **The plan picks what looks worst**, and that is partly luck. At 1 in 50 it raised false claims after two weeks to 4 and 5.5 %. Not measured again with the stricter rule.
- Not tried: a cure that comes slowly, other sizes of a fault, wait before the third or fourth pair, mistakes in the cross alone, the top turned back and forth, OLLs. A slow sequence needs solves with recorded rotations.

## Long crosses

The learner of this file makes its cross from random turns, so it cannot lose more on the long ones. The finding "a cross of 6 turns or more costs you more than a short one" has its own small check: `bun scripts/long-crosses.ts 1000`. A made-up solver loses a given number of turns on short and on long crosses, with made-up slips, stops and uneven speed. Percent who are told:

| turns too many, short / long | 50 solves | 100 | 200 |
|---|---|---|---|
| 0.5 / 0.5 (no difference) | 1.1 | 0.7 | 0.2 |
| 1.5 / 1.5 (no difference) | 0.9 | 0.7 | 0.0 |
| 0.5 / 0.8 | 2.4 | 3.2 | 3.0 |
| 0.5 / 1 | 3.9 | 7.2 | 9.4 |
| 0.5 / 1.5 | 10.7 | 24.3 | 46.6 |
| 0.5 / 2 | 25.9 | 55.9 | 83.8 |

- **It is seldom wrong and often silent.** One whole turn more on long crosses is found in half of the people after 200 solves.
- Turning slowly is no reason: each solver's own time per turn is taken out first.
- The other false statements of the first question (`coach-check calm`, 60 solvers without a weakness) are the same as before this finding.
- **Following the plan** (`coach-check plans`, 24 learners, 56 days) after stops inside pairs decide the exercise and gaps under 0.15 s get no block: 2.12 s won a solve, 2.04 before, solving alone 1.59, a random plan 2.10. So it is no worse; a gain is not shown.

## What this cannot tell

- Whether real practice works, or how fast. Every learning number is assumed. Differences between plans are worth more than their seconds.
- Whether a drill trains what we think. The coach and the learner share our idea of that, which favours the coach over the baselines.
- Anything about people unlike H. Pauses, mistakes and recognition of faster solvers are scaled, not measured.
- Tiredness and warm-up, whole-cube turns, the gyroscope and how the cube is held, planning time, skips, multi-slotting: not simulated or switched off.
- The patterns of the cross trainer (`crossTraining/habits`): not run here. Its own tests cover false alarms.
- Boredom. The random plan's variety might suit people better or worse than the numbers say.
