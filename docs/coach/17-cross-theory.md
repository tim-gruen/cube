# Crosses of 6 to 8 turns: what is missing after the basics

December 2026. Research and design, no app code. The question came from a cuber who solves 5-turn crosses well, finds 6 hard, finds few ways that turn easily, and sometimes locks up where we say "you paused".

Strength of a source as in `01-research.md`: [A] exact or meta-analysis, [B] published data, [C] a top solver or coach, [D] anonymous or one person's report, [P] our own rule of thumb. **[A] here means counted over all 190,080 crosses**, unless a sample is named. "Ease" is our own finger model (`crossCoach/effort`): a rule of thumb, not measured on hands. One point is about one R.

Counted with `scripts/cross-theory.ts`, `cross-theory-fingers.ts` and `cross-theory-examples.ts`.

## The answer in short

1. **Two ideas explain almost all of it.** One turn that puts an edge in *and brings a wrong one along*, and turning the bottom *in the middle* of the cross. Somebody who knows neither needs 1.4 turns too many on a 6. With both: 0.04.
2. **Our pass mark cannot see that they are missing.** We allow one turn too many. Somebody who never uses the first idea still gets a way inside the mark in 84 % of 6-turn crosses.
3. **Theory is not the whole answer.** Missing the first idea costs 0.6 turns on a 5 and 0.8 on a 6: not a big step. What does jump is how much there is to see. 38 % of 5s have no edge that lies wrong, only 11 % of 6s.
4. **For the fingers, the hold does more than any other choice.** The best hold for a way saves 1.7 points against a hold by chance. Then: no B, few half turns. In two of three crosses the coach's way wants another front than green.
5. **One stop cannot be told apart. The same turns done three times can, fairly well.** Until then say "you stopped at turn 4", not "you paused".

## 1. Theory: what is said, and what holds

Words used below. An edge is **in** (bottom layer, cross colour down, wherever it sits), **ready** (one side turn puts it in: on top with the cross colour up, or anywhere in the middle layer) or **wrong** (cross colour on the side, on top or at the bottom). A wrong edge has to go through the middle layer, so it needs two side turns.

| Idea | Who says it | Tested | Verdict |
|---|---|---|---|
| Good and bad edges | Speedcube Lab [D]; notes on J Perm's video [D, about C] | Wrong edges set the length: 0 → 5.07 turns, 1 → 5.73, 2 → 6.14, 3 → 6.46, 4 → 6.69 | **Keep, first.** As in / ready / wrong. Our test is "one turn away?", not "F or B quarter turn?", because the hold is still free |
| One turn helps two edges | J Perm [C], Speedcube Lab, Cubing Ape [D] | Needed in 58 % of 6s. In 51 % it is one kind: one goes in, a wrong one comes along | **Keep, the main idea** |
| Two wrong ones on one side, one turn readies both | Speedcube Lab [D] | Needed in only 4 % of 6s | Mention, no lesson |
| Fit edges to each other, bottom turn last | Everybody [C] | **Alone it saves nothing** over putting each at its own centre with bottom turns in between: 1.36 against 1.34 turns too many | Known already, not the next step |
| Bottom turn in the middle | Notes on J Perm ("move the cross over"), Cubing Ape [D] | Only as the last turn: 0.70 too many on a 6; needed before the end in 60 % | **Keep** |
| Plan two, then two | Common advice [D] | +0.66 on a 6, shortest in 47 % | Fine as a start, not the goal |
| Plan one, then the three others together | – [P] | +0.26, shortest in 76 %, **with any quickest first edge** | Better, if one can hold three edges in the head |
| Set up with a turn that gains nothing yet | Speedcubing.org [D] | Without such turns +0.32 on a 6, needed in a third | True, no eye rule found. Comes up in the examples |
| Move an edge that is in out again | Speedcubing.org [D] | Needed in 9 % of 6s, mostly two that changed places | Only the existing `swapped` |
| Turn the top | – | Never turning U costs only 0.15 on a 6 | **Drop as a lesson** |
| Put an edge in where it does not fit yet, repair later | cubessolver.com [D] | Needed in 0.5 % of 6s, none of the 7s | **Drop.** New edges always fit those already in |
| Plan backwards from the end | No source found | Not tested | **Drop** |
| Block building from fewest moves | Tutorials could not be read | – | No claim |
| Pick the hold for the fingers | Zemdegs [C], J Perm [C], ZZ guide [C/D, extract] | Section 4 | **Keep** |
| First pair with the cross | Zemdegs [C] | Not tested here | Later. `cross-pair` has it |

