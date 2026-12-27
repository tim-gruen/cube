/** Where a session changes: from one exercise to the next, between slow and timed solves, and how the cube is held. */
import { BLOCKS, now, p, page, start } from "./drive";
import { solve } from "./solve";

const MINUTE = 60_000;
/** The page counts the tries itself, so a block to be finished here has only one. */
const one = (b: any) => ({ ...b, target: 1, need: 1 });
const at = (b: any, done: number, passed: number) => ({ ...b, done, passed, startedAt: Date.now() - 5 * MINUTE, lastAt: Date.now() - MINUTE });
const over = (b: any, passed: number) => at(b, b.target, passed);
/** The cube in the hand, as its gyroscope reports it (its own axes: y points to the back): held so for a while. */
const YELLOW_UP = { x: 0, y: 0, z: 0, w: 1 };
const WHITE_UP = { x: 0, y: 1, z: 0, w: 0 };
const tilt = async (q: typeof WHITE_UP) => {
  for (let i = 0; i < 12; i++) {
    await p.run((q) => (window as any).__nactSimulateGyro(q), q);
    await Bun.sleep(100);
  }
};
const standard = { nact_trainers: JSON.stringify({ grip: "standard" }) };

export const switchPhases: Record<string, () => Promise<void>> = {
  "switch-next": async () => {
    page("Switch");
    await start([one(BLOCKS.warmup), over(BLOCKS.drill, 14), BLOCKS.recog, BLOCKS.solves]);
    await solve();
    await now("to another exercise", ["moment", "went", "steps", "go"].map((x) => (x === "went" || x === "steps" ? `[data-testid=${x}]` : x)), 800);
  },
  "switch-round": async () => {
    page("Switch");
    await start([over(BLOCKS.warmup, 3), over(BLOCKS.find, 6), one(BLOCKS.slow), BLOCKS.solves]);
    await solve(false, 60);
    await now("from slow to timed solves", ["moment", "[data-testid=went]", "[data-testid=steps]"], 0);
    await Bun.sleep(5000);
    await now("the timed solves then", ["count", "scramble", "cube"]);
  },
  "switch-hold": async () => {
    page("Switch");
    await start([one(BLOCKS.warmup), BLOCKS.recog], undefined, standard);
    await solve();
    await now("the hold changes with it", ["moment", "go"], 800);
  },
  "switch-gyro": async () => {
    page("Switch");
    await start(BLOCKS.recog, undefined, { nact_gyro: "true" });
    // the first it hears is how the page shows the cube
    await tilt(YELLOW_UP);
    await tilt(WHITE_UP);
    await now("held upside down", ["hold"], 300);
    if (!(await p.run(() => !!document.querySelector("[data-testid=hold-change]")))) throw new Error("nothing says that it is upside down");
    await tilt(YELLOW_UP);
    await Bun.sleep(1500);
    if (await p.run(() => !!document.querySelector("[data-testid=hold-change]"))) throw new Error("held right, and it does not go on");
  },
};
