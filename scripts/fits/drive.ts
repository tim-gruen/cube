/** What the phases of scripts/fits are played with: the site in a browser, a cube that turns, a made-up history, blocks of the coach. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSite, openBrowser, serve } from "../speed/browser";
import * as cube from "./cube";

const value = (n: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const site = value("site") ?? (await buildSite());
const shots = value("shots");
if (shots) mkdirSync(shots, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "cube-fits-"));
const history = (solves: number, kind: string) => {
  const file = join(tmp, `${kind}.json`);
  const r = Bun.spawnSync(["bun", join(import.meta.dir, "../coach-seed.ts"), file, String(solves), kind]);
  if (r.exitCode) throw new Error(r.stderr.toString());
  return readFileSync(file, "utf8");
};
const seeds: Record<string, string> = { "/seed.json": history(400, "human"), "/none.json": "{}" };
const server = serve(site, Object.fromEntries(Object.entries(seeds).map(([k, v]) => [k, () => v])));
const url = `http://127.0.0.1:${server.port}`;
export const p = await openBrowser({});
export const done = () => {
  p.close();
  void server.stop(true);
  if (!value("site")) rmSync(site, { recursive: true, force: true });
  rmSync(tmp, { recursive: true, force: true });
};

/** Width, height, and what it is. The first is the one played in. */
export const SIZES: [number, number, string][] = [
  [1440, 700, "MacBook with the dock and bookmarks"],
  [1440, 780, "MacBook"],
  [1512, 860, "MacBook Pro 14"],
  [1280, 640, "MacBook Air 13, scaled up"],
  [1366, 768, "small laptop"],
  [1920, 1080, "full HD"],
  [390, 844, "phone"],
];
const sizes = value("sizes") ? SIZES.filter(([w, h]) => value("sizes")!.split(",").includes(`${w}x${h}`)) : SIZES;

export interface Row { phase: string; size: string; /** What is not in the window, and by how many pixels; null: it is not on the page at all. */ out: { name: string; by: number | null }[]; /** How far the page scrolls. */ over: number; places: Record<string, [number, number, number]> }
export const rows: Row[] = [];

const measure = (names: string[]) =>
  p.run((names) => {
    window.scrollTo(0, 0);
    const seen = (e: Element) => {
      if (!e.getClientRects().length) return false;
      for (let x: Element | null = e; x; x = x.parentElement) if (["hidden", "collapse"].includes(getComputedStyle(x).visibility) || getComputedStyle(x).display === "none") return false;
      return true;
    };
    const places: Record<string, [number, number, number]> = {};
    const out: { name: string; by: number | null }[] = [];
    for (const wanted of names) {
      const name = wanted.replace("?", "");
      // a name, or a selector for what a page tells apart anyway
      const all = [...document.querySelectorAll<HTMLElement>(/^[\w-]+$/.test(name) ? `[data-now~="${name}"]` : name)].filter(seen);
      // a full screen layer hides what is below it
      const layers = [...document.querySelectorAll<HTMLElement>(".fixed.inset-0")].filter((e) => seen(e) && getComputedStyle(e).pointerEvents !== "none");
      const there = layers.length ? all.filter((e) => layers.at(-1)!.contains(e)) : all;
      // of a selector the first one, of a mark all
      const mine = /^[\w-]+$/.test(name) ? there : there.slice(0, 1);
      if (!mine.length) {
        if (!wanted.endsWith("?")) out.push({ name, by: null });
        continue;
      }
      let by = 0;
      for (const e of mine) {
        for (let x = e.parentElement; x; x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowY) && x !== document.documentElement && x !== document.body) x.scrollTop = 0;
        const r = e.getBoundingClientRect();
        let top = 0, bottom = innerHeight;
        for (let x = e.parentElement; x && x !== document.body && x !== document.documentElement; x = x.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(x).overflowY)) { const b = x.getBoundingClientRect(); top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); }
        by = Math.max(by, r.bottom - bottom, top - r.top, r.right - innerWidth, -r.left);
        places[name] ??= [Math.round(r.left), Math.round(r.top), Math.round(r.bottom)];
      }
      if (by > 1) out.push({ name, by: Math.round(by) });
    }
    return { out, places, over: document.documentElement.scrollHeight - innerHeight };
  }, names);