Zemdegs says what the hard part is: seeing where an edge is after four turns. He asks to understand a way, not to copy it, and to do the scramble again while following the pieces [C]. One solver of about 16 s reports nearly perfect plans at 4 and 5 turns, 60–70 % at 6 and hardly ever the shortest at 7 [D, one person]. That is the same wall.

## 2. Tested: what 6, 7 and 8 look like

**The four edges [A]**

| Shortest | Share | Wrong edges 0 / 1 / 2 / 3 / 4 | None in yet | First turns that are right, of 18 | Only one right |
|---|---|---|---|---|---|
| 5 | 24 % | 38 / 44 / 16 / 2 / 0 % | 21 % | 2.0 | 47 % |
| 6 | 51 % | 11 / 47 / 34 / 8 / 1 % | 50 % | 3.2 | 22 % |
| 7 | 18 % | 1 / 21 / 49 / 26 / 3 % | 84 % | **7.8** | 1 % |
| 8 | 0.05 % | 0 / 0 / 2 / 63 / 35 % | 96 % | 13.9 | 0 % |

So a 7 is long but forgiving: nearly every second first turn is right. A 6 is not. 8s are 102 crosses of 190,080: no lesson.

**What somebody finds who knows only part of it [A].** Turns too many, if they plan perfectly with what they know. Real people do worse.

| Knows | 5 | 6 | 7 | 6: inside +1 |
|---|---|---|---|---|
| each edge to its centre, one job a turn | 1.42 | 1.34 | 1.13 | 59 % |
| fits edges to each other, bottom turn last | 1.42 | 1.36 | 1.11 | 58 % |
| … and the bottom in the middle | 0.61 | 0.78 | 0.74 | 84 % |
| … or instead "one in, one along" | 0.96 | 0.74 | 0.34 | 88 % |
| both | 0.02 | 0.04 | 0.01 | 100 % |

On a 5 the bottom turn helps more, on a 6 they are equal, on a 7 "one along" helps twice as much. For somebody who wants 6 and 7, "one along" comes first.

**Which 6s need what [A]:** both ideas 33 %, only the bottom 27 %, only "along" 18 %, neither 22 %. These are the groups for the exercise.

**The easiest shortest way (sample of 1500 for each length):** on a 6 it has "one in, one along" in 67 % and a bottom turn in the middle in 79 %; one of the ideas or an early bottom turn is in 96 %. On a 7: 86 %, 89 %, 99 %. The coach's way is longer than the shortest in only 1–4 %. **Easy and short hardly ever fight.**

**Which first turn? [A]** How often the rule names a right one:

| Rule | 5 | 6 | 7 |
|---|---|---|---|
| any turn | 13 % | 21 % | 51 % |
| puts an edge in | 37 % | 43 % | 78 % |
| helps most, hurts least | 43 % | 50 % | 80 % |
| the same, and what is in fits together | 54 % | 54 % | 80 % |

No rule for the first turn is much better than a coin on a 6. So do not teach one. Teach: find two starts, follow both.

## 3. Teaching: four ideas, in this order

White down. "Front orange" means: turn the cube so that orange is in front before the first turn. Scrambles are written with white on top and green in front. Every way was turned on the cube model and solves the cross. "→" says where the edge goes.

### Idea 1. In, ready or wrong

**Sentence:** "Before you look for turns, find the edges that lie wrong: they need two turns, so the plan is about them."

**See it:** white on the side of the cube, on top or at the bottom, is wrong. Anything in the middle layer is ready, whichever way round. It goes in with exactly one of the two sides next to it. Three or four wrong: every second cross is a 7, so take the time.

