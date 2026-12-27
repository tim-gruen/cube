# Second critique: the coach, used again

Judged: `coach` at 32aa1b1. The same nine made-up students, the same 30 minutes,
a real browser and a simulated cube.

**Verdict.** The coach now picks the right weakness for all nine students (it was
wrong for the most important ones last time), gives a hard mark, tells you what to
do after a miss, and takes you through the evening without the mouse. That is a
lesson. Three things stand between it and a coach I would pay:

1. The plan is right on day one and **wrong from day two**, for reasons that are
   easy to remove (findings 1 to 3).
2. It **judges far too early** (finding 4).
3. There is **about three times too much of it**. The daily page has 21 to 23
   controls, and one is needed. The coach owns 21 drills, and six would do.

The next round should build almost nothing. It should take away.

### What I did, and what I did not

- Coach page for all nine. Whole sessions to the end screen for Anna, Finn, Gina,
  Ivan and Ben. For Carl, Emil, Dora and Hugo only the start of the drill, with some
  misses; my robot failed after that, not the app.
- Coach pages a week later for Anna (better, and unchanged) and Emil.
- A new visitor on every page. One page at phone width.
- A 28-day run of the plan logic for each student. It is simpler than the app: the
  students never change, and F2L patterns are left out.
- Not seen: a real cube and real hands, how long reading takes, sound and voice, the
  light theme, the check-up and the turning drill to their end. No tests run.
- `coach` has since moved to 75002b2, which changes "Look at one of your solves
  together". I did not judge that newer version.
- Results of single evenings below are a robot's. The rules that produced the
  sentences are real.

---

## 1. The 15 old findings

| # | Then | Now | Why |
|---|---|---|---|
| 1 | "12 fast F2Ls, every solve counts" as the default | **half** | Gina gets finding the next pair, with an honest sentence. But one answer brings "12 fast F2Ls" back for a week (finding 1), and Ivan and Emil still get "15 normal solves. Every solve counts." |
| 2 | Marks at the student's own average | **solved** | Anna waits 1.8 s, mark 1.5. Finn stops 1.2 s, mark 0.8. Only Emil's is soft: 43 turns now, mark 42, goal 33. |
| 3 | Green number on a failed try | **half** | Solved in recognition and F2L. Cross with first pair still shows the total, 4.964, as its big number, though the mark is the wait. |
| 4 | No instruction after a miss | **solved** | Excellent: "Same scramble again. After your cross the white-green-orange corner is on top between blue and red. Watch it…" |
| 5 | Toy crosses | **solved** | 4, 5, 6 turns on the first days, 7 by day 12 in the simulation. |
| 6 | No reaction to progress or none | **half** | Success leads the page, "We make it smaller" comes after a flat week. But success is declared after one evening (4), and the smaller step contradicts itself (7). |
| 7 | Two coaches, Solve and Coach | **solved** | The Solve page says "Next: …" and starts the same session. |
| 8 | Moves without understanding | **solved** | The best thing in this round. "Second pair: 16 turns. This does it in 8.", then it is set up and you do it right three times. |
| 9 | Last layer has no room in 30 min | **overshot** | Now it can fill the whole evening (finding 2). |
| 10 | "Slow algorithm" without the place | **solved** | "You are slow at turn 8, U'. It takes 0.72 s, your other turns 0.18 s." "Practise only these turns" still needs the mouse. |
| 11 | No beginning, no end | **solved** | One click, warm-up, exercise, solves, an end with next time. |
| 12 | Finn told to turn, not to plan | **solved** | "You looked for 3.9 s. Take 10 s. Do not turn before you can say the last turn." |
| 13 | A drill for 0.02 s | **half** | Gone from the page. In the simulation Gina gets 30 × Ub, never proven, from day 15. |
| 14 | Sentences that say nothing | **half** | The old ones are gone. New: "Nothing else costs you much." (finding 6) |
| 15 | Crowded planning screen | **solved** | 25 words. "First the cross, then one corner to watch." |

**9 solved, 5 half, 1 overshot, none ignored.** The set also stops after four misses in a
row, and 20 recognitions replaced 40. Both are right.

![Your own pair, the shorter way, on your cube](14-critique-2/emil-shorter-way.png)

---

## 2. New findings, by what they cost the student

### 1. One tap throws a correct plan away for a week

Anna's wait before the first pair is proven: 1.2 s more than before other pairs. She does
the right drill and **passes**, 9 of 15. Then:

![Passed, and asked what stopped you](14-critique-2/anna-question.png)

