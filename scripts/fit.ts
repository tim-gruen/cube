/**
 * Does what matters now fit the window? Practises on the Cross page and under
 * Steps with a simulated cube, stops in every phase, and measures there for
 * every window size whether the essentials (ESSENTIALS) are inside it without
 * scrolling, whether the scramble and the cube stay where they were, and that
 * nothing scrolls inside the page.
 *
 *   bun scripts/fit.ts [--only=cross,pairs,…] [--sizes=1440x700,…] [--shots=<folder>] [--no-build=<folder>] [--all]
 *
 * Builds the site with the test hooks left in and opens it in a browser that is
 * already installed (BROWSER_PATH=… for another one). Exit code 1 when anything
 * is outside. `--all`: goes on when a phase is not reached (an older version).
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { type State, applyMoves, decodeState, reframe } from "@wodzik/cubecore/core";
import { CFOP_TRAINERS } from "@wodzik/cubecore/cfop";
import { stageSolver } from "@wodzik/cubecore/solve";
import { buildSite, openBrowser, serve } from "./speed/browser";
import { easyCross, pieceText, placeOf, targetOf } from "../src/logic/crossTraining/follow";
import { TOKENS, bottomOffset, crossKey, readCross, turn as turnCross } from "../src/logic/crossCoach/crossModel";
import { frameForBottom } from "../src/logic/trainerCatalog";

/** Whatever of these is on the page has to be in the window. */
const ESSENTIALS = ["hold", "no-cube", "sequence", "cube", "cue", "follow", "follow-turning", "follow-question", "plan-clock", "time", "judged", "verdict", "why", "todo", "ways", "coach", "level-note", "actions", "next", "fact"];
const SIZES = ["1440x700", "1440x780", "1512x860", "1280x640", "1366x768", "1920x1080", "390x844"];

const args = process.argv.slice(2);
const value = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
const only = value("only")?.split(",");
const sizes = (value("sizes")?.split(",") ?? SIZES).map((s) => s.split("x").map(Number) as [number, number]);
const shots = value("shots");
if (shots) mkdirSync(shots, { recursive: true });

const site = value("no-build") ?? (await buildSite());
if (!value("no-build")) console.log(`built: ${site}`);
const server = serve(site, {});
const page = await openBrowser();
const frame = frameForBottom("U");
const wait = (ms: number) => Bun.sleep(ms);

// ─── the hands ───