| Scramble | Way | What happens |
|---|---|---|
| `U D' R F' L U2 B2 U L2 D2 F' D' F2 R2 U' F2 U' F2 U F2 R2` | front orange: `F U L R2 D' R` | Blue on top and red at the bottom are wrong, both in front. F readies both and puts green in: three jobs |
| `R2 U' R F' U' L' F' B D' R F' B2 R2 D B2 U' D R2 B2 D' R2` | front orange: `L' R D R' F' L` | Orange at the left bottom and green on top are wrong. L' readies orange. At the end F' puts it in and brings green along |

**Drill.** No level of its own. The first ten tries of idea 2 begin with it: the page names how many lie wrong ("Two edges lie wrong. Find them."), the cross is planned and turned as always. It is never asked or tested alone, because nothing the cube can report would show it. *We cannot measure this step. [P]*

### Idea 2. One in, one along

**Sentence:** "Let the turn that puts one edge in bring a wrong one to the middle."

**See it:** take a middle edge and the one side that puts it in. Is a wrong edge on that same side, on top or at the bottom? Then it comes along. If not: can one turn of the top or bottom bring it there? No half turns: they bring nothing to the middle.

| Scramble | Way | What happens |
|---|---|---|
| `D F2 L F2 B U L D' R2 B' L2 U F2 L2 U B2 L2 U' L2 D2 R2` | front orange: `F' U' D' R F R'` | U' sets blue over the front. **F: orange in, blue along.** R' puts blue in |
| `L' U' R2 U F R B2 D B' L D' R2 D F2 B2 L2 U F2 D' R2 F2` | front green: `D R' L' F D L` | **R': blue in, orange along. F: orange in, red along** |
| `U2 F' U L2 U2 F R' B L' U B' U R2 U' D R2 U R2 L2 D2 L2` | front orange: `F L F' D' R' F` | Three wrong, three times: **L: red in, green along. F': green in, blue along. R': blue in, orange along** |

The first two need the idea only; the third the bottom turn too. Without the idea each takes 7.

**Drill "One along".**

- *Shown:* a cross of 6 where every way without the idea is longer (51 % of 6s; the group "only along" first).
- *Asked:* step 1 with the edges named: "White-blue lies wrong. Which turn puts another edge in and brings it along?" Step 2 without names: "One turn does two jobs. Find it before you start." Step 3: 6s and 7s of all kinds, nothing said.
- *Passed:* the shortest way, or one turn more **with such a turn in it**. Stops do not count here; no time limit.
- *Moves on:* 7 of the last 10, as on the ladder now; 6 misses go back.
- *After a miss:* where the turn was, on the cube, and the same scramble again.

### Idea 3. The place comes to the edge

**Sentence:** "An edge is one turn from the bottom but over the wrong place: turn the bottom under it first."

**See it:** a ready edge, and the side that would put it in. Is the place below the right one next to what is already in? If not, count the bottom turns until it is. Do not carry the edge around. It is worth most when the same bottom turn also brings a wrong edge under a side that turns next.

| Scramble | Way | What happens |
|---|---|---|
| `U' B R F2 U2 R' B' R' B L' D R2 D' R2 L2 F2 R2 U' R2 U R2` | front green: `L2 D' R' F D' L` | **D'** brings the place for green to the right, and wrong red to the front. R' puts green in, F readies red |
| `F D B' L' B' R' U F D2 R F2 U F2 U' F2 D B2 D2 L2 U' R2` | front green: `D F U' D L F'` | **D** first, so that orange fits next to blue. Then F: orange in, red along. L: red in, green along |
| `U D2 R2 B2 L U R2 U2 B R B' D' F2 D2 R2 U B2 D2 L2 U R2` | front red, 7 turns: `U2 R2 F R' L D L` | Red goes in with L, **D** takes it on, and the same L puts blue in |

With the bottom turned only at the end these take 7, 8 and 8.

**Drill "Turn the bottom first".** As idea 2, with the group "needs the bottom before the end". Step 1: "White-green is ready, but the place is not under it." Passed: shortest, or one more with a bottom turn before the last turn that puts an edge in where it fits. Moves on the same way.

