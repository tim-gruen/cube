/** The exercises that are not the timer: Lookahead, last layer, algorithms, turning, F2L cases, free and in a session. */
import { BLOCKS, back, fresh, now, open, p, page, quarters, start, turn, way } from "./drive";

const test = (id: string) => `[data-testid=${id}]`;
const NEXT = test("next");
const look = () => (window as any).__nactLookahead;
const lookScramble = async () => {
  await p.wait(() => (window as any).__nactLookahead?.scramble && ["setup", "idle"].includes((window as any).__nactLookahead.phase), "an F2L", 60_000);
  return quarters(await p.run(() => (window as any).__nactLookahead.scramble as string));
};
void look;
/** One F2L; `stops`: missed, for a long stop inside the first pair. */
const f2l = async (stops: boolean) => {
  await turn(await lookScramble(), 50);
  await Bun.sleep(700);
  const pair = (await way("pair")).length;
  const w = await way("f2l");
  for (let i = 0; i < w.length; i++) {
    if (stops && i === Math.max(1, pair - 2)) await Bun.sleep(2600);
    if (await p.run(() => (window as any).__nactLookahead?.phase !== "active" && (window as any).__nactLookahead?.phase !== "ready")) break;
    await turn([w[i]], stops ? 90 : 160);
  }
  await Bun.sleep(1500);
};
const choose = async (label: string, value: RegExp) => {
  await p.run(
    (label, source) => {
      const s = [...document.querySelectorAll<HTMLSelectElement>("select")].find((x) => x.getAttribute("aria-label") === label)!;
      const o = [...s.options].find((x) => new RegExp(source, "i").test(x.textContent!))!;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, o.value);
      s.dispatchEvent(new Event("change", { bubbles: true }));
    },
    label,
    value.source
  );
  await Bun.sleep(2000);
};
/** T perm with yellow on top as the cube letters it. */
const T = quarters("L D L' D' L' F L2 D' L' D' L D L' F'");
const cubeScramble = async () => {
  await p.wait(() => !!(document.querySelector("cube-scramble") as any)?.scramble, "a scramble", 30_000);
  return quarters(await p.run(() => (document.querySelector("cube-scramble") as any).scramble as string));
};
/** As the page letters it for yellow at the bottom. */
const held = (m: string) => (({ U: "D", D: "U", R: "L", L: "R", F: "F", B: "B" }) as Record<string, string>)[m[0]] + m.slice(1);

/** Look, turn, result: of a case on the screen. */
const onScreen = async (result: string[], prefix = "") => {
  // the case covered until it is asked for
  if (await p.press("Show the case", false)) await Bun.sleep(600);
  await now(`${prefix}look`, ["count", "cube", `${test("side-by-side")}?`, `${NEXT}?`], 1200);
  await turn(T.slice(0, 3));
  await now(`${prefix}turning`, [NEXT]);
  await turn(T.slice(3));
  await now(`${prefix}result`, result, 1800);
};
const onCube = async (result: string[], prefix = "") => {
  await now(`${prefix}scramble`, ["moves"], 1500);
  const s = (await cubeScramble()).map(held);
  await turn(s, 60);
  await now(`${prefix}before the first turn`, [`${NEXT}?`], 1000);
  await turn(back(s).slice(0, 3));
  await now(`${prefix}turning`, [NEXT]);
  await turn(back(s).slice(3), 70);
  await now(`${prefix}result`, result, 1800);
};