She turns orange, "I knew it, but my hands were not ready". The timed solves right after
it now say "Keep both hands on the cube through the whole pair", while their mark
is still the first pair. The end screen says **"Next time: 12 fast F2Ls, then 15 normal
solves."**

![Better, and sent somewhere else](14-critique-2/anna-end.png)

That is finding 1 of last time, back in full. In the simulation it
holds for days 2 to 8, for Anna and for Hugo.

A student's guess about their own mistake is the weakest evidence in the building.
The cube measured 1.2 s in hundreds of solves. The answers also do not fit Gina's step:
there, looking for the next pair is allowed, and the only fault is a stop inside a pair.

Cause: `questionAfter` in `session.ts` asks whenever three tries missed, passed or
not; `toldAbout` swaps the exercise for 7 days.

**Change:**
- Remove the question. If it must stay: ask only after a block that was not passed.
- An answer changes the **sentence**, never the exercise. For orange: "Put your
  fingers on the pair while the cross goes in."
- Delete the drill "fast F2Ls" and its way in.

### 2. A small proven weakness takes two weeks of evenings

Ivan's page says: "Most of it is F2L", 1.7 s over. His plan: **30 × Ga perm**, then
"15 normal solves. Every solve counts." In the simulation that is every evening for 14
days, about 140 minutes on one algorithm that comes in one of 18 solves. The
gain is about 0.2 s a solve. The T perm, his other slow one, never gets a turn.

![F2L is the gap, Ga is the plan](14-critique-2/ivan-coach.png)

The session ends:

![The coach notices, and repeats itself](14-critique-2/ivan-end.png)

He says F2L cost the most, the coach agrees, and repeats the algorithm.

Cause: anything proven worth 0.15 s beats the F2L default (`PROVEN_MS`, tier 2 in
`plan.ts`).

**Change:** "One algorithm is never more than 5 minutes, and never the evening's main
exercise." Ivan's evening: 5 minutes Ga or T, every second day the other one; then
finding pairs; then solves with the finding-pairs mark. The same rule for the last turn and
for turn sequences.

### 3. The most important exercise and its solves ask for opposite things

This is the default, so it is what every student without one clear bad habit gets.

- Exercise: "Find the next pair before the first turn of this one." Looking is free, only
  a stop **inside** a pair fails.
- The solves right after it show the same sentence, with the mark "No wait over 0.7 s
  before a pair".

Whoever does what the sentence says waits before the pair, and fails. Gina at 0.7 s, Carl
at 1.0 and Hugo at 1.1 all get this mark. It teaches that slow looking is a mistake,
in the week in which it is the method.

**Change:** while the step is "find", the solves are slow:

> **8 slow solves.** Goal: no stop inside a pair, in 5 of 8.
> While a pair goes in, look for the next corner.

No time shown. The mark on the wait comes only with the step "to the beat".

### 4. A verdict after one evening

![2.7 to 0.6 s, enough for sub-12](14-critique-2/finn-after-one-evening.png)

After one session: "**Your cross is down from 2.7 to 0.6 s. That is enough for sub-12.**"
Directly above it: "Cross 2.1 s, **0.6 s over**". Two truths in one glance; the
student will believe neither. The other direction is worse. Gina is told before the exercise
"Your times may go up while this is new. That is fine", and after it: "One day on
finding the next pair: the waiting in F2L went from 1.7 to 3.4 s."

Doc 13: "A date for the goal, or a verdict from one session: never." `MIN_SIDE = 15` in `review.ts` is one evening.

**Change:** no comparison before **3 days and 60 solves**. Until then one line:
"Day 1 on the cross. I compare after three evenings." Never report a rise in the first
week of "find". "Enough" only when the same number in the chart is no longer "over".

### 5. "15 normal solves. Every solve counts."

Half the session of Ivan and Emil. It is a set without a task. The
student can do that without a coach.

**Change:** delete normal solves from the coach. Every set carries the mark of the
evening's exercise. Emil: "F2L in 41 turns or fewer, in 6 of 10." For evenings with an
algorithm: the finding-pairs mark.

### 6. "Nothing else costs you much. Stay with today's plan."

On eight of nine pages, also under Ivan's 1.7 s of F2L and Anna's 2.3 s. It is false, and it is
the sentence a doubting student reads last.

**Change:** delete it. When there is nothing to say, say nothing.

### 7. The smaller step is not smaller

![We make it smaller, says the text only](14-critique-2/anna-no-change.png)

Six flat days, then: "We make it smaller: … you follow **one corner only. Its edge can
wait.**" The mark above it: "**first pair within 1.5 s**, in 9 of 15". You cannot leave the edge and
solve the pair. The real smaller exercise, cross with one corner, exists.

