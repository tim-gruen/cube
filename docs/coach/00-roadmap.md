# Road to sub-12: roadmap and contracts

Read this before starting any workstream. Also skim `README.md` and `docs/solve-analysis/06-user-feedback.md`.

## The user

- CFOP, about 14.9 average (Dec 2026). Goal: sub-12, then sub-10.
- White cross on the bottom, so **yellow top while solving**. Scrambles are read white top, green front.
- Smart cube with gyroscope, on desktop Chrome. Both hands are on the cube: anything needed between attempts must work without mouse or keyboard, or with one large obvious control.
- Uses only two things: the **Solve timer** (with its per-solve feedback) and the **cross trainer** (Practice → Steps → Cross).
- Complaints: "Scramble as held" is confusing. Solution playback starts at once and is hard to follow, so they pause, jump back and step through it move by move.
- Wants coaching over many solves, not only per solve.

## What gets a 15 s solver to 12 s

Everything we build has to serve one of these, measurably:

1. **Cross planned completely in inspection**, turned without a stop, and later the first pair planned with it (cross+1).
2. **F2L without pauses**: lookahead. This is the largest block of time.
3. **Last layer**: the few OLL / PLL cases that cost the most (time lost × how often they come up), recognition and execution apart.
4. **Consistency**: fewer mistakes and disasters.
5. **Deliberate practice**: a plan that says what to do today, for how long, with a pass mark, and shows whether it worked.

## Product principles

- Say one thing to do next. Evidence second, statistics on request.
- Never claim what the data cannot show. Small samples say so. Rules of thumb are labelled as such.
- Compare with the user's own usual, and with the goal.
- Playback never starts by itself. The start position is shown and the user steps through it.
- Existing visual language: Tailwind classes, `panel`, `btn-secondary`, `--insight-slow` / `--insight-fast`, `stageGroups.ts` colours. Both light and dark. Works at 390 px width too.

## Engineering rules