export const exercisePhases: Record<string, () => Promise<void>> = {
  lookahead: async () => {
    page("Lookahead");
    await fresh({ connect: false });
    await open("Lookahead");
    await now("no cube", [NEXT]);
    await fresh();
    await open("Lookahead");
    await now("first page", [NEXT]);
    await p.press("Start");
    await now("scramble", ["moves", NEXT], 2500);
    await turn(await lookScramble(), 50);
    await now("before the first turn", ["say", NEXT], 1000);
    await p.press("Help");
    await now("where the pair is", [test("way-out"), NEXT], 1200);
    await p.press("Show the way", false);
    await now("the way", [test("way-out"), "main button"], 1200);
    await fresh();
    await open("Lookahead");
    await p.press("Start");
    await f2l(false);
    await now("a passed or nearly passed one", ["moves", "result", NEXT]);
    await f2l(true);
    await now("a missed one", ["moves", "result", NEXT]);
    if (await p.press("See it without the stops", false)) await now("without the stops", ["[role=dialog] button"], 5000);
    await p.run(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    await p.press("Close", false);
    for (let i = 0; i < 4 && !(await p.run(() => /missed in a row/.test(document.body.innerText))); i++) await f2l(true);
    await now("four missed", ["say", NEXT]);
  },
  "lookahead-block": async () => {
    page("Session, Lookahead");
    await start({ ...BLOCKS.find, target: 2, need: 1 });
    await lookScramble();
    await now("scramble", ["count", "hold", "moves", NEXT]);
    await turn(await lookScramble(), 50);
    await now("before the first turn", ["count", "say", NEXT], 1000);
    await turn((await way("f2l")).slice(0, 5));
    await now("turning", [NEXT]);
    await turn(await way("f2l"), 160, () => (window as any).__nactLookahead?.phase !== "active");
    await now("result", ["count", "moves", "result", NEXT], 1500);
    await f2l(true);
    await now("the last one", ["result?", "moment?", "go?", `${NEXT}?`], 1500);
  },
  "lookahead-patterns": async () => {
    page("Lookahead");
    await fresh();
    await open("Lookahead");
    await p.press("Your F2L patterns");
    await now("patterns", ["main h1", "main button"], 4000);
  },
  "ll-see": async () => {
    page("Session, PLLs to recognise");
    await start(BLOCKS.recog);
    await onScreen(["count", test("result"), `${test("what-tells-it")}?`, NEXT]);
  },
  "ll-alike": async () => {
    page("Session, Ja and Jb");
    await start(BLOCKS.alike);
    await onScreen(["count", test("result"), `${test("what-tells-it")}?`, NEXT]);
  },
  "ll-last-turn": async () => {
    page("Session, the last turn");
    await start(BLOCKS.lastturn);
    await onScreen(["count", test("result"), NEXT]);
  },
  "ll-flow": async () => {
    page("Session, last pair into the OLL");
    await start(BLOCKS.flow);
    await onCube(["count", test("result"), NEXT]);
  },
  "alg-block": async () => {
    page("Session, T perm");
    await start(BLOCKS.drill);
    await now("ready", ["count", "moves", "cube"], 1200);
    await turn(T.slice(0, 5));
    await now("turning", ["moves", NEXT]);
    await turn(T.slice(5));
    await now("result", ["count", "moves", ".time-hero", `${test("verdict")}?`, "cube"], 1200);
    for (let i = 0; i < 7; i++) {
      await turn(T.slice(0, 6), 90);
      await Bun.sleep(400);
      await turn(T.slice(6), 90);
      await Bun.sleep(700);
    }
    await now("after eight", ["count", "moves", ".time-hero", `${test("verdict")}?`, `${test("results")}?`, `${NEXT}?`], 1200);
  },
  "turns-block": async () => {
    page("Session, turning");
    await start(BLOCKS.turns);
    await now("ready", ["count", test("turns"), test("said"), "section[aria-label^=Which] ol"], 1000);
    for (let i = 0; i < 3; i++) await turn(quarters("L D L' D'"), 250);
    await now("turning", ["count", test("turns"), test("said")]);
  },
  "cases-block": async () => {
    page("Session, F2L cases");
    await start(BLOCKS.cases);
    await p.wait(() => !!document.querySelector("[data-testid=pair-run] [data-turn]")?.textContent, "a case", 60_000);
    await now("setting it up", ["count", "[data-turn]", NEXT, `${test("pair-run")} cube-player`]);
    for (let i = 0; i < 80 && (await p.run(() => document.querySelector("[data-testid=pair-run]")?.getAttribute("data-run-phase"))) !== "alone"; i++) {
      const t = await p.run(() => document.querySelector("[data-turn]")?.textContent ?? "");
      if (t) await turn(quarters(t).slice(0, 1).map(held), 60);
      await Bun.sleep(120);
    }
    await now("alone", ["count", `${test("pair-run")} p`, NEXT], 600);
    await p.press("Help");
    await now("the way", ["count", "[data-turn]", NEXT], 600);
  },
  "alg-free": async () => {
    page("Algorithms");
    await fresh({ connect: false });
    await open("Algorithms");
    await choose("Algorithms", /^PLL/).catch(() => p.press("PLL"));
    await p.press("Tick all", false);
    await p.press(/^Practise/, false);
    await now("no cube", ["moves", test("no-cube"), "cube"], 1500);
    await fresh();
    await open("Algorithms");
    await choose("Algorithms", /^PLL/).catch(() => p.press("PLL"));
    await now("the cases", [`${test("case-library")} h1`, `${test("case-library")} li?`].slice(0, 1));
    await p.press("Tick all", false);
    await p.press(/^Practise/, false);
    await now("ready", ["moves", "cube", `${test("algorithm-drill")} h1`], 1500);
    await turn(["L", "D"]);
    await now("turning", ["moves", NEXT, "cube"]);
    for (const [name, ex] of [["see it", /two sides/], ["alike", /similar/], ["last turn", /last turn/], ["into", /into the/]] as const) {
      await choose("Exercise", ex);
      await now(name, ["cube?", "moves?", `${NEXT}?`], 1500);
      if (name === "see it") {
        await p.press("Show the case", false);
        await Bun.sleep(800);
        await turn(T);
        await now(`${name}, result`, [test("result"), `${test("what-tells-it")}?`, NEXT], 1800);
      }
    }
  },
  "turns-free": async () => {
    page("Turning");
    await fresh();
    await open("Coach");
    await p.wait(() => [...document.querySelectorAll("main button")].some((b) => /^Start/.test(b.textContent!.trim())), "the plan", 60_000);
    await p.press("More about your solves");
    await Bun.sleep(400);
    await p.press("Practise a fingertrick");
    await now("ready", [test("turns"), test("said"), "section[aria-label^=Which] ol"], 1200);
    for (let i = 0; i < 4; i++) await turn(quarters("R U R' U'"), 250);
    await now("turning", [test("turns"), test("said")]);
  },
};