**Change:** start that one. "**15 crosses, one corner.** Goal: you know where the corner is
when the cross is done, in 9 of 15."

### 8. The algorithm drill forbids what it advises

Advice: "once slowly, once at full speed, and so on". Mark: 18 of 30 under the
time. Half of 30 is 15, so whoever obeys cannot pass once the mark is
near their speed.

**Change:** only the fast ones count. "10 slow, 10 fast. Goal: 6 of the 10 fast ones under
3.5 s." One number, one rhythm.

### 9. The coach is silent, and the student is not at the screen

Between 60 and 170 words stand on a session screen, half a metre away, with both hands on the
cube. The voice exists; it is off, behind a checkbox at the bottom of Today.

**Change:** voice on by default in a session, asked for once at the first start: "Shall I
talk to you while you practise? Yes / No". It says one sentence after a miss and nothing after a pass.
The screen shows that sentence and the count, nothing else.

### 10. The warm-up is a test

![The time does not matter, 17.13](14-critique-2/warm-up.png)

"Loose and easy. The time does not matter." Above it: 17.13 in the largest type of the app,
five averages, the goal line, and "You waited over 1.0 s between the cross and the first
pair in 11 of your last 12 solves."

**Change:** show the scramble, "Loose and easy." and "2 to go". Nothing else until the
warm-up is done. Leave these solves out of the averages, or say that they count.

### 11. The check-up costs a third of the evening and changes a factor

11 minutes, and the result multiplies one reach by 1.25 (`TESTED`). On most evenings it cannot
change the exercise. It stands on the daily page with a question that creates doubt: "Is it your hands
or your eyes that hold you back?" The turning drill says "no short sequence is clearly slower" and still offers
to practise a fingertrick.

**Change:** take both off the page. The coach offers the check-up itself, in one line, only when the
exercise has not worked for two weeks. The turning drill appears only when a sequence was found.

### 12. Small, but seen every day

- The repeated scramble after a miss does not count, and nobody says so. Say "This one is
  for you. It does not count."
- "8 F2Ls in fewer turns": the drill opens under "Other steps", with slot and case selectors that the coach
  has already decided. Hide them in a session.
- "AF2L 23", "2-bar", "Bookends", "Checkerboard": draw the picture and leave out the word.

---

## 3. Simplicity

### What I counted

| Screen | Words | Controls | Needed |
|---|---|---|---|
| **New visitor** | | | |
| Solve | 26 | 12 | connect, scramble |
| Coach, no solves yet | 57 | 10 | one: solve |
| Cross | 51 | 11 | |
| Lookahead | 114 | 14 | |
| Algorithms | 44 | 19 | |
| Blindfolded | 61 | 31 | |
| Time attack | 723 | 136 | |
| Academy | 283 | 16 | |
| Places in the navigation | | 12 + settings | 4 |
| **Daily user** | | | |
| Coach page | 203–226 | 21–23 | **1** |
| Between two exercises | ~70 | 3 | 1 |
| Exercise in a session | 25–105 | 11–14 | 1 |
| Timed solve in a session | 79–106 | 14–19 | 1 |
| Solve page after a solve | 68 | 21 | |
| Analysis of a solve | 160 | 39 | |
| Cross options | | 31+ | |
| Settings | | ~35 | |

The new visitor is treated well: Solve is calm. The new visitor's problem is the menu, twelve places
before a first solve, and Lookahead with 114 words for someone who has never heard the word.

![Lookahead for a new visitor](14-critique-2/new-visitor-lookahead.png)

The daily user has the real problem. In a session the header, the selectors, the options,
the averages and the attempts all stay, although the coach has decided every one of them.

- **Exercises:** 21 drills and 7 kinds of solve sets in the coach, 3 tests in the
  check-up, and about a dozen trainers outside it. 49 pieces of advice.
- **Names:** one exercise has five: "Lookahead", "Find first", "8 F2Ls with the next pair found
  first", "Find two pairs before you turn", "finding the next pair".
- **Gestures:** four, with about nine meanings. The bottom ×4 alone means solution,
  help, give up, show the way, same again, another one, skip, or easier step.
- **Places that give advice:** 14. Coach sentence, Today, What else costs you time, Your fingertricks, Did
  practice help?, Last seven days, check-up, Look at one of your solves together, sentence after a solve, offer
  on Solve, Another goal, F2L patterns, "What stands out?" in Cross, analysis. A coach has one voice.

### The smallest set that keeps the value

**Four places:** Solve, Coach, Practise, More.