**As built** (`crossTraining/ideaDrill`, `ideaTry`, `ideaLesson`), where it differs from the above:

- Idea 1 is in all of step 1, not in ten tries: "Two edges lie wrong, one is white-red. Which turn puts another edge in and brings it along?" "Find them" and a name side by side would contradict each other.
- Step 3 has crosses that need the idea in two of three. With crosses as they come, half need it, and who never uses it would pass 7 of 10 by luck sooner or later. On those that do not need it, one turn more passes as on the ladder.
- "White-green is ready, but its place is not under it" is only true of the scramble when another edge is in already. That holds for 60 % of the 6s that need only the bottom turn; step 1 draws those.
- Both exercises begin with the first example shown and the second one turned along.
- After any try on the Cross page, and in a solve looked at again, an idea the cross needs and the own way did without is named first, in the words of its exercise ("One in, one along. R puts white-orange in and brings white-green along."), before where the two ways part and before `flipped-…`: without it no way is as short. For the bottom only where the turn really brings the place, which leaves it out when nothing is in yet. Every sentence was held against the turns for a shortest way of all 190,080 crosses.
- An idea is **missing** when it was found in fewer than 8 of the last 12 crosses of 6 or more that need it, with nothing said (`ideaTry` `missingIdea`; the numbers are ours [P]). "Found" is the shortest way, or a way with such a turn. The Cross page says so in one line with the exercise beside it when it is opened, and again after every tenth try. Passing the last step of the exercise settles it. Timed solves are not looked at: there a longer way may only mean that the time was short.
- When the cross is the day's subject in the coach's plan, the missing idea is practised first (`coach/plan` `atStep`), until it is there. Its block keeps the exercise's own steps and judgement; the marks of the plain crosses wait where they were.

### Idea 4. Two ways, one hold

**Sentence:** "Find a second way, then hold the cube so that there is no B in it."

**See it:** count sides, not turns. A way that uses only three of the four sides can be held without B. Then count the half turns.

| Scramble | With green in front | Held better |
|---|---|---|
| `B2 D' L' U' B2 L U F' B' U2 R L2 B2 L2 D2 F2 U B2 U' L2 D` | `B U D F R B'` | front orange: `R U D L F R'` |
| `F2 U L' B' R L2 B U' D' B' R' U F2 B2 D L2 D2 B2 U' B2 R2` | `L' B D' L B L'` | front blue: `R' F D' R F R'` |

**Drill "Choose".** Mixed crosses of 5 to 7. *Asked:* "Pick your front, then turn." *Passed:* no more than one turn too many, and at most three of the four sides turned (so it can be held without B), on crosses where such a way exists. The cube reports that. The hold itself is **not** seen by a cube without a gyroscope; there we show the best one afterwards. *Moves on:* 7 of 10, then back to the normal ladder.

### Order and length

Idea 2 (with 1) → 3 → 6s mixed → 4 → 7s and mixed. 8s only as they come. Only ideas that are missing get a turn: twelve tries of 6 that need the idea, and shortest or idea used in 8 of them → skip it [P].

### What is there: reused, changed, removed

| Part | |
|---|---|
| `ideas.ts` "along", "together", "bottom-turn", "flipped-…" | **Reused**, the sentences are right. **Changed:** "along" and "bottom-turn" now come last; when the case needs them they should come first, before "together" |
| `situations.ts` | **New** kind: "needs one along". `bottom-turn` asks for any D in every shortest way; it should ask for a D *before the end*, the last one everybody knows |
| `habits.ts` | **Reused** with the new kind, so that the app finds the missing idea by itself |
| pass mark (+1) | **Reused** on the ladder. **Changed** in the idea drills only: +1 counts only with the idea in it |
| ladder | **Changed:** 7 as a step after 6, before mixed. 7s come up in 18 % of solves |
| `reasons.ts` "X and Y go in together" | **Changed:** also "one in, one along", the more common of the two on 6s and 7s |
| `cross-moves` in `howTo` ("two edges that one or two turns bring into place together") | **Replaced** by the sentences of ideas 2 and 3. It leads to "two, then two" |
| `cross-flipped-top`, `-bottom`, `-swapped` | **Reused** as they are, inside idea 1 |
| Nothing for U turns, wrong places or planning backwards | not built |

