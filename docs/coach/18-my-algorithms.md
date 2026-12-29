# My algorithms

The app reads from the recorded solves which algorithm is used for every F2L, OLL and PLL case, shows it (My cases, first view) and makes it the case's algorithm in the sets, so that drills, hints and "follow on the cube" show what is really turned. Engine: `src/logic/myAlgs`, pure. Service: `src/services/myAlgs.ts`. The result as a table: `bun scripts/my-algs.ts` (`--raw=5` prints the turns under each case).

## What counts as the same algorithm

The turns of the sides against the core, as the cube reports them: undone slips taken out, quarters joined, turns of the top around it left off, the last layer from any of its four sides, a pair with its slot at the front right (`turns.ts`). So `r U R'` and `L x U R'` are one, and two algorithms that only end the same are two. The app's own matching (`solveCases` `done`) goes by the effect and could not tell those apart.

A pair belongs to the slot it was in **as the algorithm begins**, in the hands. That is how the sets are named, so what is written there does what it says, also with a turn of the cube in the middle. Without the gyroscope the slot is not known: such pairs are counted, but belong to no line.

## When it is a habit

Two thirds of the last six times, and at least

| | in the set | not in the set |
|---|---|---|
| OLL, PLL | 2 | 3, without a slip |
| F2L | 3 | 3, without a slip |

Eight turns and more that agree in each one are no accident; a pair of three is. It stays until another one is the habit. Turns seen once in no set are "something else". Never chosen: two last layer algorithms in a row (learning the case in one is the better advice), and a pair that needs another slot to be open.

Written it is the set's writing nearest to how it was held. Only if it was held three times the same way, at least three letters from each of the set's, or is in no set, it is added as it was held. An added one is simulated first: it has to solve that case and touch nothing else.

## By hand and by itself

`defaults` in the storage of a set is what was chosen by hand, `auto` what the solves show. By hand always wins, also when it is the built-in default (`AlgorithmCase.byHand`: whoever sets a default for the user sets it). Additions have ids with `m-`. The switch in the view takes all of it back; what was drilled stays.

Two computers with the same solves come to the same: the solves are gone through by date, nothing asks what was chosen before, and how a solve was held is read without the app's own choices (`solveCases` `algsOf`). The choices themselves are not merged, each computer works them out.

## Limits

- The newest 2,000 solves.
- An algorithm that was added by hand on one computer only is "in the set" there and not elsewhere, so there it can be chosen after fewer times.
- `solveCases` can name the case after a piece was taken out in the middle of a turn that had the cross apart. Such pairs are left out here.
