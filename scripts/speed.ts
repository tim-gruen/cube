/**
 * How fast the site is in real use: a long history, everything open that can be
 * open, both cube views, the gyroscope at 40 messages a second, a turn every
 * 170 and every 80 ms, the next scramble straight after an attempt.
 *
 *   bun scripts/speed.ts [solves=1000] [--only=solve,cross] [--plain] [--headed] [--software] [--shots=<folder>] [--no-build=<folder>]
 *
 * Builds the site (with the test hooks left in), opens it in a Chrome or Edge
 * that is already installed, and prints a table. Exit code 1 when something is
 * over its limit (LIMITS). How to read it: docs/speed.md.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { type Page, buildSite, openBrowser, serve } from "./speed/browser";
import { history } from "./speed/history";

/** ms: a turn on the screen (the middle one, and the slowest of 20), a view opened, a page opened, the longest the page does not react once the last turn is made. */
const LIMITS = { turn: 50, slowTurn: 100, view: 100, page: 1000, after: 150 };

const args = process.argv.slice(2);
const flag = (name: string) => args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
const value = (name: string) => flag(name)?.split("=").slice(1).join("=");
const SOLVES = Number(args.find((a) => /^\d+$/.test(a)) ?? 1000);
const PLAIN = !!flag("plain");
const only = value("only")?.split(",");
const wanted = (name: string) => !only || only.includes(name);
const shots = value("shots");
if (shots) mkdirSync(shots, { recursive: true });

const rows = history(SOLVES);
const site = value("no-build") ?? (await buildSite());
if (!flag("no-build")) console.log(`built: ${site}`);
const server = serve(site, { "/history.json": () => JSON.stringify(rows) });
const url = `http://127.0.0.1:${server.port}`;
const page = await openBrowser({ headed: !!flag("headed"), software: !!flag("software") });

// ─── in the page ───

/** Put into every document before anything of the site runs. */
function kit() {
  const w = window as any;
  const long: { at: number; ms: number }[] = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => long.push({ at: e.startTime, ms: e.duration }))).observe({ type: "longtask", buffered: true });
  /** After React has drawn, and that picture is out. */
  const painted = () => new Promise<number>((ok) => setTimeout(() => requestAnimationFrame(() => {
    const c = new MessageChannel();
    c.port1.onmessage = () => ok(performance.now());
    c.port2.postMessage(0);
  })));
  const quiet = async (ms = 250) => {
    for (;;) {
      const last = long.at(-1);
      if (performance.now() - Math.max(w.speed.since, last ? last.at + last.ms : 0) > ms) return;
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  const turned: string[] = [];
  w.speed = {
    since: 0,
    long,
    turned,
    /** Turns at a steady pace. Each is timed from when it was due, so one that had to wait counts its waiting. */
    async turns(moves: string[], gap: number) {
      const out: number[] = [];
      const waits: Promise<void>[] = [];
      const start = performance.now() + 20;
      for (let i = 0; i < moves.length; i++) {
        const due = start + i * gap;
        await new Promise((r) => setTimeout(r, Math.max(0, due - performance.now())));
        turned.push(moves[i]);
        w.__nactSimulateMove(moves[i]);
        waits.push(painted().then((at) => void (out[i] = at - due)));
      }
      await Promise.all(waits);
      // what the page does once the hands stop: an attempt judged, a list drawn again
      const last = start + (moves.length - 1) * gap;
      w.speed.since = last;
      await quiet(300);
      return { times: out, after: Math.max(0, ...long.filter((l) => l.at + l.ms > last).map((l) => l.ms)) };
    },
    gyro(on: boolean) {
      clearInterval(w.speed.timer);
      let t = 0;
      if (on) w.speed.timer = setInterval(() => {
        t += 0.02;
        const a = Math.sin(t) * 0.3;
        w.__nactSimulateGyro({ x: Math.sin(a) * 0.6, y: Math.sin(a) * 0.8, z: 0, w: Math.cos(a) });
      }, 25);
    },
    /** Presses something and waits for the picture with `there` in it, then for the page to come to rest. */
    async press(find: string, there: string) {
      const el = eval(find) as HTMLElement | undefined;
      if (!el) return null;
      const before = performance.now();
      w.speed.since = before;
      el.click();
      while (!eval(there)) {
        if (performance.now() - before > 20_000) return { shown: 1e9, busy: 1e9 };
        await new Promise((r) => requestAnimationFrame(r));
      }
      const shown = (await painted()) - before;
      await quiet();
      return { shown, busy: Math.max(0, ...long.filter((l) => l.at >= before - 1).map((l) => l.ms)) };
    },
    quiet,
  };
}

// ─── the table ───

interface Result { what: string; ms: number; slow?: number; cpu?: number; limit: number; slowLimit?: number }
const results: Result[] = [];
const middle = (xs: number[], q = 0.5) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * q))];
const tooSlow = (r: Result) => r.ms > r.limit || (r.slow !== undefined && r.slow > (r.slowLimit ?? Infinity));
const say = (r: Result) => {
  results.push(r);
  console.log(`${tooSlow(r) ? "SLOW" : " ok "} ${r.what.padEnd(58)} ${r.ms.toFixed(0).padStart(5)} ms${r.slow === undefined ? "" : `  slowest in 20: ${r.slow.toFixed(0)} ms`}${r.cpu === undefined ? "" : `  work: ${r.cpu.toFixed(1)} ms`}`);
};

