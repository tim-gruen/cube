# Third critique: fifteen evenings as one cuber

Judged: `coach` at 96f9f8f. One made-up cuber: 15.2 s, stops before pairs, wants sub-12,
30 minutes an evening. I followed only what the screen said.

**Verdict.** The page is calm and the first evening is good. But it is the same evening
fifteen times. The cuber passed the drill on 12 of 15 evenings, and the app's own rule said "go on" after evening 3. Nothing
moved, and on evening 15 the coach still had no answer to "does this help?". A coach
who gives the same lesson fifteen times gets fired, however good the lesson is.

| Evening | Finding pairs, passed | Slow solves, passed | What the coach said at the end |
|---|---|---|---|
| 1 | 2 of 8 | 6 of 8 | "It showed in your solves too … I compare after three evenings. Next time: the same once more." |
| 2 | 7 | 6 | the same |
| 3 | 6 | 5 | "… I compare after a week. Next time: the same once more." |
| 4 | 4 | 8 | the same |
| 8 | 7 | 6 | "I compare after 42 more timed solves. Next time: the same once more." |
| 15 | 8 | 6 | "I compare after 21 more timed solves. Next time: the same once more." |

The plan on all 15 evenings: "8 F2Ls with the next pair found first", "8 slow solves".

![Evening 15](15-critique-3/e15-end.png)

### What this rests on

- A real browser, a simulated cube, a robot as the cuber, the clock moved on by a day each
  time. All 15 evenings were played; 1, 2, 4, 8 and 15 were read screen by screen, the others at
  the end screen.
- **The robot's skill is not evidence.** Its times and waits are numbers I chose, so I
  draw nothing from how they rose or fell. What the app does and says with them is real.
- From evening 5 I made the robot stop less often inside pairs.
- Not judged: real hands, reading time, voice and sound, the light theme, and the
  selectors and options on the drill screens (being removed). The lesson on the cube was followed
  only in part. For the other students I saw only the Coach page. No tests run, no code
  changed.

---

## 0. First: the steps do not move in a session

"Finding pairs" has three steps: find, two in one go, to the beat. The rule: 6 of 8 on two
days without a poor day between, and the next pair had in 80 %. I ran the app's own `nextStep` on
the stored tries. After evening 3 it answers **"two, up"**. The stored setting after evening 15 is still
`step: "find", stepSince: 0`.

Cause, from reading the code (not debugged): in `LookaheadPage.tsx` `coachProgressChanged()` runs
**before** `change({ step … })`. In a session, the last try ends the set, the session opens
the next moment and the page is gone before the new step is saved. If so, the drill moves when opened by
hand and never moves through the Start button, which is the way everybody is meant to use.

This one matters more than everything below. The second and third step are where the wait
is really trained. The simulated learners in 07 do not run this page, so they could not show it.

---

## 1. The second critique, point by point

| # | Point | Now | Evidence |
|---|---|---|---|
| 1 | A question throws the plan away | **solved** | No question in 15 evenings. |
| 2 | One algorithm for two weeks | **solved** | Ivan: "Ga perm, 10 slow and 10 fast", then Finding pairs. |
| 3 | Exercise and solves ask for opposite things | **half** | The slow solves fit the exercise. But a miss gets the wrong advice (below), and "slow" is on the screen only for some seconds before the solve. |
| 4 | Verdicts too early | **half** | Now too late: never in 15 evenings. And the fold still says "You were 1.6 s faster than in the four weeks before, over 21 solves", from warm-up solves. |
| 5 | "Every solve counts" | **solved** | Every set has a mark. |
| 6 | "Nothing else costs you much" | **half** | Gone. Ivan and Gina now read "No single habit costs you much time". |
| 7 | The smaller step was not smaller | **half** | "15 crosses with one corner. You know where the corner is after the cross, in 9 of 15." The solves after it still ask for the first pair within 1.5 s. |
| 8 | The algorithm drill forbids its advice | **solved** | "in 6 of the 10 fast ones" |
| 9 | Silent coach | **solved**, not heard | "Shall I talk to you while you practise?", asked once. |
| 10 | The warm-up is a test | **solved** | "Loose and easy. 3 to go." Nothing else. |
| 11 | Check-up on the daily page | **half** | Folded away. Still a line in Gina's plan on day 1, 7 minutes. |
| 12a | The repeated scramble | **not** | I found no sentence that says it does not count. |
| 12b | Selectors in a session | not judged | Being removed. |
| 12c | "2-bar", "Bookends", "Checkerboard" | **half** | Now explained. Still the words. |
| – | Emil's soft mark | **not** | Goal 42 turns, he does 43. |
| – | Coach page three times too big | **solved** | 72 words and 12 controls; it was 203–226 and 21–23. |
| – | Six names, one gesture | **solved** | "Bottom four times does the same." |
| – | Four places in the navigation | **half** | Solve, Coach, Cross, Lookahead, More. Two of the five are drills the coach opens by itself. |
| – | Their scramble, the next pair lit | **half** | Good picture, wrong moment (below). |