## 4. Fingers

### (a) Finding ways that turn easily

**What makes a way hard (least squares on 48,000 ways, by our ease model, R² 0.97).** An R or L quarter is 0:

| | Points |
|---|---|
| B2 | +2.7 |
| B | +1.3, and 0.9 more when it is not the first or last turn |
| R2, L2, D2 | +0.9 |
| F2 | +0.8 |
| the same hand on the same way (`R U R`) | +0.4 |
| F next to D | +0.2 |
| D | +0.2 |
| F | about 0 |
| U; opposite sides at once (`R L`, `U D`) | −0.2 |
| the hand goes back (`R U R'`) | −0.4 |

*The table shows what the model holds, not what hands do.* It has not been checked on hands yet.

Bad neighbours: `F D2`, `F' D2`, `D F2`, `R D2`, `D' R2`. Good ones: `U D`, `R L'`, `R' F`, `L F'`.

**Which rule can one use while planning?** The way it picks from all shortest ways and holds, against the easiest:

| Rule | 6: harder by | 6: as good as the easiest | 7: harder by |
|---|---|---|---|
| chance | 2.4 | 14 % | 3.3 |
| only R, L, U, D | 1.6 | 26 % | 2.1 |
| fewest half turns | 2.0 | 19 % | 2.4 |
| no B | 0.6 | 52 % | 1.0 |
| **no B, then few half turns** | **0.4** | **68 %** | **0.5** |
| plus "not on and on", "not F by D" | 0.4 | 72 % | 0.5 |

**Teach one line: "No B, few half turns."** Everything finer adds 4 points in a hundred. "Avoid F" is wrong: it is worse than avoiding B alone.

**How many ways to look at (6 turns):** one way in its best hold is 1.0 harder than the easiest, two ways 0.75, three 0.6, five 0.5. The second is worth looking for, the fifth is not.

**When the hold pays.** Before the first turn, always: it costs nothing in inspection. The best hold saves 1.7 points against one by chance. But only 55 % of single ways on 6s and 7s can be held without B, so for the others a second way has to be found. Turning the whole cube costs 0.22 s in good solves [B, S5].

**In the middle: never.** If a turn of the cube there costs 3.5 points, it beat one B in 0 of 955 ways. At 2.5 it did in 0.3 %, at 1.5 in 20 %. Wide turns instead of B: crosses with them were slower in S5, from few cases [B, weak]. The model does not know wide turns. We recommend none.

### (b) Turning it until it flows

What is known: lock-ups come from turning too hard, so turn calmer and cleaner; practise the regrips; repeat the same thing [C, Zemdegs]. Long sequences are done in chunks, with longer gaps between them that stay after practice [B, extracts]. Slow first, then at full speed in the same minute (`09-turning.md`).

**"Until it flows"**, after a stop or after a new way was shown. The same scramble, *the same turns, now known*:

1. Once slowly, without a stop. Speed does not count.
2. At normal speed, until two in a row have no stop over 0.5 s. At most six tries.
3. A stop at the same turn twice: only that place, three or four turns around it, with the drill that is there (`turning/judge`). Then the whole way again.

Not every time: once in a set of ten, on a way the cuber found or has just been shown. A cross never comes twice in a solve, so what carries over is the short pieces (`R' F`, `L F'`, `U D`) and the hold, not the case. That this helps other crosses is **not proven** [P].

**As built** (`crossTraining/fingers`):

