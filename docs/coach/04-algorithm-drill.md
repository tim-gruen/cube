# The algorithm drill

What `pages/TrainingPage` does and what others can open. The why of each part is in the header comment of its file.

## Rules it follows

- **Any hold.** Every turn is lettered for the holder on its way in, and the front side is found from the turns (`logic/algDrill/hold`). The drawn cube is painted for that hold. The colour on the bottom is the one chosen in the cross trainer (`services/holdColour`), white unless changed.
- **Many tries, not one.** A turn is named as the weak one only after 8 tries, and when at least 3 slips and half of all slips were there (`logic/algDrill/weakTurn`). Tries out of solves are read too (`services/algTurns`), older drill tries have no places and are left out. These limits are rules of thumb.
- **A part is not the algorithm.** Tries of "only these turns" are kept as trainer attempts (`alg-part`). They change no average. They count for a block about an algorithm that goes wrong (`fix:`, spec `parts`), which begins with them, and for no block that is about its time.
- **The last turn.** Up to 0.4 s before it counts as one go (`FLOW_MS`), also a rule of thumb.

## Opening it (`services/drillNav`)

| Call | Opens | Counted by (`logic/algDrill/tries`) |
|---|---|---|
| `openDrill({ group, caseName })` | the whole algorithm | the algorithm's own times, as before |
| `openAlgPart(group, caseName, subgroup?)` | first the weak turns, 10 without a slip, then the whole; without a known weak turn the whole | `partTries(attempts, since, group, caseName)` |
| `openLastTurn(block?)` | any PLL and the U turn after it | `lastTurnTries(attempts, since)` |
| `openAlikes(kind, cases?, block?)` | cases that look alike, mixed; without `cases` the set the user's solves speak for | `alikeTries(attempts, since, kind, names?)` |
| `openTurns(sequence?, block?)` | a few turns for the fingers alone (`components/turning/TurnDrill`, `09-turning.md`) | attempts of type `turns` with that `caseName` |

Coach's blocks that open these: `fix:pll:T` (part, then whole), `last-turn`, `alike:pll:Ja+Jb`, `turns:R U2 R'`. `block` is the id of such a block: its line is shown on the page. The counters give `{ done, passed }`; the repeat of a case that went wrong is not counted. Every try is saved once and calls `coachProgressChanged()`.