const phase = () => page.run(() => document.querySelector<HTMLElement>("[data-testid=panel]")?.dataset.phase ?? null);
async function turn(moves: readonly string[], gap = 60) {
  for (const m of moves.flatMap((x) => (x.includes("2") ? [x[0], x[0]] : [x]))) {
    await page.run((x) => void (window as any).__nactSimulateMove(x), m);
    await wait(gap);
  }
}
const cube = async () => Uint8Array.from(Object.values(await page.run(() => (window as any).__nactCubeState()))) as State;
const reach = (what: string, ms = 15_000) => page.wait(new Function(`return document.querySelector("[data-testid=panel]")?.dataset.phase === "${what}"`) as () => unknown, what, ms);
async function scrambled() {
  await page.wait(() => document.querySelector<HTMLElement>("[data-testid=panel]")?.dataset.phase === "setup" && !!(window as any).__nactTrainerScramble && !!document.querySelector(".act-sequence"), "a scramble", 30_000);
  await wait(300);
}
async function doScramble() {
  await scrambled();
  await turn((await page.run(() => (window as any).__nactTrainerScramble as string)).split(" "));
  await reach("ready");
  await wait(200);
}
const physical = (moves: readonly string[]) => moves.map((m) => frame.face[m[0] as "U"] + m.slice(1));
/** The easiest cross from here. */
const goodCross = async () => physical(easyCross(readCross(reframe(await cube(), frame))!).map((m) => TOKENS[m]));
/** Edge by edge, each the shortest way: a cross with turns too many. */
async function longCross() {
  let s = readCross(reframe(await cube(), frame))!;
  const way: number[] = [];
  for (let n = 1; n <= 4; n++) {
    const good = (v: typeof s) => [2, 0, 3, 1].slice(0, n).every((e) => bottomOffset(v, e) === 0);
    let level: [typeof s, number[]][] = [[s, []]];
    let hit = level.find((l) => good(l[0]));
    while (!hit) {
      const next: typeof level = [];
      const seen = new Set<number>();
      for (const [v, w] of level)
        for (let m = 0; m < 18; m++) {
          const t = turnCross(v, m);
          if (!seen.has(crossKey(t))) next.push([t, [...w, m]]);
          seen.add(crossKey(t));
        }
      level = next;
      hit = level.find((l) => good(l[0]));
    }
    s = hit[0];
    way.push(...hit[1]);
  }
  // For once short: turns for nothing before it.
  return physical([...(way.length < 8 ? ["U", "R", "R'", "U'"] : []), ...way.map((m) => TOKENS[m])]);
}
const F2L = ["FR", "FL", "BL", "BR"] as const;
/** The shortest next pair from here. */
async function pair(done: (typeof F2L)[number][] = []) {
  const s = await cube();
  let best: { slot: (typeof F2L)[number]; way: string[] } | null = null;
  for (const slot of F2L.filter((x) => !done.includes(x))) {
    const stage = done.length ? CFOP_TRAINERS.xxcross(done[0], slot) : CFOP_TRAINERS.xcross(slot);
    const [w] = stageSolver(stage).solve(s, { frame });
    if (w && (!best || w.length < best.way.length)) best = { slot, way: w.map((m) => `${m.family}${m.amount === 2 ? "2" : m.amount === -1 ? "'" : ""}`) };
  }
  return best!;
}
/** The answer to "Where is it?", `off` turns of the top beside the right one. */
async function answer(off: number) {
  const q = await page.run(() => document.querySelector<HTMLElement>("[data-testid=follow-question]")!.innerText);
  const x = F2L.flatMap((slot) => (["corner", "edge"] as const).map((asked) => ({ slot, asked }))).find((c) => q.includes(pieceText(frame, c.slot, c.asked)))!;
  let s = await cube();
  if (placeOf(s, frame, x as never)![0] !== "U") return off ? [frame.face.U, frame.face.R] : [frame.face.D];
  const u: string[] = [];
  while (placeOf(s, frame, x as never) !== targetOf(x as never)) {
    u.push(frame.face.U);
    s = applyMoves(s, frame.face.U);
  }
  for (let i = 0; i < off; i++) u.push(frame.face.U);
  return [...u, frame.face.R];
}

// ─── the measuring ───

interface Seen { name: string; top: number; bottom: number; left: number; right: number }
const measure = (names: string[]) =>
  page.run((names: string[]) => {
    const out: { name: string; top: number; bottom: number; left: number; right: number }[] = [];
    for (const name of names)
      for (const el of document.querySelectorAll<HTMLElement>(name === "sequence" ? ".act-sequence" : `[data-testid="${name}"]`)) {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        if (!r.width || !r.height || s.visibility === "hidden" || el.closest("dialog, [role=dialog]")) continue;
        out.push({ name, top: r.top, bottom: r.bottom, left: r.left, right: r.right });
      }
    const scrolls = [...document.querySelectorAll<HTMLElement>("#app *")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1).map((e) => e.className.slice(0, 40));
    return { out, scrolls, height: innerHeight, width: document.documentElement.clientWidth };
  }, names);