- *The front.* While planning, one line: "Any side may be in front: no B, few half turns." After a right try the same turns are lettered for the other three fronts. Where one of them needs fewer B turns and is easier by a point or more, it is shown with its turns. It comes before another way, unless that is easier by a point again: a front costs nothing to change, another way has to be found. On 120 made-up right 6s, one of the shortest ways taken by chance with one front kept, it was said in 51; in 13 more another way came first. Without the cube's own motion sensor we only know the front we asked for.
- *Until it flows.* Offered after the third stop at one turn, beside the drill for those turns, once in ten crosses. A second stop at one place ends it with that drill; the whole way does not come back by itself afterwards, because the drill is a page of its own. Turned slowly every gap is long, so a stop there is one of 2.5 times the usual gap (our number). At most two slow tries. These tries are saved as repeats, so they count for no step, no habit and no pass rate.

## 5. Lock-up or thinking?

**What the cube reports** is the end of each turn. A turn that got stuck and a stop before that turn look exactly the same. So "before turn 4" says more than we know.

**What each sign is worth**

| Sign | Says | How sure |
|---|---|---|
| A stop between the two quarters of a half turn | hands | high: nobody plans there [P] |
| A turn too far and back within the same moment | hands | fair. The same turn wrong and corrected later is the head |
| The same known turns, a stop at the same turn again | hands | see below |
| Gone the next time | **nothing.** Thought is gone, a random slip too | – |
| A hard pair at the stop by the ease model | a little for hands | weak: untested model |
| How long it was | nothing certain. Over about 1.5 s hardly a lock-up | rule of thumb |
| It comes late in the cross | a little for the head: the plan ran out | weak |

**Tried on made-up solvers.** I chose their numbers, so this shows how the rule behaves, *not* how often it is right for anybody. The middle one: a hole in the plan in 30 % of tries, a hard spot for the hands in 15 %, a slip in 2 % of turns. A hard spot stops again in 60 %; a hole in the plan in 10 % when the turns are known, in 25 % when only the scramble is repeated.

| Seen | It was a hard spot for the hands | Head | Slip |
|---|---|---|---|
| one stop | 26 % | 57 % | 17 % |
| one stop at a hard pair | 46 % | 42 % | 12 % |
| again at the same turn, scramble repeated | 50 % | 48 % | 2 % |
| again at the same turn, **known turns repeated** | 67 % | 31 % | 2 % |
| three times, known turns | **88 %** | 11 % | 1 % |
| three times, known turns, hard pair | 95 % | 5 % | 1 % |
| gone the next time | 14 % | 66 % | 21 % |

For a solver who often plans badly and repeats only the scramble, even three times means hands in just 19 %. **So the turns must be known.** The retry after a miss, as it is now, is not a clean test: a different way, or the same hole in the plan, can come again. Compare only tries with the same turns.

**The rule**

1. **One stop:** no cause. Except inside a half turn: hands.
2. **The same turns again, stop at the same turn twice in a row (three with the first):** hands. Go to "until it flows", step 3.
3. **Gone both times:** say it is gone, not why.
4. **Many tries, different crosses:** if stops keep coming at the same pair of turns, it is the hands; if they come at the same number of turns whatever the pair, it is the plan. That is the strongest test, and it needs no repeats. `habits` has the second half ("stops late"); `turnSpeed` has the first half, but leaves out the cross. At least 8 stops [P].

**As built** (`crossTraining/stops`): the third try with the same turns comes by itself. After two stops at one turn we say "Again at turn 4. The same turns once more: a third stop there means it is your hands.", because 67 % is not enough to say it. The advice after the first stop is "Your turns again. Does it stop there once more?": where a better way stands beside it, "same turns" would not say whose. Was the cross also too long, the better way comes first. "One pair" in `habits` also needs two different places in the cross, or a plan that always ends at the same turn looks like it.

**For the ladder:** a stop stays a miss, because it costs time either way. When rule 2 says hands, the first try counts as planned, so nobody is held on 6s by their fingers.

**The words**

| When | Now | Instead |
|---|---|---|
| one stop | "You paused 0.8 s before turn 4." | "You stopped for 0.8 s at turn 4." |
| the advice | "Go through moves 4 and 5 in your head first." | "Same turns again. If it stops there once more, it is the hands." |
| inside a half turn | "You paused 0.6 s in the middle of turn 4" | "Turn 4, R2, got stuck halfway for 0.6 s." |
| three times | – | "Three stops at turn 4, F after D. That is your hands. Practise those turns." |
| gone twice | – | "No stop any more." |
| many tries, one pair | – | "5 of 9 stops were at F after D. Practise that, or hold the cube another way." |
| many tries, late | "stops late" | "6 of 8 stops came after turn 4. Plan to the last turn." |

