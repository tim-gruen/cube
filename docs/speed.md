# Is the site fast enough?

`scripts/speed.ts` measures it the way the site is really used: a long history,
the list and the chart open, both cube views, the gyroscope at 40 a second, a
turn every 170 ms and every 80 ms, the next scramble straight after a solve.

```
bun scripts/speed.ts              1,000 solves, everything (about 8 minutes)
bun scripts/speed.ts 5000 --short 5,000 solves, one round
```

It builds the site into a temporary folder, starts a browser that is on the
machine already (Playwright's Chromium, Chrome or Edge; `BROWSER_PATH` names
another), and makes up its solves. Nothing of yours is read or sent.

| Option | |
| --- | --- |
| `--only=solve,cross` | parts: `solve` `cross` `lookahead` `coach` `drill` `others` `pages` |
| `--short` | one round, not several |
| `--plain` | everything closed, as a new user has it |
| `--why`, `--why=80` | under each result, the functions the time went into |
| `--shots=<folder>` | a picture of each page |
| `--no-build=<folder>` | the build of an earlier run (it prints the folder) |
| `--software` | without the graphics card |
| `--headed` | in a window |

## What the numbers say

- **A turn**: from the moment it is made until it is on the screen. The middle
  one may take 50 ms, the slowest in 20 may take 100 ms.
- **Stands still after the last turn**: the longest the page is blocked once an
  attempt is over, when the hands already go on. At most 150 ms.
- **A press** (sorting, opening a solve): 100 ms. **A page**: 1 s.
- **8 rounds through the pages**: memory, elements and listeners before and
  after. They should not grow.

The end names what was slow *every* time, and the exit code is 1 then. Something
slow in one round only is mostly the machine: other programs on the graphics
card stop a page for seconds. Close them, or run it again.
The start and the cube in the analysis of a solve depend most on the graphics card.

## Rules learned here

- Measure with the list of solves **open**. Twice something was slow only then.
- Nothing on the Solve page is drawn again at every turn.
- What grows with the number of solves (chart, statistics) comes a step after
  the next scramble (`useDeferredValue`), never before it.
