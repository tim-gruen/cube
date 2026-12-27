# Advice: "how do I do that?"

Every piece of advice on the site has to answer that question. It names one weakness, and the weakness has one entry in one catalogue: `src/logic/practice/howTo.ts`. An entry says what hands and eyes do (at most three steps), the exercise with its number and what counts, and the number that shows it works.

- **aware**: knowing it is enough, one cue. **drill**: needs repetitions.
- Marks and numbers come from the coach's own block for the skill (`coach/plan draftBlock`), so advice and plan cannot differ.
- One source: no page keeps advice of its own. `solveFeedback/advice` and `f2lPatterns/words` only map what was found to an entry; the sentences come from the catalogue.
- Whatever a button starts is a block of the coach's day (`services/coachPlan startPractice`). A try counts for one block, by the drill's own rule for passing.
- No exercise in the app
- Vague weaknesses are split by what was measured before anything is advised. If no cause stands out, that is the answer.

## The audit

The texts as they were. "How" = says what to do with hands or eyes. "Drill" = there was something fitting to start.

| Where | What it said | How | Drill | Now |
|---|---|---|---|---|
| findings: mistakes | Do sets where the only goal is a solve without a mistake, a little slower | no | clean solves only | split by cause, see below |
| findings: disasters | After a mistake, stop for a moment and look | half | clean solves | `bad-solves`, or the part most time was lost in |
| findings: fast-or-slow | Speed elsewhere will not make you steadier; this will | no | no | the entry of that part |
| findings: first-pair | Find the first pair during inspection, keep your eyes on it | half | yes | `first-pair`; when that is too hard yet `first-edge`, and before it `first-corner` |
| findings: F2L pauses | Turn slower and never stop: look for the next pair | no | yes | the step of the lookahead drill you are at (`find-first`, `two-in-one`, `f2l-pauses`) between pairs, `pair-stop` inside one |
| findings: a late pair | Slow down a little on the pair before it | half | yes | `late-pair` |
| findings: back slots, one slot | Practise the two back slots alone | no | yes | `slot-slow` |
| findings: F2L moves | Look up your longest pair cases | half | wrong one (beat drill) | `f2l-moves`, F2Ls that count moves |
| findings: F2L speed | Repeat your most common cases until they run | no | wrong one (beat drill) | `f2l-speed`, fast F2Ls |
| findings: cross stop | Plan the cross to its last move, turn it in one go | half | yes | `cross-stops` |
| findings: OLL, PLL seen late | Practise recognising, all cases mixed | no | yes | OLL as a whole: `oll-before`; a few late OLLs: `oll-see`; `pll-see`, and `pll-before` once pictures go fast enough |
| findings: a case done with two algorithms | Learn its one algorithm, from memory, and come back to it | no | yes | `case-new` |
| findings: cross moves | Look for one shorter way when it is over 7, or one over the shortest | half | yes | `cross-moves` |
| findings: U turns | Decide the U turn while the algorithm before it runs | half | wrong one for the last turn | `auf-before`, or `auf-last` when most of it is at the end |
| findings: a slow case | Drill it until it runs without a stop, or find a better algorithm | half | yes | `case-slow`; `case-long` when a pair takes a detour |
| findings: warm-up, long sittings | three solves that do not count; a break after twenty | yes | not needed | `warm-up`, `tired`, one sentence each |
| findings: planning | Use more of the inspection | no | cross | `short-plan` |
| findings: rotations | Solve back pairs from where they are | half | yes | `rotations` |
| plan: 13 cues under the timed solves | "Turn the OLL in one go", "Keep one even pace" … | mostly no | – | the entry's `cue` |
| trends: 11 tips | "Look ahead: find the next pair …" | mostly no | – | deleted: shown nowhere |
| cross trainer | Turn slower and keep going. Find it while you plan. Look for edges that move into place together. Settle for the first way that works. | no | you are in it | four sentences that say what to do in the next attempt |
| timer: a solve's takeaway | names the slip and one thing to do | yes | no | own texts, now only in the full analysis of one solve |
| timer: patterns (`solveFeedback/advice`) | one cue each | yes | 5 of 13 | cue and exercise of the entry |
| timer: a set missed by turning slowly | Turn at your normal speed. Slower turning only hides the wait. | no | – | cue of `f2l-pauses` |
| lookahead drill | says why it stopped, never what to do | no | you are in it | one sentence after a miss, `NEXT` in the catalogue |