const table: { phase: string; cells: Record<string, string> }[] = [];
const places = new Map<string, { cube: number[]; sequence: number[] }>();
let bad = 0;
/** `place`: compared with the other phases of this exercise. */
async function look(name: string, place: string) {
  if (await page.run(() => scrollY > 0)) await page.run(() => scrollTo(0, 0));
  const cells: Record<string, string> = {};
  for (const [w, h] of sizes) {
    await page.resize(w, h);
    await wait(180);
    const m = await measure(ESSENTIALS);
    const out = (m.out as Seen[]).filter((e) => e.bottom > m.height + 0.5 || e.top < -0.5 || e.right > m.width + 0.5 || e.left < -0.5);
    const worst = Math.round(Math.max(0, ...out.map((e) => e.bottom - m.height)));
    const key = `${place}|${w}x${h}`;
    const was = places.get(key) ?? { cube: [], sequence: [] };
    places.set(key, was);
    for (const e of m.out as Seen[]) if (e.name === "cube") was.cube.push(Math.round(e.top), Math.round(e.bottom - e.top) + 1e4);
      else if (e.name === "sequence") was.sequence.push(Math.round(e.top));
    cells[`${w}x${h}`] = out.length || m.scrolls.length ? `${worst} px: ${[...new Set(out.map((e) => e.name))].join(", ")}${m.scrolls.length ? ` scrolls: ${m.scrolls[0]}` : ""}` : `fits, ${Math.round(m.height - Math.max(0, ...(m.out as Seen[]).filter((e) => e.name !== "cube").map((e) => e.bottom)))} left`;
    if (out.length || m.scrolls.length) bad++;
    if (shots) await page.shot(join(shots, `${name.replace(/[^a-z0-9]+/gi, "-")}-${w}x${h}.png`));
  }
  await page.resize(...sizes[0]);
  table.push({ phase: name, cells });
  console.log(name.padEnd(46), Object.entries(cells).map(([k, v]) => `${k} ${v}`).join(" | "));
}
const spread = (v: number[]) => (v.length ? Math.max(...v) - Math.min(...v) : 0);

// ─── what is practised ───

async function open(settings: object, more: Record<string, unknown> = {}, tab = "Cross") {
  await page.goto(`http://127.0.0.1:${server.port}/empty`);
  await page.run((s, more) => {
    localStorage.clear();
    localStorage.setItem("nact_trainers", JSON.stringify(s));
    for (const [k, v] of Object.entries(more)) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
  }, settings, more);
  await page.goto(`http://127.0.0.1:${server.port}/`);
  await page.wait(() => !!(window as any).__nactSimulateConnect, "the page");
  if (tab === "Steps") await page.press(/^More/);
  if (tab) await page.press(new RegExp(`^${tab}`));
  await wait(600);
}
const connect = async () => {
  await page.run(() => void (window as any).__nactSimulateConnect());
  await wait(300);
};
const at = (type: string, n: number, more: object = {}) => ({ type, sounds: false, difficulty: { [type]: "fixed" }, levels: { [type]: n }, ...more });
/** The better way open: in versions where it takes a press. */
const openWay = async () => {
  await wait(1500);
  await page.press(/^Show an? (better|easier) way$/, false);
  await wait(400);
};
const block = (spec: object, title: string) => ({
  nact_coach: { v: 1, goal: 12, minutes: 30, plans: [{ day: new Date(Date.now() - 4 * 3600e3).toLocaleDateString("sv"), minutes: 30, level: 12, session: { startedAt: Date.now() }, blocks: [{ id: "x", skill: "cross", part: "cross", title, why: "Plan the whole cross before the first turn, then turn it without a stop.", goal: "No stop over 0.5 s, and at most one turn more than needed", target: 20, need: 16, minutes: 11, spec, startedAt: Date.now(), done: 0, passed: 0 }] }] },
});

/** The view's switches, as hooks/useCaseViewPrefs keeps them. */
const FLAT = { nact_view_flat_view_trainer_other: "true" };
const BESIDE = { nact_view_back_view_trainer_other: "side-by-side" };