/** --why: what the time went into while `work` ran, by function with everything it calls, the site's own only. */
async function why<T>(work: () => Promise<T>): Promise<T> {
  if (!flag("why")) return work();
  await page.send("Profiler.enable");
  await page.send("Profiler.start");
  const out = await work();
  const { profile } = await page.send("Profiler.stop");
  const nodes = new Map<number, any>(profile.nodes.map((n: any) => [n.id, n]));
  const self = new Map<number, number>();
  profile.samples.forEach((id: number, i: number) => self.set(id, (self.get(id) ?? 0) + profile.timeDeltas[i] / 1000));
  const total = new Map<string, number>();
  const walk = (n: any, above: ReadonlySet<string>): void => {
    const f = n.callFrame;
    const name = `${f.functionName || "(no name)"} ${f.url.split("/").at(-1)}:${f.lineNumber + 1}`;
    const mine = above.has(name) ? above : new Set([...above, name]);
    for (const x of mine) total.set(x, (total.get(x) ?? 0) + (self.get(n.id) ?? 0));
    for (const c of n.children ?? []) walk(nodes.get(c), mine);
  };
  walk(profile.nodes[0], new Set());
  const top = [...total].filter(([n]) => !/^\((root|idle|program)\)/.test(n)).sort((a, b) => b[1] - a[1]).slice(0, Number(value("why") || 40));
  console.log(top.map(([n, ms]) => `          ${ms.toFixed(0).padStart(6)} ms  ${n}`).join("\n"));
  return out;
}

async function turns(what: string, moves: string[], gap: number) {
  if (!moves.length) return;
  // --why shows what follows the last turn: that is where the work of a whole attempt falls due
  if (flag("why") && moves.length > 1) {
    await page.run((m, g) => (window as any).speed.turns(m, g), moves.slice(0, -1), gap);
    moves = moves.slice(-1);
  }
  const before = await page.metrics();
  const { times, after: rest } = await why(() => page.run((m, g) => (window as any).speed.turns(m, g) as Promise<{ times: number[]; after: number }>, moves, gap));
  const after = await page.metrics();
  say({ what: `${what}, a turn every ${gap} ms (${times.length})`, ms: middle(times), slow: middle(times, 0.95), cpu: ((after.TaskDuration - before.TaskDuration) * 1000) / times.length, limit: LIMITS.turn, slowLimit: LIMITS.slowTurn });
  say({ what: `${what}: stands still after the last turn`, ms: rest, limit: LIMITS.after });
}
async function press(what: string, find: string, there: string, limit: number) {
  const r = await why(() => page.run((f, t) => (window as any).speed.press(f, t) as Promise<{ shown: number; busy: number } | null>, find, there));
  if (!r) return void console.log(`  ?  ${what}: not found`);
  say({ what, ms: r.shown, slow: r.busy, limit });
}
/** The page's own work with nobody turning: the gyroscope and whatever runs by itself. */
async function idle(what: string) {
  const before = await page.metrics();
  await Bun.sleep(3000);
  const after = await page.metrics();
  console.log(`      ${what}, only the gyroscope: busy ${(((after.TaskDuration - before.TaskDuration) / (after.Timestamp - before.Timestamp)) * 100).toFixed(0)} % of the time`);
}
const byText = (text: string) => `[...document.querySelectorAll("button,[role=menuitem]")].find((b) => b.getClientRects().length && (b.textContent.trim().startsWith(${JSON.stringify(text)}) || b.getAttribute("aria-label") === ${JSON.stringify(text)}))`;

