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
| `momentsFor(weakness, { solves?, signal? })` | One weakness on 2 or 3 of the newest solves (30 are looked through, 10 for the cross), newest first, the dearest moment of each. Fewer than two: `[]`, one is an accident. Also `[]` for a weakness with nothing to look at (an algorithm turned slowly, stopping the timer) |
| `solveToLookAt(weakness, signal?)` | The one of the newest 30 solves that shows it best, with 2 or 3 stops; null: none |
| `lookAt(record)` | The dearest stops of this solve, at most 3 |
| `sideBySide(record)` | The whole solve and an example for its scramble, step by step |
| `choiceMoments(examples)` | Pairs that were passed over, from the F2L patterns |

A `Moment` has `title` ("Here you took front right. Back left was ready."), `text` (the reason), `show` (the better turns) and `own` (the user's), the position (`state`, `frameId`), and `solveId`, `at`, `timeMs`. Turns are lettered as the cube was held then.

| Component (`components/example/Look`) | Shows |
|---|---|
| `<Moments moments />` | One line a solve, and one button that opens them on the cube, one at a time. The caller puts the heading and passes `className` if this is the page's main button |
| `<LookTogether weakness />` | "Look at one of your solves together": the coach picks the solve. On the Coach page |
| `<LookAtSolve record />` | "Go through this solve". In the analysis of a solve |
| `<LookAtChoices examples />` | "See it in your own F2Ls". On the F2L patterns page, under the pattern about pair choice |

The dialog and the cube load on the first click. The example itself (cross table and search, 0.1 to 0.5 s) is worked out in a worker of its own. Reading solves goes in slices of 10 ms on the page. The first call reads the algorithms used in the newest 120 solves, about a second on a cold start.

## The moments

| Kind | Said when | Shows |
|---|---|---|
| `choice` | A clearly easier pair was there (below) | The easy pair, and the own one |
| `way` | The pair took at least 2 turns more than a good solution and is clearly worse (`f2lPatterns/good`) | The good way, and the own one |
| `wait` | At least 0.9 s before a pair | The turns **before** the stop, with only the pair's two pieces in colour. That is when to look for them |
| `cross` | At least 2 turns more than the easiest cross | That cross, and the own one |
| `oll`, `pll` | A look of at least 1.1 s | The case, and the algorithm really used for it |

They are ranked by about what they cost: a turn as 0.18 s, a wait as what it was above 0.4 s. A wait for a pair whose pieces could not be seen counts less. These limits are rules of thumb. The ranking picks what to look at; it is never shown as a number.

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

`logic/example/`: `choice` and `choiceHabit` (which pair), `pieces`, `ways`, `solve`, `solver` (the example), `stops` (moments), `side` (side by side). `services/exampleSolve` with its worker. `components/example/`: `Look` (ways in), `LookDialog`, `StopView`, `WholeSolve`.