**Six exercises, one name each:**

| Name | Takes in | Grows by itself |
|---|---|---|
| **Cross and first pair** | cross, + corner, + corner and edge, + pair, + two pairs | one piece more after a pass, one less after a flat week |
| **Finding pairs** | find first, two in one go, to the beat | the three steps |
| **Shorter pairs** | fewer turns, one slot, back slots, F2L cases | your most expensive pair first |
| **Seeing the last layer** | OLL, PLL, look-alikes, last pair into OLL, last turn | your slowest cases |
| **One algorithm** | algorithm, slowly, turn sequence | 5 minutes at most |
| **Solves with one task** | the seven kinds of sets, warm-up | the mark of the exercise before |

**Take away:** fast F2Ls, normal solves, the question after a drill, the daily
guess where the time went, "Nothing else costs you much", cross with corner and edge as its
own exercise.

**Hide until the coach needs it:** check-up, turning drill, fingertricks.

**Merge:** Last seven days, Did practice help?, Your average over time, Every part of the
solve, What else costs you time and Look at one of your solves together into **one** fold, "More about your solves".
XCross, Pair, Slots, OLL, PLL and the methods live in Practise; Time attack, Versus,
Blindfolded and Academy in More.

**One gesture:** *bottom ×4 does what the big button says.* The button's text is the only
explanation. First turn starts the clock, as everywhere. Coloured sides disappear with the
questions.

**The Coach page, whole** (about 60 words, 8 controls with the navigation):

> **14.9 s. 2.9 s to sub-12.**
> [the coloured line]
> You wait 1.8 s before the first pair. That is your biggest gap.
>
> **Today, 30 min**
> Warm up · Cross and first pair · Solves with one task
>
> **[ Start ]**
>
> › Why, and how
> › More about your solves

Minutes, goal and voice go behind the "30 min".

**Between two exercises** (20 words instead of 70):

> **Cross and first pair**
> Pick the first corner before you start, and watch it.
> Goal: first pair within 1.5 s, 9 of 15.
> **[ Start ]**

**In an exercise:** scramble or cube, result, one sentence, "4 of 15". No header, no
selectors, no averages, no options. One small "Stop".

Rule for the next round: *nothing new goes on the daily page unless something leaves it.*

---

## 4. What a live lesson still gives

| A coach in the room | Here | Buildable? |
|---|---|---|
| Sees your eyes and your grip | The cube sees turns only. It cannot tell looking from not knowing, or a regrip from a thought. | **Partly.** A webcam clip of the slowest two seconds of a set, played next to the turns, kept on the computer. You see the regrip yourself in one look. |
| Stops you in the middle | Speaks only after the try, by default not at all | **Yes, cheap.** Voice on; after the same miss three times: "Stop. Put it down. Look for the corner only." |
| Shows it: your scramble, at your speed, eyes ahead | Moves to follow, and a look at past solves | **Yes, and the best one.** After a miss, play *this* scramble's F2L at the student's speed with the next pair lit before the current one is in. The analysis already plays two solves side by side. |
| Asks "where is your next pair?" | Cannot check what you saw | **Yes.** In "Finding pairs" the cube stays still, the student turns a side of the next pair, then solves. It turns "seen" into something measured, and replaces the question I want gone. |
| Asks "why did you do that?" | Three fixed answers | No, and do not try. Measuring beats asking. |
| Knows it was a bad day | Marks the same after four hours of sleep | A little: if the warm-up is far slower than usual, make the evening easier. |
| You are expected next Tuesday | Nothing | Weak substitute only: the end screen says what comes tomorrow. Streaks would be a cheat. |

If one thing gets built, it is the third row: **your own scramble, your own speed, the next
pair lit.** A student slower than sub-12 has rarely seen what looking ahead looks like at a speed they
can follow. Videos of fast solvers do not show it, and most coaches cannot do it with your scramble.

What it does better than a live lesson already: it never forgets a number, it has every
solve you did, and it finds the 16-turn pair that no eye would count.

---

## Do not touch

The one-button session. The sentence after a miss. The F2L lesson with three right
repetitions. The honest default sentence. The planning screen. The end screen. The set that
stops after four misses.

## The order I would work in

1. Remove the question's power over the plan (1), cap algorithms at 5 minutes (2), let "find"
   have slow solves (3). Few lines, and they decide what the student does for weeks.
2. Three evenings and 60 solves before any verdict (4). Delete the false sentences (6).
3. Strip the session screens and the Coach page (section 3).
4. Six exercises, six names, one gesture.
5. Then one new thing: their scramble at their speed, the next pair lit.
