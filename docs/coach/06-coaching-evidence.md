# What a live coach does, and what the evidence supports

December 2026, second research round. `01-research.md` has splits, cross facts, other apps and the first round of practice science. This file adds coaching, technique and motor learning, and corrects 01 where needed (section 6).

**Grades** as in 01: **[A]** exact computation or a meta-analysis, **[B]** published data, but small or biased, **[C]** opinion of a top solver or coach, **[D]** anonymous guide or vendor, **[P]** our proposal. [A] says how the evidence was gathered, not that the effect is large: several [A] results here are close to zero.

Effect sizes (d, g): 0.2 is small, 0.5 medium, 0.8 large. Source ids (T1…) are in section 8.

## 0. In short

1. **We found no study that tests a cubing drill, a cubing coach or where cubers look.** All technique advice is experience [C]. The learning research comes from other skills.
2. Coaches agree on a few things for this level: see the next pair before the current one is done, plan one piece of the first pair, choose the pair that keeps the rest visible, know the last turn early.
3. **Popular learning tricks have shrunk.** Corrected for unpublished null results, thinking of the effect instead of the body is worth about 0 to 0.15, letting the learner choose about 0.1. Do not build on them.
4. Better supported: practising the prediction itself, difficulty that follows the learner, training one aspect inside the whole task, testing days later instead of at the end of practice.
5. Our lookahead drill starts at a hard rung, with a beat. The rung before it is missing.

## 1. What coaches do in a lesson

From lesson offers, one full written critique by Zemdegs (five solves of a student who averages about 11 s), his articles and McNeill's blog. We found no transcript of a live lesson. The order below is put together from several sources; none shows all of it.

| Step | What coaches do | Source |
|---|---|---|
| Before | Ask for the average, the goal and what the student finds hard. Ask for 5 solves or an average of 12, **with scrambles**, and study them first | T2, T3, T4, T5 |
| Opening | Straight to what costs most; one starts with a live average of 5 | T3, T6 |
| Reading a solve | In solve order: cross, pairs, last layer. Mostly *decisions*: "why this pair?" | T1, T4 |
| Criticizing | Says what was good. Gives the better way **as moves, with the reason**. Says when a point is only small | T1 |
| Summing up | Strengths, then a few ranked points drawn from *all* solves, with drills. One offer promises 2 to 3 takeaways | T1, T3 |
| Homework | Two pairs blindfolded; choose between two pairs; last slot + last layer for speed. Sometimes a schedule | T1, T7 |
| Checking it | **Not described anywhere we looked.** One offer includes a recording to watch again | T4 |

Zemdegs' main advice for that student: see the first pair more often (start with *one piece*), look elsewhere while turning, choose pairs better, no wrong turns of the top before OLL, more speed in the last layer.

**Where we can be better than a live coach:** hundreds of solves instead of five, exact pauses, and a real check whether it stuck. **Where we are behind:** the reason behind a decision, seeing eyes and fingers, and talking.

Automatic against human teaching, in simulated operations: a tutor program beat remote experts in one trial (T8, 70 students). In the next, experts who used the program's data and fitted their words to the student beat the program alone (T9, 87 students) [B]. Loosely applied: our measuring is good; explaining is where we can gain.

## 2. Twelve recommendations, ranked