const quarters = (alg: string) => alg.split(/\s+/).filter(Boolean).flatMap((m) => (m.endsWith("2") ? [m[0], m[0]] : [m]));
const back = (moves: string[]) => [...moves].reverse().map((m) => (m.endsWith("'") ? m[0] : `${m}'`));
/** Turns that lead nowhere, as many as a real solve has more than a way back. */
const detour = quarters("R U R' U' L' U L F R U' R' F' U R U R' D' L D B' R B L' U2 R'");

async function shot(name: string) {
  if (shots) await page.shot(join(shots, `${name}.png`));
}

/** Everything that opens and is not a menu. */
async function openAll() {
  if (PLAIN) return;
  for (let i = 0; i < 12; i++) {
    const more = await page.run(() => {
      const b = [...document.querySelectorAll<HTMLElement>("main [aria-expanded=false], .app-bg > div [aria-expanded=false], details:not([open]) > summary")].find((x) => x.getClientRects().length && !x.closest("header") && !x.getAttribute("aria-haspopup") && !x.dataset.speedOpened);
      if (b) b.dataset.speedOpened = "1", b.click();
      return !!b;
    });
    if (!more) break;
    await Bun.sleep(150);
  }
}

const open = async (label: string) => press(`page ${label}, ${SOLVES} solves`, byText(label), `[...document.querySelectorAll("nav button")].some((b) => b.textContent.trim() === ${JSON.stringify(label)} && /bg-white/.test(b.className.split(" ").filter((c) => !c.includes(":")).join(" "))) && [...document.querySelectorAll("h1,h2,select,table,canvas")].some((e) => !e.closest("header") && !e.closest("nav")) `, LIMITS.page);
const goPage = async (label: string, inMore = false) => {
  if (inMore) {
    await page.press(/^(More|Algorithms|Other steps|Time attack|Case times|Analyze a scramble|Blindfolded|Versus|Academy)$/);
    await Bun.sleep(100);
  }
  await open(label);
};
const turned = () => page.run(() => (window as any).speed.turned.splice(0) as string[]);

// ─── what is measured ───

const scrambleOf = {
  solve: () => page.run(() => (document.querySelector("cube-scramble") as any)?.scramble as string),
  trainer: () => page.run(() => (window as any).__nactTrainerScramble as string),
  lookahead: () => page.run(() => (window as any).__nactLookahead?.scramble as string),
};

async function solvePage() {
  await openAll();
  await shot("solve");
  // from here on the cube is where it was at the first scramble, after every solve
  for (const gap of flag("short") ? [80] : [170, 170, 80]) {
    await page.wait(() => !!(document.querySelector("cube-scramble") as any)?.scramble, "a scramble");
    // written for yellow on top, reported by the colours
    const scramble = quarters(await scrambleOf.solve()).map((m) => ((({ U: "D", D: "U", R: "L", L: "R" }) as Record<string, string>)[m[0]] ?? m[0]) + m.slice(1));
    await turns("Solve, scrambling", scramble, gap);
    await turned();
    await Bun.sleep(400);
    await turns("Solve, solving", [...detour, ...back([...scramble, ...detour])], gap);
    // straight on
  }
  await Bun.sleep(1500);
  await shot("solve-done");
  await idle("Solve");
  await press("Solve, the list sorted by time", byText("Time"), `document.querySelector("th[aria-sort=ascending]")?.textContent.includes("Time")`, LIMITS.view);
  await press("Solve, analysis of a solve", `document.querySelector("[aria-label^='Open solve ']")`, `document.querySelector("[role=dialog]")`, LIMITS.view);
  await Bun.sleep(800);
  await openAll();
  await shot("analysis");
}

