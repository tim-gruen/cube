/** Where a session changes: from one exercise to the next, between slow and timed solves, and how the cube is held. */
import { BLOCKS, fresh, holds, now, open, p, page, start, through } from "./drive";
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
  /** Free solves are white on top, the session's are not: the change is shown once each way, not at every solve. */
  "switch-free": async () => {
    page("Switch");
    const asked = () => p.run(() => !!document.querySelector("[data-testid=hold-change]"));
    const words = () => p.run(() => document.querySelector("[data-testid=hold]")?.textContent ?? "");
    const free = async (when: string) => {
      if (!(await words()).includes("White on top")) throw new Error(`free solves ${when}: ${await words()}`);
      for (let i = 0; i < 2; i++) {
        if (await asked()) throw new Error(`asked to turn the cube at a free solve ${when}`);
        await solve();
      }
    };
    await fresh({ blocks: [BLOCKS.warmup] });
    await free("before the session");
    await now("a free solve", ["scramble", "result", "line"]);
    await open("Coach");
    await p.wait(() => [...document.querySelectorAll("main button")].some((b) => /^(Start|Go on)/.test(b.textContent!.trim())), "the plan", 60_000);
    await p.press(/^(Go on|Start)/);
    await Bun.sleep(2500);
    await through(undefined, true);
    await now("into the session", [], 0);
    if (!(await holds())) throw new Error("into the session, and the hold is not shown");
    if (!(await words()).toLowerCase().includes("yellow on top")) throw new Error(`in the session: ${await words()}`);
    await solve();
    if (await asked()) throw new Error("asked to turn the cube in the session");
    await now("a solve in the session", ["count", "scramble"]);
    await p.press("Stop");
    await Bun.sleep(1000);
    await p.press("Solve");
    await Bun.sleep(1200);
    await now("back to free solves", [], 0);
    if (!(await holds())) throw new Error("back to free solves, and the hold is not shown");
    await free("after the session");
  },
};