## Mistakes, by cause

`logic/practice/mistakes.ts` over the newest 200 solves. A cause is named from 5 times and 35 % of the time lost on, an algorithm from 3 times and a quarter of the times it came up. These limits are rules of thumb.

| In the data | Entry | Practised with |
|---|---|---|
| turn taken back within the first two turns of a pair | `undo-start` | F2Ls with the next pair found first |
| … later in the pair | `undo-inside` | F2Ls that count moves, no clock |
| … in the cross | `cross-undo` | crosses |
| OLL or PLL that breaks | `alg-wrong` with its name | first only the turns it goes wrong at, then all of it slowly; only clean ones count (skill `fix:`) |
| the algorithm of another case | `misread` with both names | these cases mixed, right algorithm at the first go (skill `alike:`) |
| the top turned back and forth | `auf-before` | recognition |
| pair in the wrong slot / twisted / taken out again | `wrong-slot`, `wrong-way-round`, `pair-broken` | solves that count when nothing went wrong |
| nothing stands out | `mistakes-mixed` | the same solves, and noting the kind |

Why a turn was taken back is not in the data. That it is mostly a pair not yet seen is our reading of *where* it happens, not a measurement.

## Entries for the other pages

`<PracticeButton how={ref} why={sentence} />` and `<HowTo how={ref} />` (`components/practice/HowTo.tsx`) are all a page needs; `howTo(ref).cue` is the one sentence. `<BlockSteps block={id} />` shows a block's steps until its first try is over.

| `solveFeedback/advice` key | Entry |
|---|---|
| cross_wait | `cross-stops` |
| first_pair | `first-pair` |
| f2l_wait | `f2l-pauses`, only while no F2L pattern says where |
| f2l_turn | `f2l-moves` |
| oll_look / pll_look | `oll-before` / `pll-see` |
| alg_stop, ll_turn | `case-slow`, with kind and name when one case stands out |
| final_auf | `auf-last` |
| mistake_… | the cause `practice/mistakes` finds, with the name of the algorithm |

## F2L: who says what

One weakness has one name and one number on every page.

| Question | Answered by | Entry |
|---|---|---|
| Which slot is seen late | F2L patterns | `slot-unseen` (slots) |
| Which pair of the four | F2L patterns | `first-pair`, `second-pair`, `late-pair` (pair 3, 4) |
| After what: a long pair, a pair at the back | F2L patterns | `after-long`, `after-back` |
| A piece out of sight, a piece stuck in a slot | F2L patterns | `hidden-piece`, `stuck-piece` |
| An easier pair passed over (12-example-solves) | F2L patterns | `pair-choice`, a rule of thumb |
| From which beat on it breaks down | F2L patterns | `pace-limit` |
| Turns for nothing at the start or in the middle of a pair | F2L patterns, in seconds the coach | `undo-start`, `undo-inside` |
| A case without a good way | F2L patterns | `case-long` when the way is too long or there are several (the F2L cases drill, spaced over days, see 04-f2l.md); `alg-wrong` when it is good but turns are taken back; `case-late` when only the stop before it is long |
| Wait after the cross, turning the whole cube, turning speed | coach | `first-pair`, `rotations`, `f2l-speed` |
| The wait before pairs as a whole | coach, only when no pattern is found | `f2l-pauses` |
| Stops inside pairs, in seconds | coach | `pair-stop`, or `pair-end` when they are before the last turns |
| Where inside a pair, and in which cases | F2L patterns (`halts`) | the same: `pair-stop` with the name of the case when a few cases make up a third of it |

`coach/f2lFindings` brings the patterns into the plan. One case, or pieces stuck in a slot, stands for "too many turns in F2L" only from 40 % of it on (rule of thumb); below that it is what the finding is based on. Two findings with the same exercise become one. On the Solve page the strongest pattern comes in through `standsOutFrom()`.

The second pair has its own drill, the cross with two pairs (`second-pair`, skill `two-pairs`).

