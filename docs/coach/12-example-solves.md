# Example solves, and looking at a solve together

What it is for: a coach says "here you took front right; back left was ready", shows it on the cube, and says why. The advice is about decisions, given as turns with a reason (06, sections 1 and 2.9). This page says how it is made, what other pages can use, and how sure it is.

## For other pages

Everything is asked for by the page, on a click or while the hands are at rest. Nothing runs by itself, nothing is stored. **Never call it while a solve is timed**; pass a signal and abort it when a solve begins.

```ts
import { momentsFor } from "../services/exampleSolve";
import { Moments } from "../components/example/Look";

// a stored plan block fits as it is: { how, part }
const moments = await momentsFor({ how: howOf(block), part: block.part }, { solves: 3, signal });
// []: the newest solves do not show it. Then say nothing; there is no "no example found".
<Moments moments={moments} />
```

| Function (`services/exampleSolve`) | Gives |
|---|---|
| `momentsFor(weakness, { solves?, signal? })` | One weakness on 2 or 3 of the newest solves (30 are looked through, 10 for the length of the cross), newest first, the dearest moment of each. Fewer than two: `[]`, one is an accident. Also `[]` for a weakness with nothing to look at; `hasMoments` (`logic/example/wanted`, light) tells that before asking |
| `goodSolve(signal?)` | Something that went well in one of the newest 5 solves, and why; null: nothing, so say nothing |
| `lookAt(record, takeaway?)` | At most 3 stops of this solve: the sentence its analysis opens with first, then the dearest, and what went well if that was rare |
| `sideBySide(record)` | The whole solve and an example for its scramble, step by step |
| `demoFor(solve or drill try)` | That F2L at the user's own speed without the stops (below); null: it cannot be shown |
| `choiceMoments(examples)` | Pairs that were passed over, from the F2L patterns |