let title = "";
export const page = (t: string) => void (title = t);
/** The page is in this phase now: these are what matters in it, by their `data-now` ("?": when it is there). Measured in every size. */
export async function now(phase: string, names: string[], wait = 500) {
  await Bun.sleep(wait);
  const full = `${title}, ${phase}`;
  for (const [w, h] of sizes) {
    await p.resize(w, h);
    await p.run(() => new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 120))));
    const m = await measure(names);
    rows.push({ phase: full, size: `${w}x${h}`, ...m });
    if (shots && (w === 1440 && h === 700 || value("all") !== undefined)) await p.shot(`${shots}/${full.replace(/[^a-z0-9]+/gi, "-")}-${w}x${h}.png`);
  }
  await p.resize(1440, 700);
  const bad = rows.filter((r) => r.phase === full && r.out.length);
  console.log(`${bad.length ? "OUT " : " ok "} ${full}`);
  for (const b of bad) console.log(`         ${b.size.padEnd(10)} ${b.out.map((o) => `${o.name} ${o.by === null ? "is not there" : `+${o.by}`}`).join(", ")}`);
}

// ─── the cube ───

export const quarters = (alg: string) => (alg ?? "").split(/\s+/).filter(Boolean).flatMap((m) => (m.includes("2") ? [m[0], m[0]] : [m]));
/** A turn as it is written for yellow on top and green in front, the way the cube reports it; and the other way round. */
export const held = (m: string) => (({ U: "D", D: "U", R: "L", L: "R", F: "F", B: "B" }) as Record<string, string>)[m[0]] + m.slice(1);
export const back = (ms: string[]) => [...ms].reverse().map((m) => (m.endsWith("'") ? m[0] : `${m}'`));
export async function turn(ms: string[], gap = 90, until?: () => unknown) {
  for (const m of ms) {
    if (until && (await p.run(until))) return;
    cube.did(m);
    await p.run((x) => void (window as any).__nactSimulateMove(x), m);
    await Bun.sleep(gap);
  }
}
export const way = cube.way;

// ─── the coach's blocks ───