How sure: that one stop tells nothing, **high**: it follows from what the cube reports. That three stops at one turn in known turns are the hands, **fair**: the logic is sound, the 88 % is not a measurement. After some weeks of real repeats, check how often a stop comes back at the same turn; if it is hardly more than by chance (one in five on a 6), drop rule 2.

## The long crosses in the coach

An average hides where a cross is lost: somebody good at crosses of 5 who loses two turns on every 6 has an average cross near the goal, and two crosses in three need 6 turns or more. So the coach asks it by shortest length (`findings.ts longCrosses`, id `cross-long`):

- Each cross is taken over its own shortest way: its time, mistakes included, less that many turns at one's own speed. The crosses of 6 and more against one's own shorter ones, Welch's test, with Holm's correction over all questions about habits as for every finding, at least 10 of each kind, at least 0.1 s a solve. Zero is "as well as the short ones", so nobody hears it for the length alone. That one's own speed is in it only turns lost turns into time; no solution is chosen by it.
- **Which exercise:** the crosses that need an idea (every shortest way has it, `needsIdea`) against the other long ones. Half a turn more names it: "Turn the bottom first" or "One in, one along". Otherwise the one that is taught first. With its exercise passed, the other; with both passed, crosses of 6 as they come.
- Solves are read with where the four edges began (`CoachRow.cross.from`); the table of all 190 080 is made in slices of 12 ms while the coach reads, never during a solve.
- **False ones:** see [07](07-simulated-learners.md), "Long crosses".

## What this does not show

- Nobody has tested whether teaching these ideas makes crosses shorter. The counts say what an idea is worth to somebody who uses it perfectly.
- Sources: the coaches agree on the ideas, but none gives numbers. Speedsolving and the ZZ guide could be read only as search extracts, videos not at all, the FMC tutorials not at all. I found no write-up by a named sub-7 solver besides Zemdegs.
- The ease model decides section 4. If it is wrong about B or half turns, so are the rules. It must not be fitted to one cuber's speed; it could be checked against many people's solves.
- "7 of 10", "12 tries", "8 stops", "6 tries" are rules of thumb.

## Sources

- Speedcube Lab, [cross guide](https://speedcubelab.com/cross-guide) [D] · Speedcubing.org, [cross improvement](https://speedcubing.org/pages/cross-improvement-guide) [D, shop] · The Cubing Ape, [efficient cross](https://thecubingape.wordpress.com/2021/08/06/most-important-tips-and-tricks-for-an-efficient-cross/) [D] · cubessolver.com, [under 8 moves](https://www.cubessolver.com/blog/build-efficient-cross-under-8-moves) [D]
- Zemdegs, [25 extended cross examples](https://www.cubeskills.com/blog/25-extended-cross-examples), [turning speed](https://www.cubeskills.com/blog/improving-turning-speed) [C]
- J Perm, [advanced cross](https://jperm.net/3x3/cfop/cross) [C]; somebody's [notes on his cross video](http://genevacubing.blogspot.com/2017/05/back-to-cfop-cross-tips.html) [D]
- Cubefreak, [cross](https://cubefreak.net/speed/cfop/cross.php) [C/D] · Vandenbergh, [cross study](https://cubezone.be/crossstudy.html) [A] · Naimoli, [cross plus one](https://naimoli.com/peter/posts/cross-plus-one/) [D, one person]
- ZZ method, [EOCross guide](https://www.zzmethod.com/improvement-guide/eocross/eocross-full-guide) [C/D, search extract only]
- Chunks: [PMC3601300](https://pmc.ncbi.nlm.nih.gov/articles/PMC3601300/), [PMC6433800](https://pmc.ncbi.nlm.nih.gov/articles/PMC6433800/) [B, extracts]
- S5: see `01-research.md`
