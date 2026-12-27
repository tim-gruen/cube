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
| Slow solves | While finding the next pair is practised without the beat: 8 slow solves, no stop inside a pair in 5 of them. No time is shown or said, before, during or after, and they stay out of the averages ("Count it again" is in the list of solves) | 14, 3. A mark on the wait would call wrong what was just practised |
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

## When practice is judged

- "Did it help?" is answered after 3 days and 60 solves with the exercise, not before. Until then: "Day 1 on the cross. I compare after three evenings."
- Finding pairs and two pairs make solves slower at first. A rise in the first week is not reported as one: "It is slow at first, and meant to be."
- The end of a session keeps to it too: in the first evenings it says when it will compare, not today against last week.
- "Enough" is only said when the part is within 0.05 s of the goal in the chart as well.

## What the user is asked

Nothing. After a drill there was a question what had stopped them, and before a result which part had cost the most (06, recommendation 12). Both are gone: hardly any answer changed the exercise, and they stood between the user and the next try (14, 1).

**Slow turning** in the solves is named, but trained as looking for the next pair: the cube cannot tell a slow hand from a search. Only a check-up measures the hands alone, and only after it says so are there fast F2Ls.

## The five minutes of an algorithm, and a new one

Slow and fast take turns, and the voice says which: "Now slowly.", "Now fast." A fast one that does not count has its reason first ("1.9 seconds. Under 1.4 counts."). A slow one has no clock, and there is no average, which would mix the two. A new algorithm is read three times and then done from memory; no clock at all there, and a mistake is "A wrong turn. Read it once more."

## Why it is the same again

The end says what comes next time. Where the lookahead drill stays the same after a good day, it says what is missing: one more good day, or the next pair 4 times in 5.

## One gesture

The bottom turned four times does what the big button says, in every moment of the session. Any other side does the same, except where the question has a no. The hint under the button is the only explanation. Coloured sides for answers went with the questions.

## Where the session is offered

- **Coach page**: the average and its distance to the goal, the line, the one gap, today's exercises by name, Start, two folds ([14](14-critique-2.md), 3). Minutes, goal and voice are behind the "30 min". Everything else is under "More about your solves". Nothing new here unless something leaves it.
- **The check-up** is offered there in one line before a session when: one is begun, an exercise of the last two weeks was begun at least two weeks ago and brought no clear change (it need not be today's: the plan leaves it earlier), or there was never one and the solves prove no weakness. The turning drill comes up when a slow sequence was found. Both can always be opened from the last fold.
- **Six names** for all exercises (`logic/coach/names.ts`): Cross and first pair, Finding pairs, Shorter pairs, Seeing the last layer, One algorithm, Solves with one task.
- **Solve page**: one line, once a day (`StoredPlan.offered`). The next solve or "Not today" puts it away until tomorrow, and "Stop for today" means today as well. Sets with a goal stay there on request.

## Feedback and voice

A result after every try. Whether less is better is open: a [2022 meta-analysis](https://www.aminer.org/pub/623008115aee126c0fa6459b/meta-analysis-of-the-reduced-relative-feedback-frequency-effect-on-motor-learning) found no reliable gain, [an older one of 2007](https://orbilu.uni.lu/bitstream/10993/4589/1/Publikation_Marschall_Bund_Wiemeyer_2007_EJournal%20Bewegung%20und%20Training.PDF) favoured less. So: one sentence with one cue after a miss, nothing after a pass. The first session asks once whether to talk, where this computer has a voice of its own. Spoken only when switched on, only by a voice of the computer itself, never during a solve or the last seconds of inspection, and no times in the warm-up.

## Not done, and why

- The critique's "They do not count for the coach" for the warm-up: they are ordinary timed solves and do count in the average. Saying otherwise would be untrue.
- "5 minutes: Ga and T" together: one case a day, in turn. The drill has one case, and its mark needs five tries first.
- A date for the goal, or a verdict from one session: never.