const SCENES: Record<string, () => Promise<void>> = {
  async cross() {
    await open(at("cross", 5));
    await look("no cube", "cross");
    await connect();
    await scrambled();
    await look("scramble", "cross");
    await doScramble();
    await look("planning", "cross");
    await turn(await longCross());
    await openWay();
    await scrambled();
    await look("missed, better way", "cross");
    if (await page.press(/^Play it$/, false)) {
      await wait(1500);
      await look("playing the better way", "cross");
    }
    await doScramble();
    await look("planning the same scramble again", "cross");
    await turn(await longCross());
    await openWay();
    await scrambled();
    await look("missed twice, better way", "cross");
    // Nothing else waits for the gesture now: it plays the better way; and a turn pressed is shown.
    const played = () => page.run(() => document.querySelector("[data-testid=better] [aria-current]")?.textContent ?? null);
    if (await page.run(() => !!document.querySelector("[data-testid=ways]"))) {
      await turn(["U", "U", "U", "U"], 120);
      await wait(1100);
      if (!(await played())) throw new Error("four turns do not play the better way");
      await page.press(/^The better way, turn 3/);
      await wait(700);
      const at = await page.run(() => [...document.querySelectorAll("[data-testid=better] button")].findIndex((b) => b.hasAttribute("aria-current")));
      if (at !== 2) throw new Error(`turn 3 pressed, turn ${at + 1} shown`);
      await turn((await page.run(() => (window as any).__nactTrainerScramble as string)).split(" ").slice(0, 1));
      if (await played()) throw new Error("the cube is turned, and the way still plays");
      await page.run(() => void (window as any).__nactSimulateMove((window as any).__nactTrainerScramble.split(" ")[0][0] + ((window as any).__nactTrainerScramble.split(" ")[0].includes("'") ? "" : "'")));
      if (await page.run(() => (window as any).__nactTrainerScramble.split(" ")[0].includes("2"))) await turn([(await page.run(() => (window as any).__nactTrainerScramble.split(" ")[0][0])) + "'"]);
      await wait(300);
    }
    await doScramble();
    await turn(await goodCross(), 90);
    await openWay();
    await scrambled();
    await look("passed", "cross");
    await doScramble();
    await turn((await longCross()).slice(0, 2));
    await look("turning", "cross");
    await page.press("Skip");
    await openWay();
    await scrambled();
    await look("given up", "cross");
  },
  async help() {
    await open(at("cross", 5));
    await connect();
    await doScramble();
    await page.press("Help");
    await wait(900);
    await look("help: the first turn", "help");
    await page.press("Show all of it");
    await wait(900);
    await look("help: all of it", "help");
  },
  async follow() {
    for (const type of ["cross-corner", "cross-edge"]) {
      await open(at(type, 3));
      await connect();
      await scrambled();
      await look(`${type}: scramble`, type);
      await doScramble();
      await look(`${type}: planning`, type);
      const w = await goodCross();
      await turn(w.slice(0, -1));
      await look(`${type}: turning`, type);
      await turn(w.slice(-1));
      await wait(400);
      await look(`${type}: the question`, type);
      await turn(await answer(1));
      await wait(1500);
      await scrambled();
      await look(`${type}: not there`, type);
    }
  },
  async pairs() {
    for (const type of ["cross-pair", "cross-pairs"]) {
      await open(at(type, 3, { pairWaitMs: 500, secondWaitMs: 500 }));
      await connect();
      await doScramble();
      await look(`${type}: planning`, type);
      for (const late of [true, false]) {
        if (!late) await doScramble();
        await turn(late ? await goodCross() : await longCross());
        if (late) await wait(1300);
        const first = await pair();
        await turn(first.way);
        if (type === "cross-pairs") await turn((await pair([first.slot])).way);
        await openWay();
        await scrambled();
        await look(`${type}: ${late ? "pair late" : "cross too long, better way"}`, type);
      }
    }
  },
  async level() {
    await open({ type: "cross", sounds: false, difficulty: { cross: "auto" }, autoSteps: { cross: { length: 2, limit: 0, since: 0 } } });
    await connect();
    for (let i = 0; i < 12; i++) {
      await doScramble();
      await turn(await goodCross(), 90);
      await wait(900);
      if (await page.run(() => /now has|Next:|Now \d|passed\. |from now|of \d+\. /i.test(document.querySelector<HTMLElement>("[data-testid=summary] [role=status]")?.innerText ?? ""))) break;
    }
    await scrambled();
    await look("level up", "level");
  },
  async views() {
    for (const [name, prefs] of [["flat view", FLAT], ["side by side", BESIDE], ["flat and side by side", { ...FLAT, ...BESIDE }]] as const) {
      await open(at("cross", 5), prefs);
      await connect();
      await scrambled();
      await look(`${name}: scramble`, name);
      await doScramble();
      await turn(await longCross());
      await openWay();
      await scrambled();
      await look(`${name}: missed, better way`, name);
    }
  },
  async session() {
    await open({}, block({ type: "cross", level: 5, bottom: "U", maxPauseMs: 500, maxMoves: 6 }, "20 crosses"), "");
    await connect();
    await page.run(() => void dispatchEvent(new CustomEvent("act-open-trainer", { detail: { type: "cross", level: 5, bottom: "U", virtual: false, block: { id: "x", cross: { maxPauseMs: 500, maxMoves: 6 } } } })));
    await scrambled();
    await look("session: first scramble", "session, first");
    await doScramble();
    await look("session: planning", "session, first");
    await turn(await longCross());
    await openWay();
    await scrambled();
    await look("session: missed, better way", "session");
    await doScramble();
    await turn(await longCross());
    await openWay();
    await scrambled();
    await look("session: missed twice, better way", "session");
  },
  async steps() {
    for (const [type, n] of [["xcross", 5], ["pair", 4]] as const) {
      await open(at(type, n), {}, type === "xcross" ? "Cross" : "Steps");
      await connect();
      await scrambled();
      await look(`${type}: scramble`, type);
      await doScramble();
      await look(`${type}: planning`, type);
      const stage = type === "xcross" ? CFOP_TRAINERS.xcross("FR") : CFOP_TRAINERS.pair("FR");
      const [w] = stageSolver(stage).solve(await cube(), { frame });
      await turn(["U", "U'", "R", "R'", ...w.map((m) => `${m.family}${m.amount === 2 ? "2" : m.amount === -1 ? "'" : ""}`)].map((m, i) => (i < 4 ? frame.face[m[0] as "U"] + m.slice(1) : m)));
      await openWay();
      await scrambled();
      await look(`${type}: too long, better way`, type);
    }
  },
  async f2l() {
    await open({ type: "f2l", sounds: false, slots: ["FR"] }, {}, "Steps");
    await connect();
    await scrambled();
    await look("F2L: scramble", "f2l");
    await doScramble();
    await look("F2L: ready", "f2l");
    const s = await cube();
    // One slot, the others stay: the shortest way there.
    const { f2lStage } = await import("../src/logic/trainerCatalog");
    const [w] = stageSolver(f2lStage(["FR"])).solve(s, { frame });
    const way = w.map((m) => `${m.family}${m.amount === 2 ? "2" : m.amount === -1 ? "'" : ""}`);
    await turn(way.slice(0, 1));
    await look("F2L: turning", "f2l");
    await turn(way.slice(1));
    await wait(1200);
    await scrambled();
    await look("F2L: result", "f2l");
  },
};

await page.resize(...sizes[0]);
for (const [name, scene] of Object.entries(SCENES)) {
  if (only && !only.includes(name)) continue;
  try {
    await scene();
  } catch (err) {
    console.log(`${name}: NOT REACHED, in phase ${await phase()}: ${(err as Error).message}`);
    if (shots) await page.shot(join(shots, `failed-${name}.png`));
    if (!args.includes("--all")) bad++;
  }
}
console.log("\nwhat moved between the phases of an exercise, in px (cube, scramble):");
for (const [k, v] of places) {
  const tops = v.cube.filter((x) => x < 5e3);
  const heights = v.cube.filter((x) => x >= 5e3);
  const moved = [Math.max(spread(tops), spread(heights)), spread(v.sequence)];
  if (Math.max(...moved) > 1) console.log(`  ${k}: ${moved.join(", ")}`);
}
const fits = table.flatMap((r) => Object.values(r.cells)).filter((c) => c.startsWith("fits")).length;
console.log(`\n${fits} of ${table.length * sizes.length} fit.${page.problems.length ? `\nproblems: ${[...new Set(page.problems)].slice(0, 5).join("\n")}` : ""}`);
page.close();
void server.stop(true);
process.exit(bad ? 1 : 0);