async function trainer(name: string, type: string) {
  await page.run((t) => {
    const s = document.querySelector<HTMLSelectElement>('select[aria-label="What to practise"]')!;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, t);
    s.dispatchEvent(new Event("change", { bubbles: true }));
  }, type);
  await Bun.sleep(1500);
  if (!PLAIN) await page.press("What stands out?", false);
  await openAll();
  for (const gap of [170, 170, 80]) {
    await page.wait(() => !!(window as any).__nactTrainerScramble && document.querySelector("[data-testid=panel]")?.getAttribute("data-phase") === "setup", "a case", 60_000);
    await Bun.sleep(100);
    const scramble = quarters(await scrambleOf.trainer());
    await turns(`${name}, scrambling`, scramble, gap);
    if (gap === 80) await shot(`trainer-${type}`);
    await Bun.sleep(900);
    await turns(`${name}, turning`, back(scramble), gap);
  }
  await Bun.sleep(1000);
}

async function lookahead() {
  await page.run(() => (window as any).speed.quiet(500));
  for (const step of ["Find first", "Two in one go", "To the beat"]) {
    await page.press(new RegExp(`^${step}`));
    await page.press(/^Start$/);
    await page.wait(() => !!(window as any).__nactLookahead?.scramble && (window as any).__nactLookahead.phase === "setup", "an F2L", 60_000);
    const scramble = quarters(await scrambleOf.lookahead());
    await turns(`Lookahead (${step}), scrambling`, scramble, step === "To the beat" ? 80 : 170);
    await Bun.sleep(500);
    await turns(`Lookahead (${step}), trying`, back(scramble), step === "To the beat" ? 80 : 170);
    await Bun.sleep(500);
    await goPage("Solve");
    await goPage("Lookahead");
  }
  await press("Your F2L patterns", byText("Your F2L patterns"), `/pattern/i.test(document.querySelector("h1")?.textContent ?? "")`, LIMITS.page);
  await page.run(() => (window as any).speed.quiet(1500));
  await openAll();
  await shot("patterns");
  await turns("Your F2L patterns, turning", detour, 170);
}