const block = (skill: string, title: string, goal: string, target: number, spec: any, why = "You wait 1.8 s before the first pair.", how?: any) => ({ id: "x-" + skill, skill, part: null, title, why, goal, target, need: Math.ceil(target * 0.6), minutes: 5, spec, startedAt: null, done: 0, passed: 0, ...(how && { how }) });
export const BLOCKS: Record<string, any> = {
  cases: block("f2l-cases", "12 F2L cases, mixed", "The short way without help, in 7 of 12", 12, { type: "f2l-cases", bottom: "U" }),
  find: block("lookahead", "8 F2Ls with the next pair found first", "No stop inside a pair and no turns for nothing, in 5 of 8", 8, { type: "lookahead", step: "find" }, undefined, { id: "find-first" }),
  beat: block("lookahead", "12 F2Ls to a beat", "No stop between pairs and no turns for nothing, in 8 of 12", 12, { type: "lookahead" }, undefined, { id: "f2l-pauses" }),
  recog: block("recog:pll", "20 PLLs to recognise", "Started within 1.2 s, in 12 of 20", 20, { type: "recog", kind: "pll", bottom: "U", maxMs: 1200 }),
  alike: block("alike:pll", "12 times Ja and Jb, mixed", "The right algorithm at the first go, in 8 of 12", 12, { type: "alike", kind: "pll", cases: ["Ja", "Jb"] }),
  lastturn: block("last-turn", "12 PLLs with the last turn", "The last turn without a stop before it, in 8 of 12", 12, { type: "last-turn" }),
  flow: block("ll-flow", "12 last pairs into the OLL", "OLL within 0.9 s, in 8 of 12", 12, { type: "ll-flow", maxMs: 900 }),
  drill: block("drill:pll:T", "20 times T perm", "Under 2.0 s without a mistake, in 12 of 20", 20, { type: "drill", kind: "pll", name: "T", maxMs: 2000 }),
  turns: block("turns:R U R' U'", "25 times R U R' U'", "Evenly, first slowly and then faster, in 15 of 25", 25, { type: "turns", sequence: ["R", "U", "R'", "U'"] }),
  warmup: { ...block("solves:warm-up", "3 solves to warm up", "Nothing to pass", 3, { type: "solves", mark: "any", maxMs: 0 }, "Loose and easy. The time does not matter."), need: 3 },
  slow: block("solves:f2l-inside", "5 slow solves", "No stop inside a pair, in 3 of 5", 5, { type: "solves", mark: "f2l_inside", maxMs: 500 }, "So slow that you never have to stop."),
  solves: block("solves:first-pair", "15 timed solves", "First pair within 1.5 s of the cross, in 9 of 15", 15, { type: "solves", mark: "first_pair", maxMs: 1500 }, "Pick the first corner before you start, and watch it."),
};
const today = () => {
  const d = new Date(Date.now() - 4 * 3600_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// ─── opening ───

/** A new visitor's browser with this history, a plan of these blocks (`null`: the coach works out its own), and a cube. */
export async function fresh({ blocks = null as any, seed = "/seed.json", connect = true, keys = {} as Record<string, string> } = {}) {
  cube.reset();
  await p.resize(1440, 700);
  await p.goto(`${url}/empty`);
  await p.run(
    async (plan, seed, keys) => {
      localStorage.clear();
      for (const d of await indexedDB.databases()) await new Promise((ok) => { const r = indexedDB.deleteDatabase(d.name!); r.onsuccess = r.onerror = r.onblocked = ok; });
      for (const [k, v] of Object.entries({ ...(await (await fetch(seed)).json()), ...keys })) localStorage.setItem(k, v as string);
      if (plan) localStorage.setItem("nact_coach", JSON.stringify({ v: 1, goal: null, minutes: 30, plans: [plan] }));
    },
    blocks ? { day: today(), minutes: 30, level: 12, session: { startedAt: Date.now() - 1000 }, blocks } : null,
    seed,
    keys
  );
  await p.goto(url);
  await p.wait(() => !!document.querySelector("cube-scramble"), "the Solve page");
  if (connect) await p.run(() => void (window as any).__nactSimulateConnect());
  await Bun.sleep(500);
}
/** Today's session begun with this block (or these), its opening read. `between`: what stands before the exercise is shown to it. */
export async function start(blocks: any, between?: (i: number) => Promise<void>, keys: Record<string, string> = {}) {
  await fresh({ blocks: Array.isArray(blocks) ? blocks : [blocks], keys });
  await p.press("Coach");
  await p.wait(() => [...document.querySelectorAll("main button")].some((b) => /^(Start|Go on)/.test(b.textContent!.trim())), "the plan", 60_000);
  await Bun.sleep(300);
  await p.press(/^(Go on with today's session|Start today's session|Go on|Start)$/);
  await Bun.sleep(1500);
  await through(between);
}
/** On from what stands before an exercise: no voice, no solves to go through. */
const past = () =>
  p.run(() => {
    const b = [...document.querySelectorAll<HTMLButtonElement>("[role=dialog][aria-modal=true] button")];
    (b.find((x) => /^(No|Straight to the exercise)$/.test(x.textContent!.trim())) ?? b.find((x) => /^Start/.test(x.textContent!.trim())))?.click();
  });
/** `stop`: up to the change of hold. */
export async function through(between?: (i: number) => Promise<void>, stop = false) {
  for (let i = 0; i < 6; i++) {
    if (stop && (await p.run(() => !!document.querySelector("[data-testid=hold-change]")))) return;
    if (await holds()) continue;
    if (!(await p.run(() => !!document.querySelector("[role=dialog][aria-modal=true]")))) return;
    await between?.(i);
    await past();
    await Bun.sleep(1200);
  }
}
/** Asked to hold the cube another way than on the page before: it is held so. */
export const holds = async () => {
  if (!(await p.run(() => !!document.querySelector("[data-testid=hold-change]")))) return false;
  await p.press("I hold it like that");
  await Bun.sleep(1200);
  return true;
};
export const open = async (tab: string) => {
  if (["Solve", "Coach", "Cross", "Lookahead"].includes(tab)) await p.press(tab);
  else {
    await p.press("More");
    await Bun.sleep(200);
    await p.press(new RegExp(`^${tab}`));
  }
  await Bun.sleep(1200);
  await holds();
};
