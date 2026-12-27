# The algorithm drill

What `pages/TrainingPage` does and what others can open. The why of each part is in the header comment of its file.

## Rules it follows

- **Any hold.** Every turn is lettered for the holder on its way in, and the front side is found from the turns (`logic/algDrill/hold`). The drawn cube is painted for that hold. The colour on the bottom is the one chosen in the cross trainer (`services/holdColour`), white unless changed.
- **Many tries, not one.** A turn is named as the weak one only after 8 tries, and when at least 3 slips and half of all slips were there (`logic/algDrill/weakTurn`). Tries out of solves are read too (`services/algTurns`), older drill tries have no places and are left out. These limits are rules of thumb.
- **A part is not the algorithm.** Tries of "only these turns" are kept as trainer attempts (`alg-part`). They change no average. They count for a block about an algorithm that goes wrong (`fix:`, spec `parts`), which begins with them, and for no block that is about its time.
- **The last turn.** Up to 0.4 s before it counts as one go (`FLOW_MS`), also a rule of thumb.
- **Slow is not wrong.** `logic/algDrill/slowTurn` compares the usual time of each turn with the user's usual turn in the same algorithm. It speaks from 5 tries without a mistake on, and only when the turn was slow in 60 % of them. The drill's own tries come first; with fewer than 5 the solves are added. Why it is slow is not in the data and is not claimed.
- **Seeing is judged by the look.** The large number is the time until the first turn of the algorithm, and only that and the right algorithm decide "Passed" or "Not passed". Turning the top first is part of looking.
- **Without the mouse.** The bottom face four times the same way: only the turns named, and back to the whole algorithm. Without such turns the algorithm begins again.
- **Straight on.** Turns that come before the next algorithm is on the screen are kept and belong to it (`hooks/usePendingMoveBuffer`).
- **Learning a case.** Three clean readings, then the turns are hidden; after a mistake they are shown once (`logic/coach/lessons`).
- **Two algorithms compared.** Tries carry `versus` and `at`; they count for each algorithm like any other (`logic/algDrill/compare`).
- **The picture is gone after a try** until the top is turned, so nobody looks ahead on the clock's time.

## Opening it (`services/drillNav`)

| Call | Opens | Counted by (`logic/algDrill/tries`) |
|---|---|---|
| `openDrill({ group, caseName })` | the whole algorithm | the algorithm's own times, as before |
| `openAlgPart(group, caseName, subgroup?)` | first the weak turns, 10 without a slip, then the whole; without a known weak turn the whole | `partTries(attempts, since, group, caseName)` |
| `openLastTurn(block?)` | any PLL and the U turn after it | `lastTurnTries(attempts, since)` |
| `openAlikes(kind, cases?, block?)` | cases that look alike, mixed; without `cases` the set the user's solves speak for | `alikeTries(attempts, since, kind, names?)` |
| `openTurns(sequence?, block?)` | a few turns for the fingers alone (`components/turning/TurnDrill`, `09-turning.md`) | attempts of type `turns` with that `caseName` |
| `openSee(kind, block?)` | all cases from two sides, those seen late or confused more often | attempts of type `ll-see` |
| `openFlow(block?, into?)` | the last pair, then the OLL, without a stop; `into: "pll"`: the OLL, then the PLL | attempts of type `ll-flow`, `ll-flow-pll` |

Coach's blocks that open these: `recog:oll`, `recog:pll` (20 cases), `ll-flow` and `ll-flow:pll` (12, later 18), `learn:pll:Ga` (12, later 8 from memory), `fix:pll:T` (part, then whole), `last-turn`, `alike:pll:Ja+Jb`, `turns:R U2 R'`. `block` is the id of such a block: its line is shown on the page. The counters give `{ done, passed }`; the repeat of a case that went wrong is not counted. Every try is saved once and calls `coachProgressChanged()`.

## Long algorithms in the F2L sets

The sets hold 1,703 F2L algorithms, about ten for each case and slot. 340 of them, in 75 of the 164 cases and slots, are marked "11 turns, 7 are enough" where one is chosen (the case dialog, the case times): another of the same case saves 2 turns or more AND is easier to turn by the general model (`f2lPatterns/long`, the measure of `good.clearlyBetter`). None of them is what the app shows for its case. The coach never opens a drill with one, even where it was chosen; the choice itself stays. A longer one that is as easy, or that many use, is not marked.