- React 19, TypeScript, Vite, Bun. `bun test`, `bunx tsc --noEmit -p .` and `bun run build` must pass.
- Logic is pure, in `src/logic`, with tests beside it. Pages are thin. Heavy solver work goes through `services/cubecoreSolver` (a worker).
- Follow the code's own style: a header comment that explains the why. No new runtime dependencies.
- **Never lose user data.** Old records must still load. No destructive migration without a verified copy.
- Nothing may add work to the per-frame render path of a running solve.
- Commit on your own branch, in clear commits. **Never push, never touch `main`, never deploy.** (Pushing `main` deploys, which reloads the user's page in the middle of practice.)
- Stay inside the files you own. If you need a change elsewhere, keep it minimal and list it in your report.
- Never put solve data from outside the repo into a commit.

### Trying it in the browser

`bun run dev -- --port <your port>`. In dev, with no hardware, the page has:
`__nactSimulateConnect()`, `__nactSimulateMove("R")`, `__nactCubeState()`, `__nactSimulateGyro(q)`, `__nactTrainerCase`
(see `src/hooks/useSmartCube.tsx`). Drive it with a headless browser of your own (a Playwright script), not a shared one, because several agents work at once. Use a fresh profile. Stop your server when done.

## Wave 1: workstreams and file ownership

| | Workstream | Owns |
|---|---|---|
| S | Storage | `services/solveStore`, `services/trainerStore`, `services/insightStore`, `services/orientationTracks`, `logic/backupMerge`, new `services/db*`, `main.tsx` boot, the backup part of `SettingsPage` |
| P | Player | new `components/player/*`, `TrainerReview.tsx`, `logic/trainerReview`, `SolveReplay.tsx` |
| X | Cross trainer | `pages/TrainersPage.tsx`, `TrainerSummary.tsx`, `types/trainer.ts`, `logic/trainerCatalog`, new `logic/crossTraining/*` |
| E | Solution coach engine | new `logic/crossCoach/*`, new `services/crossCoach.ts` |
| C | Coach | new `pages/CoachPage.tsx`, `components/coach/*`, `logic/coach/*`, `services/coach*`, `App.tsx` navigation, `WhatToTrain.tsx`, `CaseStatsPage.tsx`, `logic/insights/levels.ts`, `logic/insights/trends.ts` |
| T | Timer | `pages/SolvePage.tsx`, `SolveFeedback.tsx`, `SessionFocusCard.tsx`, `SolveAnalysis.tsx`, `components/analysis/*`, `types/solve.ts`, `logic/insights/verdict.ts`, `facts.ts` |

## Contracts between workstreams

These let the streams work in parallel. Implement them exactly. Streams that consume something not there yet must type against the contract and degrade gracefully without it.

**S, storage.** The synchronous API stays (`getSolves`, `saveSolve`, `getTrainerAttempts`, `saveTrainerAttempt`…), served from memory after boot. It adds `storageReady(): Promise<void>` in `services/db.ts`, awaited once before the app renders.

**E, solution coach** (`services/crossCoach.ts`, types in `logic/crossCoach/types.ts`):

```ts
export interface SolutionStep {
  /** Token range [from, to) in `tokens`. */
  from: number;
  to: number;
  /** "White-red edge in", "White-blue and white-orange in". */
  label: string;
}
export interface CoachedSolution {
  /** Moves as the cube is held (cross on D), one token a move. */
  tokens: string[];
  alg: string;
  moves: number;
  /** Moves above the optimum (0 = optimal). */
  over: number;
  /** Ease of turning: lower is easier. */
  effort: number;
  /** Short reasons: "no B or L moves", "one more move, but all R U F". */
  reasons: string[];
  steps: SolutionStep[];
}
/** The easiest to turn first. Includes solutions up to `slack` (default 1) moves over the optimum. */
export function coachCross(state: State, frame: Frame, options?: { slack?: number; limit?: number; signal?: AbortSignal }): Promise<CoachedSolution[]>;
```

**P, player** (`components/player/StepPlayer.tsx`):

```ts
export interface StepPlayerProps {
  /** Position the moves start from, already in the view's frame. */
  setup: State;
  tokens: string[];
  steps?: SolutionStep[];
  mask?: Mask | null;
  camera?: { latitude: number; longitude: number };
  /** Default false, and nothing in the app passes true for solutions. */
  autoPlay?: boolean;
}
```

and `components/player/FollowOnCube.tsx`: guides the connected smart cube to a case, then through a solution one turn at a time:

```ts
export interface FollowOnCubeProps {
  /** Physical cube state the solution starts from. */
  caseState: State;
  frame: Frame;
  /** The solution as held in `frame`. */
  tokens: string[];
  steps?: SolutionStep[];
  onDone?: () => void;
  onClose: () => void;
}
```

`TrainerReview`'s props stay compatible.

**X and T → C, new optional record fields:**

```ts
// SolveRecord (T): scramble finished → first turn, when it can be measured honestly.
planMs?: number;
// TrainerAttempt (X)
planMs?: number;        // case ready → first turn
execMs?: number;        // first turn → done
longestPauseMs?: number;
trainMode?: "free" | "plan";  // plan: planned first, then turned in one go
passed?: boolean;       // plan mode's pass mark
```

**C → T, X: a practice block** (`logic/coach/types.ts`, `services/coachPlan.ts`):

```ts
export interface PracticeBlock {
  id: string;
  title: string;           // "Cross in one go"
  why: string;             // "Your cross costs 0.5 s more than sub-12 allows"
  /** What is counted, and the pass mark in words. */
  goal: string;
  target: number;          // attempts / solves
  done: number;
  passed: number;
  open: () => void;        // opens the trainer / timer set up for it
}
export function currentBlock(): PracticeBlock | null;
export function onCoachPlanChange(fn: () => void): () => void;
```

Wave 2 wires this into the timer and the trainer. Do not build that wiring in wave 1.

## After wave 1

Integrate, then independent reviews (code, coaching substance, use with hands on the cube), fix, and repeat with what the reviews show matters most.
