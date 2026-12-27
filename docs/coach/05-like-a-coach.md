# Like a professional coach: round 2

Read this, then `00-roadmap.md` (user, principles, engineering rules), `02-design.md` and `03-advice.md`. `01-research.md` has the evidence with its strength.

## Where we are

The site finds patterns over many solves, names one weakness, starts a drill with a mark, and says in plain words how to do it. What a professional live coach does beyond that:

| A coach … | Today | Workstream |
|---|---|---|
| tests you: skills apart, not only whole solves | only watches solves | **Check-up** |
| solves your scramble and shows what they saw that you did not | single pairs only | **Example solves** |
| sees that you pick the wrong pair, not only that you pause | not measured | **Example solves** |
| works on your hands: which sequence is slow, how to turn it | a model, no practice | **Turning** |
| runs the session: says what is next, you never touch a mouse | clicks back to the plan between blocks | **Session** |
| speaks to you between attempts | text only | **Session** |
| knows last-layer algorithms, recognition and flow into it | drills exist, little advice on which algorithm and how to see it | **Last layer** |
| checks a week later whether it stuck, and changes course | before / after line | **Check-up**, **Simulated learners** |
| knows the evidence behind the method | one research round | **Research** |

## What stays true

- The user: CFOP, 14.9 s, white cross down, yellow top, smart cube with gyro, hands on the cube, half a metre from the screen. Uses the Solve page, the cross trainer, the lookahead drill. Goal sub-12, then sub-10.
- Trends over many tries, not verdicts on one solve. One solve may be shown as an *example* of a trend.
- Every piece of advice answers "how do I do that?" and "which drill?", and comes from the one catalogue (`logic/practice/howTo.ts`). A new weakness is a new entry there, with `basis` and, in `03-advice.md`, its source.
- **Their own slow turns never change which solution is recommended.** A slow fingertrick is something to practise.
- Say nothing the data cannot show. Sure enough or silent. Numbers in sentences, not lists.
- **Evidence based:** say what a feature rests on (source or rule of thumb) in the docs and, short, where the user can ask for it. Search the web for what you need. Never put user or project data in a request.
- Simple beats complete. One primary button per screen. A feature nobody finds, or needs explained, is not done. No new page if an existing one can carry it. Use the frontend-design skill for anything visual.

## Contracts

- **Exercises** are skills of the coach (`logic/coach/types` `SkillId`, `coach/plan draftBlock`, opened by `services/coachPlan startPractice`). A new exercise adds a skill, a block and an `open` there: small, additive edits.
- **Storage:** new records go through `services/db`, are optional for old data, and are part of the backup (`logic/backupMerge`, with a test). Never a destructive migration.
- **Check-up result:** `services/checkup.ts` exports `latestCheckup()` and `checkups()`; types in `logic/checkup/types.ts`. The coach may read it, and must work without it.
- **Speech and sounds** go through one module, `services/voice.ts`: `say(sentence)`; silent unless switched on; only voices that run on the computer (`localService`), because the browser's online voices send the text away.
- **Performance:** the Solve page renders at every turn. Anything mounted there must not (it once cost 400 ms because a list got new functions each time). Test with 1,000 solves and every list open.

## Files

| Workstream | Owns |
|---|---|
| Research | `docs/coach/06-*.md` |
| Simulated learners | `src/testing/*`, `scripts/coach-*` |
| Example solves | new `logic/example/*`, `services/exampleSolve*`, `components/example/*` |
| Check-up | new `logic/checkup/*`, `services/checkup.ts`, `components/checkup/*` |
| Turning | `logic/turnSpeed*`, new `logic/turning/*`, `components/turning/*` |
| Session | `pages/CoachPage.tsx`, `components/coach/*`, `logic/coach/*`, `services/coachPlan.ts`, `components/crossTraining/BlockLine*`, new `services/voice.ts` |
| Last layer | `logic/algDrill/*`, `components/algDrill/*`, `pages/TrainingPage.tsx`, recognition |
| Bug hunt | no files of its own: small fixes anywhere |

Elsewhere: small, additive, and listed in your report.

## Working together

- Your own worktree and branch. Never push, never touch `main` or `coach`. Clear commits, trailer `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Many agents share the machine. While working, run only the tests that concern you; the full `bun test` once at the end. A timeout in a heavy test under load: run it alone before calling it broken. `bunx tsc --noEmit -p .`, not `tsc -b`.
- Your own dev-server port and your own headless browser. Stop both when done.
- Try it as the user would: real pace (170 ms a turn), starting the next thing straight away, lists open, cube held in both hands, both themes, 1366 wide.
- Report: branch, what the user gets (in their words), screenshots by absolute path, what you did **not** verify, what you would do next. Short.
