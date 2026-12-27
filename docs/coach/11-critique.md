# Critique: would I hand my student over to this site?

Written as a coach and a UX critic, 27 December 2026, on commit 4bf91bd. No product code was changed.

**Short answer:** for a cross that stops, a late first pair or pauses in F2L: nearly. It finds the weakness, says how to work on it and opens a drill. For everybody else no: it sends them to turn F2L faster. The three things that hurt most are that default (1), marks that let the student pass by solving as always (2), and drills that never say pass or fail (3). All three are small changes.

## How it was judged

Nine made-up students with 400 solves each, averaging 14.4 to 15.3 s, each with one planted weakness, in a headless browser at 1366 × 768 with the simulated cube:

| Student | Weakness | What the Coach page chose | Right? |
|---|---|---|---|
| Anna | finds the first pair only after the cross, +1.2 s | 15 crosses with the first pair | yes |
| Finn | stops inside the cross, +1.0 s | 20 crosses | yes |
| Hugo | waits before every pair, +0.4 s each | 12 F2Ls to a beat | yes |
| Carl | back slots, +0.7 to 0.8 s | 12 F2Ls with harder pairs at the back | yes, half of it (the turning is not mentioned) |
| Dora | takes turns back inside pairs | 12 F2Ls with fewer moves, then clean solves | yes |
| Emil | 10 turns too many in F2L | 12 F2Ls with fewer moves | yes, with a useless mark |
| Ben | sees OLL and PLL late, +0.45 s each | **12 fast F2Ls** | **no** |
| Ivan | T, Ga and OLL 33 slow, +1.3 to 1.5 s | **12 fast F2Ls** | **no** |
| Gina | nothing special | **12 fast F2Ls** | **no** |

Played through: Anna's whole session (15 crosses, 15 solves, analysis, end), Finn's 20 crosses, Carl's 12 lookahead F2Ls and the patterns page, Emil's 12 F2Ls. Part of: Ben's PLL recognition (one full try), Ivan's Ga drill (5 tries), Dora's solve and analysis. Anna was also seen after a week, in three versions: half better, not better, solved. The plan was run over 28 days in code (F2L patterns left out there), and its choice over 6 random histories for each of 8 weaknesses.

**Limits.** Made-up solves have no grip, no planning time and no real fingers, so rotations, regrips and planning in solves are not judged. Nobody held a cube: reading times are judged from word counts. The light theme, a phone and sound were not looked at. The cross with two pairs, mixed look-alikes and the last-turn drill were only read in code. Workstreams of round 2 (`05-like-a-coach.md`) already cover parts of 6, 7, 11 and 12.

Screenshots are in [`11-critique/`](11-critique/).

## The findings, most helpful first

### 1. "12 fast F2Ls" is what you get when nothing else wins, and it is the wrong lesson

**Evidence.** Ben, Ivan and Gina get the same plan with the same sentence: "Turning in F2L takes you 5.5 s. Sub-12 has 4.3 s." and the step "Then do whole F2Ls a little faster than feels safe." Of 6 histories without any weakness 5 get it, of 6 with slow last-layer algorithms all 6, of 6 with late OLL and PLL 3.

