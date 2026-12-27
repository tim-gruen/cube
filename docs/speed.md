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

## The first turn, Solve against Cross

```
bun scripts/first-turn.ts         about 3 minutes; `--no-build=<folder>` as above, `--fast` with the graphics card
```

It fails when Solve shows the first turn of a scramble (or its last one, or the
first of the solve) later than Cross does. It draws without the graphics card on
purpose. December 2026, the longest time without a new picture, before and after
hidden cubes were no longer drawn (`services/hiddenCubes`):

| Turn | Solve before | Solve after | Cross |
| --- | --- | --- | --- |
| first of the scramble, after a result | 2,715 ms | 47 ms | 49–56 ms |
| last of the solve | 2,765 ms | 25 ms | 54 ms |

With this computer's graphics card there is no difference to be seen, before or after.

## Rules learned here

- Measure with the list of solves **open**. Twice something was slow only then.
- Nothing on the Solve page is drawn again at every turn.
- A cube that is mounted but hidden must not be drawn: the browser does not slow
  that down, and the next view waits for all of it.
- What grows with the number of solves (chart, statistics) comes a step after
  the next scramble (`useDeferredValue`), never before it.

## Reading the stored F2Ls anew

After an update that reads F2Ls differently (`ROW_VERSION`), the newest 120 tries
and 250 solves are read once more, however many are stored. December 2026,
made-up solves without a gyroscope, production build, all four pages that use it
(Solve, Coach, Lookahead, F2L patterns). "Before" is the reading on the page.

| Stored solves | Before: total | longest block by it | In the worker: total | longest block by it |
| --- | --- | --- | --- | --- |
| 300 | 3.5–4.3 s | 65–103 ms | 2.4–4.5 s | 2–8 ms |
| 1,000 | 4.2–4.9 s | 84–111 ms | 3.4–5.3 s | 3–8 ms |
| 5,000 | 4.5–5.3 s | 115–131 ms | 4.3–6.9 s | 3–8 ms |
| 300, processor 6 times slower | 15–41 s | 655–901 ms | 4–9 s | 29–48 ms |
| 1,000, 6 times slower | 38–48 s | 817–1,495 ms | 5–9 s | 9–58 ms |
| 5,000, 6 times slower | 39–48 s | 838–1,238 ms | 3–9 s | 23–69 ms |

The slowing may not reach the worker, so its totals there are too kind; the
blocks are the page's own. What is left beside it is the plan of the day, made
once a day whether or not anything is read anew: 57–134 ms, 250–720 ms slowed.