Cross trainer (`crossTraining/habits`, over many tries): `cross-flipped-bottom`, `cross-flipped-top`, `cross-swapped`, `cross-along`, `cross-bottom-turn` for a situation that costs moves or a stop, `plan-longer`, `hidden-piece`; where the stops come: `cross-stops`. The turns in these entries were checked on the cube model; that they are the way to practise it is a rule of thumb.

Slow sequences (`logic/turnSpeed`): `slow-turns` (sequence, the turns it is practised in, whether it is one turn or a half turn). The first step depends on the kind of fingertrick (`logic/turning/fingers`); sources in `09-turning.md`.
Opposite edges that have changed places are left out of `cross-swapped`: they match each other, and a half turn of the bottom takes both home. Only two side by side cost something. (Until December 2026 the entry said so of both.)

## Cross trainer: one fact, one instruction

After a miss in plan mode the page says what happened and one thing to do, and the same scramble comes once more. After a pass only the fact. The turns, times and places in these sentences are read from the try.

| Missed by | Said | Basis |
|---|---|---|
| a stop | "Go through moves 4 and 5 in your head first." | step 3 of `cross-stops` |
| a stop, the third in ten tries planned for under 5 s | "You looked for 1.4 s. Take 10 s. Do not turn before you can say the last turn." | **rule of thumb**, both numbers |
| the wait before a pair | "After your cross the white-blue-orange corner is on top between green and red. Watch it while the cross goes in." | `first-pair` |
| too many moves | where the user's own way left the better one: "Your first two turns were the same. Then you put white-red in alone; it goes in together with white-green. Find the shorter way." | checked against the turns of both ways and the distance of every cross |
| too many moves, and nothing true to say about that | the idea in the better way: "White-red is at the bottom, but the wrong way round. Find a shorter way from there." | the statement is checked, that it is the one worth learning is a rule of thumb |
| only turns too many in the right way | "The way itself was right, only with 2 extra moves in it. Say each turn with its direction in your head before you start." | step 1 of `cross-undo` |
| too many moves, neither of these | "Before you turn, look for two cross edges that one or two turns bring into place together. Start with those." | `cross-moves`, rule of thumb |
| the followed piece | "Follow that corner in your head through one cross turn after the other." | `first-corner` |

`crossTraining/ideas` writes the sentence about a better way from what its turns do. Its test holds the general statements against all 190,080 crosses, and each sentence against a shortest way of each of them. When a kind of cross keeps costing this user moves (`habits`), a try of that kind missed by its moves opens the better way at once. The cue for the same scramble only names what can be seen in the scramble itself; an idea that comes later in the way would tell its first turns, so it waits until the way is open.

`crossTraining/parting` says where the two ways part, and only what cost moves: after it the cross was further from done than the turns spent allow. An edge taken out that could stay, one put in alone that goes in with its opposite, one put in before another that comes first in every shortest way, more turns for the same edge, the bottom turned twice or more too often. For a made-up solver who does one edge after the other it finds one of these in about six of seven crosses with moves lost. A kind of cross that keeps costing moves comes before it.

Four turns of the bottom mean giving up at the question about a piece as well. "Not on top" is one turn of the bottom, so that answer waits a second for more of them.

The lines under the exercise show only what is judged there: none while a piece is followed, no turning time where only stops count.

The same case again (`shortScramble`, `keep`): the cross, with the followed piece or the pair that came after it, is where it was. The other pieces are not. That takes 9 to 11 turns instead of 20. With two pairs, and with a cross of 8, it is still the full scramble.

In solves (`crossTraining/inSolves`): the wait after the cross, and the cross with its first pair, in the 8 weeks before the exercises were begun against the newest 120 solves since. From 14 days, 30 tries and 30 solves on each side on. A shorter wait after a slower cross is never called faster. Four weeks without a try, and it counts as begun anew. The numbers are rules of thumb.

Steps to the first pair (`crossTraining/climb`): one corner, a corner and its edge, the pair, two pairs. 7 of the last 10 leads on, 6 misses lead back. Length first (from 4 moves to 6, then mixed), then the time to plan (30, 20, 15 s with pairs) and the wait before the pair. The order is from coaches (06, recommendation 5). The numbers are rules of thumb. A guess is right about once in five.


