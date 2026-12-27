import { type State, applyMoves, encodeState, reframe, solvedState } from "@wodzik/cubecore/core";
import { CFOP_TRAINERS } from "@wodzik/cubecore/cfop";
import { stageSolver } from "@wodzik/cubecore/solve";
import { easyCross, pieceText, placeOf, targetOf } from "../../src/logic/crossTraining/follow";
import { TOKENS, bottomOffset, crossKey, readCross, turn as turnCross } from "../../src/logic/crossCoach/crossModel";
import { shortScramble } from "../../src/logic/crossTraining/shortScramble";
import { f2lStage, frameForBottom } from "../../src/logic/trainerCatalog";
import { state } from "./cube";
import { fresh, now, open, p, page, quarters, rows, start, turn } from "./drive";

// ─── what matters in which phase ───

const SETUP = ["hold?", "scramble", "cube", "next?"];
const PLAN = ["cue", "cube", "next"];
const TURNING = ["time", "cube", "next"];
/** Both ways of a cross on see-through cubes, until the hands go on. */
const GLASS = "[data-testid=glass]";
const RESULT = ["hold?", "scramble", "cube", "verdict", "why", "todo?", "note?", "next"];
/** There is a better way: it stands there without a press. */
const WAY = [...RESULT, "todo", "ways", "play"];
/** The next scramble is a new one by itself: no button for it. */
const TWICE = WAY.filter((n) => n !== "next");

