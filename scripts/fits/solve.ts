import { BLOCKS, back, fresh, held, now, open, p, page, quarters, start, turn, way } from "./drive";

const scramble = async () => {
  await p.wait(() => !!(document.querySelector("cube-scramble") as any)?.scramble, "a scramble");
  // white on top only where the page says so
  const as = await p.run(() => (document.querySelector("[data-testid=hold]")?.textContent ?? "").includes("ellow on top"));
  const turns = quarters(await p.run(() => (document.querySelector("cube-scramble") as any).scramble as string));
  return as ? turns.map(held) : turns;
};
/** One solve, finished; `odd`: a big mistake in it; `stops`: a long look before the first two pairs. */
export const solve = async (odd = false, gap = 60, stops = false) => {
  await turn(await scramble(), 40);
  await Bun.sleep(300);
  const looks = stops ? [(await way("cross")).length, (await way("pair")).length] : [];
  const w = await way("solve");
  for (let i = 0; i < 20; i++) {
    if (looks.includes(i)) await Bun.sleep(2500);
    await turn([w[i]], gap);
  }
  if (odd) {
    const m = ["R", "U", "F", "L", "D", "B", "R", "U"];
    await turn([...m, ...back(m)], 280);
  }
  await turn(w.slice(20), gap);
  await Bun.sleep(1500);
};
const FREE = ["scramble", "step"];

export const solvePhases: Record<string, () => Promise<void>> = {
  "solve-start": async () => {
    page("Solve");
    await fresh({ connect: false });
    await now("no cube", ["scramble", "connect"], 1500);
    await fresh({ seed: "/none.json" });
    await now("the very first solve", ["scramble", "hint"], 1500);
    await fresh();
    await now("today's session offered", ["scramble", "step", "cube", "averages"], 6000);
    const s = await scramble();
    await turn(s.slice(0, 8));
    await now("scrambling", ["scramble", "step", "cube"]);
    await turn([s[8] === "R" ? "L" : "R", "F"]);
    await now("a wrong turn", ["scramble", "step", "cube"]);
    await turn(["F'", s[8] === "R" ? "L'" : "R'"]);
    await turn(s.slice(8));
    await now("ready", ["ready"]);
    const w = await way("solve");
    await turn(w.slice(0, 8));
    await now("solving", ["clock"]);
    await turn(w.slice(8), 60);
    await now("result", ["scramble", "result", "words?", "line", "step"], 1800);
    await solve(true);
    await now("result with a big mistake", ["scramble", "result", "words", "line", "step"]);
    await p.press("Open solve analysis");
    await now("analysis", ["what", "do", "line", "replay", "controls"], 2500);
    await p.press("All numbers");
    await now("analysis with all numbers open", ["what", "do", "line", "replay", "controls"]);
    await p.press("Close");
    await turn(["R", "U", "F"]);
    await p.run(() => (window as any).__nactSimulateConnected?.(false));
    await now("the cube is lost", ["scramble"], 1500);
  },
  "solve-set": async () => {
    page("Solve");
    await fresh();
    await Bun.sleep(5000);
    await p.press("Not today", false);
    await Bun.sleep(500);
    await now("a set to choose", FREE);
    await p.press(/^(Solve with a goal|Another goal)$/);
    await now("the goals", ["scramble", "goals"]);
    await p.press(/^Start \d+ solves/);
    await now("a set begun", FREE);
    await solve();
    await now("a solve of a set", ["scramble", "result", "line", "step"]);
    await solve(false, 60, true);
    await now("a missed one of a set", ["scramble", "result", "words", "line", "step"]);
  },
  "solve-cross": async () => {
    page("Solves for the cross");
    await fresh();
    await p.press("Options");
    await p.press(/^Solves for the cross/);
    await now("the first scramble", ["scramble", "hint", "cube"], 2500);
    await solve();
    await now("result", ["scramble", "result", "words", "line", "averages"], 1800);
    for (let i = 0; i < 3; i++) await solve(false, 60, true);
    await now("after a few, with a long look before the pair", ["scramble", "result", "words", "line"], 1800);
  },
  "solve-summary": async () => {
    page("Solve");
    await fresh();
    for (let i = 0; i < 12; i++) await solve(false, 45);
    await now("after a dozen solves", ["scramble", "result", "line", "summary", "step?"], 2500);
  },
  "solve-warmup": async () => {
    page("Session, warm-up");
    await start([BLOCKS.warmup, BLOCKS.solves]);
    await now("scramble", ["count", "scramble"]);
    await solve();
    await now("after one", ["count", "scramble"]);
  },
  "solve-slow": async () => {
    page("Session, slow solves");
    await start([BLOCKS.slow, BLOCKS.solves]);
    await now("scramble", ["count", "scramble"]);
    await turn(await scramble(), 40);
    await now("ready", ["ready"]);
    await turn(await way("solve"), 60);
    await now("result", ["count", "scramble", "words"], 1800);
  },
  "solve-block": async () => {
    page("Session, timed solves");
    await start([{ ...BLOCKS.solves, target: 2, need: 1 }, BLOCKS.beat]);
    await now("scramble", ["count", "scramble"]);
    await solve(false, 60, true);
    await now("result", ["count", "scramble", "result", "words?", "line"]);
    await solve();
    await now("the block is done", ["moment", "go"]);
  },
};
void open;