A `Moment` has `title` ("Here you took front right. Back left was ready."), `text` (the reason), `show` (the better turns) and `own` (the user's), the position (`state`, `frameId`), and `solveId`, `at`, `timeMs`. Turns are lettered as the cube was held then.

| Component (`components/example/Look`) | Shows |
|---|---|
| `<Moments moments />` | One line a solve, and one button that opens them on the cube, one at a time. The caller puts the heading and passes `className` if this is the page's main button |
| `<LookTogether weakness />` | "Go through it in your solves": today's subject in up to three of the newest solves. No button for a subject without moments. On the Coach page, under "Your patterns" |
| `<LookAtSolve record takeaway />` | "Go through this solve". The one main button of an analysis |
| `<LookAtChoices examples />` | "Go through F2Ls of yours". On the F2L patterns page, under the pattern about pair choice |
| `<WithoutStops of />` (`components/example/WithoutStops`) | "See it without the stops". After a miss in the lookahead drill, under a moment about a wait, and beside the whole solve |
| `<GoThrough moments follow onClose />` | The same dialog at once, without a list or a click before it; `follow`: beginning on the cube in the hand. The opening of a session ([13](13-session.md)), which also says what `goodSolve` found when nothing is proven to have got better |

All of them open the same dialog with the same words: moment 1 of 3, next moment, the whole solve. In the analysis "Show me" is gone where "Go through this solve" is there: the replay beside it stands at the place already, and the first moment says and shows the same thing with a better way. A solve that cannot be gone through (another method, a shared one) keeps "Show me".

**Without a mouse.** "Follow on my cube" follows the way on show, and then goes on by itself: a way turned to its end brings the next moment 1.2 s later, the bottom face turned four times the same way (`crossTraining/retryGesture`) goes on without it, also in the middle. After the last one the whole solve, or the page, is back. The steps of the example follow each other the same way, and need no setting up. Before a moment the cube has to be brought to its position, about 20 turns. (`FollowOnCube` with `next` and `about`.)

The dialog and the cube load on the first click. The example itself (cross table and search, 0.1 to 0.5 s) is worked out in a worker of its own. Reading solves goes in slices of 10 ms on the page. The first call reads the algorithms used in the newest 120 solves, about a second on a cold start.

## The moments

| Kind | Said when | Shows |
|---|---|---|
| `choice` | A clearly easier pair was there (below) | The easy pair, and the own one |
| `way` | The pair took at least 2 turns more than a good solution and is clearly worse (`f2lPatterns/good`) | The good way, and the own one |
| `wait` | At least 0.9 s before a pair | The turns **before** the stop, with only the pair's two pieces in colour. That is when to look for them |
| `wait`, first pair | At least 0.9 s after the cross | The cross, and where the pair's corner went through its turns: which moved it, and since when it lay still. The edge, when the corner ended in its slot |
| `cross-stop` | A gap of at least 0.7 s inside the cross (the longest) | Which edge came next, with which turns, and where it lay before the first turn. The cross in parts: up to the stop, that edge, the rest |
| `cross` | At least 2 turns more than the easiest cross | That cross with the idea how to see it (`crossTraining/ideas`, checked over all crosses), and the own one. Without an idea it counts for less |
| `before-oll` | A look of at least 1.1 s at the OLL, where the subject is seeing it while the last pair goes in | The last pair with only the top in colour, and what its edges are then |
| `oll`, `pll` | A look of at least 1.1 s, turning the top to look included | What tells the case from the side it was held (`recognition/cues`), and the algorithm really used for it |
| `last` | At least 0.7 s before the last U turn | The sticker that told it before the PLL (`recognition/lastTurn`). Only where that sticker names the very turn that was made |
| `own` | The analysis opens with something that has no moment of its own (a slip, a stop inside an algorithm) | That step as it was turned, the place marked, and the way to repeat |

For the day's subject 0.7 of a limit is enough, but a moment has to have cost 0.35 s. A subject only ever shows its own kinds; a slip, or an algorithm turned slowly, has none.

They are ranked by about what they cost: a turn as 0.18 s, a wait as what it was above 0.4 s. A wait for a pair whose pieces could not be seen counts less. These limits are rules of thumb. The ranking picks what to look at; it is never shown as a number.

## What went well

`praise.ts`, by the same measures the other way round. Two things are praised: an F2L without a stop (no gap over 0.6 s, and faster than usual) and a first pair at once (within 0.5 s of a cross without a stop). Both only if at most a tenth of the 30 newest solves were as good, and only with a reason: something that was **different from usual** in it (turned slower inside the pairs, no turn of the whole cube, every pair on top since the one before it began, 5 turns fewer), or the corner that lay still for the last two turns of the cross. No reason, no praise. So it comes in about one solve of ten, and says what can be repeated. The reasons are what was different, not proof of a cause; that saying so makes anyone faster is a rule of thumb.

## Without the stops

What looking ahead looks like, on the F2L the user just did (14, section 4). `logic/example/demo`, `DemoDialog`.

**What is shown.** The user's own turns, if no pair was a detour and they are at most 30. Else their own order, and from the first detour on the usual way for each pair; else, if that takes over 4 turns more than the example, the example's pairs. The page says which. Each turn takes what a turn inside the pairs took them (the median), and there is no stop between pairs.

**When the next pair lights up.** As soon as corner and edge are joined and stay so, and at the latest three turns before the pair is in: whoever turns an insert no longer looks at it. From then the pair going in is grey. Only ever one pair is in colour, so the colour is the path of the eyes. One sentence says so.

**Can it be followed?** At the own speed of somebody fast hardly. Three turns are 0.45 s at 150 ms a turn. So it begins at the fastest speed that leaves 0.7 s to see the next pair (rule of thumb), never above the own one, and says so. For 150 ms a turn that is 60 %. Six speeds from 30 % to 125 %, and step by step. It never starts by itself.

**What is behind the cube.** Tried on the screen, with stills at every light and a recording at full speed:

| Way | What was seen |
|---|---|
| Small second cube in the corner | Too small and too far away to look there and back within three turns |
| Second cube as big beside it | Clear standing still; the eyes have to choose a cube, and the picture is mirrored |
| Stickers floating behind the cube | Close, but every piece is there twice, and an edge in the slot at the back is a sliver |
| **The better side** | From the front and the right only back left is hidden, from the left only back right. From the better of both, a pair to look for has a piece in that slot in about 15 of 100 cases (120 random scrambles) |

So the whole demonstration is seen from one side, chosen for it, and stands still. Only while the pair to look for has a piece hidden from there too do its stickers float: about every second F2L has such a pair. Faded colours for finished pairs drew the eye as well, so those are one plain grey.

**Now you.** The scramble to the same F2L from wherever the cube is (17 to 21 turns; other last layers made it no shorter), then the F2L, then its stops drawn under those of the first one and of the demonstration. A sentence about a change only after three tries, and only if each of the last two had at least 30 % and 0.5 s less. It also says that an F2L one knows gets faster by itself. The tries are not stored, for that reason. The bottom face four times is always the main button; while turning, it brings the demonstration back.

That watching it helps nobody has measured. It is what coaches do ([C]).

## The example solve

White (or the solve's own cross colour) down. The four easiest crosses from the cross coach; from each, pairs in any order, the three cheapest positions kept after every pair. The cost of a way:

| Part | Weight |
|---|---|
| Ease of the turns, whole-cube turns included (`crossCoach/algEffort`) | 1 |
| Each turn | 0.3 |
| The next pair out of sight when it is due (0 to 2 pieces) | 1.5 a piece |
| Each side turn that moves the next pair's pieces meanwhile | 0.15 |
| A piece stuck in another slot: no algorithm for it | 2 |

It uses the recommended F2L ways, their alternatives, and one trick: a slot that is still free, where it saves at least 2 turns and leaves a plain insert. The last layer: the algorithms the user really does, else those chosen in the sets, else the usual ones. The weights are rules of thumb.

Every pair has one reason, the strongest that is true: a free slot, ready through the pair before, joined, brings up a stuck piece, both on top and shortest, leaves the next one ready.

**Checked** on the cube model with 3,000 random scrambles: all solved.

| | Example, mean | Fast solvers, 4,718 reconstructions (01, S5) | 8 to 15 s solvers (01, S3) |
|---|---|---|---|
| Cross | 6.1 | 6.2 (median 6) | |
| F2L | 24.2 | median 30 | 30.8 to 33.5 |
| Pairs 1 to 4 | 5.5, 5.9, 6.2, 6.6 | about 9, 8, 8, 8 | |
| Last layer | 25.6 | about 25 | |
| Whole-cube turns in F2L | 0.14 a solve | 2 to 3 | |

So it is **shorter than a real solve in F2L**, by about 6 turns, and turns the cube far less. It is made at rest, with time to compare. Searching wider made it worse: with 24 positions kept F2L fell to 21.6 turns, through luck nobody could see coming, so only 3 are kept. It also shows no habit of slots: fast solvers begin at the back right (35 %) and end at the front right (51 %), the example uses all four alike. The page calls it "an example", not "the best", and compares only cross and F2L: which OLL comes is luck.

## Which pair was taken

An easier pair was passed over only when **all** of this is true: both its pieces on top; at most 7 turns; at least 3 fewer than the pair taken, as it was really turned; and the F2L as a whole at least 2 turns longer without it, whichever order the other pairs then go in. The pair taken gets the credit for what it set up. All of it as the cube was held, where the gyroscope knows it. (Without trying every order, 9 of 92 made-up blames were for a choice that was as good.) The page says "ready" for a joined pair or one of at most 4 turns, else "easier", and gives no count for the whole F2L: next to the turns of the two pairs it only confused.

A habit is named (F2L patterns, Coach) only after 20 such pairs, with at least 8 passed over, more than 25 % of them or one kind clearly more than the others (p < 0.01, corrected for all the questions), at least 0.3 turns an F2L, and still there in the newest F2Ls. Kinds: any, those at the back, the joined ones, the whole cube turned instead.

Planted in made-up F2Ls, found in so many of 8 histories, at 60 / 120 / 250 F2Ls: always front slots first 0 / 1 / 8; never the joined pair 1 / 7 / 7; any pair at random 0 / 0 / 5. Nothing planted, or only a taste: 0 false in 24 histories at each size. (Before every order was tried: 1 / 5 / 8, 3 / 7 / 8, 3 / 3 / 7. It takes longer to say so now, and blames nobody whose choice was as good.)

**Do not expect it often.** In made-up F2Ls an easy pair of this kind is there about every second time; the count in `insights/pairChoice.ts` found 14 of 584 pairs passed over. That is why the reasons in the example matter more than the statistic.

**What stays in view** was measured too and is not used: after 98 of 100 pairs at least one other pair can be seen, whichever was taken, even by a solver who picks at random. So the choice rarely decides it, and nothing could be said. The wait before the pair taken instead, and before **the one after it**, are measured; they are only told when clearly longer (p < 0.01).

## Basis

| What | Basis |
|---|---|
| Showing the decision with turns and reason | [C] what coaches do in lessons (06, T1 to T6). That it makes solvers faster nobody has measured |
| The order of pairs by turns, whole-cube turns, open slots in view | [C] (06, 2.9) |
| Turn counts of the example | checked against [B] 01 S3, S5 |
| Weights, limits, USUAL = 25 % | rule of thumb |
| How well a piece is seen in each place | rule of thumb |

Also read, for the reasons only: J Perm, [F2L](https://jperm.net/3x3/cfop/f2l); the ZZF2L [pair choice guide](https://zz-method-docs-git-rouxzzcfop-recons-ericx20s-projects.vercel.app/improvement-guide/zzf2l/pair-choice). No published figure was found for how often good solvers pass over an easier pair.

## Files

`logic/example/`: `choice` and `choiceHabit` (which pair), `pieces`, `ways`, `solve`, `solver` (the example), `stops`, `crossStops`, `lastStops` (moments), `wanted` (which moments show a weakness), `takeawayStop` (the analysis's sentence as the first moment), `praise` (what went well), `side` (side by side), `demo` (without the stops). `services/exampleSolve` with its worker. `components/example/`: `Look` (ways in), `LookDialog`, `StopView`, `WholeSolve`, `WithoutStops`, `DemoDialog`, `useDemoPlayer`.