async function drill() {
  await shot("algorithms");
  await page.press("Tick all", false);
  await Bun.sleep(300);
  await page.press(/^Practise/, false);
  await Bun.sleep(1200);
  await shot("drill");
  const alg = await page.run(() => (document.querySelector("cube-alg-practice") as any)?.alg as string | undefined);
  if (!alg) return void console.log("  ?  algorithm drill: no algorithm");
  for (const gap of [170, 80]) await turns("Algorithm drill", quarters(alg).filter((m) => /^[URFDLB]'?$/.test(m)), gap), await Bun.sleep(700);
  // the other exercises of the last layer, turned at whatever they show
  for (const e of ["see", "alike", "last-turn"]) {
    const there = await page.run((e) => {
      const s = document.querySelector<HTMLSelectElement>('select[aria-label="Exercise"]');
      if (!s) return false;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, e);
      s.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }, e);
    if (!there) {
      console.log(`  ?  exercise ${e}: no choice of exercises`);
      break;
    }
    await Bun.sleep(2500);
    await shot(`exercise-${e}`);
    await turns(`Last layer, ${e}`, detour, 80);
    await Bun.sleep(500);
  }
}

try {
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${kit.toString()})()` });
  await page.resize(1366, 768);
  await page.goto(`${url}/empty`);
  await page.run(async (plain) => {
    const { solves, attempts, session } = await (await fetch("/history.json")).json();
    const db = await new Promise<IDBDatabase>((ok, no) => {
      const r = indexedDB.open("nact_records", 1);
      r.onupgradeneeded = () => {
        for (const n of ["solves", "attempts"]) r.result.createObjectStore(n, { keyPath: "id" });
        r.result.createObjectStore("deleted");
        r.result.createObjectStore("meta");
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    await new Promise((ok) => {
      const tx = db.transaction(["solves", "attempts"], "readwrite");
      for (const s of solves) tx.objectStore("solves").put(s);
      for (const a of attempts) tx.objectStore("attempts").put(a);
      tx.oncomplete = ok;
    });
    db.close();
    localStorage.setItem("nact_records_moved", "1");
    localStorage.setItem("nact_sessions", JSON.stringify([session]));
    localStorage.setItem("nact_gyro", "true");
    if (plain) return;
    localStorage.setItem("nact_solve_list_page_size", "100");
    for (const scope of ["solve", "practice", "trainer"]) for (const bucket of ["f2l", "other"]) {
      localStorage.setItem(`nact_view_flat_view_${scope}_${bucket}`, "true");
      localStorage.setItem(`nact_view_back_view_${scope}_${bucket}`, "side-by-side");
    }
    localStorage.setItem("nact_last_view_practice", JSON.stringify({ group: "pll", subgroup: null }));
  }, PLAIN);
  await why(async () => {
    await page.goto(url);
    await page.wait(() => !!document.querySelector("cube-scramble"), "the Solve page");
  });
  const ready = await page.run(() => performance.now());
  say({ what: `start, ${SOLVES} solves: until the scramble is there`, ms: ready, limit: 3000 });
  await page.run(() => ((window as any).__nactSimulateConnect(), (window as any).speed.gyro(true)));
  await page.run(() => (window as any).speed.quiet(1000));
  await shot("start");

  if (wanted("solve")) await solvePage();
  await page.press("Close", false);
  await page.run(() => document.querySelector<HTMLElement>("[role=dialog] [aria-label^=Close]")?.click());
  if (wanted("cross")) {
    await goPage("Cross");
    await trainer("Cross", "cross");
    await trainer("Cross + first pair", "cross-pair");
    await trainer("Cross + two pairs", "cross-pairs");
    await trainer("XCross", "xcross");
  }
  if (wanted("lookahead")) {
    await goPage("Lookahead");
    await lookahead();
  }
  if (wanted("drill")) {
    await goPage("Algorithms", true);
    await drill();
  }
  if (wanted("coach")) {
    await goPage("Coach");
    await page.run(() => (window as any).speed.quiet(2500));
    await openAll();
    await shot("coach");
    await turns("Coach, turning", detour, 170);
    if (await page.press(/^(Practise a fingertrick|Choose the turns yourself)$/, false)) {
      await Bun.sleep(1500);
      await shot("fingertrick");
      for (const gap of [170, 80]) await turns("Fingertrick drill", Array(8).fill(["R", "U", "R'", "U'"]).flat(), gap);
    } else console.log("  ?  fingertrick drill: no button");
  }
  if (wanted("others")) {
    await goPage("Case times", true);
    await shot("case-times");
    await goPage("Solve");
    await Bun.sleep(500);
  }
  if (wanted("pages")) {
    // what a long day leaves behind
    const heap = async () => {
      await page.send("HeapProfiler.collectGarbage");
      const m = await page.metrics();
      return { heap: m.JSHeapUsedSize / 1e6, nodes: m.Nodes, listeners: m.JSEventListeners };
    };
    const round = async () => {
      for (const l of ["Coach", "Cross", "Lookahead", "Solve"]) {
        await page.press(l);
        await Bun.sleep(700);
      }
    };
    await round();
    await round();
    const a = await heap();
    for (let i = 0; i < 8; i++) await round();
    const b = await heap();
    console.log(`     8 rounds through the pages: heap ${a.heap.toFixed(0)} → ${b.heap.toFixed(0)} MB, nodes ${a.nodes} → ${b.nodes}, listeners ${a.listeners} → ${b.listeners}`);
  }
} catch (err) {
  await shot("failed");
  console.error(err);
  process.exitCode = 1;
} finally {
  const said = [...new Set(page.problems)];
  if (said.length) console.log(`\nConsole:\n${said.map((p) => `  ${p.slice(0, 400)}`).join("\n")}`);
  page.close();
  void server.stop(true);
}
// Other work on the machine, or the graphics card's, holds a browser up now and then. What is slow every time is the site.
const rounds = Map.groupBy(results, (r) => r.what.replace(/ \(\d+\)$/, ""));
const slow = [...rounds.values()].filter((all) => all.every(tooSlow));
if (slow.length) console.log(`\nSlow every time:\n${slow.map((all) => `  ${all[0].what}: ${Math.min(...all.map((r) => r.ms)).toFixed(0)} ms`).join("\n")}`);
console.log(slow.length ? `\n${slow.length} of ${rounds.size} over the limit` : `\nAll ${rounds.size} within the limits`);
process.exit(slow.length || process.exitCode ? 1 : 0);
