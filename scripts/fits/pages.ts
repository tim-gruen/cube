/** The Coach page, what stands between two exercises, the check-up, and the pages under More. */
import { applyMoves, encodeState, solvedState } from "@wodzik/cubecore/core";
import { BLOCKS, fresh, now, open, p, page, start } from "./drive";

const planned = () => p.wait(() => [...document.querySelectorAll("main button")].some((b) => /^(Start|Go on|Finish)/.test(b.textContent!.trim())), "the plan", 60_000);
export const pagePhases: Record<string, () => Promise<void>> = {
  coach: async () => {
    page("Coach");
    await fresh();
    await open("Coach");
    await planned();
    await now("today", ["title", "line", "why", "today", "go"], 1500);
    await fresh({ seed: "/none.json" });
    await open("Coach");
    await now("no solves yet", ["title", "today", "go"], 2500);
    const half = { ...BLOCKS.beat, startedAt: Date.now() - 600_000, done: 4, passed: 2 };
    await fresh({ blocks: [half, BLOCKS.solves] });
    await open("Coach");
    await planned();
    await now("in the middle of a session", ["title", "line", "why", "today", "go"], 1500);
    const over = (b: any) => ({ ...b, startedAt: Date.now() - 600_000, done: b.target, passed: b.need });
    await fresh({ blocks: [over(BLOCKS.beat), over(BLOCKS.solves)] });
    await open("Coach");
    await now("the session is over", ["title", "line", "today", "go"], 4000);
  },
  between: async () => {
    page("Between two exercises");
    for (const k of ["recog", "beat", "drill"]) {
      let seen = 0;
      await start([BLOCKS[k], BLOCKS.solves], async () => now(`${k} ${++seen}`, ["moment", "go"]));
    }
  },
  checkup: async () => {
    page("Check-up");
    await fresh();
    await open("Coach");
    await planned();
    await p.press("More about your solves");
    await Bun.sleep(400);
    await p.press(/^Check-up/);
    await now("before it", ["main h1", "main button"], 2500);
    await p.press(/^Start the check-up/);
    await now("a scramble", ["main h1", "hold", "moves"], 2500);
    // its last part, and what comes of it: put there, else it would take seven minutes
    const at = Date.now();
    const est = { ms: 3000, se: 200, goalMs: 2400 };
    const trials = [
      ...Array.from({ length: 7 }, () => ({ task: "cross", at, ms: 1500, turns: 7, stopMs: 200 })),
      ...Array.from({ length: 18 }, (_, i) => ({ task: "f2l", at, set: Math.floor(i / 6), ms: 5000, turns: 30 })),
    ];
    const run = { id: "c", startedAt: at, bottom: "U", f2l: [], ll: [{ kind: "pll", name: "T", state: encodeState(applyMoves(solvedState(), "L D L' D' L' F L2 D' L' D' L D L' F'")) }], trials };
    const done = { id: "d", at, level: 12, solves: 200, skills: { hands: est, plan: est, pairs: { ...est, ms: 5000 }, last: est }, limit: "pairs", how: { id: "find-first" }, facts: { cross: { knownMs: 1500, inSolvesMs: 2000, clean: 6, of: 7 }, f2l: { knownMs: 5000, inSolvesMs: 8400, turns: 30, inSolvesTurns: 34, handsMs: 4800, learningMs: 100 }, last: { turnMs: 3000, seeMs: 1200, lookMs: null } }, trials: [], cases: [] };
    const again = async (checkup: unknown) => {
      await fresh({ keys: { nact_checkup: JSON.stringify(checkup) } });
      await open("Coach");
      await planned();
      await p.press("More about your solves");
      await Bun.sleep(400);
      await p.press(/[Cc]heck-up/);
      await Bun.sleep(1500);
    };
    await again({ v: 1, done: [], run });
    await p.press(/^Go on/);
    await now("a case on the screen", ["main h1", "hold", "[data-testid=case]"], 2000);
    await again({ v: 1, done: [done], run: null });
    await p.press("See the one before", false);
    await now("what it says", ["main h1", "main button"], 2000);
  },
  more: async () => {
    // the page's main thing and what one presses first
    const MAIN: Record<string, string[]> = {
      "Time attack": ["moves", "cube"],
      "Case times": ["tbody tr:nth-child(3)"],
      "Analyze a scramble": [".app-bg input"],
      Blindfolded: ["moves", "cube"],
      Versus: [".versus-scramble", "section cube-player", "connected", "connect"],
      Academy: [".app-bg main h2, .app-bg h2, .app-bg h1"],
    };
    for (const [t, names] of Object.entries(MAIN)) {
      page(t);
      await fresh();
      await open(t);
      await now("opened", names, 2000);
    }
  },
};