let title = "";
let from = 0;
const begin = (t: string) => {
  title = t;
  from = rows.length;
  page(t);
};
/** Nothing scrolls inside the page, and on a laptop the cube and the scramble stand where they stood in the phase before. (On a phone the cube is lower while there is a result: it is in the same column.) */
async function still() {
  const box = await p.run(() => [...document.querySelectorAll<HTMLElement>("#app *")].find((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1)?.className ?? null);
  if (box !== null) throw new Error(`${title}: scrolls inside the page: ${box.slice(0, 80)}`);
  for (const size of new Set(rows.map((r) => r.size)))
    for (const name of size === "390x844" ? ["scramble"] : ["cube", "scramble"]) {
      const at = rows.slice(from).filter((r) => r.size === size && r.places[name]).map((r) => r.places[name]);
      const moved = (name === "cube" ? [0, 1, 2] : [0, 1]).map((i) => Math.max(...at.map((x) => x[i])) - Math.min(...at.map((x) => x[i])));
      // (5 px to the side: a page so short that it has no scrollbar)
      if (moved[0] > 8 || Math.max(0, ...moved.slice(1)) > 1) throw new Error(`${title}: the ${name} moves between the phases at ${size}, by ${moved.join(", ")} px`);
    }
}

// ─── the hands ───

const frame = frameForBottom("U");
const at = (phase: string) => p.wait(new Function(`return document.querySelector("[data-testid=panel]")?.dataset.phase === "${phase}"`) as () => unknown, phase, 30_000);
const wanted = () => p.run(() => (window as any).__nactTrainerScramble as string);
async function scrambled() {
  await at("setup");
  await p.wait(() => !!(window as any).__nactTrainerScramble && !!document.querySelector(".act-sequence"), "a scramble", 30_000);
  await Bun.sleep(300);
}
async function scramble() {
  await scrambled();
  await turn(quarters(await wanted()), 50);
  await at("ready");
  await Bun.sleep(200);
}
const physical = (moves: readonly string[]) => moves.flatMap((m) => quarters(frame.face[m[0] as "U"] + m.slice(1)));
const word = (m: { family: string; amount: number }) => `${m.family}${m.amount === 2 ? "2" : m.amount === -1 ? "'" : ""}`;
const solved = (stage: any) => stageSolver(stage).solve(state(), { frame })[0]?.map(word) as string[] | undefined;
const goodCross = () => physical(easyCross(readCross(reframe(state(), frame))!).map((m) => TOKENS[m]));
/** A cross with turns too many: edge by edge, in the order that takes longest. */
function longCross() {
  const orders = (of: number[]): number[][] => (of.length < 2 ? [of] : of.flatMap((x) => orders(of.filter((y) => y !== x)).map((o) => [x, ...o])));
  const shortest = easyCross(readCross(reframe(state(), frame))!).length;
  // Edge by edge can be the shortest way as well: then with a turn too many before it.
  const byOrder = orders([0, 1, 2, 3]).map((o) => byEdges(o));
  const long = (list: number[][]) => list.filter((w) => w.length > shortest + 1);
  const made = long(byOrder).length ? long(byOrder) : long(Array.from({ length: 18 }, (_, m) => byEdges([0, 1, 2, 3], [m])));
  const ways = made.map((w) => physical(w.map((m) => TOKENS[m])));
  // Four turns of one side in a row are the gesture, and a turn taken back at once starts nothing.
  const fine = ways.filter((w) => !/(\S+)( \1){3}(?= |$)/.test(w.join(" ")) && w[0][0] !== w[1][0]);
  return (fine.length ? fine : ways).reduce((a, b) => (b.length > a.length ? b : a));
}
function byEdges(order: number[], first: number[] = []) {
  let s = first.reduce(turnCross, readCross(reframe(state(), frame))!);
  const way = [...first];
  for (let n = 1; n <= 4; n++) {
    const good = (v: typeof s) => order.slice(0, n).every((e) => bottomOffset(v, e) === 0);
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
  return way;
}
const F2L = ["FR", "FL", "BL", "BR"] as const;
type Slot = (typeof F2L)[number];
/** The shortest next pair from here. */
function pair(done: Slot[] = []) {
  const ways = F2L.filter((x) => !done.includes(x)).map((slot) => ({ slot, way: solved(done.length ? CFOP_TRAINERS.xxcross(done[0], slot) : CFOP_TRAINERS.xcross(slot)) }));
  const best = ways.filter((x) => x.way).sort((a, b) => a.way!.length - b.way!.length)[0];
  return { slot: best.slot, way: quarters(best.way!.join(" ")) };
}
/** A wrong answer to "Where is it?": one turn of the top beside the right one. */
async function wrongAnswer() {
  const q = await p.run(() => document.querySelector<HTMLElement>("[data-testid=follow-question]")!.innerText);
  const x = F2L.flatMap((slot) => (["corner", "edge"] as const).map((asked) => ({ slot, asked }))).find((c) => q.includes(pieceText(frame, c.slot, c.asked)))! as never;
  let s: State = state();
  if (placeOf(s, frame, x)![0] !== "U") return [frame.face.U, frame.face.R];
  const u: string[] = [frame.face.U];
  while (placeOf(s, frame, x) !== targetOf(x)) {
    u.push(frame.face.U);
    s = applyMoves(s, frame.face.U);
  }
  return [...u, frame.face.R];
}
/** Crosses of 6, all of them one turn too long and without either idea. */
const plainTries = (n: number) => Array.from({ length: n }, (_, i) => {
  const { state } = shortScramble(solvedState(), frame, 6);
  const at = Date.now() - (n - i) * 60_000;
  const moves = ["U", "U'", "U", "U'", "U", "U'", "U"].map((move, k) => ({ move, timestamp: k * 200, relativeMs: k * 200, phase: "active" }));
  return { id: `plain${i}`, startedAt: at, endedAt: at, type: "cross", face: "U", targetLength: 6, scramble: "", timeMs: 1200, moves, moveCount: 7, optimalLength: 6, overhead: 1, longestPauseMs: 200, planMs: 12_000, trainMode: "plan", difficulty: "auto", passed: true, caseState: encodeState(state), frameId: frame.id, isDNF: false };
});
/** After a try: the analysis is there, and the coach's way if he has one. */
const judged = async () => {
  await Bun.sleep(1500);
  await scrambled();
};
const settings = (type: string, n: number, more: object = {}) => ({ nact_trainers: JSON.stringify({ type, sounds: false, difficulty: { [type]: "fixed" }, levels: { [type]: n }, ...more }) });
async function practise(keys: Record<string, string>, tab = "Cross", connect = true) {
  await fresh({ seed: "/none.json", keys, connect });
  await open(tab);
}

// ─── the better way on the page's cube ───

const shownTurn = () => p.run(() => [...document.querySelectorAll("[data-testid=better] button")].findIndex((b) => b.hasAttribute("aria-current")));
/** Played with the gesture where nothing else waits for it, stepped by pressing a turn, ended by turning the cube. */
async function wayWorks() {
  await turn(["U", "U", "U", "U"], 120);
  await Bun.sleep(1100);
  if ((await shownTurn()) < 0) throw new Error("four turns do not play the better way");
  await p.press(/^The better way, turn 2/);
  await Bun.sleep(700);
  if ((await shownTurn()) !== 1) throw new Error(`turn 2 pressed, turn ${(await shownTurn()) + 1} shown`);
  const [first] = quarters(await wanted());
  await turn([first]);
  if ((await shownTurn()) >= 0) throw new Error("the cube is turned, and the way still plays");
  await turn([first.endsWith("'") ? first[0] : `${first}'`]);
  await Bun.sleep(300);
}

const views = (name: string, keys: Record<string, string>) => async () => {
  begin(`Cross, ${name}`);
  await practise({ ...settings("cross", 5), ...keys });
  await scrambled();
  await now("scramble", SETUP);
  await scramble();
  await turn(longCross());
  await judged();
  await now("missed, with the better way", WAY);
  await still();
};

export const crossPhases: Record<string, () => Promise<void>> = {
  cross: async () => {
    begin("Cross");
    await practise(settings("cross", 5), "Cross", false);
    await now("no cube", ["no-cube", "cube"]);
    await p.run(() => void (window as any).__nactSimulateConnect());
    await scrambled();
    await now("scramble", SETUP);
    await scramble();
    await now("planning", PLAN);
    await turn(longCross());
    await judged();
    if (/gave up/.test(await p.run(() => document.body.innerText))) throw new Error(`a finished cross counts as given up: ${await p.run(() => document.body.innerText.slice(0, 900))}`);
    await now("missed, with the better way", [...WAY, GLASS]);
    await p.press("Play it");
    await now("playing the better way", [...WAY, GLASS], 1500);
    await scramble();
    if (await p.run(() => !!document.querySelector("[data-testid=glass]"))) throw new Error("the see-through cubes stand over the scramble");
    await now("planning the same scramble again", PLAN);
    await turn(longCross());
    await judged();
    await now("missed twice", TWICE);
    await wayWorks();
    await scramble();
    await turn(goodCross(), 90);
    await judged();
    await now("passed", RESULT);
    await scramble();
    await turn(longCross().slice(0, 2));
    await now("turning", TURNING);
    await p.press("Skip");
    await judged();
    await now("given up", WAY);
    await still();
  },
  "cross-stops": async () => {
    begin("Cross, a stop");
    await practise(settings("cross", 5));
    await scramble();
    const w = goodCross();
    // between two turns, not inside a half turn
    const at = [3, 2, 4, 1].find((i) => w[i] !== w[i - 1])!;
    for (const [phase, says] of [["once", /Your turns again/], ["twice", /The same turns once more/], ["three times", /That is your hands/]] as const) {
      if (phase !== "once") await scramble();
      await turn(w.slice(0, at));
      await Bun.sleep(900);
      await turn(w.slice(at));
      await judged();
      await now(phase, phase === "three times" ? [...RESULT.filter((n) => n !== "next"), "todo", "hands"] : [...RESULT, "todo"]);
      const text = await p.run(() => document.querySelector("[data-now~=todo]")?.textContent ?? "");
      if (!says.test(text)) throw new Error(`a stop ${phase}: it says "${text}"`);
    }
    await still();
  },
  "cross-front": async () => {
    begin("Cross, another front");
    await practise(settings("cross", 5));
    const text = () => p.run(() => document.querySelector<HTMLElement>("[data-testid=panel]")?.innerText ?? "");
    for (let i = 0; ; i++) {
      await scramble();
      // The shortest way with the most turns behind.
      const ways = stageSolver(CFOP_TRAINERS.cross()).solve(state(), { frame, limit: 40 }).map((w) => w.map(word));
      const behind = (w: string[]) => w.filter((m) => m[0] === frame.face.B).length;
      await turn(quarters(ways.reduce((a, b) => (behind(b) > behind(a) ? b : a)).join(" ")), 90);
      await judged();
      if (/Your own turns, but/.test(await text())) break;
      if (i > 6) throw new Error(`no try was told of another front: ${await text()}`);
    }
    await now("right, and held better", [...RESULT, "ways", "play"]);
    await still();
  },
  "cross-flow": async () => {
    begin("Cross, until it flows");
    await practise(settings("cross", 5));
    await scramble();
    const w = goodCross();
    const at = [3, 2, 4, 1].find((i) => w[i] !== w[i - 1])!;
    const stops = async () => {
      await turn(w.slice(0, at));
      await Bun.sleep(900);
      await turn(w.slice(at));
      await judged();
    };
    const says = async (name: string, want: RegExp) => {
      const text = await p.run((n) => document.querySelector(`[data-now~=${n}]`)?.textContent ?? "", name);
      if (!want.test(text)) throw new Error(`until it flows: ${name} says "${text}", not ${want}`);
    };
    await stops();
    for (const _ of [2, 3]) {
      await scramble();
      await stops();
    }
    await p.press("The whole cross until it flows");
    await scramble();
    await now("slowly", PLAN);
    await says("cue", /Once slowly, without a stop/);
    await turn(w, 800);
    await judged();
    await now("slowly, even", [...RESULT, "todo"]);
    await says("verdict", /Even/);
    await scramble();
    await now("at speed", PLAN);
    await says("cue", /At your normal speed/);
    await stops();
    await now("a stop at speed", [...RESULT, "todo"]);
    await says("verdict", /A stop/);
    for (const head of [/No stop/, /It flows/]) {
      await scramble();
      await turn(w, 90);
      await judged();
      await says("verdict", head);
    }
    await now("it flows", [...RESULT.filter((n) => n !== "next"), "todo"]);
    // The next one is a new one.
    await scramble();
    await says("cue", /Plan all of it/);
    await still();
  },
  "cross-idea": async () => {
    for (const type of ["cross-along", "cross-bottom"]) {
      begin(type === "cross-along" ? "One in, one along" : "Turn the bottom first");
      await practise({ nact_trainers: JSON.stringify({ type, sounds: false }) });
      const at = () => p.run(() => document.querySelector<HTMLElement>("[data-testid=idea-lesson]")?.dataset.at ?? "");
      await now("shown", ["cue", "todo", "cube", "next"], 900);
      await p.wait(() => document.querySelector<HTMLElement>("[data-testid=idea-lesson]")?.dataset.at === "2", "the example played", 12_000);
      await now("shown, at the end", ["cue", "todo", "cube", "next"], 900);
      await p.press("Now turn one along");
      await now("to turn along", ["cue", "hold", "todo", "time", "cube", "next"], 500);
      const due = () => p.run(() => document.querySelector("[data-testid=lesson-turn]")?.textContent ?? "");
      // a wrong turn first: it says to take it back, and the example goes on from there
      const right = await due();
      const wrong = right[0] === "D" ? "L" : "D";
      await turn(physical([wrong]), 120);
      await now("a wrong turn", ["cue", "hold", "todo", "time", "cube", "next"], 500);
      if ((await due()) !== `${wrong}'`) throw new Error(`after a wrong ${wrong} it says ${await due()}`);
      await turn(physical([`${wrong}'`]), 120);
      for (let i = 0; i < 8 && (await due()); i++) {
        await turn(physical([await due()]), 120);
        await Bun.sleep(150);
      }
      await now("turned along", ["cue", "hold", "todo", "time", "cube", "next"], 700);
      if (!+(await at())) throw new Error("the example does not follow the cube");
      await p.press("Start");
      from = rows.length;
      await scrambled();
      await now("scramble", SETUP);
      await scramble();
      await now("planning, the edge named", PLAN);
      await turn(longCross());
      await judged();
      await now("missed, with the way that has it", WAY);
      await scramble();
      await now("the same scramble again", PLAN);
      await turn(goodCross(), 90);
      await judged();
      await now("passed", RESULT);
      await still();
    }
  },
  "cross-missing": async () => {
    begin("Cross, an idea is missing");
    await practise({ ...settings("cross", 6), nact_trainer_attempts: JSON.stringify(plainTries(39)) });
    await scrambled();
    await now("offered on opening", [...SETUP, "offer"]);
    await scramble();
    await turn(longCross());
    await judged();
    await now("a try later: only what the try says", WAY);
    // the fortieth try: said once more with what stands out in all of them, under the page
    if (!/One turn for two edges: you found it in (none|1) of the last 12/.test(await p.run(() => document.querySelector("[data-testid=habits]")?.textContent ?? ""))) throw new Error(`the idea is not among what stands out: ${await p.run(() => document.body.innerText.slice(0, 1500))}`);
    await practise({ ...settings("cross", 6), nact_trainer_attempts: JSON.stringify(plainTries(39)) });
    await scrambled();
    await p.press(/^Practise "One in, one along"/);
    await now("taken up", ["cue", "todo", "cube", "next"], 900);
  },
  "cross-idea-block": async () => {
    begin("Session, one idea");
    await start({ id: "x", skill: "cross", part: "cross", how: { id: "cross-along" }, title: "15 crosses where one turn does two jobs", why: "Your cross takes 8.4 turns. One turn for two edges: you found it in 3 of the last 12 crosses that need it.", goal: "The fewest turns, or one more with the idea in it, in 9 of 15", target: 15, need: 9, minutes: 12, spec: { type: "cross-along", level: 6, bottom: "U" }, startedAt: null, done: 0, passed: 0 });
    const count = (names: string[]) => ["count", ...names];
    await now("shown first", count(["cue", "todo", "cube", "next"]), 900);
    await p.press("Now turn one along");
    await now("to turn along", count(["cue", "hold", "todo", "time", "cube", "next"]), 500);
    await p.press("Skip");
    await scrambled();
    from = rows.length;
    await now("scramble", count(SETUP));
    await scramble();
    await now("planning, the edge named", count(PLAN));
    await still();
    from = rows.length;
    await turn(longCross());
    await judged();
    await now("missed, with the way that has it", count(WAY));
    await scramble();
    await turn(goodCross(), 90);
    await judged();
    await now("passed", count(RESULT));
    // seven of ten: without the name, and still in the block
    for (let i = 0; i < 7; i++) {
      await scramble();
      await turn(goodCross(), 90);
      await judged();
    }
    const text = await p.run(() => document.body.innerText);
    if (!/Now without the name/.test(text) || !text.includes("8 of 15")) throw new Error(`after seven passes in the block: ${text.slice(0, 400)}`);
    await scramble();
    await now("planning, not named", count(PLAN));
  },
  "cross-idea-next": async () => {
    begin("One idea to the next");
    await practise({ nact_trainers: JSON.stringify({ type: "cross-along", sounds: false, autoSteps: { "cross-along": { length: null, limit: 0, help: "none", since: 0 } } }) });
    await p.press("Now turn one along");
    await p.press("Skip");
    const lesson = () => p.run(() => document.querySelector<HTMLElement>("[data-testid=idea-lesson]")?.innerText ?? "");
    for (let i = 0; i < 12 && !(await lesson()); i++) {
      await scramble();
      await turn(goodCross(), 90);
      await Bun.sleep(900);
    }
    if (!/7 of \d+\. Next: Turn the bottom first/.test(await lesson())) throw new Error(`after seven passes: ${await lesson()}`);
    await now("the next one is shown", ["cue", "todo", "cube", "next"]);
    await p.press("Now turn one along");
    await p.press("Skip");
    await scrambled();
    await now("and its first scramble", SETUP);
  },
  "cross-help": async () => {
    begin("Cross, help");
    await practise(settings("cross", 5));
    await scramble();
    await p.press("Help");
    await now("the first turn", [...PLAN, "hint"], 900);
    await p.press("Show all of it");
    await now("all of it", [...PLAN, "ways", "play"], 900);
    await still();
  },
  "cross-follow": async () => {
    for (const type of ["cross-corner", "cross-edge"]) {
      begin(type === "cross-edge" ? "Cross + corner and edge" : "Cross + one corner");
      await practise(settings(type, 3));
      await scrambled();
      await now("scramble", SETUP);
      await scramble();
      await now("planning", PLAN);
      const w = goodCross();
      await turn(w.slice(0, -1));
      await now("turning", ["piece", "cube", "next"]);
      await turn(w.slice(-1));
      await now("the question", ["piece", "cube", "next"]);
      await turn(await wrongAnswer());
      await judged();
      await now("not there", RESULT);
      await still();
    }
  },
  "cross-pairs": async () => {
    for (const type of ["cross-pair", "cross-pairs"]) {
      begin(type === "cross-pairs" ? "Cross + two pairs" : "Cross + first pair");
      await practise(settings(type, 3, { pairWaitMs: 500, secondWaitMs: 500 }));
      await scramble();
      await now("planning", PLAN);
      for (const late of [true, false]) {
        if (!late) await scramble();
        await turn(late ? goodCross() : longCross());
        if (late) await Bun.sleep(1300);
        const first = pair();
        await turn(first.way);
        if (type === "cross-pairs") await turn(pair([first.slot]).way);
        await judged();
        await now(late ? "the pair late" : "the cross too long", late ? RESULT : [...TWICE.filter((n) => n !== "ways" && n !== "play"), "ways?", "play?"]);
      }
      await still();
    }
  },
  "cross-level": async () => {
    begin("Cross");
    await practise({ nact_trainers: JSON.stringify({ type: "cross", sounds: false, difficulty: { cross: "auto" }, autoSteps: { cross: { length: 2, limit: 0, since: 0 } } }) });
    for (let i = 0; i < 12; i++) {
      await scramble();
      await turn(goodCross(), 90);
      await Bun.sleep(900);
      if (await p.run(() => !!document.querySelector("[data-now~=note]"))) break;
    }
    await scrambled();
    await now("level up", [...RESULT, "note"]);
  },
  "cross-flat": views("flat view", { nact_view_flat_view_trainer_other: "true" }),
  "cross-beside": views("the back beside", { nact_view_back_view_trainer_other: "side-by-side" }),
  "cross-both": views("flat view and the back beside", { nact_view_flat_view_trainer_other: "true", nact_view_back_view_trainer_other: "side-by-side" }),
  "cross-block": async () => {
    begin("Session, crosses");
    await start({ id: "x", skill: "cross", part: "cross", title: "20 crosses", why: "Plan the whole cross before the first turn, then turn it without a stop.", goal: "No stop over 0.5 s, and at most one turn more than needed", target: 20, need: 16, minutes: 11, spec: { type: "cross", level: 5, bottom: "U", maxPauseMs: 500, maxMoves: 6 }, startedAt: null, done: 0, passed: 0 });
    await scrambled();
    const count = (names: string[]) => ["count", ...names];
    await now("scramble", count(SETUP));
    await scramble();
    await now("planning", count(PLAN));
    await still();
    // what it is about was said in full until here, and is one line from now on
    from = rows.length;
    await turn(longCross());
    await judged();
    await now("missed, with the better way", count(WAY));
    await scramble();
    await turn(longCross());
    await judged();
    await now("missed twice", count(TWICE));
    await still();
  },
  steps: async () => {
    for (const [type, n] of [["xcross", 5], ["pair", 4]] as const) {
      begin(type === "xcross" ? "XCross" : "Steps, one pair");
      await practise(settings(type, n), type === "xcross" ? "Cross" : "Steps");
      await scrambled();
      await now("scramble", SETUP);
      await scramble();
      await now("planning", type === "xcross" ? PLAN : PLAN.filter((n) => n !== "cue"));
      const w = solved(type === "xcross" ? CFOP_TRAINERS.xcross("FR") : CFOP_TRAINERS.pair("FR"))!;
      await turn([...physical(["U", "U'", "R", "R'"]), ...quarters(w.join(" "))]);
      await judged();
      await now("too long", RESULT);
      await still();
    }
  },
  "steps-f2l": async () => {
    begin("Steps, F2L");
    await practise({ nact_trainers: JSON.stringify({ type: "f2l", sounds: false, slots: ["FR"] }) }, "Steps");
    await scrambled();
    await now("scramble", SETUP);
    await scramble();
    await now("ready", ["cube", "next"]);
    // one slot, the others stay
    const w = quarters(solved(f2lStage(["FR"]))!.join(" "));
    await turn(w.slice(0, 1));
    await now("turning", TURNING);
    await turn(w.slice(1));
    await judged();
    await now("result", ["hold?", "scramble", "cube", "result", "verdict", "fact?", "next"]);
    await still();
  },
};