**Two of these are my own fault.** "3 days and 60 solves" was my number. I did not
see that slow solves do not count, so a session gives only 3 timed solves. And
"No stop inside a pair" was my goal; it does not measure what is being learned.

### The wrong advice after a miss

![Missed](15-critique-3/e1-miss.png)

A stop **inside** a pair means: you started before you knew how the pair ends. The advice is
about the next pair, and it stands there twice. Looking for the next corner now makes that stop more
likely. The drill has the right sentence: "Go through it to its end before its first turn." Nor does it say which of the four pairs.

"See it without the stops" is offered after the same miss, and shows when the eyes should move to the next
pair. That is the answer to a wait **between** pairs.

![The right picture for another mistake](15-critique-3/demo.png)

### The end screen praises what did not happen

![Evening 1](15-critique-3/e1-end.png)

On evening 1 the drill failed, 2 of 8. The screen says "**It showed in your solves too**". Same on
evening 4, with 4 of 8. `learnedText` (`session.ts:247`) looks only at the solves.

---

## 2. Beside one hour with a good coach

Ordered by the seconds it could win **this** cuber. The first column of numbers is what the app itself measured over the
12 s level at the start, so it is a ceiling, not a promise.

| | The coach in the room | Here | At stake |
|---|---|---|---|
| 1 | **Moves you on when it works, and checks at full speed.** "Good. Now two pairs. Now a normal solve, same thing." | Same step for 15 evenings. Not one full-speed solve with the task. | waits: up to **1.6 s** |
| 2 | **Looks at your hands.** Grip, regrips, which finger, a turn that is pushed too hard. | Says nothing about hands. It cannot see them. | turning in F2L: 0.9 s over, of which **0.7 s** speed |
| 3 | **Makes you finish fast.** Last pair and last layer as one push, last turn seen before it is needed. | OLL and PLL are small here, so they never come. | **0.5 s** |
| 4 | **Says which pair and which way.** "Take the easy one first. Do not decide twice." | The lesson shows two pairs an evening, after the fact. "Inside a pair" does not say which. | moves: **0.3 s**, and part of row 1 |
| 5 | **Sees where you look.** Asks "where is your next pair?" | Lifting the slot checks it. A good idea, only in the drill. | part of row 1 |
| 6 | **Expects you next week.** | "Next time: the same once more." is a reason not to come. | not seconds, but all the others need it |

### What the sources say

**Hands are missing from our research.** `01-research` takes from Boyce & Storm that pause
share goes with solve time (r = 0.72). The same paper gives **regrips r = 0.75**, about as strong,
and tells people over 15 s to cut regrips, rotations *and* pauses. That should be added to 01. From
their raw data, my own averages, only solves with pause data:

| Solves around | n | Pauses | Turning | Regrips |
|---|---|---|---|---|
| 16.2 s | 14 | 6.6 s | 9.6 s | 22 |
| 12.7 s | 10 | 4.9 s | 7.8 s | 16 |
| 9.8 s | 9 | 3.1 s | 6.7 s | 9 |

