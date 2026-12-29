# (ANOTHER) Cube trainer

A speedcubing training app built around **Bluetooth smart cubes**: every
physical turn of your cube is tracked live, so scrambles verify themselves,
timers start and stop on their own, method stages and algorithm cases are
recognised as you solve, and the trainers can tell you — exactly — how many
moves you used versus the optimal solution.

Runs entirely in the browser at **[cubetrainer.cc](https://cubetrainer.cc)**.
No backend, no accounts — everything is stored locally in your browser
(and, only if you connect one, in a private GitHub repository of your own:
[how](docs/coach/16-data.md)).

## Pages

| Page | What it does |
|---|---|
| **Solve** | Timed speedsolves: random-state scrambles (one is always ready), live scramble tracking with wrong-move repair and turn arrows, automatic start / stop, CFOP / Roux / LBL stage detection, a per-stage recognition / execution breakdown with a 3D replay — the **case** each stage started from (F2L pair, OLL, PLL, CMLL), one click from its algorithms, and your cross against the optimal one — one click from practising that exact cross. Sessions, statistics, share links. |
| **More → Algorithms** | Algorithm sets (F2L, OLL, PLL, CMLL, COLL, ZBLL, VLS, … and your own): execute cases on the cube, times per algorithm, learning status. Built-in sets are fixed — add your own algorithms to their cases, pick the default, hide cases you don't use, or duplicate a set as your own (fully editable). |
| **Cross** and **More → Steps** | Step trainers with **known-optimal scrambles** (below), scrambled on your cube or shown on the screen only (*Options*; the time to your first turn is measured). |
| **More → Blindfolded** | Old Pochmann blindfolded: letter schemes (Speffz, ruwix), memo from the cube, execution followed letter by letter, letters read aloud. |
| **More → Time attack** | Every case of a set in one timed run. |
| **More → Versus** | Two smart cubes, one scramble, 3-2-1 and race. |
| **More → Analyze a scramble** | A scramble through CFOP, Roux and ZZ, step by step (optimal cross / blocks, pairs, last-layer cases), each playable on the 3D cube — also opened from any of your solves. |
| **More → My cases** | My algorithms: the algorithm you use for each F2L, OLL and PLL case, read from your solves, with how often, what else you did and the cases you have never had. The app then uses yours everywhere, unless you chose another one yourself. Times, per case: how often it came up in your solves and how fast you solved it, your drill times, your recognition times. Each case opens its algorithms with their stats — ⚡ the fastest, 🏆 the most consistent — and a Drill button. |
| **More → Academy** | Guides to learn solving, from the first layer to F2L. |
| **Settings** (gear) | Backup (save, add, restore), your data on GitHub and across computers, cube look (skins, stickers, finish, a logo of your own), your smart cubes each with its own settings, turn arrows. |
| **Check the cube** (gear) | Measures where a late turn comes from: the cube, the radio or the app. Also the raw turns and the gyroscope. |

### Steps — the step trainers

Every scramble is generated so that the trained target has an **exactly
known optimal solution length**. You solve on the physical cube; the app
detects completion the instant the target is reached, stops the timer, and
tells you `your moves / optimal` — with a hint (the first move of an optimal
solution from where you are now) and the optimal solutions afterwards.

| Family | Steps | Optimal lengths |
|---|---|---|
| **Cross** (XXCross and Pair: Steps, F2L) | Cross · Cross + first pair · Cross + two pairs · XCross · XXCross · Pair | 1–8 · 1–8 (the cross) · 1–8 (the cross) · 2–10 · 3–10 · 1–9 |
| **F2L** | Slots (random F2L, the other slots solved or free) | — |
| **LL** | OLL · PLL (by case group, random AUF) | — |
| **Roux** | FS · FB · FB+DR · SS · SB last slot · CMLL · EOLR · LSE | 2–6 · 3–8 · 2–7 · 3–10 · 2–9 · — · 3–10 · 3–12 |
| **ZZ** | EOLine · EOCross · Block | 2–9 · 3–10 · 3–10 |

Any colour down (colour neutral), and the exact same case again: with the
button, or by turning the bottom face four times after an attempt.

**One hold.** The line above the scramble says how to hold the cube
("Yellow on top, green in front"). The letters and the cube on screen are
always for that hold. You can scramble white on top instead (*Options*);
then the page says when to turn the cube over.

**Plan first** (crosses): the time runs from your first turn, and you pass
when the cross is at most one move over optimal without a pause of more than
0.5 s. Both limits, and a time limit for planning, are in *Options*. Giving
up after the first turn counts as not passed. *Free* only times you.

**Cross + first pair** trains the step from one to the other: the attempt
runs until the cross and any one pair are done. The cross has to pass as
above, and the pair has to start in time. The wait counts from the last turn
of the cross to the first turn of the pair. Turning the top to look around is
not a start, and neither is a turn you take back; one top turn that runs on
into the pair is. The limit begins at your usual wait in your last solves
(1 s without any) and gets shorter as you pass, down to 0.5 s, or you set it
in *Options*. An xcross passes. The full rule is in
`src/logic/crossTraining/firstPair.ts`.

**Cross + two pairs** goes one pair further: plan the cross and the first
pair, and know where the second one is. The second pair has a wait of its
own, counted from the end of the first, with its own limit from your solves.

**Solves for the cross** are whole timed solves whose scramble has a cross of
the length you choose (1 to 8, a range, or mixed) on your colour, with no
limit to plan. *Options → Solves for the cross* on the Solve page, or *Solve
to the end* at the cross trainer; a line above the scramble says it is on
and takes you back. Afterwards you see your cross against the shortest one
and the stop before the first pair. These solves are marked, and count in no
average, best, goal or cross trend; their F2L, OLL and PLL cases, algorithms
and mistakes after the cross do count. The rule for every reader is `caseSolves` beside
`coachSolves` in `src/services/coachData.ts`.

**Difficulty**: *Adapts to you* starts at 5 moves and goes on after 8 passes
in 10, back after 6 misses; after 7 moves come mixed lengths, then 15, 10
and 8 seconds to plan. *Mixed, like real solves* draws the lengths as often
as they come up in real scrambles (`scripts/cross-length-distribution.ts`).
Or always one length.

The next scramble is generated **from wherever your cube is** — there is
no re-solving between attempts. For the cross, alone or with pairs, it takes
9 to 11 turns instead of 20. The cross is still drawn at random from all of
its length, and taking the scramble back is never a shortest way. Only a cube
that is not mixed (a solved one) needs a full scramble first. The numbers:
`scripts/short-scrambles.ts`. If the cube disconnects, the case is kept
for when it is back. *Mark as solved* recovers from any
tracking drift.

**Without the mouse:** turn the bottom face four times the same way. While you
plan it shows the first move, and four more turns a solution. Once you have
started, you give up. After an attempt it brings the same case back.

**What stands out:** one attempt says little, so after it you only see passed
or not, and why; a better way is one press away. After every tenth, and
whenever you ask below, the page looks at your last 60: which crosses cost
extra moves or a stop, where the stops come, whether planning longer pays. It
says at most two things, each with how to practise it, and nothing when nothing
is clear (`src/logic/crossTraining/habits.ts`).

**Review an attempt:** press *Step through it* or *Look at this attempt*
(under *Details*) in its summary, or the play button in the list of
attempts. It opens on the answer: one sentence on what to do differently,
your moves with the one where the ways part marked, and the player at the
start of the better way. For the cross that is the way a coach would pick,
easy to turn and close to yours; for the other steps the shortest way on.
Go through it with *Next* and *Back*, or do it on the cube with *Follow on my
cube*, which leads you to the case first and checks every turn. Click one of
your own moves for the shortest way on from there. Your attempt as you turned
it, with its pauses (and cube rotations, when the gyroscope recorded them),
is under the player's *Options*; *Retry this case* brings the case back.
After *Cross + first pair* the review is about the cross. Attempts from
before cases were saved cannot be reviewed.

## Requirements

- A browser with **Web Bluetooth**: Chrome, Edge or Opera (desktop or
  Android). Firefox and Safari don't support Web Bluetooth.
- A supported smart cube: **GAN, MoYu, QiYi, GoCube / Rubik's Connected,
  Giiker** and compatible (see smartcube-web-bluetooth below).

The app also works without a cube — browsing and drilling algorithms on the
screen, step cases on the screen, analysing scrambles — but the live tracking is the
point.

## Running

With [Bun](https://bun.sh):

```sh
bun install
bun run dev        # dev server at http://localhost:5173
bun test           # unit tests
bun run build      # type-check + production build into dist/
bun run preview    # serve the production build
```

Pushes to `main` are tested, built and deployed to GitHub Pages
(`.github/workflows/ci.yml`).

First use: open the app in Chrome / Edge, press **Cube** (top right), pick
your cube in the Bluetooth chooser, and make sure the cube is **solved**
(or press *Mark as solved*). The solver builds its tables on first use (in a
worker; the trainers' tables are kept in IndexedDB) — the first case of a
kind can take a few seconds.

## Credits & prior art

- **[cubecore](https://github.com/wodzik/cubecore)**
  ([`@wodzik/cubecore`](https://www.npmjs.com/package/@wodzik/cubecore),
  MPL-2.0) — the cube library the app is built on: state and notation,
  method stages and case recognition, the solvers behind scrambles,
  trainers and analysis, smart-cube sessions, the 3D cube, skins and
  pictures, the player.
- **[smartcube-web-bluetooth](https://github.com/poliva/smartcube-web-bluetooth)**
  by Pau Oliva and Andy Fedotov (MIT) — the Bluetooth protocols of the
  supported cubes (inside cubecore) and the GAN smart timer.
- **[cubing.js](https://js.cubing.net/)** by Lucas Garron and Tom Rokicki —
  earlier versions ran the 3D cube, the notation and the solve-stage
  detection on it; all of that is cubecore's now.
- **[RubiksSolverDemo](https://github.com/or18/RubiksSolverDemo)** by or18
  and **[roux-trainers](https://github.com/onionhoney/roux-trainers)** by
  onionhoney — the ideas of the CFOP and Roux case trainers (exact-depth
  scrambles). Earlier versions bundled their GPL-3.0 engines; the trainers
  now run on cubecore's own solver.
- **[speedcubedb.com](https://speedcubedb.com)** — the case numbering,
  names and groups (F2L, OLL, PLL, CMLL).
- **[csTimer](https://cstimer.net/)** — long-time inspiration for timer UX
  and statistics conventions.
- Also: React, Vite, Tailwind CSS, Recharts, lucide icons, dnd kit.

## License

**GPL-3.0** — see [LICENSE](./LICENSE). If you change the app and share it
(a fork, a hosted copy), share its source under the same licence.

That's a choice, not something a dependency requires: the GPL-3.0 engines
earlier versions bundled are gone, and everything the app uses now is
MIT / ISC / Apache-2.0 / MPL-2.0 (cubecore).

"Rubik's Cube" is a trademark of its respective owner, as are the smart
cube brands named here; this project is not affiliated with or endorsed by
any of them.
