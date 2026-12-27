# Turning: finding a slow fingertrick, and practising it

December 2026. Strength of a source as in `01-research.md`: [A] exact or meta-analysis, [B] published data, small or biased, [C] a top solver, coach or community model, [D] anonymous or one person's report, [P] our own rule of thumb.

## What is known

**Fingers.** The usual way, which `logic/turning/fingers` gives as a suggestion:

| Turn | Finger | Source |
|---|---|---|
| R, L | wrist, the hand stays on the side | T1, T3 |
| U, U' | right index, left index | T3, T4, T5 |
| U2 | index then middle finger of one hand, one sweep; either hand | T1, T3, T4, T5 |
| D, D' | left ring, right ring; the other one can push | T3, T4, T5 |
| F, F' | right index over the top edge; right thumb or left index. Sources disagree | T3, T4 |
| B | an index finger at the back. "No easy way" | T3, T4 |

- Grip changes cost more than anything else in an algorithm. Thumbs in front, hands near neutral, several fingerings for one algorithm, regrips practised before the algorithm is [C: T1, T2].
- Too much force ends in lock-ups and overturning; calm, accurate turning is faster overall [C: T1].
- The model that says what a sequence *should* cost (`crossCoach/effort`) follows T3: ring finger, pushes, regrips, half turns and an unstable grip cost extra [C].

**Practice.**

- Slow and clean first, then faster: what strong solvers teach [C: T1; D: T6, T7].
- Pianists who practised a finger sequence below full speed for some days got faster at full speed and still were two months later. Some of it carried over to other sequences of that hand, none to the other hand [B: T8].
- The counter-argument: another tempo can be another movement, so slow practice alone may not train the fast one [B, extract: T9]. So the drill goes up to the user's own full speed in the same minute.
- Even gaps between keys belong to fast typists, and alternating hands is faster than one hand twice [B: T10, T11].
- Long sequences are done in chunks of three to five with longer gaps between them [B, extract: T12]. So three to five turns are practised, and then inside an algorithm, where the gaps between chunks are.
- **Rhythm variation is left out on purpose.** Dotted rhythms are common piano advice, but teachers disagree, and the one study found with novices saw little or no overall benefit of varying tempo and rhythm [B: T13]. It would be a fourth thing to explain for nothing proven.

## What a cube without finger sensors can see

It reports when a turn is finished, nothing else. So:

| Fault | What it looks like | Where it is found |
|---|---|---|
| one finger turns twice | long gap from the first to the second quarter of a half turn | `turnSpeed` "double"; drill: a hole inside U2 |
| a finger that is not ready (ring finger D, B) | this turn late after any turn | `turnSpeed` "turn" |
| a new grip in the middle | the same gap late again and again | `turnSpeed` "sequence"; drill: "You wait before …" |
| slowing down at the end | the last gap late | drill |
| too much force | the side one quarter too far and straight back | drill |
| no fixed rhythm | late, but at another turn each time | drill |

It **cannot** tell a bad fingertrick from a sequence the model is wrong about. A finding says so in "What this is based on". For the same reason none of this changes which solution is recommended.

### Regrips: what is visible, and what never will be

A regrip is a hand on the outside of the cube. The cube reports the end of each turn and its own direction in space. So a regrip is never *seen*, only a delay that one may have caused.

| Regrip | In our data | Why |
|---|---|---|
| The whole cube is turned (y) | **visible** with a gyroscope, with its time; an approach to it is a pause | counted already (`insights/rotations`). S3 counts each as two regrips: at 14 to 18 s that is **about half of its 20 regrips a solve** |
| Inside a known algorithm, and it stops the hands | **visible as a delay**, at the same turn each time. Not as a regrip: a slow finger or a doubt looks the same | `algDrill/slowTurn`, the drill |
| The same, but short, under about 0.1 s | hidden in our 12 newest tries, could be found in many more | see below; not worth it |
| In the same short sequence in many places (R' F, U' R …) | **visible as a delay** | `turnSpeed` |
| Between two pairs, or before OLL and PLL | **not separable in a solve**: searching and gripping happen at the same time | only a solve known by heart takes the searching out: that is part 2 of the check-up (08), as one sum for all of F2L |
| While the other hand turns | **invisible in principle** | it costs no time, so no turn is late |
| A tight grip, the wrong finger at the same speed, a thumb in the wrong place | **invisible in principle** | same turns, same times |
| Which finger, which hand, *that* it was a regrip | **invisible in principle** | the sensors are inside |