**Corrected after reading the paper again:** I first wrote that turning fell more than pausing from 15 to 12. That
hung on where the rows were cut. They fall about equally (1.8 and 1.7 s); from 12 to 10 pauses may be
ahead. So "waits first" is not wrong, but "only waits, for weeks" has no support here. Details: 01, section 1.2. Limits: few solves by few people, different people in each row, a student journal. A regrip may be a result of being slow to
decide, not its cause. [Paper](https://emerginginvestigators.org/articles/21-189/pdf)

**What a coach talks about.** In Zemdegs' written example critique (five solves, about 25
remarks, my count) about 15 are on F2L, mostly **which pair and which way**: "make an instant decision to
choose the easier one". Five are on the last layer: "Eliminate those AUF mistakes before OLL".
Fingertricks are judged by eye. This fits rows 2 to 4.
[Critique](https://www.cubeskills.com/uploads/pdf/solve-critiques/example-solve-critique.pdf)

**Seeing yourself on video.** A 2026 review of self-modelling in sport (10 studies, 244 people)
finds a large effect right after practice (0.81) and an uncertain one a week later (0.59, −0.09 to 1.27).
I read it only in part. It supports trying a clip, not trusting it.
[Review](https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2026.1809566/full)

**Being expected.** In 22 studies of mental-health programs (not sport), a human guide raised completion by about 12 points.
[Review](https://www.cambridge.org/core/journals/psychological-medicine/article/impact-of-guidance-on-intervention-adherence-in-computerised-interventions-for-mental-health-problems-a-metaanalysis/02990B48E8FEB565569640C54BF8E9F1)

I found no eye-tracking study of cubers and no newer open data with regrips.

---

## 3. What is now too little

![Evening 1](15-critique-3/e1-coach.png)

**Yes, one thing too much was taken: the sentence that says what to do and why.** From this page the cuber cannot say what is wrong,
how much better it should be, or what they will do tonight.

1. **"1.0" has no name and no unit.** It is the longest stop in F2L. Nobody can guess that, and
   it looks like a mark on the scale, like the "12.00" beside it. Write "1.0 s stop" or take it away.
2. **"The waits before your pairs add up to 2.6 s."** Good or bad? The 12 s level in the app is about 1.1 s; the
   page does not say so. Beside it stands "2.6 s over" for F2L: another thing, the
   same number by chance.
3. **"Finding pairs", "Solves with one task".** Which task? The names are fine as names, but nothing says what they are for.
4. **The labels collide** when the cross is short: "Cross 1.3 s" and "F2L 8.4 s" print over each other on evening 8, so progress in the
   cross breaks the page. `GoalLine.tsx` keeps only 3.25 rem between them.

![Evening 8](15-critique-3/e8-coach-open.png)

One sentence replaces the present one and answers what and why. No new line:

> **You wait 2.6 s before your pairs. At 12 s it is about 1.1 s. Today: find the next pair before you turn.**

In the session, too little in two places:

- **The goal is not the task.** "Find the next pair before the first turn of this one. Goal: no stop inside a
  pair and no turns for nothing." Whether you *had the next pair* is measured and decides the step up, but the
  goal does not mention it.

  ![Task and goal](15-critique-3/e1-goal.png)

- **"Lift the slot of the second one and put it back. Front right is R R'."** The cuber has just met this, there is no
  picture, and three of the four slots are missing. Show the slot on a cube.

  ![Lift the slot](15-critique-3/e1-lift.png)

Too much, still: every moment of the lesson starts with 21 turns of set-up. Two moments an evening are 42 turns
before any practice. One is enough.

![21 turns to go](15-critique-3/e15-lesson.png)

---

## 4. Next

### Three things to do

**1. Let the coach move on, and check it at full speed.**
- Save the new step before the session leaves the page. Test it *through the session*: two good evenings, then the third
  plan says "two pairs in one go".
- Split the 8 slow solves: **4 slow, then 4 normal ones with the same task**. The normal ones count. With the warm-up that is 7 an
  evening, so 60 solves take 9 evenings, not 20. Mark the normal ones on the wait only from step two; on step one they are
  only counted, or the old contradiction is back.
- *Remove:* the 8 slow solves as one block; "I compare after N more timed solves"; "It showed in your solves too"
  unless the drill passed as well; "Last seven days" while a comparison is waiting.

**2. Measure and name the thing being learned.**
- Goal: "**You had the next pair, in 6 of 8.**" After a miss, one sentence that fits: "You stopped 0.8 s in the third pair. Go
  through it to its end before its first turn."
- The Coach page gets the sentence from section 3.
- *Remove:* "no stop inside a pair and no turns for nothing" as the goal; the second copy of the sentence at the bottom;
  "See it without the stops" after a stop inside a pair; the bare "1.0"; the second lesson moment.

**3. Say something about the hands. As a trial, with an end.**
- Once a week: the webcam films four solves and plays the slowest two seconds beside the turns. One question the cuber answers by looking:
  "Did you change your grip?" The film stays on the computer and is deleted afterwards.
- Stop it after four weeks if F2L turning has not become faster. The evidence is thin, and it is the largest thing the app is blind to.
- *Remove:* "Practise a fingertrick" and the check-up line. Both talk about hands without seeing them.

If only one gets done: the first.

### Three things not to do

1. **No new exercise.** Two of the three steps of the most important one have never been reached. Finish what exists.
2. **No more words, charts or verdicts on the Coach page.** Section 3 swaps a sentence; it does not add one.
3. **No chat, no streaks, no date for sub-12.** The end screen must earn the next evening with "Next time: two pairs in
   one go". A streak would only hide that nothing changes.