- Ben: the page *knows* better. Under "What else costs you time" it says "It takes you 1.0 s to see which PLL you have" and 0.8 s for the OLL, about 0.8 s a solve together and "hardly chance". See [ben-coach.png](11-critique/ben-coach.png).
- Cause: `logic/coach/plan.ts:155` only looks for findings called `cases:oll` / `cases:pll`. The finding for late recognition is called `part:oll_recog` / `part:pll_recog`, so it never lifts the subject. With it Ben's reach would be about 0.65 s and beat fast F2Ls (0.37 to 0.52 s in those three histories).
- Turning speed is the fourth item of *12 → 10* in our own `01-research.md` 2.1. For 15 → 12 it is pauses first: about 0.7 of the 1.0 s won in F2L is fewer pauses. Zemdegs says choppy F2L, fast and then a pause, is often the slowest ([lookahead framework](https://www.cubeskills.com/blog/lookahead-progression-framework)).
- After the drill come "15 normal solves. Every solve counts." That asks for nothing.

**Change**
1. Let `part:oll_recog` and `part:pll_recog` lift the recognition subject. Add Ben to the tests.
2. `slots:all` only with a proven finding `f2l-speed`, never from the gap to a typical value, and not at all above 13 s.
3. No proven weakness: the default for 15 → 12 is lookahead. Say so honestly:
   - Title: "12 F2Ls to a beat"
   - Why: "No single habit stands out in your solves. From 15 to 12 s most of the time is won by not stopping in F2L, so that is where we start."
   - Solves after it: "Look for the next corner while a pair goes in", with the F2L mark, not "Every solve counts".

### 2. The marks let the student pass by solving exactly as before

**Evidence**

| Student | The page says | The mark | What happened |
|---|---|---|---|
| Anna | "You wait 1.5 s" | "First pair within 1.9 s", 11 of 15 | Waited 1.8 s in a 16.64 solve: "Passed." ([picture](11-critique/anna-passed-at-1.8.png)) |
| Emil | "takes 43 turns. Good solutions take 33" | "At most 46 moves" | 11 of 12 passed, with 16 useless turns put into every second F2L |
| Finn | "You stop inside the cross for 1.3 s" | "At most 1.3 s of waiting inside the cross" | asks for his average |
| Ben | "1.0 s to see which PLL" | "First turn within 1.5 s" | not judged to the end |
| Ivan | "Ga took you 4.2 s" | "Under 3.8 s" | even 150 ms a turn gives 2.3 s: 5 of 5 |

The mark is what 6 in 10 tries already reach. It also includes 0.3 s for the turn, which the sentence above it leaves out (Ben: 0.4 s for the picture). The student sees two numbers for one thing, the easier one as the goal. That reads as a joke and costs the coach his authority.

**Change**
- One quantity in both sentences: the gap as a cuber counts it. Anna reads "You wait 1.8 s", and the mark is under that.
- The first mark is a step from the average towards the goal, about a fifth of the way, and asks for 6 in 10. Never at or above the average the page shows; a test for that.
- Emil: "Your F2L takes 43 turns. Good solutions take 33. Today: 40 or fewer, in 7 of 12."
- Anna: "You wait 1.8 s before the first pair. Today: 1.5 s or less, in 9 of 15."
- An algorithm alone is measured against the same algorithm alone. The first five tries set the mark: "Your five first: 2.3 s. Now under 2.2 s without a mistake."

### 3. The recognition and F2L drills never say pass or fail, and show the wrong number

**Evidence**
- Ben, "40 PLLs to recognise. First turn within 1.5 s". He looks for 3.0 s. The screen shows **2.527** in the largest type, "Done", "17 moves." That is how long he *turned*. The time to the first turn, the only thing the block counts, is a small "Looking" below the fold. That it failed can only be seen from "0 passed" in grey. ([picture](11-critique/ben-recognition-done.png))
- Emil, "At most 46 moves": "7.856. Done. 47 moves." One over the mark, no "not passed", and the clock is large in a drill that says "Take your time". ([picture](11-critique/emil-47-moves-done.png))
- The headings are for another reader: "Permute the last layer (and AUF).", "Insert the FR+FL+BR+BL pairs (cross stays)."
- The cross drill on the same page does all of this right.

**Change.** In a block the hero is the number of the block, and the verdict is the block's.
- PLL: "**3.0** Not passed. You looked for 3.0 s, the mark is 1.5 s. It was Ra: two equal corners on the left, a pair next to them." (the words per case, or only the name until there are any)
- F2L with fewer moves: "**47 turns** Not passed. The second pair took 16, and 8 are enough." and the way for it, see 8.
- Fast F2Ls and slots: "**7.9 s** Not passed. 0.4 s over."
- Before a try: "Which PLL is it? Look first, then turn." and "Solve all four pairs. No clock." The buttons "Show the first move / Show a solution" become one "Help".

### 4. After a miss, the one sentence a coach would say is hidden

**Evidence**
- Finn: "Not passed. You paused 1.3 s before move 4." Under "Details": "Before you start, know what comes after move 3. The way itself was good: keep it." That is the coaching. His hands are on the cube, so he never sees it. ([picture](11-critique/finn-cross-details.png))
- Anna: "The blue-orange pair started 2.5 s after the cross." and then? The place of the pair is known (`whereWasThePair`) and also under Details.
- Carl: "You stopped 1.1 s before the last pair." Not which pair, not where its pieces were. ([picture](11-critique/carl-lookahead-missed.png)) The solve analysis can say it: "Its edge was still in a slot."

**Change.** After a miss: one fact, one instruction, both at 22 px. "Details" keeps the rest. After a pass only the fact.
- Finn: "You stopped before move 4. Same scramble again: go through moves 4 and 5 in your head first."
- Anna: "You needed 2.5 s to find blue-orange. Its corner was on top at the back. Same scramble again, and watch that corner."
- Carl: "You stopped 1.1 s before green-red. Its edge was in the back left slot."
- After a miss the same scramble is the default next thing, once. That is how the cross is taught (`cross-stops`, step 3 says it too), and today it takes a gesture or a mouse.

### 5. Crosses stay toys for weeks

**Evidence.** Plan run over 28 days, every block passed in full: "crosses with the first pair" stay at **3 moves for 24 practice days**, 4 on day 25, 5 on day 27. A 3-move cross comes up in 0.7 % of scrambles, and hers take 7 to 8 turns. After 14 days the coach may already change the subject, so the student never practises the thing itself. The time mark has to come down from 1.9 to 0.5 s first, 0.1 to 0.2 s every second day (`plan.ts` `ladder`, `mark`). The cross tab without a block moves up after 8 of 10, so the coach is the slower teacher.

**Change.** Length first, time second. 7 of 10 at one length: next length, in the same session if need be. Start at 4 for somebody who averages 15. Aim to be at 6 within a week. With real scrambles, bring the wait down. From length 6 on, a planning limit of 30, then 20, then 15 s. The last third of the block is always "like real solves". Text on moving up: "7 of 10. Now with one more move."

### 6. A week without progress changes nothing, and a success is hidden

**Evidence.** Anna after six days:
- *No change* (1.48 s before, 1.48 s since; every block failed): the same block, the same mark of 1.9 s, the same three steps. "The difference is within the noise."
- *Solved* (1.48 → 0.48 s, the best thing that can happen): the page leads with "What you practised: turning in F2L. 5.22 s before, 5.13 s since. The difference is within the noise." The success is folded away under "Did practice help?".

**Change**
- Show the largest proven change first: "The wait before the first pair is down from 1.8 to 0.8 s. That is done. Next: pauses between pairs."
- After four days or 60 solves without a change, change the exercise, not the student: "Six days, and the wait is the same. We make it smaller: this time only find the first corner, tell it apart from the others, and turn the cross. No pair." A second entry per weakness in `howTo.ts` (`easier`) is enough to begin with. If that does not help either, take the next subject and say it.
- "Within the noise" → "No clear change yet."

### 7. Two coaches, two opinions

**Evidence.** The plan only exists once the Coach page was opened that day. A student who goes straight to Solve, as this one does, gets another coach:

| | Solve page | Coach page |
|---|---|---|
| Ben | "Start 8 solves with OLL and PLL seen early" (right) | "12 fast F2Ls" |
| Gina | "Start 8 solves without long waits in F2L" | "12 fast F2Ls" |
| Anna | "Start 8 solves without long waits in F2L" | "15 crosses with the first pair" (right) |

**Change.** Make today's plan when the site opens, in the background, and offer only its next block everywhere. Before it is ready, offer nothing. "Another goal" stays.

### 8. "Look that case up" is the coach's job

**Evidence.** Emil: "Count the turns. A pair that took more than 8: look it up under Algorithms, F2L. Do the shorter way five times before the next F2L." Dora: "Took a turn back? Look that case up under Algorithms, F2L, right away." That means putting the cube down, leaving the block, and knowing the number of one of 41 cases. Nobody does it. The site counted the turns, knows the case and has a way for each slot; the solve analysis says "Pair 2 (BR): 12 moves for F2L 20 … the standard algorithm is 8 (U2 R' U2 R U' R' U R)".

**Change.** After an F2L in this drill, show the one most wasteful pair: "Second pair: 16 turns. This does it in 8:" with the way, and the scramble to it as the next one. Three times right, then on. Steps then read:
1. "Decide the whole way for a pair before its first turn."
2. "Afterwards you see the pair that took too many turns, and a shorter way."
3. "Do it three times. The cube is brought there for you."

### 9. In 30 minutes there is no last layer, whatever it costs

**Evidence.** Ivan loses about 0.2 s a solve on T and Ga, two algorithms that five minutes a day repair within a week or two. In the 30-minute plan there is one weakness and nothing else; a second subject needs 45 minutes. Our own session table (`01-research.md` 7) has "5 min, last-layer cases" at 30. OLL and PLL are 0.4 + 0.6 of the 3 s from 15 to 12.

**Change.** Three parts in 30 minutes: main drill 10 min, **"5 minutes: Ga and T"**, 12 solves. Only cases that are proven slow and cost 0.05 s a solve or more, at most two, taken in turn from day to day. Why: "Ga and T come up in 1 of 9 solves and take you 1 s too long." No such case: the part is left out.

### 10. The algorithm drill does not say where it is slow

**Evidence.** Ivan: "Notice where you slow down or a hand lets go. Do only those three or four turns, ten times." The site has the time of every turn, and shows "In the last 14 tries no turn stands out as a weak one." That is about *wrong* turns, not slow ones, and already stands there after his first try. He does five equal repetitions and learns nothing about the algorithm. ([picture](11-critique/ivan-ga-drill.png))

**Change.** Draw the algorithm as its line of turns with the longest gap marked, from 5 tries on: "You stop 0.4 s before **D**, turn 10. Do R2 D U' ten times." and start exactly that part, as `alg-wrong` already does. Nothing stands out: "Even all the way through. Now only faster." The sentence about wrong turns only when there is one.

### 11. The lesson has no beginning and no end

**Evidence.** Anna's session takes five clicks: Coach, Start, "Back to the plan", Start, "Back to the plan". Two of them come between the crosses and the solves, when both hands are on the cube. It starts cold. After the crosses it says "Done, 10 passed." (11 were asked; it does not say missed.) At the end: "10 of 15 passed, 11 asked", "11 of 15 passed", "That was today's practice." ([picture](11-critique/anna-session-end.png)) A lesson ends with what changed and what comes tomorrow.

**Change**
- Warm-up: "3 solves to warm up. They do not count for the coach." first in every plan.
- End of a block: the result, one sentence, and the next block starts by turning. "10 of 15, one short of the mark. Now take it into solves: pick the first corner, then watch it. Turn the top four times to start."
- End of the session: "Today: first pair in 1.6 s in the drill, 1.7 s in solves. A week ago it was 1.8 s. Tomorrow: the same with 4-move crosses." With too few solves: only the numbers, no comparison.

### 12. Finn plans for a second and a half, and nobody tells him

**Evidence.** 20 crosses planned for 1.4 s on average, 7 missed, nearly all by a stop. "What stands out?" answers "Nothing shows yet in your last 20 tries." The entry `plan-longer` only speaks if his own longer planning passes more often; somebody who never plans longer can never be told. The one number that explains it all, "Planned for 1.4 s", is under Details. And "at most 8 moves" judges nothing at a cross that needs 5: he may waste three.

**Change**
- After three misses by a stop with less than 5 s of planning: "You looked for 1.4 s. Take 10. Do not turn before you can say the last turn." (5 s is a rule of thumb; label it so in `03-advice.md`.)
- Mark: "at most one move more than the shortest way", as the cross trainer already has by default (`DEFAULT_PASS_MARK`).

### 13. It offers a drill for 0.02 seconds

**Evidence.** Gina and Hugo, who have no such weakness: "PLL Z is 0.8 s slower than your other PLLs of that length. Start 30 times Z perm." Its own small print: "It costs you less than 0.1 s a solve and is probably not chance", from 6 times. Z comes up in 1 of 36 solves: 0.02 s. The heading above it is "What else costs you time". (That the Z is slow at all may come from how the made-up solves turn slices. The limit, `MIN_CASES_MS` = 15 ms, does not.)

**Change.** From 50 ms a solve and 10 times on. Otherwise: "Nothing else costs you much. Stay with today's plan." One line, and it is good news.

### 14. Sentences that contradict themselves or sound like a machine

| Page, student | Now | Instead |
|---|---|---|
| Coach, Anna | "about as fast as in the four weeks before. The difference is within the noise. Better: the cross. Slower: turning the PLL." | "85 solves, no clear change against the four weeks before." Parts only when the whole changed, or under "Every part". |
| Coach, Carl | "Pairs at the back often come late, 376 times in 500." | "Three of four pairs at the back come late. In front it is one of five." |
| Solve, Anna | "The first pair often comes late, 245 times in 249." | "The first pair comes late in almost every solve." |
| Coach | "The largest share of that is in F2L, through slower turning and extra moves." | "Most of it is F2L: you stop too often." Name one cause, the one the plan trains, or none. |
| Coach, Ben | "It takes you 1.0 s to see which PLL you have." | "You need 1.0 s to see the PLL. Half of that is enough for sub-12." |
| Coach, Carl | "12 F2Ls with harder pairs at the back" | "12 F2Ls, back pairs first" (if the set-up allows it), or "12 F2Ls with more work at the back" |
| Solve | "11 of 15 passed. Average 14.46. The plan asked for 11." | "Passed: 11 of 15. Average 14.46." |
| How to practise this | "It works when: the wait between the cross and the first pair gets shorter." | leave it out: the week says whether it did |

### 15. The planning screen asks for reading in the only moment that is for looking

**Evidence.** Planning, Anna: the block line with four numbers, a running clock, "Plan the cross and find a pair, to start it within 1.9 s of the cross. Your first turn starts the time.", two help links, two lines about the gesture, three steps: about 110 words. The steps were on the screen before already and now fall off the bottom. ([picture](11-critique/anna-planning.png)) The clock runs large although the exercise has no time limit, and pushes. Weakest screens overall, in this order: recognition and F2L drills (3), this one, the end of the session (11), "All numbers" in the analysis (some 60 numbers in one table; fine for the curious, but "Practise …" hides there).

**Change.** While scrambling: the steps. While planning: one line, the cue: "First the cross, then one corner to watch." The clock small, or hidden without a limit. The gesture explained once, then behind "Help". The block line: "4 of 15, 2 passed", the mark only once at the start. The Solve page's planning screen shows how: a number and two lines.

## Exercises: what I would keep, stop and add

**Keep:** crosses in one go; cross with the first pair; F2Ls to a beat; a drill followed by solves with the same mark; repairing the turns an algorithm breaks at.

**Stop:** fast F2Ls at this level (1); 30 repetitions of an algorithm that costs nothing (13); "normal solves, every solve counts" as an exercise.

**Dose:** 15 to 20 crosses, 12 F2Ls and 12 to 15 solves are right. 40 recognitions in a row are too many when each means turning the whole PLL: 20, then rest. A set of lookahead lost badly (Carl: 4 of 12, the beat fell from 145 to 65) should stop after four misses in a row and say what to do differently, not go on ever slower.

**Missing:** two pairs planned, then solved with closed eyes; recognition from the last pair instead of from a picture; the same scramble twice, slow and thought through, then fast; warm-up.

## What paid lessons still give

| A coach … | Can it be built? |
|---|---|
| solves your scramble aloud and tells what they look at | mostly: the example solves of round 2; one pair at a time is enough |
| sees your hands, regrips and eyes | no. Turn gaps say *where*, never *why*. Say so and link a video. |
| changes the exercise when it does not work | yes, 6 |
| stops you in the middle: "too fast, look first" | yes, one sentence after three equal misses (4, 12), spoken with the voice module |
| knows which algorithm you use and gives you a better one | partly: the turns show the algorithm, a better one is in the lists |
| asks "what were you looking for just then?" | partly: name the pair and let the student answer by a turn. Later. |
| makes you come back, and is pleased with you | a real end of the lesson and the success in front (6, 11) |

## Five things that must not be broken

1. **The line of a solve**: turning solid, waiting empty, the goal as a mark, the one gap that matters with its length. Understood at a glance, the same on every page.
2. **Hands stay on the cube within a block**: the next scramble is there, from wherever the cube is, short, and turning goes on.
3. **One weakness a day, a drill for it, then solves that ask for the same thing.** For Anna, Finn, Hugo, Carl and Dora this was the right lesson in one sentence and one button.
4. **Honesty**: silent after a single solve, "no clear change" when there is none, rules of thumb called that, practice compared before and after.
5. **The how-to steps**: "Pick one corner … follow in your head where the cross turns take it … turn the cross without looking at it." Eyes and hands, three steps, no slogans. And the quiet screen of the lookahead drill while turning.

## Sources

`01-research.md` (S1, S3, S7, S13) for order, targets and shares. Looked up again by web search on 27 December 2026, summaries only: [Zemdegs, lookahead framework](https://www.cubeskills.com/blog/lookahead-progression-framework) on choppy F2L, and the [analysis of a 12.20 average](https://www.cuberoot.me/wp-content/uploads/2019/11/121-12.20-3x3-Ao5-Analysis.pdf) on turning slower than you can to lose the pauses. Marks, doses and limits proposed here (a fifth of the way, four days, 5 s, 50 ms) are a coach's rules of thumb, not sourced.