Ordered by expected gain for *this* user (waiting in F2L is the largest loss, by this user's own times, 01), then evidence, then effort. That pauses should come before turning is our guess: in S3 both are about half of the way from 15 to 12 s. All pass marks are [P].

### 1. Add the missing rungs before the beat drill

- **Build:** a "way" in the lookahead drill, chosen by the coach.
  - **Find first:** no beat, no clock. Find the next pair before the first turn of the current one, then turn with the eyes on it. Pauses *between* pairs are allowed. A stop *inside* a pair or a turn taken back fails.
  - **Two in one go:** look as long as you like, turn two pairs without a stop, look again, turn the last two. Judge only the changes 1→2 and 3→4 (up to 0.4 s, at any turning speed).
  - **To the beat:** the drill as it is.
  - Up a rung after 6 of 8 on two days, down when under half pass.
- **Why:** this is the order in Zemdegs' framework: follow pieces untimed, then two pairs from one look, with a metronome as a further drill.
- **Evidence:** [C] for the drills (T1, T10). [A] that rising difficulty helps when it follows the learner, not in fixed steps (T11); the same review finds less benefit for experienced learners.
- **It works when:** the wait before pairs 2 to 4 falls in timed solves **and** F2L as a whole gets faster. Shorter waits alone can be bought with slow turning.

### 2. Teach the last turn before the PLL starts, not during it

- **Build:** in `auf-last`, the recognition drill and the case pages, show the **reference sticker** of the algorithm the user really uses (section 4). Compute it with cubecore, do not hard-code it. In the drill, ask for the last turn before the first turn.
- **Why:** our text says to follow a corner through the PLL. McNeill's way needs no following: some piece keeps its place through the algorithm, so its sticker shows the answer beforehand.
- **Evidence:** [C] for the method (T12). [A] that it is possible for **all 21 default PLLs** in our list: at least one such sticker is on the front or right. The rule was right in all 153 combinations of sticker and last turn we computed. Of all 1,372 listed algorithms, 158 have none in view.
- **It works when:** the wait before the last turn (`lastAuf`) and corrected last turns fall, without the wait before the PLL growing by as much.

### 3. Test later, and only then say "learned"

- **Build:** three states for a skill: *practising*, *passed*, **kept**. Kept needs a test of 5 tries at least 7 days after its last practice, after 3 easy warm-up solves and **before any drill for it that day**. Not passed: the skill goes back into the plan with its last mark. Store the first tries of each day apart from the rest and compare those between days.
- **Why:** how well it goes at the end of practice is a poor guide to what stays. No coach we read describes such a check.
- **Evidence:** the difference between performance and learning is well documented (T13, review). The 7 days and 5 tries are [P].
- **It works when:** skills that were kept show a gain in timed solves more often than skills only passed. If not, the test tells us nothing: drop it.

### 4. Shape the session like a lesson

- **Build**, on the existing coach page: (a) one thing that got better, only if the numbers show it; (b) one weakness, shown on 2 or 3 of the user's own newest solves, with the better moves and the reason; (c) the drill; (d) timed solves with the same single cue; (e) one closing sentence to hold in mind. Never more than 3 points.
- **Why:** this is what the coaches' lessons have in common.
- **Evidence:** [C] (T1 to T6). Watching one's progress helps people reach goals, d = 0.40 over 138 studies, more when it is recorded [A] (T14). That is about reaching goals, not about learning a movement.
- **It works when:** more plans are finished, and more timed solves after a drill pass its mark.

### 5. Plan one piece of the first pair, then two

- **Build:** a rung in `first-pair` before the full pair: plan the cross and **one corner**, turn the cross with closed eyes, then the page asks where the corner is and checks it against the cube's state. 8 of 10 right: add the edge. Suggest corners the planned cross does not move.
- **Why:** three sources start with one piece.
- **Evidence:** [C] (T1, T10), [D] (T16).
- **It works when:** cross + first pair **as one time** gets shorter, over at least 50 solves on each side.

### 6. Train the parts inside the whole

- **Build:** keep "drill, then solves asking for the same", in shorter rounds: 4 drill tries, 2 solves, repeated. In a row of solves, change what counts and say it: "this time only the change from pair 1 to 2 counts". Separate practice stays for things done one after another (an algorithm, the last turn). Never train looking and turning as two exercises.
- **Why:** looking and turning happen **at the same time**. Parts done at the same time carried over badly when trained apart; for parts done one after another that was not so. Doing the whole while changing the emphasis worked.
- **Evidence:** [A] 37 studies, abstract only (T11). An older review had too few studies to decide (T21). The rounds of 4 and 2 are [P].
- **It works when:** the pass rate in the 2 solves comes closer to the pass rate in the drill.

### 7. Look at the last layer while the last pair goes in

- **Build:** a last-layer drill that starts **from the last pair**. First rung: before the pair goes in, know which shape the top edges will make (dot, line, L, cross). Second: the whole OLL. Measure from the pair's last turn to the OLL's first.
- **Why:** Zemdegs warns that it is easy to relax at the last pair, and recommends these two rungs. A drill from a ready case also hides the grip the hands really have.
- **Evidence:** [C] (T10, T22). The older Cubefreak tips call predicting the OLL hard (T23). So only the first rung for now, and only if the wait before OLL is over the goal.
- **It works when:** the wait before OLL falls and the last pair gets no slower.

### 8. A prediction drill: cut the picture before the end

- **Build** as a small experiment: the screen shows a pair going in at the user's pace and goes blank 3 turns before the end. "Where is the marked corner now?" The user answers with a turn of the top or by voice. Use positions from their own solves. Cut earlier after 8 of 10. End each set with 3 real F2Ls.
- **Why:** lookahead is seeing early where pieces will be. In sport this is trained by cutting the film early.
- **Evidence:** [A] in ball sports, d = 1.21 (0.83 to 1.59), 12 studies, field tests 0.85; checks for missing null results were inconclusive (T18). In team sports the gain was larger in the laboratory (1.51) than in the game (0.65) (T19). Training perception apart from the real task is criticized (T20), so use real positions and real turns. **Never tested on cubing.**
- **It works when:** the wait before pairs falls more in weeks with this drill than in weeks with the beat drill alone. No difference after two such pairs of weeks: remove it.

### 9. Pair choice: teach the reasons, measure before drilling

- **Build:** in example solves, name the reason: fewer turns, no turn of the whole cube, open slots stay visible. A drill (two slots open, choose in one look) **only if the check-up shows a loss**.
- **Why:** coaches rate it highly. But our own count, noted in `logic/insights/pairChoice.ts`, found a clearly easier pair passed over in only 14 of 584 pairs. It counts turns, not what stays visible, so it may miss some.
- **Evidence:** [C] (T1, T24, T25). [B] for the count: one solver, 147 solves.
- **It works when:** the wait before the *following* pair falls.

### 10. Mix slow and fast, and compare algorithms by the clock

- **Build:** keep the adaptive beat. Add a try at the goal pace about every fifth run; it does not count. Push for speed in last-layer algorithms, not in whole F2Ls. In the algorithm drill, "try another one": 5 runs each of the old and the new way, alternating, from the same grip. Compare averages, count failed runs, and compare again after a few days. This is the user's own practice choice; it must not change which solution the site recommends.
- **Why:** Cubefreak suggests an occasional try at goal speed. McNeill thinks almost every cuber chooses algorithms by feel, and wrongly.
- **Evidence:** [C] (T22, T23, T28). Research on tempo has no clear winner (section 5).
- **It works when:** the beat the user passes rises, and the case costs less in later solves. Rare cases need drill times: most OLLs come up once in 54 solves.

### 11. A rule for flat weeks and dips

- **Build:** keep a focus for at least 100 timed solves, unless the drill itself fails. When technique was just changed, say beforehand that times may rise, and judge the *part*, not the solve. Flat for 300 solves although the part improved: pick another part.
- **Why:** Zemdegs describes long flat stretches followed by drops of 1 to 2 s within days, and getting slower first with a new technique. Studies of single learners in other tasks show dips while a new method is tried, then leaps.
- **Evidence:** [C] (T30, T31), [B] (T29, abstract). The numbers are [P].
- **It works when:** fewer changes of focus, and more of them followed by a proven gain.

### 12. Ask before telling, one question

- **Build:** after a set, before the result: "Which part cost you most?" Four choices, by voice or one turn. Then the measured answer. At most once a day, never after a single solve, always skippable.
- **Why:** coaches ask why. It also shows whether the user *notices* their pauses.
- **Evidence:** [B], weak. Judging your own error first helped in one experiment, not significantly in the second (T26). Explaining to yourself has g = 0.55, but mostly in school subjects (T27).
- **It works when:** the guesses match the measurement more often. Remove it if it is skipped more than half of the time.

### How long until a change is visible?

No study says. By arithmetic, if single solves spread by 1.8 s (an assumption, use the user's own spread) and we want to catch a real change 8 times in 10:

| Solves before and after, each | Smallest change we can usually see |
|---|---|
| 50 | about 1.0 s |
| 100 | about 0.7 s |
| 200 | about 0.5 s |
| 600 | about 0.3 s |

A 0.3 s gain in the last turn stays hidden in the average for a very long time, but shows in *that part* much sooner, because the part spreads less. **Always judge the part first.**

## 3. Technique → exact instruction → source

Written for `logic/practice/howTo.ts`: at most three steps, no banned words, under 190 characters each. "new" means there is no entry yet. The wording is ours; numbers in it are rules of thumb.

| Technique (entry) | Instruction | Source |
|---|---|---|
| Find the next pair first (new `find-first`) | Find a pair and decide how it goes in. Do not turn yet.<br>Now find the corner and the edge of another pair.<br>Turn the first pair with your eyes only on those two pieces. | T10 |
| Following is too much (`f2l-pauses`, easier) | Follow only the corner of the next pair.<br>Look for its edge in the last turns of the pair.<br>Lost the corner? Do the next pair slower from its first turn. | T10, T23 |
| Slower without a stop (`f2l-pauses`) | Turn the last three turns of a pair slower than the rest.<br>Use them to look at the top and into the open slots.<br>Hold the cube steady while you look. | T10 |
| Two pairs in one go (new `two-in-one`) | Look as long as you need, until you know how two pairs go in.<br>Turn both without a stop, as slowly as you like.<br>It works? Do it with closed eyes. | T1, T10 |
| Know, do not follow (`second-pair`) | Is a piece of the next pair in a slot that this pair does not move? It stays there.<br>Remember it, and follow only the other piece. | T10 |
| Choose the pair (new `pair-choice`) | You see two pairs? Take the one that needs fewer turns and no turn of the whole cube.<br>Both the same? Take the one at the back, so that the open slots stay in front of you.<br>Decide in one look. | T1, T24, T25 |
| Will it need a turn of the cube? (`rotations`) | Look at the side colour of an edge on top.<br>Is it the colour of the left or right centre? Then the pair goes in with turns of R, L and the top only.<br>Is it the front or back colour? Decide how to put it in before you begin. | T23 |
| Turning the whole cube (`rotations`) | Find both pieces of the pair before you turn the cube.<br>Turn it once, and a quarter at most. | T1, T25 |
| One piece of the first pair (`first-pair`, first rung) | Plan the cross. Then follow one corner in your head to where the last cross turn leaves it.<br>Turn the cross with closed eyes and say where the corner is.<br>Look. Right most of the time? Add its edge. | T1, T16 |
| Which first pair (`first-pair`) | Look for a pair your cross turns do not move at all.<br>There is none? Take one with a piece on top. | T17; first step ours |
| Eyes during the cross (`first-pair`) | Turn the cross a little slower than you could.<br>Do not look at the cross edges. Look at the corners and edges of the pairs. | T10 (reply to a reader) |
| Cross length (`cross-moves`) | Count the turns of your plan. More than 7? Look once for another start.<br>Take the longer way when it is easier to turn. | T33, 01 §4; second step ours |
| Last pair into OLL (new `oll-before`) | Before the last pair goes in, look at the edges on top.<br>Work out which of them will show the top colour when the pair is in.<br>Say it: dot, line, L or cross. | T10 |
| PLL, the corners (`pll-see`) | Compare the two corner stickers on the front, then the two on the right.<br>Same colour on both sides: the corners are right. Opposite colours on both: diagonal. Anything else: two neighbours change places.<br>Then look for equal stickers side by side. | T34 |
| The last turn (`auf-last`) | Bring the PLL into its starting position and look at its marked sticker.<br>Does its colour belong to this side? No last turn. To the side on its right? U'. On its left? U. Opposite? U2.<br>Say the last turn, then start. | T12, computed |
| Calm hands (`slow-turns`) | For a turn of the top, only the finger moves. The hand stays where it is.<br>For a turn of the right side, tilt the hand no further than needed.<br>It locks up? Turn that part slower until it is clean. | T22; last step ours |
| Regrip before an algorithm (`case-slow`) | Do the last pair and go straight into the algorithm.<br>Notice where your thumb is when it starts.<br>Practise the algorithm from that grip as well. | T22 |
| Is another algorithm faster? (new `alg-compare`) | Do the old and the new one in turn, five times each, from the same grip.<br>Compare the averages, not the best.<br>Do it again after a few days: a new one is slow at first. | T28, T31 |
| Speed (`f2l-speed`, `case-slow`) | Push for speed in last-layer algorithms, up to where they lock up.<br>In F2L, take away the stops first. | T1, T10 |

## 4. The sticker that shows the last turn

For the default algorithms in `src/algs/formatted_pll.json` [A, computed]. Where to look on the front (F) or right (R) when the algorithm is about to start: left, middle or right sticker of the top row. One is enough. It holds for these algorithms and their starting side only, so compute it for the user's own.

| PLL | Sticker | PLL | Sticker |
|---|---|---|---|
| Aa, Ab | F left, F middle, R middle | Na | F middle, F right, R left |
| E | F middle, R middle | Nb | F left, F middle, R right |
| F | F left, R middle | Ra | F right, R left |
| Ga, Gb, Gc, Gd | F left | Rb | F middle, R right |
| H | F left, F right, R left, R right | T | F left, F middle |
| Ja | F left, F middle | Ua, Ub | F left, F right, R left, R right |
| Jb | F middle, F right, R left | V | F left, F middle, R right |
| Z | R middle | Y | F left, F middle, R middle, R right |

To compute: apply the inverse of the algorithm to a solved cube. Every side sticker of the top layer that then has its centre's colour is a reference sticker. For an algorithm without one in view, the shift is still fixed; show it as "this sticker, and one more turn", or offer another algorithm.

## 5. Popular but not supported

| Claim | What the evidence says | For us |
|---|---|---|
| "Think of the cube, not of your fingers" (outside focus is better) | Corrected for missing null results: performance 0.01, retention 0.15, transfer 0.09 [A] (T35). A 2026 re-analysis stresses that a good part of the evidence points the other way (T36) | Word cues by what is easiest to do. Never claim one kind is better |
| "Learners who choose their practice learn more" | 0.44 uncorrected, **0.11** corrected; unpublished studies show no benefit [A] (T37) | Offer choice because it is pleasant |
| "Keep your gaze still longer" (quiet eye) | Experts do it, and a synthesis of 9 training articles found 0.84, but whether the gaze is the cause is open (T38, T39). It is about aiming at a target, not following pieces | Do not cite it. Our gaze advice is [C] |
| "If-then plans work wonders" | 642 tests: about 0.36, about **0.15** corrected, *second-hand figures* (T40) | "When X, do Y" is a good way to word a cue. Claim nothing more |
| "Picture it in your head" | r = 0.13 over 37 newer studies, *second-hand* (T41). Small | Planning with closed eyes stays, because it is the skill itself. Imagined solves replace nothing |
| "Slow practice makes you fast" | Section 6. In music, slow, rising and alternating tempo have no clear winner (T42) | Slow turning is for seeing the next pair, not for finger speed |
| "Accuracy first, then speed", or the reverse | Small key-press studies point in different directions (T43) | No fixed order |
| "Two or three weeks until lookahead clicks" | Vendor claim without data (T44) | Never promise a time |
| "Never turn the cube" | Zemdegs suggests a turn of the cube where it gives a 3-turn insert (T1). One costs about 0.10 s, an extra face about 0.21 s (01, S5) | Fewer, not none |
| "Back slots first, always" | Coaches want open slots visible at the end, with exceptions (T1, T25) | A tie-breaker, not a rule |

### Our texts that should change (`howTo.ts`)

| Entry | Now | Problem | Change |
|---|---|---|---|
| `auf-last` | Follow one corner through the PLL | Harder than needed, and late | Section 3. `basis` becomes "source" |
| `cross-moves` | "More than 8? Look for another start" | Any cross can be done in 8, and only 1 white cross in about 1,864 needs that many, so the text is too easy. 01 §8 asks for 7 at sub-12 | 7. The cross block's `maxMoves: 8` in `coach/plan.ts` too, once the user passes it |
| `rotations`, `slot-slow` | "Hold the cube still" | Too strict | "Turn it only when you have both pieces and it saves turns" |
| `f2l-speed` | Whole F2Ls "a little faster than feels safe" | Zemdegs puts speed work into the last layer | Remove that step, or call it our own rule |
| `f2l-pauses`, `second-pair` | "Stop until you do" | Right for finding first, wrong for the beat drill, where a stop fails | Keep it for "find first". For the beat: "Lost it? Finish this F2L, the next one is slower" |
| `f2l-pauses` | Check: "The pauses in your F2L add up to less" | Slow turning passes it | Add "and your F2L as a whole is no slower" |
| `case-slow`, `slow-turns` | Ten slow, then fast, partly `basis: "source"` | The source supports repetition, grips and other fingers. "Half speed first" and "ten" are ours | Alternate slow and full speed; say that the numbers are ours |
| `oll-see`, `pll-see` | General | Can be exact | Section 3 |
| Texts on back slots and the piece hidden at the back left | "thumb" where marked so | McNeill calls the back left the blind spot of right-handers (T25) | "source" for the place |

We found no text in `howTo.ts` that claims an outside focus, free choice, the quiet eye or a fixed time to a goal.

## 6. Corrections to 01 and 03

1. **S32, slow piano practice, was oversold.** Twelve people who had never played an instrument; six practised for four days, the other six **did not practise**. It shows that slow practice beats none, not that it beats fast practice. "Supports slow solves" should read "does not speak against them". The same goes for the last line of 03.
2. **Protocol C mixes two drills.** 01 §2.2 asks for changes under 0.4 s, but in Zemdegs' drill you look before each pair. The gap belongs to "two in one go" (recommendation 1).
3. **"At least half plain solving"** (03) leaves out Zemdegs' condition: *if you are satisfied with your technique*. For changing technique he recommends much more deliberate practice.
4. **8 moves for the cross:** 01 §2.2 A allows 8, its own §8 asks for 7 at sub-12. Take 7, or one more than the shortest way where that is longer.
5. **Metronome:** the adaptive steps we use are supported, a fixed schedule is not (T11). Keep ours.
6. **Spacing** (01 §7): one 2025 trial found 2 s between tries better than 30 s a day later, for a movement sequence (T45, extract). That is about gaps *within* a session. Practising on several days stays right; waits between tries have no support here.
7. **Back slots** (01 §2.2 F, "option, not a rule"): coaches do teach it, for visibility. Still [C].

## 7. Research on cubing itself

Little, and none of it about training or gaze.

- 79 beginners taught a 7-step method: reasoning ability went with solving skill (r = 0.56 to 0.59), working memory and the personality measures did not predict it (T46) [B]. It says nothing about a 15 s solver.
- Brain waves of 13 cubers (T47) [B]: too small, and no advice for training follows.
- Survey, 48 cubers: better spatial imagination went slightly with faster solving, but the link was no longer significant when 6 excluded outliers were put back (T48) [B, very weak].
- S3 and S5 in 01 remain the most useful data on solves. S3 compares people; it followed nobody, and it does not rank pauses above turning or regrips (01, section 1.2).

So never tell the user that talent, memory or a "brain exercise" is what holds them back.

**The gap is also our chance:** alternating weeks with drill A and drill B, for one user, would say more about that user than anything published. The review page already has the statistics for before and after.

## 8. Sources, and how far they were read

"Full": the whole text of the page. "Part": abstract plus the passages used. "Extract": abstract or search extract only. No videos were watched.

| Id | Source | Read | Grade |
|---|---|---|---|
| T1 | Zemdegs, [Example solve critique](https://www.cubeskills.com/uploads/pdf/solve-critiques/example-solve-critique.pdf) | full | C |
| T2 | [Speedcubing.org tuition](https://speedcubing.org/pages/speedcubing-tuition) | full | C, offer |
| T3 | Caiden Lee, [10-minute critique](https://www.thecubicle.com/products/10-minute-3x3-live-critique-with-caiden-lee-cubing-gg-coaching-session) | full | C, offer |
| T4 | Caiden Lee, [1-hour solve analysis](https://www.thecubicle.com/collections/learning/products/1-hour-3x3-solve-analysis-with-caiden-lee-cubing-gg-coaching-session) | full | C, offer |
| T5 | [CubeXprt solve analysis](https://www.cubelelo.com/pages/cubexprt) | full | C, offer |
| T6 | Luke Griesser, [30-minute session](https://www.thecubicle.com/collections/new-arrivals-2/products/30-minute-session-with-luke-griesser) | full | C, offer |
| T7 | Caiden Lee, [30-minute session](https://www.thecubicle.com/products/3x3-coaching-session-30-minutes-with-caiden-lee-cubing-gg-coaching-session) | full | C, offer |
| T8 | [Tutor program against expert, 2022](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8864513/) | part | B |
| T9 | [Expert with the program's data, 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12329680/) | part | B |
| T10 | Zemdegs, [Lookahead framework](https://www.cubeskills.com/blog/lookahead-progression-framework) (S7 in 01), with his replies to readers | full | C |
| T11 | Wickens et al. 2013, [Part-task and increasing-difficulty training](https://doi.org/10.1177/0018720812451994) | extract | A |
| T12 | McNeill, [The last turn](https://www.jaydenmcneillcubing.com/blog/blog-post-five-7llsk) | full | C |
| T13 | Soderstrom & Bjork 2015, [Learning versus performance](https://pubmed.ncbi.nlm.nih.gov/25910388/) | extract | review |
| T14 | Harkin et al. 2016, [Monitoring goal progress](https://eprints.whiterose.ac.uk/id/eprint/87431/) | extract | A |
| T16 | Cubing Content, [Cross to F2L](https://cubingcontent.com/2023/07/18/cross-to-f2l/) | full | D |
| T17 | Speedcube Lab, [Cross guide](https://speedcubelab.com/cross-guide) | full | D |
| T18 | [Occlusion training, meta-analysis](https://pmc.ncbi.nlm.nih.gov/articles/PMC11467115/) | part | A |
| T19 | [Perceptual training in team sports](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11505547/) | part | A |
| T20 | [Position paper on perceptual training](https://pmc.ncbi.nlm.nih.gov/articles/PMC6348252) | extract | expert criticism |
| T21 | Fontana et al. 2009, [Whole and part practice](https://scholarworks.uni.edu/facpub/2208) | extract | A, few studies |
| T22 | Zemdegs, [Improving turning speed](https://www.cubeskills.com/blog/improving-turning-speed) (S15) | full | C |
| T23 | Cubefreak, [Lookahead](https://defhacks.github.io/cubefreak-mirror/speed/articles/lookahead.html), [Tips](https://defhacks.github.io/cubefreak-mirror/speed/articles/tips.html) | full | C, old |
| T24 | McNeill, [Empty slots](https://www.jaydenmcneillcubing.com/blog/blog-post-twelve-s6blk) | full | C |
| T25 | McNeill, [Rules and exceptions](https://www.jaydenmcneillcubing.com/blog/blog-post-thirteen-jyewr); ZZ guide, [Pair choice](https://www.zzmethod.com/improvement-guide/zzf2l/pair-choice) | full; extract | C |
| T26 | Barros et al. 2019, [Error estimation](https://raw.githubusercontent.com/cartermaclab/carterlab-papers/main/2019_barros-etal_examining-the-impact-of-error-estimation-on-the-effects-of-self-controlled-feedback.pdf) | part | B |
| T27 | Bisra et al. 2018, [Self-explanation](https://www.gwern.net/doc/psychology/spaced-repetition/2018-bisra.pdf) | part | A |
| T28 | McNeill, [Time your algorithms](https://www.jaydenmcneillcubing.com/blog/blog-post-two-92mhs) | full | C |
| T29 | Gray & Lindstedt 2017, [Plateaus, dips and leaps](https://api.philpapers.org/rec/GRAPDA) | extract | B |
| T30 | Zemdegs, [Practice tips](https://www.cubeskills.com/blog/cubing-practice-tips) (S16) | full | C |
| T31 | Zemdegs, [Random tips](https://www.cubeskills.com/blog/random-tips-for-newer-cubers) | part | C |
| T33 | McNeill, [8 moves is not good enough](https://www.jaydenmcneillcubing.com/blog/blog-post-seven-nhz9d) | full | C |
| T34 | Sarah, [2-side PLL recognition](https://sarah.cubing.net/3x3x3/pll-recognition-guide) | full, without its pictures | C |
| T35 | McKay et al. 2024, [Reporting bias, not external focus](https://doi.org/10.1037/bul0000451) | part | A |
| T36 | [Re-analysis of attentional focus, 2026](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2026.1916455/full) | part | A, disputed |
| T37 | McKay et al. 2022, [Self-controlled practice](https://doi.org/10.15626/MP.2021.2803) | part | A |
| T38 | Lebeau et al. 2016, [Quiet eye](https://lup.lub.lu.se/record/6ef0330b-9a48-4cc0-b8ea-83f98afc5b5a) | extract | A, few studies |
| T39 | Gonzalez et al. 2017, [Causes of the quiet eye](https://ueaeprints.uea.ac.uk/id/eprint/63844/) | extract | review |
| T40 | [If-then plans, 642 tests](https://doi.org/10.1080/10463283.2024.2334563) | extract; figures from summaries by others | A |
| T41 | Toth et al. 2020, [Mental practice](https://pure.ul.ie/en/publications/does-mental-practice-still-enhance-performance-a-24-year-follow-u/) | extract; figure from others | A |
| T42 | [Slow practice in music, a survey](https://journals.sagepub.com/doi/10.1177/03057356221129650); [Tempo in 16 children](https://repository.lsu.edu/cgi/viewcontent.cgi?article=2186&context=gradschool_dissertations) | extract | B |
| T43 | Speed and accuracy instructions, [2022](https://www.nature.com/articles/s41539-022-00144-9), [2018](https://www.tandfonline.com/doi/full/10.1080/00222895.2018.1528202) | extract | B |
| T44 | CuberPal, [Lookahead](https://www.cuberpal.com/guides/f2l-lookahead) | full | D, vendor |
| T45 | [Massed practice of serial skills, 2025](https://pubmed.ncbi.nlm.nih.gov/40778584/) | extract | B |
| T46 | Meinz et al. 2023, [Predictors of cube skill](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9866889/) | part | B |
| T47 | [Brain activity of cubers](https://pmc.ncbi.nlm.nih.gov/articles/PMC12106139/) | part | B |
| T48 | [Cube, spatial imagination and stress, 2026](https://emerginginvestigators.org/articles/25-226/pdf) | part | B, student journal |

Reread for section 6: S32 in 01, [Furuya et al. 2013](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4228459/), part.

**Not found or not opened**

- A transcript or a student's report of a whole lesson, and how coaches check homework. Speedsolving's critique threads block automated reading; only search extracts were seen, and nothing here rests on them.
- An experiment on any cubing drill, on cubers' gaze, or on how long lookahead takes to learn.
- The full papers behind T40 and T41. Read them before showing those numbers to the user.
