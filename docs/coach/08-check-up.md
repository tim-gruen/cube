# Check-up: is the hand or the eye the limit?

December 2026. What the check-up tests, why, how often each thing is repeated, and what its answer is worth. Grades as in `06-coaching-evidence.md`: [A] exact computation or meta-analysis, [B] published data, [C] a top solver or coach, [D] anonymous, [P] our proposal.

## 1. The idea

A solve mixes two things: turning, and finding what to turn next. The coach sees only their sum and the pauses. A pause may be a hand that regrips; slow turning may be an eye that searches while the hand waits. So the hands are measured alone, with nothing left to find. What a solve takes on top of that is seeing.

- Cubefreak describes the same test [C]: add up your averages for each step, with inspection before each. "Your theoretical average more or less represents your potential if you can turn at your top speed and still have 100% look-ahead." The gap to your real average is recognition and pauses. ([Lookahead](https://defhacks.github.io/cubefreak-mirror/speed/articles/lookahead.html), read in full)
- Solving the same scramble again and again: a forum user went from 39.85 s to 23.54 s in three tries, and the thread explains it the same way: after enough repetitions nothing is left to see [D]. ([Speedsolving](https://www.speedsolving.com/threads/solving-the-same-scramble.33846/), search extract only)
- In the laboratory, a sequence of movements done before is run as chunks, a new one reacts to one key after the other [B]. ([Abrahamse et al. 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC3601300))
- Closed eyes for the cross is common advice as a drill [C/D] (S2, S10, S11 in `01-research.md`). Here it is a test: with closed eyes nothing can be found on the way.

**Not found:** anyone who published this test, how many tries it needs, or how fast a sub-12 solver does an F2L known by heart. The number of tries comes from our simulation (section 3), the yardstick from our level tables.

## 2. What is done

Cube in both hands from the first scramble to the result. Played through in the app by a script: 10 s to plan a cross, 1.5 s to read before each scramble, F2Ls from 9 s down to 5.3 s:

| | Without part 3 | With part 3 |
|---|---|---|
| Scrambles at 0.18 s a turn | 5.7 min | 7.0 min |
| Scrambles at 0.4 s a turn | 6.8 min | about 8 min (added up) |

The page promises 7 minutes. Nobody has done it with a real cube yet.

| Part | What | What it gives |
|---|---|---|
| 1 | 7 crosses, all 6 moves long, planned without a clock, turned with closed eyes. The first does not count. A gap over 0.8 s, or given up: the plan was lost | **C**, a cross when all of it is known; how often a plan holds |
| 2 | 3 F2Ls, each 6 times in a row. The fastest two of each count | **F**, an F2L with nothing to find |
| 3, only where it matters | 4 OLLs and 4 PLLs on the screen, each twice in a row | Why the last layer is seen late: not known by sight, or not looked at in time |

Everything else comes from the newest 50 solves (at least 25; since the last check-up if there are enough):

| Skill | Seconds in a solve |
|---|---|
| Turning | C + the start of the first pair + F + turning the OLL and the PLL |
| Planning | cross in solves + the wait before the first pair − C |
| Finding pairs | the rest of the F2L in solves − the start of the first pair − F |
| Seeing the last layer | seeing the OLL and PLL, and the waits around top turns |

Each is compared with what the goal leaves for it. The answer comes in two steps: is turning or seeing further over the goal, then which part of seeing. A limit is named only when it is ahead by 1.64 standard errors. One part of seeing is named only when it alone is that far ahead of turning and of the other parts; else the answer is "your eyes", with the largest part. Neither: "not clear yet".

**Like for like.** The tested F2Ls have good solutions of about 28 turns; the goal's F2L has 32 (sub-12), a solve's often more. So F is the measured time a turn takes, times the goal's turns. What solves need beyond that is choosing, and counts as seeing. C is made the same way, for the goal's 7 turns. The gap before the first pair is not in the test: up to 0.3 s of it is stored as turning, and is put with turning, as in the goal. Before both were done, "finding pairs" got about 0.5 to 0.8 s that belong to the hands.

**Still learning.** If the last two times of an F2L were faster than the two before, something was still being found. As much again is taken off the hands before they are named (rule of thumb [P]). A made-up solver whose hands and pairs are equally far off, and who keeps 0.75 of the searching each time, was told "your hands" in 32 % of the check-ups without this, and in 9 % with it.

**When part 3 is left out.** What the last layer is over the goal, and what all four skills are over it together, both come from the solves; the tested times only move between the others. So it is known at the start: when the last layer is under the average of the other three, by more than chance (95 %, one side), it cannot be the largest, and its cases are not asked. In 1000 made-up solvers each, part 3 was asked of all those limited by the last layer (2.0 and 1.3 s over), of none limited by hands, pairs or planning, and of 5 % of those limited by both.

**Short scrambles.** What a scramble does to the F2L does not depend on the last layer. Each F2L is made by a scramble of 11 to 13 turns that leaves the cross in, and the same turns bring the same F2L back after every attempt. A solver finds 19 to 21 turns to one exact cube, last layer included. Only the first F2L still needs that, as the pairs are not in after the crosses. 12 or 13 turns are also the fewest from a solved F2L to the four random ones we could compute.

**Equal difficulty.** Crosses have the same optimal length. No F2L has a pair joined already (after so few turns 4 in 10 would, against 1 in 7 random ones). F2Ls are drawn until good solutions, the shortest pair first, add up to 27 to 29 turns (random F2Ls: 28.1 on average, spread 3.3). OLLs and PLLs have algorithms within 2 moves of the average, and none from the check-up before.

**In the last layer the test does not measure turning.** There, solves already separate the look from the algorithm, and 50 solves say more than 8 cases. The second time subtracts the time for reacting and starting. Taking one time from another like this is old and disputed, because the parts are not strictly added ([criticism](https://www.southampton.ac.uk/~harnad/Hypermail/Explaining.Mind96/0210.html), extract). So it only picks a sentence, never the limit.

**Left out, and why**

| Idea | Why not |
|---|---|
| F2Ls to a rising beat | Many slow yes-or-no tries, 4 minutes or more, for one rough number. The drill has it already |
| Crosses with 15 s to plan | Your solves are exactly that |
| Cross and first pair in one plan | At 15 s it fails too often to be measured. The wait before the first pair is in the solves |
| Normal solves inside the check-up | 50 are there already. Ten more would say less |
| Each last-layer case with full turning | See above |

## 3. How many repetitions

`bun scripts/checkup-power.ts 1000`: made-up solvers whose weakness is known, 1000 check-ups each. "2.5 s" is how far that one skill is over sub-12; the others are close to it.

| Solver | Right limit | "Your eyes", no single part | Not clear yet | Wrong |
|---|---|---|---|---|
| Hands 3.0 s | 79 % | | 21 % | 0 |
| Hands 2.0 s | 41 % | | 59 % | 0 |
| Finding pairs 2.5 s | 95 % | 2 % | 3 % | 0 |
| Finding pairs 1.5 s | 64 % | 12 % | 24 % | 0 |
| Planning 2.0 s | 96 % | 0 | 4 % | 0 |
| Planning 1.3 s | 71 % | 9 % | 20 % | 0 |
| Last layer 2.0 s | 97 % | 0 | 3 % | 0 |
| Last layer 1.3 s | 79 % | 3 % | 19 % | 0 |
| Pairs 2.5 s, learns an F2L slowly | 68 % | 11 % | 21 % | 0 |
| Planning 2.0 s, often loses the plan | 92 % | 0.2 % | 7 % | 0 |
| Hands and eyes the same | | | 91 % | 9 % |

Other amounts, by how often the right limit is named:

| Change | Hands 3.0 s | Pairs 2.5 s | Planning 1.3 s |
|---|---|---|---|
| as built: 3 F2Ls, 6 times, 7 crosses, 50 solves | 79 % | 95 % | 71 % |
| 4 times | 62 % | 33 % | 37 % |
| 5 times | 75 % | 80 % | 60 % |
| 8 times | 78 % | 99 % | 74 % |
| 2 F2Ls | 69 % | 87 % | 59 % |
| 4 F2Ls (2 minutes more) | 86 % | 97 % | 78 % |
| 4 crosses | 78 % | 93 % | 54 % |
| 25 solves | 77 % | 92 % | 60 % |

Six times matter most: with four, something is still being found, and it counts as slow hands. Seven crosses rather than four are for planning.

**These rates are as good as the assumptions.** Nobody has measured how fast an F2L becomes known by heart; we assume that each time a bit under half of the searching is left. We also assume that the hands turn as fast in solves as in an F2L known by heart. If they are slower there, the check-up calls that seeing. The spread of F2Ls of equal length (8 %) and of a day's form (2 %) are assumed as well. Check them once real check-ups exist.

## 4. Doing it again

After two weeks the Coach page offers it again, with new cases. What was the limit last time is looked at first. Another skill is mentioned only when it changed clearly and that one did not.

- **It is a test of what stayed.** How well something goes at the end of practice says little about what is kept. A test days later, on something not practised, says more [A/B]. ([Soderstrom & Bjork 2015](https://journals.sagepub.com/doi/abs/10.1177/1745691615569000), T13 in 06; [Kantak & Winstein 2012](https://pubmed.ncbi.nlm.nih.gov/22142953/)) So the page asks for it after three easy solves and before the day's drills.
- **It is not the "kept" test of a single skill.** That one is five tries at least 7 days after the last practice (06, section 2.3) and belongs to the session. The check-up is the larger picture every few weeks.
- **It needs 25 new solves.** With fewer, the older ones are used again and nothing is compared: faster hands against the same solves would look like slower eyes.
- **Small changes stay invisible.** A change counts when it is larger than 1.96 standard errors of the difference [A, arithmetic]; 2.4 for a skill nobody asked about, as several are looked at. In practice about 0.9 s for finding pairs and 0.75 to 1 s for turning. The page says so when a change is smaller. For one part of the solve, the solves themselves show 0.3 s much sooner.

## 5. How the coach uses it

`latestCheckup()` gives the newest result, `heldLimit()` its limit for four weeks. Without a check-up nothing changes.

**Built:** in `subjectsOf` (`logic/coach/plan.ts`) a subject that works on the named limit counts 1.25 times as much. That settles close calls and cannot push aside something clearly larger. The factor is a rule of thumb [P].

**Built, `heldSays()`:** where the check-up is sure, it decides between two exercises.

- **F2L, looking ahead or turning speed.** Limit "pairs": slow turns in the solves are no reason for fast F2Ls (`slots:all`), as the hands were measured alone. Limit "hands", with the F2L the slower part: the speed finding counts at any average, and with no finding at all the default is fast F2Ls, not looking ahead. "Your eyes" and "not clear yet" decide nothing. One slow slot, turns too many and proven pauses are left as they are.
- **OLL seen late, not known or looked at too late.** The mean of the up to 8 looks has to be 1.64 standard errors away from 0.7 s. Longer: the cases come first (`recog:oll`). Shorter: the last pair into the OLL (`ll-flow`), as without a check-up. Cases the solves name stay. For PLL there is only one exercise, so nothing changes there. It is known only when part 3 was asked.

**Proposed, not built:**

1. `cross.clean` says whether a plan holds with closed eyes. Below half: planning drills (`cross-stops`) before the first pair.
2. The week's review could quote the sentence of the check-up, with its date.

## 6. Limits

- Nobody can check that the eyes were closed, and a plan lost for less than 0.8 s is not seen. Turning with closed eyes may be slower than with open ones; then planning looks better than it is.
- F counts the fastest two of six, a solve counts its average. That makes the hands look a little faster, by about as much as what is left to find makes them look slower.
- One day. Tired hands or a stiff cube show as slow hands.
- The goal's share for each skill is a typical value (`LEVEL_PARTS`), not a law. With another way of solving, "over the goal" shifts.
- An F2L known by heart is also solved with better solutions the sixth time. The turns are allowed for (section 2), an easier way to turn them is not: that counts as seeing, which is where choosing a pair belongs.
- Nobody but simulated solvers has done it so far.
