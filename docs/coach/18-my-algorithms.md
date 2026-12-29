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

Eight turns and more that agree in each one are no accident; a pair of three is. It stays until another one is the habit. Turns seen once in no set are "something else". Never chosen: a pair that needs another slot to be open, and two last layer algorithms in a row:

- **In two steps** on purpose (a bundled algorithm that leaves only the corners of the OLL, or only the edges of the PLL, then the rest): shown while the case has no way in one.
- **Gone wrong**: any other way over another case, such as an algorithm misremembered and then what was left. It is a mistake however often it came the same way, and not listed. With nothing else to show, the row has the set's algorithm and says so.

Written it is the set's writing nearest to how it was held. Only if it was held three times the same way, at least three letters from each of the set's, or is in no set, it is added as it was held. An added one is simulated first: it has to solve that case and touch nothing else.

## By hand and by itself

`defaults` in the storage of a set is what was chosen by hand, `auto` what the solves show. By hand always wins, also when it is the built-in default (`AlgorithmCase.byHand`: whoever sets a default for the user sets it). Additions have ids with `m-`; one the user rewrites becomes the user's own (`u-`). What the solves do not show any more is taken back, so that nothing depends on what was found on the way. The switch in the view takes all of it back; what was drilled stays.

Two computers with the same solves come to the same: the solves are gone through by date, nothing asks what was chosen before, and how a solve was held is read without the app's own choices (`solveCases` `algsOf`). The choices themselves are not merged, each computer works them out.

## What they cost

`logic/myAlgs/costs` puts the report of `logic/algReport` beside each case: usual time, fair time, how often it went wrong; a pair's four slots together. A part is only marked when the report calls it likely or clear and the case came up at least 4 times (ours). The order is by the ms a solve of the marked parts, then by the whole estimate, so it is not the order of `scripts/alg-report.ts`; the numbers are the same. The three dearest stand on top with one sentence and one drill, which begins at the turn it goes wrong at if that is known: from slips, or, where another algorithm was turned, the first turn that is not the right one's.

A solve's executions are read in slices between the solves and kept in IndexedDB; they are read again when the algorithms of its OLL or PLL change. The report (a second) runs in a worker, only while the page is open, and is stopped when a clock starts. **Whoever changes what `logic/algReport` says raises `COST_VERSION` in `services/myAlgs.ts`**, or old readings stay.

## Limits

- Advanced F2L has no cost: the report names those cases by the slot on the cube, this list by the slot in the hands.

- The newest 2,000 solves.
- An algorithm that was added by hand on one computer only is "in the set" there and not elsewhere, so there it can be chosen after fewer times.
- `solveCases` can name the case after a piece was taken out in the middle of a turn that had the cross apart. Such pairs are left out here.
