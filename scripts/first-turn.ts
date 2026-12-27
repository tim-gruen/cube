/**
 * Does Solve react to the first turn of a scramble as fast as Cross does?
 *
 *   bun scripts/first-turn.ts [rounds=5] [--no-build=<folder>] [--fast]
 *
 * Told by a user: the turns were taken in, but the scramble came into view
 * late, by the same time every time, and only on Solve. On a good graphics
 * card nothing of it can be measured. So the browser here draws without one and
 * the site is told it has one (else it would draw its simple cube, see
 * services/graphics). `--fast`: with the graphics card.
 *
 * For each turn that changes the view: the longest time without a new frame in
 * the 0.4 s after it (3 s after the last turn of a solve). Fails when Solve
 * takes noticeably longer than Cross. Why it did: services/hiddenCubes.
 */
import { buildSite, openBrowser, serve } from "./speed/browser";

const args = process.argv.slice(2);
const ROUNDS = Number(args.find((a) => /^\d+$/.test(a)) ?? 5);
const FAST = args.includes("--fast");
/** ms Solve may take longer than Cross. Two frames. */
const SLACK = 34;
/** The last turn also judges and saves the solve: work, not waiting. */
const SOLVED = 250;

const site = args.find((a) => a.startsWith("--no-build="))?.slice(11) ?? (await buildSite());
const server = serve(site, {});
const page = await openBrowser({ software: !FAST });
const quarters = (alg: string) => alg.split(/\s+/).filter(Boolean).flatMap((m) => (m.endsWith("2") ? [m[0], m[0]] : [m]));
const back = (moves: string[]) => [...moves].reverse().map((m) => (m.endsWith("'") ? m[0] : `${m}'`));
/** Turns that lead nowhere, as many as a real solve has more than a way back. */
const detour = quarters("R U R' U' L' U L F R U' R' F' U R U R' D' L D B' R B L' U2 R'");
const middle = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

function kit() {
  for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) {
    const get = C.prototype.getParameter;
    C.prototype.getParameter = function (this: WebGLRenderingContext, p: number) {
      const r = get.call(this, p);
      return typeof r === "string" && /swiftshader|software|basic render/i.test(r) ? "ANGLE (a graphics card)" : r;
    } as never;
  }
  const w = window as any;
  w.turn = async (move: string, ms: number) => {
    let longest = 0;
    const start = performance.now();
    let last = start;
    w.__nactSimulateMove(move);
    while (last - start < ms) {
      await new Promise((r) => requestAnimationFrame(r));
      const now = performance.now();
      longest = Math.max(longest, now - last);
      last = now;
    }
    return longest;
  };
  w.turns = async (moves: string[], gap: number) => {
    for (const m of moves) {
      w.__nactSimulateMove(m);
      await new Promise((r) => setTimeout(r, gap));
    }
  };
}
const turn = (move: string, ms = 400) => page.run((m, ms) => (window as any).turn(m, ms) as Promise<number>, move, ms);
const turns = (moves: string[], gap: number) => page.run((m, g) => (window as any).turns(m, g) as Promise<void>, moves, gap);

interface Times { first: number[]; scrambled: number[]; started: number[]; solved: number[] }
/** The first round, with no result standing there yet, only warms up. */
async function play(scrambleNow: () => Promise<string>, extra: string[]): Promise<Times> {
  const out: Times = { first: [], scrambled: [], started: [], solved: [] };
  for (let i = 0; i <= ROUNDS; i++) {
    const scramble = quarters(await scrambleNow());
    await Bun.sleep(2000); // the result is read
    const first = await turn(scramble[0]);
    await turns(scramble.slice(1, -1), 60);
    await Bun.sleep(300);
    const scrambled = await turn(scramble.at(-1)!);
    const way = [...extra, ...back([...scramble, ...extra])];
    const started = await turn(way[0]);
    await turns(way.slice(1, -1), 60);
    const solved = await turn(way.at(-1)!, 3000);
    if (i) out.first.push(first), out.scrambled.push(scrambled), out.started.push(started), out.solved.push(solved);
  }
  return out;
}

let failed = false;
try {
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${kit.toString()})()` });
  await page.resize(1440, 700);
  const url = `http://127.0.0.1:${server.port}`;
  await page.goto(`${url}/empty`);
  await page.run(() => (localStorage.setItem("nact_voice", "0"), localStorage.setItem("nact_gyro", "true")));
  await page.goto(url);
  await page.wait(() => !!(document.querySelector("cube-scramble") as any)?.scramble, "a scramble");
  await page.run(() => {
    const w = window as any;
    w.__nactSimulateConnect();
    let t = 0;
    setInterval(() => {
      const a = Math.sin((t += 0.02)) * 0.25;
      w.__nactSimulateGyro({ x: Math.sin(a) * 0.6, y: Math.sin(a) * 0.8, z: 0, w: Math.cos(a) });
    }, 20);
  });
  await Bun.sleep(1500);
  const solve = await play(async () => {
    await page.wait(() => !!(document.querySelector("cube-scramble") as any)?.scramble, "a scramble");
    return page.run(() => (document.querySelector("cube-scramble") as any).scramble as string);
  }, detour);
  await page.press("Cross");
  await Bun.sleep(1500);
  const cross = await play(async () => {
    await page.wait(() => !!(window as any).__nactTrainerScramble && document.querySelector("[data-testid=panel]")?.getAttribute("data-phase") === "setup", "a cross");
    return page.run(() => (window as any).__nactTrainerScramble as string);
  }, []);
  console.log(`The longest time without a new frame, the middle of ${ROUNDS} (ms)\n`);
  for (const [key, what] of [["first", "first turn of the scramble"], ["scrambled", "its last turn"], ["started", "first turn of the solve"], ["solved", "last turn of the solve"]] as const) {
    const [s, c] = [middle(solve[key]), middle(cross[key])];
    const slow = s > (key === "solved" ? SOLVED : c + SLACK);
    failed ||= slow;
    console.log(`${slow ? "SLOW" : " ok "} ${what.padEnd(28)} Solve ${s.toFixed(0).padStart(5)}   Cross ${c.toFixed(0).padStart(5)}   (${solve[key].map((x) => x.toFixed(0)).join(" ")} | ${cross[key].map((x) => x.toFixed(0)).join(" ")})`);
  }
  if (page.problems.length) console.log([...new Set(page.problems)].map((p) => p.slice(0, 300)).join("\n"));
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  page.close();
  void server.stop(true);
}
process.exit(failed ? 1 : 0);