**The useful places and the visible places are not the same.** Most time is in F2L, and there a regrip hides behind looking. In algorithms it can be seen, but a delay of 0.1 s in one PLL that comes up in one solve of 18 costs 0.006 s a solve.

**Gyro wobble: no.** The cube reports its direction about 10 times a second (our own note in `orientationTrack.ts`, not measured again), and a turn at speed takes 0.12 to 0.15 s: one or two readings a turn. Every R and L also moves the whole cube in the hands. A thumb that slides leaves nothing that would stand out from that. Our tilts begin at 20 degrees for this reason. This is our judgement; nobody has tested it with film beside it.

**The same turn late, over many tries: yes, and we do it.** With piano scales, timing was split into *always late at this note* and *different each time* (T14) [B: about 33 music students, about 30 scales each]. They behave differently, and both together explain the unevenness. The drill says the same two things: "You wait before …" and "Uneven, but not clearly at one turn". That study also warns us: the peak in the second one was **not** the thumb passing under, but where one learned chunk ends and the next begins. So a late or shaky turn may be memory, not grip.

**What others do with a smart cube.** No study and no measured data on thumb regrips was found.

- One open Roux trainer draws the median time of every move of an algorithm and points at the slow one, "usually where a regrip is needed" (T15) [D: said, not shown]. That is our `slowTurn`. It does not trust the gyroscope: "hands shake during a fast solve".
- An open project named Regrip (T16) finds x, y and z turns of the cube. No thumbs.
- A 2026 model trained on 3,522 smart-cube solves of one person, with times (T17), predicts how long each *stage* takes and shares it equally among the turns.

**How small a delay is found** (made-up tries, 12 of one algorithm, turns of 0.15 s, 2000 runs):

| Delay at one turn | Turns vary by 20 % | by 30 % |
|---|---|---|
| 0.08 s | 1 % | 2 % |
| 0.10 s | 22 % | 16 % |
| 0.12 s | 83 % | 59 % |
| 0.15 s | 100 % | 98 % |

No other turn was named. More sensitive limits would find 0.05 s, worth 0.003 s a solve in one PLL. Leave them.

## The analysis (`logic/turnSpeed`)

Only turning, never thinking: inside OLL and PLL algorithms and within a pair, without the first gap; a stop ends a run. Each stretch is compared with its own middle, so fast and slow days cancel out. A finding needs 25 solves or drills, 12 last layers, 20 % slower (30 % for four or five turns), 4.5 standard errors, both halves of the history, three different neighbourhoods, and 30 ms a solve. Turns that arrive in one Bluetooth packet have no times and are left out. All limits [P].

Checked with made-up histories: nothing was claimed in any of 90 histories of 300 solves without a weakness (recorded rotations), nor in any of 36 histories of 400 solves (without). A D' that takes 1.9 times as long was found in 12 of 12, a U2 whose second quarter takes 0.26 s in 7 of 12 without recorded rotations: there only last layers done with an algorithm of the app's lists, written without wide turns, slices or rotations, say how the cube was held. Counting rotations makes it see more.

`services/turning` reads the 500 newest solves in slices and keeps the answer until 20 new ones have come.

## The drill (`logic/turning`, `components/turning`)

30 repetitions, about five minutes [P]:

1. **10 slowly.** Passed when no turn takes more than 1.6 times the others. The speed does not matter.
2. **15 faster**, to end before a line: 1.8, 1.4, 1.2, then 1.05 times what these turns take *this user* where nothing is wrong (`evenGaps`). Two passed: a step on. Two missed: a step back.
3. **5 inside** an algorithm of the user's that has the turns; only those turns are judged. Without such an algorithm, part 2 is longer.

A repetition begins with the first turn and ends with the last, wherever the cube is. A wrong turn ends it and nothing has to be undone. After a part one sentence, the first that fits: wrong turns, too far, a half turn in two, the same turn late, uneven, not at full speed yet, even.

"The same turn late" needs at least four repetitions and 40 % of the part, and three quarters of the uneven ones at that turn [P]. With three turns one of the two gaps is always the longer one: at a third of the part, evenly turned repetitions that scatter by 25 % were called late in about one part of ten, now in about one of seventy. Slowly, R2 and L2 are never called two turns: a wrist that goes half way round slowly takes that long.

Somebody who looks at another page goes on where they were, for half an hour.

