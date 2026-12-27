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
| Five minutes, one algorithm | From 30 minutes on, only a case proven slow that costs 0.05 s a solve or more; the two dearest in turn | 11, finding 9. The limit is ours |
| One question | Either what stopped you, or before the result which part cost the most. Never both | See below |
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
- The page leads with the largest change that is no luck (95 % interval). It never says the practice caused it.

## What the user is asked

The cube sees a stop, never why. Looking for a piece and changing one's grip are the same to it, so after a drill about stops the user is asked, at most once a week, and only where the answer changes the exercise. On other days the question is which part cost the most, before the result is shown: judging one's own try before the feedback has some support (06, recommendation 12). Six times asked and more than half skipped: it is not asked again.

## Where the session is offered

- **Coach page**: the session, its reason and one button. Under it one row each for progress, patterns, fingertricks and the check-up, with the answer in a line and the rest folded. The goal is under progress; what each block asks for, starting only one, and the voice are under "More about today".
- **Solve page**: one line, once a day (`StoredPlan.offered`). The next solve or "Not today" puts it away until tomorrow, and "Stop for today" means today as well. Sets with a goal stay there on request.

## Feedback and voice

A result after every try. Whether less is better is open: a [2022 meta-analysis](https://www.aminer.org/pub/623008115aee126c0fa6459b/meta-analysis-of-the-reduced-relative-feedback-frequency-effect-on-motor-learning) found no reliable gain, [an older one of 2007](https://orbilu.uni.lu/bitstream/10993/4589/1/Publikation_Marschall_Bund_Wiemeyer_2007_EJournal%20Bewegung%20und%20Training.PDF) favoured less. So: one sentence, one cue. Spoken only when switched on, only by a voice of the computer itself, never during a solve or the last seconds of inspection, and no times in the warm-up.

## Not done, and why

- The critique's "They do not count for the coach" for the warm-up: they are ordinary timed solves and do count in the average. Saying otherwise would be untrue.
- "5 minutes: Ga and T" together: one case a day, in turn. The drill has one case, and its mark needs five tries first.
- A date for the goal, or a verdict from one session: never.
