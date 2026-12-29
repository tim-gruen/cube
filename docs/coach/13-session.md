# The session: rules, and what is behind them

How today's practice runs, when it changes, and what is said. Code: `logic/coach/session.ts` (between the blocks), `plan.ts`, `ladder.ts`, `kept.ts`, `review.ts`, `services/session.ts`, `services/lesson.ts` (the opening), `services/planAhead.ts`, `services/voice.ts`. Studies on cubing itself: none found. "Ours" is a rule of thumb. Of the sources linked here only abstracts or extracts were read; the ones in [06](06-coaching-evidence.md) say how far.

## A day

| Step | Rule | Behind it |
|---|---|---|
| Plan | Made in the background when the site opens, the same on every page | Two opinions on one site were the worst of both ([11](11-critique.md), 7) |
| Warm-up | 3 solves (2 in 15 minutes), left out when three solves or tries were done in the last 20 minutes | Warming up with the task itself lifts the first tries: [1](https://pubmed.ncbi.nlm.nih.gov/21184356/), [2](https://pubmed.ncbi.nlm.nih.gov/12762825/), [3](https://brieflands.com/articles/jmcl-165090). How many is ours |
| Test | Something passed is tried 5 times, at least 7 days after its last practice, before any drill | How well it goes at the end of practice says little about a week later: [Soderstrom and Bjork](https://journals.sagepub.com/doi/abs/10.1177/1745691615569000), [Schmidt and Bjork](https://bjorklab.psych.ucla.edu/wp-content/uploads/sites/13/2016/07/Schmidt_RBjork_1992.pdf). 7 days and 3 of 5 are ours: at 7 in 10 one passes 5 of 6 tests, at 3 in 10 one of 6 |
| Opening | Before the first try at the day's drill, when its subject has not been shown for 7 days: what got better, if proven (95 %), else something that went well; then two of the user's own newest solves with the weakness in them ([12](12-example-solves.md)). Left out where the newest solves do not show it | 06, sections 1 and 2.9: a coach works on the learner's own solves. How often, and two rather than three, is ours: each is about 20 turns to its position, and the whole should stay under two minutes |
| Drill and solves | One weakness, in rounds of about 4 tries and 2 to 5 solves with the same mark. An algorithm: the drill whole, then the solves | 06, recommendation 6: what happens at once in a solve carries over badly when trained apart |
| Five minutes, one algorithm | From 30 minutes on, before the drill of the day: a slow or failing algorithm, the last turn or a turn sequence. Only what is proven and costs 0.05 s a solve or more; the three dearest take turns. Never the exercise of the day. Ten slowly and ten fast in turn, only the fast ones count. A case being learned has its own days and takes this place (`lessons.ts`), also in 15 minutes | 11, finding 9; [14](14-critique-2.md), 2 and 8. In the simulation a plan with whole days on single algorithms was no better than random drills ([07](07-simulated-learners.md)). The limits are ours |
| Every set of solves has a mark | Of the drill just done; for one algorithm that of finding pairs. "Normal solves" only at the goal, or before there are enough solves for a plan | 14, 5 |
| Slow solves | While finding the next pair is practised without the beat: 4 slow solves between the tries of the drill, then 4 at full speed with the same mark, no stop inside a pair. Of the slow ones no time is shown or said and they stay out of the averages ("Count it again" is in the list of solves); the others count | 14, 3 and [15](15-critique-3.md), 4. A mark on the wait would call wrong what was just practised. Only slow ones left 3 timed solves an evening, and nothing was tried at full speed |
| End | What was done, what it showed, what comes next | 06, recommendation 4 |

## Changing the exercise

- **Inside a block**, once at most. Easier: from 8 tries on, a quarter or fewer passed. Harder: ten or more, all passed; for crosses under 6 moves 8 in 10. Never in the last four tries. How often chance alone does it (`session.test.ts`): with 6 in 10, the rate the marks aim at, 1 in 20 blocks gets easier, and a short cross grows in up to 2 in 10. That one is meant to be loose: a move more costs little and is taken back the next day.
- **From day to day**: passed, a step harder; less than half of what was asked, a step easier; else the same.
- **Length before time.** A cross grows to 6 moves (the average shortest cross has 5.8) before its time shrinks. The cross with a pair starts at 4 moves, for an average up to 13 s at 5. A cross may take one move more than its shortest way.
- **Steps in front of an exercise** are not the plan's. Lookahead (`lookahead/steps`) and the first pair (`crossTraining/climb`: one corner, corner and edge, pair) have their own rule; the plan asks where the user is. The tries of a block count there too (`crossTraining/climbNow`), so whoever only practises with the plan climbs as well. Two pairs are a weakness of their own to the plan.
- **First marks** lie a fifth of the way from the average to the goal and always at least 0.1 s under the average shown.

Difficulty that follows the learner is supported (06, recommendation 1). No meta-analysis names a best success rate ([review](https://eprints.leedsbeckett.ac.uk/id/eprint/12281), [the same for coaches](https://msl.kin.educ.ubc.ca/sites/default/files/publication-files/PrePrint_ChallengeFrameworkforCOACHING_dEC2021_JSS.pdf)), so all numbers above are ours.

## Over weeks

- The weakness stays for up to two weeks, and until 100 timed solves were done with it. Then it rests for one.
- **Nothing moves** after 4 days of practice *and* 60 solves: the easier exercise. 4 more days without a change: another weakness. The critique asks for 4 days *or* 60 solves. We take both, because four days with three solves each show nothing. With 60 solves on each side a change of about 0.15 s in one wait can be seen.
- **The part got better, the solves did not**, for 300 solves: another part. Ours.
- **It came back** without practice, or the test failed: it goes first again.
- The page leads with the largest change that may be said (`stats.ts` `clearly`: 1 in 100, read every evening). It never says the practice caused it.

## When practice is judged

- "Did it help?" is answered after 3 days and 15 solves with the exercise, not before: that is the third evening, also with 15 minutes and slow solves. Until then: "Day 1 on the cross. I compare after three evenings."
- **How sure that is.** It compares again every evening, so a comparison that is wrong in 1 of 20 does not stay at 1 of 20. `bun scripts/compare-noise.ts`: made-up solvers at 15 s ([07](07-simulated-learners.md)), 100 solves before, then 14 evenings with 7 or 15 solves, five things measured, form from day to day ±2 or ±10 % (a guess). Average, and in brackets the lowest and highest of the 40 cases:

| Said when luck does it in | Nothing changed, heard "better" or "worse" at least once in 14 evenings | on so many evenings | 30 % less: "better" heard by evening 7 | by evening 14 | 15 % less: by evening 14 |
|---|---|---|---|---|---|
| 1 of 20 | 35 of 100 people (23 to 55) | 1.4 | 78 % (54 to 100) | 87 % (64 to 100) | 59 % (37 to 89) |
| 1 of 50 | 21 (13 to 39) | 0.7 | 71 % (44 to 100) | 81 % (54 to 100) | 48 % (27 to 81) |
| 1 of 100 | 14 (8 to 26) | 0.5 | 65 % (36 to 100) | 75 % (47 to 100) | 41 % (22 to 75) |
| **1 of 200** | **10 (5 to 20)** | 0.3 | 60 % (29 to 99) | 70 % (37 to 100) | 34 % (16 to 68) |
| 1 of 500 | 6 (3 to 15) | 0.2 | 53 % (21 to 98) | 63 % (28 to 100) | 27 % (12 to 59) |

  **1 of 200 would do**: about one false word in ten people over two weeks. This is a measurement with the plain 95 % comparison, not a rule: the one rule for all comparisons is in `coach/review`, and the session uses it. The cross of the solver whose times scatter more stays above it (14 to 20 of 100). The price is paid by the short waits (first pair, seeing the OLL): a third less is heard within two weeks in only 4 to 6 of 10. The waits in F2L and the cross are hardly touched (90 % and more). Comparing only at 15, 30, 60 and 100 solves was tried too: at 1 of 100 it is as calm, and sees a little less. So "too close to tell" does not mean that nothing happened. Longer than two weeks was not measured; the share goes on rising.
- Finding pairs and two pairs make solves slower at first. A rise in the first week is not reported as one: "It is slow at first, and meant to be."
- The end of a session keeps to it too: in the first evenings it says when it will compare, then the same judged comparison as on the Coach page. Today's average next to last week's is not shown: on any good day it looks like a change. It says that something works in the solves only where drill and solves were both passed, by the share of what was done.
- "Enough" is only said when the part is within 0.05 s of the goal in the chart as well.

## Does the evening change?

Played with a made-up solver, 15 to 20 evenings each. The simulator fills the half hour with solves that count, more than the seven or so of a real evening. "Stuck" (4 days and 60 solves) therefore comes later for a person, after up to about nine evenings if the slow solves are never passed.

| Weakness | The drill works | The drill does nothing |
|---|---|---|
| Waits between pairs | 1 to 2 find the next pair, 3 to 5 two pairs, 6 to 14 to the beat, 15 to 16 cross, 17 to 18 last pair into the OLL, 19 to 20 cross | 1 to 6 the same, 7 to 10 made smaller, 11 to 13 cross, 14 beat, 15 to 16 fewer turns, 17 clean solves |
| Stops in the cross | 1 to 6 cross, from 5 to 3 turns long, 7 to 12 finding pairs, 13 a test, 14 cross again because the test failed | 5 made easier, 9 another weakness, 16 the cross again |

So it moves on when an evening is passed, and changes when nothing helps. The longest stretch of one exercise is the beat: nine evenings, where only the mark gets tighter (0.7 to 0.4 s).

**The plan as a whole is neither better nor worse** for it, simulated with these steps and the slow solves, on solvers 1 to 72 (not tuned on them). Seconds won per solve in 56 days, against the plan before: plain 2.10 and 2.11 (difference -0.01 ± 0.02), other 2.71 and 2.71 (0.00 ± 0.03, 95 %). A random drill without fast F2Ls wins 1.95 and 2.45.

## What the user is asked

Nothing. After a drill there was a question what had stopped them, and before a result which part had cost the most (06, recommendation 12). Both are gone: hardly any answer changed the exercise, and they stood between the user and the next try (14, 1).

**Slow turning** in the solves is named, but trained as looking for the next pair: the cube cannot tell a slow hand from a search. Only a check-up measures the hands alone, and only after it says so are there fast F2Ls.

## A stop is a stop

The first real session showed what the mark "no wait over 0.9 s before a pair" pays for: moving a stop counts as removing it. Solves with a stop of over a second inside a pair were "goal met". (Whether the stops did move that evening, one evening cannot show.) So, since 27 December 2026:

- **The solves count the longest stop in the F2L, wherever it is** (`f2l_stops`, `progress.ts longestStop`), in the plan, the dots and the sentence, and in the set the Solve page offers. Inside a pair a gap counts as a stop from 0.6 s on and from twice the usual gap, as in the drill; so no mark goes under 0.6 s. After a miss the sentence says where it was, and what to do goes by that: against a stop inside a pair, decide the whole pair first; against a wait, look for the next corner.
- **The first mark is the middle of one's own last 50 solves**, rounded up to a tenth, then as before. The longest of up to eight stops scatters widely, so a mark under the average would be passed by one solve in three, and 6 in 10 are asked.
- **Older blocks keep their mark** (`f2l_flow`) and what they were judged by. The slow solves of the first two steps still ask only for no stop inside a pair: there waiting is the exercise.
- **Which exercise** goes by where more time lies over the goal's typical value (`plan.ts`): inside the pairs by 0.15 s more than before them, then "Shorter pairs" with the whole pair decided first; else finding pairs. Once chosen it stays until the waits are the larger part.
- **A success that only moved is none** (`review.ts moved`): the waits clearly shorter and the stops inside clearly longer, by the same rule as every "better" (three evenings, `stats.ts clearly`), is said in one sentence with both numbers, is not told as a success, and the next plan goes to the stops inside.
- **The end of a session** says where the long stops of today were, when they were inside the pairs in a quarter of the solves or more. That describes an evening. It says no change, for one evening cannot show one.

## No stop inside the pair

"Shorter pairs" against the stops had the goal of the exercise it borrowed: at most so many turns. Since 27 December 2026 it has its own (`mark: "stops"`, `f2lDrills/stops.ts`):

- **What passes:** no time between two turns of one pair over the mark. The wait before a pair is never judged, however long: the looking is to move there.
- **Not by turning slowly.** Whoever makes every turn slowly hides the looking between all of them. So the usual time between two turns may be twice one's own in solves, 0.4 to 0.5 s. A rule of thumb: slow enough to be no hurry, and under the shortest stop.
- **After each F2L:** the longest stop, which pair by its colours, and what it was: only the top was turned and then looked (`top`), just before the pair went in (`insert`), or in between (`middle`). No pair is taken out and practised for it. After every fourth try it says what at least three stops and six in ten have in common, with what to do about that.
- **The mark** is what half of the last 20 tries reached (before there are eight: of one's solves), between 0.6 s, the shortest stop in the solves too, and 1.0 s.

## The mark of the last pair into the OLL

It was a step under the solver's average, and never easier than the average of the solves asked for: people passed four of twelve. Now it is what half of the last 20 tries in the drill reached, rounded up, and never under the gap the goal needs in a solve (0.6 s for sub-12). Drill and solve count the same: the time between two turns. In the drill a stop after a turn of the top counts as well, for there it can be seen. After a passed block it goes a step on; after one that went badly it goes back to what is reached. The same into the PLL.

## What is worth a block

A part that is only over the goal's typical value, without a finding of one's own solves, needs a gap of **0.15 s** (`LEAST_GAP_MS`). The typical values are estimates in tenths of a second, and Zemdegs himself calls a fifth more or less "not very significant": for seeing a last layer that is 0.1 to 0.16 s. Under it, seven minutes would work on the rounding of a rule of thumb. For the default of the F2L the gap is that of the whole F2L, as slow turning there is mostly a search as well. Is nothing else worth a second exercise in the 45 minutes, its time goes to eight more solves with the day's task.

## The five minutes of an algorithm, and a new one

Slow and fast take turns, and the voice says which: "Now slowly.", "Now fast." A fast one that does not count has its reason first ("1.9 seconds. Under 1.4 counts."). A slow one has no clock, and there is no average, which would mix the two. A new algorithm is read three times and then done from memory; no clock at all there, and a mistake is "A wrong turn. Read it once more."

## Why it is the same again

The end says what comes next time. Where the lookahead drill stays the same after a good day, it says what is missing: one more good day, or the next pair 4 times in 5.

## One gesture

The bottom turned four times does what the big button says, in every moment of the session. Any other side does the same, except where the question has a no. The hint under the button is the only explanation. Coloured sides for answers went with the questions.

## Where the session is offered

- **Coach page**: the average and its distance to the goal, the line, one sentence (what you do, what it is at the goal, what to do today: `today.ts`), today's exercises by name, Start, two folds ([14](14-critique-2.md), 3). Minutes, goal and voice are behind the "30 min". Everything else is under "More about your solves". Nothing new here unless something leaves it.
- **The check-up** is offered there in one line before a session when: one is begun, an exercise of the last two weeks was begun at least two weeks ago and brought no clear change (it need not be today's: the plan leaves it earlier), or there was never one and the solves prove no weakness. The turning drill comes up when a slow sequence was found. Both can always be opened from the last fold.
- **Six names** for all exercises (`logic/coach/names.ts`): Cross and first pair, Finding pairs, Shorter pairs, Seeing the last layer, One algorithm, Solves with one task.
- **Solve page**: one line, once a day (`StoredPlan.offered`). The next solve or "Not today" puts it away until tomorrow, and "Stop for today" means today as well. Sets with a goal stay there on request.

## What it is "at 12 s"

| Subject | At 20, 15, 12, 10 s | From |
|---|---|---|
| Cross | 2.6, 1.9, 1.5, 1.2 s | The stage is Zemdegs' estimate ([01](01-research.md), S1; 20 s goes on from there), less our share for mistakes |
| All waits before the pairs | 2.2, 1.4, 1.1, 0.7 s | Rule of thumb: our split of his F2L, falling as in S3 |
| Stops inside the pairs | 0.7, 0.5, 0.4, 0.2 s | The same |
| Turning the pairs, and the number of turns | 6.6, 5.4, 4.3, 4.0 s; 36, 34, 32, 30 turns | What is left of the stage; turns: 01, sections 1.2 and 8 |
| Gap before the first pair | 1.0, 0.8, 0.5, 0.3 s | Rule of thumb, 01, section 3 |
| Gap before the second pair | 0.8, 0.6, 0.5, 0.3 s | The same |
| Gap before the OLL, the PLL | 0.9, 0.7, 0.6, 0.5 s; 1.1, 0.9, 0.8, 0.6 s | The same |
| Mistakes | 0.9, 0.6, 0.4, 0.2 s | Ours, a guess |

All are "about" on the page. Subjects without a figure (one slot, cases that look alike), and users less than 15 % over it, get the reason the plan gives.

## Feedback and voice

A result after every try. Whether less is better is open: a [2022 meta-analysis](https://www.aminer.org/pub/623008115aee126c0fa6459b/meta-analysis-of-the-reduced-relative-feedback-frequency-effect-on-motor-learning) found no reliable gain, [an older one of 2007](https://orbilu.uni.lu/bitstream/10993/4589/1/Publikation_Marschall_Bund_Wiemeyer_2007_EJournal%20Bewegung%20und%20Training.PDF) favoured less. So: one sentence with one cue after a miss, nothing after a pass. The first session asks once whether to talk, where this computer has a voice of its own. Spoken only when switched on, only by a voice of the computer itself, never during a solve or the last seconds of inspection, and no times in the warm-up.

## Solves for the cross

Whole solves with a cross of a chosen length and no limit to plan (`src/logic/crossTraining/crossSolves.ts`, `src/services/crossSolves.ts`) are the user's own practice. No block uses them: while one runs the mode is off, and it comes back afterwards. Such a solve carries `crossPractice`. It does not count in a block of timed solves, for the level, the goal, or any time, wait or cross trend, because the cross was chosen and the plan had no limit. Its F2L, OLL and PLL cases, algorithms and mistakes after the cross do count.

## Not done, and why

- The critique's "They do not count for the coach" for the warm-up: they are ordinary timed solves and do count in the average. Saying otherwise would be untrue.
- "5 minutes: Ga and T" together: one case a day, in turn. The drill has one case, and its mark needs five tries first.
- A date for the goal, or a verdict from one session: never.