It is drawn as the solve line: turning solid, waiting an empty gap. The cube does not report when a turn *begins*, so a turn is drawn as long as it should take beside the others, and the rest is the gap. A gap is drawn only where the repetition is judged late, so picture and sentence agree.

## The one thing to improve

**Done: the drill is judged by the turns it trained** (`coach/measure`, `turnSpeed` `paceIn`; the numbers are in [07-simulated-learners.md](07-simulated-learners.md), "Third round"). A cured sequence is now seen in all made-up solvers after two weeks, and "stuck" is said only when a gain of 15 % can be ruled out. Open: "Try another finger", once, when nothing changed. What follows is why.

After "R' F" was practised, `coach/review.ts` compared the turning of the *whole* solve before and after. That number is far too coarse. Made-up solvers with one sequence 60 % too slow, who then lose the fault **completely**, 20 histories each (200 solves before, a plain two-sided 5 % test):

| Sequence | Won a solve | Whole turning shows it, 30 / 60 solves after | The sequence itself, 30 / 60 |
|---|---|---|---|
| U' R | 0.08 s | 3 / 6 of 20 | 20 / 20 of 20 |
| U R' | 0.12 s | 7 / 8 | 20 / 20 |
| R' F | 0.07 s | 2 / 6 | 20 / 20 |

With nothing changed, the whole turning "showed" a gain in 1 and 3 of 20. The spread of the whole turning in these solvers is 0.85 s from solve to solve; real hands may differ, and a real gain is smaller than all of it.

So a drill that worked was mostly told "no clear change", and after 4 days and 60 solves counted as stuck. The finding itself also stays for long: it reads the 500 newest solves, and its newer half (250) has to be mostly good before it falls silent, well over 100 solves later (from the code, not run).

- **Change:** for `turns:`, compare that sequence's time *against the other turns of the same algorithm*, before and after, as `turnSpeed` already measures it. One sentence: "R' F took 0.31 s before, 0.22 s now. That is like your other turns." Better: stop the drill. No change after four days: say "Try another finger", once, then leave it alone.
- **Take away for it:** the whole-turning comparison for this drill, and "stuck" from it.
- **What to expect:** about 0.1 s a solve, for users who have such a sequence at all. It is worth doing because it is small and ends a wrong verdict, not because it wins seconds. It should wait behind everything in F2L.

## Sources

| Id | Source | Read | Strength |
|---|---|---|---|
| T1 | Zemdegs, [Improving turning speed](https://www.cubeskills.com/blog/improving-turning-speed) | page | C |
| T2 | J Perm, [Finger tricks](https://jperm.net/3x3/fingertricks) | page | C |
| T3 | trangium, [Movecount Coefficient](https://trangium.github.io/MovecountCoefficient/) and [its code](https://trangium.github.io/algSpeed.js) | page, code | C |
| T4 | Ruwix, [Finger tricks](https://ruwix.com/the-rubiks-cube/fingertricks/) | page | D |
| T5 | ramkrishna, [Finger tricks guide](https://ramkrishna-js.github.io/learn-cube/guides/finger-tricks/) | page | D |
| T6 | Speedsolving wiki, on finger tricks | search extract | D |
| T7 | Speedsolving forum, on drilling for speed | search extract | D |
| T8 | Furuya et al. 2013, [Transfer of piano practice](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4228459/) (S32) | page | B |
| T9 | Dissertation summary, Hamburg, [on slow practice](https://ediss.sub.uni-hamburg.de/bitstream/ediss/9763/1/dissSummary_finalFINAL18.8.pdf) | extract | B |
| T10 | Salthouse 1984, [summary](https://www.jimdavies.org/summaries/salthouse1984.html) | summary | B |
| T11 | Ostry 1983, [typing](https://www.psych.mcgill.ca/labs/mcl/pdf/typing1983.pdf) | extract | B |
| T12 | Verwey and others on chunking, [PMC3372854](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3372854/) | extract | B |
| T13 | Caramiaux et al. 2018, [variability in piano practice](https://pmc.ncbi.nlm.nih.gov/articles/PMC5832267/) | page | B |
| T14 | van Vugt, Jabusch, Altenmüller 2012, [Fingers phrase music differently](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2012.00495/full) | method and main results | B |
| T15 | [speedcube-trainer](https://github.com/dadadadas111/speedcube-trainer), its description | parts | D |
| T16 | [Regrip](https://github.com/wstein/regrip), its description | parts | D |
| T17 | Azad, Bilen 2026, [Mimicking human solving techniques](https://arxiv.org/pdf/2612.06477) | parts | B |