## Where it comes from

`basis: "source"`:

- Lookahead: slow down the last three moves of a pair and look for the next one, keep the cube still ([Zemdegs, lookahead framework](https://www.cubeskills.com/blog/lookahead-progression-framework)). One move per beat, corner first, then its edge ([Cubefreak, lookahead](https://defhacks.github.io/cubefreak-mirror/speed/articles/lookahead.html)).
- Cross with closed eyes until there are no mistakes; PLL from two sides ([Cubefreak, tips](https://defhacks.github.io/cubefreak-mirror/speed/articles/tips.html)).
- The last pair into the OLL, edges first: dot, line, L or cross (`oll-before`; [Zemdegs, lookahead framework](https://www.cubeskills.com/blog/lookahead-progression-framework)). Cubefreak finds an OLL very hard to foresee, see 10-last-layer.md.
- The corners of the PLL in the last three turns of the OLL (`pll-before`): a rule of thumb, the same framework one step later. Not named by a source we read.
- One new case at a time, read three times, then from memory, again after 1, 3 and 7 days (`case-new`): spaced practice helps in general (S30 in 01-research.md); the days and counts are rules of thumb.
- PLL from two sides, corners first (`pll-see`; [Sarah Strong](https://sarah.cubing.net/3x3x3/pll-recognition-guide)). The cue for each picture is computed.
- The last turn from one sticker before the PLL starts (`auf-last`; [McNeill](https://www.jaydenmcneillcubing.com/blog/blog-post-five-7llsk)). Which sticker is computed for the algorithm in use.
- One corner first, then its edge, then the pair, with closed eyes (`first-corner`, `first-edge`): T1, T10 and T16 in 06-coaching-evidence.md.
- First pair in inspection, fewer rotations and moves ([J Perm, F2L](https://jperm.net/3x3/cfop/f2l)).
- Repeating algorithms, regrips, several fingerings ([Zemdegs, turning speed](https://www.cubeskills.com/blog/improving-turning-speed)).
- At least half of the time plain solving, *if you are satisfied with your technique*; to change it he recommends much more deliberate practice ([Zemdegs, practice tips](https://www.cubeskills.com/blog/cubing-practice-tips)): why a drill is always followed by solves.

`basis: "thumb"`, said on the page: everything about mistakes, the order in which to look at an OLL, finding a shorter cross, warm-up and breaks. We found no good source for these. Nothing shows that slow repetition beats fast: S32 (piano) in 01-research.md compared it with no practice. That is why an algorithm is done slowly and fast in turn, and why the numbers (ten of each) are called ours.

## The lookahead drill: three steps

From `06-coaching-evidence.md` 1 (Zemdegs' framework: find, then turn; then two pairs; then without a stop). Code: `logic/lookahead/steps`, `free`, `judge`.

| Step | Entry | A try is missed by |
|---|---|---|
| Find first | `find-first` | a stop inside a pair (0.6 s more than an own turn), turns for nothing, and, while pairs are shown, the next pair not had most of the times |
| Two in one go | `two-in-one` | a stop before the second or the last pair (0.4 s more than an own turn), turns for nothing |
| To the beat | `f2l-pauses` | a missed beat between pairs, turns for nothing, falling behind |

- An own turn is the middle gap inside the pairs of the same try, so turning slowly is never taken for a stop.
- Up: 6 of the newest 8 of a day passed, on two days, no day under half in between. Down: under half on a day; from the beat only on two days in a row, because the beat passes about 7 in 10 by design. Four missed in a row end the set; the bottom face four times then takes the easier step, so no mouse is needed. All of these are rules of thumb; `ladder.test.ts` has what they do to solvers of known skill.
- Whoever has turned to the beat before there were steps stays there.
- Help (the bottom face four times) counts as missed: first where the pair is, then the way.
- "Find first" asks for the next pair with the cube, see below. Not having had it most of the times (1 of 3, 1 of 2) fails a try since the third critique: it is what the step teaches, so it is what the goal has to say and count. Shown nothing: nothing is held against it.
- A stop inside a pair is answered with that pair, never with the next one (`lookahead/insideStop`): a case that often stops you, a clearly shorter way (written for the front right), an unsure start, or its end. One stop proves no habit, so it is said as what to do. "See it without the stops" is offered only after a wait for the next pair.
- After a miss: one fact, one sentence (`logic/lookahead/next`). "Often", "you keep" only for a proven pattern, or the same miss three times in the newest ten.
- The cube does not see eyes. No text says "you did not look".
- "Your F2L patterns" compares solves before and since the first try from 14 days and 30 solves on each side on. Shorter waits with an F2L that is not faster are never called a win.

### What the app teaches is not blamed

Test: `logic/lookahead/advice.test.ts`; the solvers are in `testing/adviceTaker`. They do what the app says and go through every judge: the three steps, the rows and habits over drills and solves, the "fewer turns" drill. 588 F2Ls each, even speed:

| Follows | F2Ls criticised before | after |
|---|---|---|
| The way shown for every pair | 8 | 0 |
| The recommended or a listed way, any pair | at least 8 and 14 | 0 |
| The example solve | 1 | 1: "a stop inside" |
| The choice of pairs in `pair-choice` | 26 | 0, with the text changed to "the one with the fewest turns" |
| A back pair as soon as both pieces are on top | not counted | 0 (33 before the rule in `example/choice`) |
| A hidden piece brought up first | at least 77 (the way up turned at random then) | 3: there was a shorter way |
| Any algorithm of the app's F2L sets | at least 201 | 187 "a shorter way", 4 others |

- The cause: `R U2 R2 U' R2 U' R'` has its pair in at the fifth turn when the slot beside it is empty, and the rest was charged to the next pair. An algorithm the app lists is now read to its end (`f2lPatterns/read` `filledWith`).
- The sets also hold long algorithms. To call those long is true, and they are never called turns for nothing but for 2 in 588.
- Any open pair is taken at random in some of these; "an easier pair" is then right (about 80 in 588) and not counted above.
- Planted and still found: a piece taken out and put back 98 to 100 in 100, the top to and fro about 7 in 10 (before the same). The rest of those run into the way's own first turn of the top and cost one turn.

### Showing the next pair with the cube

Code: `logic/lookahead/shown`; the numbers are in `shown.test.ts`. Before a pair the slot of the pair after it is lifted and put back, one quarter turn of a side: `R R'` is front right. Default in "Find first", off under Options; who does not do it loses nothing.

| Sign | For | Against |
|---|---|---|
| Lift the slot and put it back | Points at the slot, nothing to translate. Eight there-and-backs name four slots by the cube's colours, however it is held, with no gyroscope. Two turns | The column of that side swings away and back, about a third of a second |
| Bottom to the side and back, once for front, twice for back | Top and slots stay where they are | A code to learn, up to four turns, depends on how the cube is held, one turn away from the sign for help |
| Tilt the cube to the slot | No turn at all | The same movement as peeking into a back slot; needs a gyroscope |

What counts is what follows, never the showing. The pair was had when it is the next one in, without help, and without a new search (1.5 s more than an own turn, a rule of thumb: reading the page and seeing the algorithm is no search) where only turning was left: after the pair behind it was shown too, or before the last pair.

- Proven: another pair was taken, help was asked, the last pair was looked for.
- Not seen: looking again before the next showing, because looking is free there. "Had" can be a little too kind, "not had" is meant to be sure. So nothing is said when two were shown and the first of them went in, and showing the pair that is turned now is no end of looking.
- A slot that is done lifted by mistake is no showing and no turn. A lift slower than 1.5 s is a turn taken back; the next one counts again.
- The step up needs it: a good day in "Find first" is 6 of 8 passed and, from 8 answers on, the shown pair had 4 times in 5. Made-up solvers who have it 9 times in 10 are up within four evenings; who has it every second time gets there in 14 evenings hardly ever, or 1 in 6 when the searching again is partly hidden. Who never shows is judged by the passing alone.
- How it is done is said until it has been done once; Options keeps it. Asked for in two sets and never done, it turns itself off (`neverShows`); turned on by hand, it asks for two sets again.
- Up to three answers in an F2L. They go before the waits in "Your F2L patterns", as a group of their own: a slot is named by the same test as before.
