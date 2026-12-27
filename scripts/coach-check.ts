/**
 * Is the coach right? Five questions to it, each ONE command, with its table
 * at the end (docs/coach/07-simulated-learners.md):
 *
 *   bun scripts/coach-check.ts names [plain|other]   one weakness of known size: which name does the coach give it, and when
 *   bun scripts/coach-check.ts calm  [plain|other]   solvers without a weakness: what is claimed all the same
 *   bun scripts/coach-check.ts plans [plain|other]   weeks of practice by the coach's plan, next to simpler plans (under 15 minutes)
 *   bun scripts/coach-check.ts cured [plain|other]   one fault practised for weeks and cured, cured by half, or not: does the review see which, and on which evening (over an hour)
 *   bun scripts/coach-check.ts calls [plain|other]   nobody changes and the review is read on 28 evenings: who hears "better" or "worse" at least once
 *
 *   --jobs 5       processes side by side
 *   --seeds 8      solvers for each line of the table
 *   --keep DIR     names, calm, cured, calls: keep the solves read, for asking again with other rules
 *
 * `plain` is the solver the rules were looked at with, `other` the one held
 * back. A seed gives the same result every time. DEV ONLY, no part of the tests.
 */
import "../src/testSetup";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { subjectsOf } from "../src/logic/coach/plan";
import { practised, weekOf } from "../src/logic/coach/review";
import type { SkillId } from "../src/logic/coach/types";
import { countTopics } from "../src/logic/solveFeedback/patterns";
import { type Policy, START, type Saved, addSolve, look, nothingSaved, run } from "../src/testing/coachRun";
import { EVENINGS, FAULTS, LEFT, type Outcome, type Practice, everyDay, lateOn, lookAfter, plansOf, practise, unchanged } from "../src/testing/cured";
import { type HumanSkills, humanAt, person } from "../src/testing/human";
import { learner, leftOver, ratesOf } from "../src/testing/learner";
import { rng } from "../src/testing/madeSolve";
import { OTHER, otherAt } from "../src/testing/otherHuman";
import { NAMES, PLANTS, type Name, nameOf, plant } from "../src/testing/plants";

const DAY = 86_400_000;
const args = process.argv.slice(2);
const option = (name: string, or: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : or);
const [study, model = "plain"] = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
const JOBS = Number(option("jobs", "5"));
const KEEP = option("keep", "");
const other = model === "other";
const nature = other ? OTHER : undefined;
const solverAt = other ? otherAt : humanAt;
/** The averages asked about. */
const AVERAGES = [12_000, 15_000, 18_000];
/** People without a weakness differ a little everywhere. */
const ALIKE = 0.15;
const SOLVES = 300;
const LOOKS = [50, 75, 100, 150, 200, 250, 300];
const SIZES = [300, 600, 1200];

const WEEKS = [1, 2, 4];
const OUTCOMES = Object.keys(LEFT) as Outcome[];

type Task = { kind: "cured"; seed: number; name: string } | { kind: "calls"; seed: number; form: number } | { kind: "names"; seed: number; name: string; size: number } | { kind: "calm"; seed: number } | { kind: "plans"; seed: number; policy: Policy };

/** SOLVES solves, 15 a day, newest first; read as the app reads them. */
function solvesOf(key: string, skills: HumanSkills, seed: number, facts: boolean): Saved & { all: Saved["facts"] } {
  const file = KEEP && `${KEEP}/${model}-${key.replace(/\W+/g, "_")}.json`;
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const l = learner(skills, ratesOf(rng(1)), nature);
  const r = rng(seed * 7919 + 13);
  const saved = nothingSaved();
  const all: Saved["facts"] = [];
  let form = 1;
  for (let n = 0; n < SOLVES; n++) {
    const inSitting = n % 15;
    if (!inSitting) form = 1 + r.normal() * 0.02;
    addSolve(saved, l, r, { n, endedAt: START + Math.floor(n / 15) * DAY + inSitting * 50_000, inSitting, dayForm: form * (inSitting < 5 ? 1.02 : 1) });
    if (facts && saved.facts[0]) all.unshift(saved.facts[0]);
  }
  const out = { ...saved, facts: [], all };
  if (file) writeFileSync(file, JSON.stringify(out));
  return out;
}
/** One fault practised: what the review says of it, by outcome and weeks. */
function curedWork(name: string, seed: number): Pick<Result, "said" | "first"> {
  const file = KEEP && `${KEEP}/${model}-${name.replace(/\W+/g, "_")}-${seed}.json`;
  const p: Practice = file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : practise(FAULTS[name], seed, solverAt, nature);
  if (file && !existsSync(file)) writeFileSync(file, JSON.stringify(p));
  const say = (o: Outcome, evenings: number): Said => {
    const { rows, now } = lookAfter(p, o, evenings);
    const [x] = practised(plansOf(FAULTS[name], evenings), rows, now);
    return x.verdict === "faster" ? "better" : x.stuck ? "no change" : "cannot tell";
  };
  const first = (o: Outcome) => Array.from({ length: 4 * EVENINGS }, (_, e) => e + 1).find((e) => say(o, e) === "better") ?? Infinity;
  return { said: Object.fromEntries(OUTCOMES.flatMap((o) => WEEKS.map((w) => [`${o}${w}`, say(o, w * EVENINGS)]))), first: { cured: first("cured"), half: first("half") } };
}
const LOOKED = 28;
/** Read on every evening: by subject, whether it ever said something, though nothing changed. */
function callsWork(seed: number, form: number): Record<string, string[]> {
  const file = KEEP && `${KEEP}/${model}-${form * 100}-${seed}.json`;
  const all: Practice["before"] = file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : unchanged(seed, form, solverAt, nature);
  if (file && !existsSync(file)) writeFileSync(file, JSON.stringify(all));
  const out: Record<string, string[]> = {};
  const evenings = Array.from({ length: LOOKED }, (_, e) => ({ e: e + 1, ...lateOn(all, e + 1, everyDay) }));
  for (const [name, fault] of Object.entries(FAULTS)) out[name] = evenings.map(({ e, rows, now }) => practised(plansOf(fault, e, everyDay), rows, now)[0].verdict).filter((v) => v === "faster" || v === "slower");
  out["the last seven days"] = evenings.flatMap(({ rows, now }) => weekOf(rows, [], now).way ?? []);
  return out;
}
type Said = "better" | "no change" | "cannot tell";
/** What was known after `n` solves. */
const after = (s: Saved, n: number): Saved => {
  const until = START + Math.floor((n - 1) / 15) * DAY + ((n - 1) % 15) * 50_000;
  return { ...s, rows: s.rows.filter((r) => r.at <= until), f2l: s.f2l.filter((r) => r.at <= until) };
};

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
function work(t: Task): object {
  if (t.kind === "cured") return { ...t, ...curedWork(t.name, t.seed) };
  if (t.kind === "calls") return { ...t, calls: callsWork(t.seed, t.form) };
  const average = AVERAGES[t.seed % 3];
  if (t.kind === "plans") {
    const at = [14_000, 15_500, 17_500][t.seed % 3];
    const l = learner(person(solverAt(at), rng(t.seed), 0.45), ratesOf(rng(t.seed + 5000)), nature);
    const { log } = run(l, rng(t.seed + 9000), { days: PLAN_DAYS, policy: t.policy });
    return { ...t, at, won: log[0].left - leftOver(l), changes: log.filter((e, i) => i && e.focus !== log[i - 1].focus).length, focus: log.map((e) => e.focus), share: mean(log.map((e) => (e.best ? e.gain / e.best : 0))) };
  }
  const calm = person(solverAt(average), rng(t.seed), ALIKE);
  const planted = t.kind === "names" ? PLANTS[t.name] : null;
  const s = solvesOf(t.kind === "names" ? `names-${t.name}-${t.size}-${t.seed}` : `calm-${t.seed}`, planted && t.kind === "names" ? plant(calm, planted, t.size) : calm, t.seed, t.kind === "calm");
  const looks = LOOKS.map((n) => {
    const then = after(s, n);
    const v = look(then);
    const subjects = subjectsOf({ gap: v.gap, findings: v.findings, f2l: v.f2l, rows: then.rows, level: v.level });
    const top = subjects[0]?.proven ? subjects[0] : undefined;
    return { n, name: nameOf(top), skill: top?.skill ?? null, fits: !!top && !!planted && planted.right.includes(nameOf(top)) && (planted.drill?.(top) ?? true), said: v.findings.map((f) => f.id), titles: v.findings.map((f) => f.title), others: subjects.filter((x) => x.proven).map(nameOf), ms: v.gap?.averageMs ?? 0 };
  });
  const topics: Record<string, number> = {};
  // the Solve page's patterns, after every solve
  if (t.kind === "calm") for (let i = s.all.length - 48; i >= 0; i--) for (const c of countTopics(s.all.slice(i, i + 60))) if (c.isPattern) topics[c.topic] = (topics[c.topic] ?? 0) + 1;
  return { ...t, average, looks, topics };
}

const PLAN_DAYS = 56;
const POLICIES: Policy[] = ["solves", "gap", "random", "coach", "oracle"];
const seedsOf = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
function tasksOf(): Task[] {
  if (study === "names") return seedsOf(Number(option("seeds", "6"))).flatMap((seed) => Object.keys(PLANTS).flatMap((name) => SIZES.map((size): Task => ({ kind: "names", seed, name, size }))));
  if (study === "calm") return seedsOf(Number(option("seeds", "60"))).map((seed) => ({ kind: "calm", seed }));
  if (study === "plans") return seedsOf(Number(option("seeds", "24"))).flatMap((seed) => POLICIES.map((policy): Task => ({ kind: "plans", seed, policy })));
  if (study === "calls") return seedsOf(Number(option("seeds", "100"))).flatMap((seed) => FORMS.map((form): Task => ({ kind: "calls", seed, form })));
  if (study === "cured") return seedsOf(Number(option("seeds", "40"))).flatMap((seed) => Object.keys(FAULTS).map((name): Task => ({ kind: "cured", seed, name })));
  return [];
}

// ─── tables ───

const row = (cells: readonly (string | number)[]) => console.log(`| ${cells.join(" | ")} |`);
const head = (cells: readonly string[]) => (row(cells), row(cells.map(() => "---")));
type Look = { n: number; name: Name; skill: SkillId | null; fits: boolean; said: string[]; titles: string[]; others: Name[]; ms: number };
/** How far a day is off: a guess, so two are tried. */
const FORMS = [0.02, 0.05];
type Result = { said: Record<string, Said>; first: { cured: number | null; half: number | null }; form: number; calls: Record<string, string[]>;  focus: (SkillId | null)[]; share: number; name: string; size: number; seed: number; average: number; policy: Policy; won: number; changes: number; looks: Look[]; topics: Record<string, number> };

function tables(all: Result[]): void {
  if (study === "names") {
    const used = NAMES.filter((n) => all.some((r) => r.looks.some((l) => l.name === n)));
    for (const size of SIZES) {
      console.log(`\n${size / 1000} s a solve, first named after ${SOLVES} solves (${model})\n`);
      head(["planted", ...used, "right exercise", "right after"]);
      for (const name of Object.keys(PLANTS)) {
        const mine = all.filter((r) => r.name === name && r.size === size);
        const cells = used.map((u) => {
          const k = mine.filter((r) => r.looks.at(-1)!.name === u).length;
          return PLANTS[name].right.includes(u) ? `**${k}**` : k || "";
        });
        // from when on it had the right name, and kept it at the next look
        const from = mine.map((r) => r.looks.findIndex((l, i) => PLANTS[name].right.includes(l.name) && PLANTS[name].right.includes((r.looks[i + 1] ?? l).name))).map((i) => (i < 0 ? Infinity : LOOKS[i])).sort((a, b) => a - b);
        const half = from[Math.floor((from.length - 1) / 2)];
        row([name, ...cells, PLANTS[name].drill ? mine.filter((r) => r.looks.at(-1)!.fits).length : "", half === Infinity ? "–" : half]);
      }
    }
  }
  if (study === "cured") {
    const share = (rs: Result[], key: string, said: Said) => Math.round((100 * rs.filter((r) => r.said[key] === said).length) / rs.length);
    console.log(`\nPercent of ${all.length / Object.keys(FAULTS).length} solvers told "better" / "no change" after ${WEEKS.join(", ")} weeks; the rest: cannot tell yet (${model})\n`);
    head(["fault", ...OUTCOMES.flatMap((o) => WEEKS.map((w) => `${o}, ${w}`))]);
    const line = (name: string, rs: Result[]) => row([name, ...OUTCOMES.flatMap((o) => WEEKS.map((w) => `${share(rs, `${o}${w}`, "better")} / ${share(rs, `${o}${w}`, "no change")}`))]);
    for (const name of Object.keys(FAULTS)) line(name, all.filter((r) => r.name === name));
    line("all", all);
    console.log("\nFirst called better, on the evening (half of the solvers / 9 in 10; –: later than 20)\n");
    head(["fault", "cured", "half cured"]);
    const at = (rs: Result[], o: "cured" | "half", q: number) => {
      const xs = rs.map((r) => r.first[o] ?? Infinity).sort((a, b) => a - b);
      const x = xs[Math.ceil(xs.length * q) - 1];
      return x === Infinity ? "–" : x;
    };
    const evening = (name: string, rs: Result[]) => row([name, ...(["cured", "half"] as const).map((o) => `${at(rs, o, 0.5)} / ${at(rs, o, 0.9)}`)]);
    for (const name of Object.keys(FAULTS)) evening(name, all.filter((r) => r.name === name));
    evening("all", all);
  }
  if (study === "calls") {
    const n = all.length / FORMS.length;
    console.log(`\nOf 100 people who do not change, so many hear "better" or "worse" at least once in ${LOOKED} evenings (${model}, ${n} people)\n`);
    head(["subject", ...FORMS.map((f) => `form ±${f * 100} %`), "only better"]);
    const names = Object.keys(all[0].calls);
    const heard = (name: string, rs: Result[], what = "") => (100 * rs.filter((r) => r.calls[name].some((v) => !what || v === what)).length) / rs.length;
    const of = (f: number) => all.filter((r) => r.form === f);
    for (const name of names) row([name, ...FORMS.map((f) => heard(name, of(f)).toFixed(0)), (heard(name, all, "faster") + heard(name, all, "better")).toFixed(0)]);
    const subjects = names.filter((x) => FAULTS[x]);
    row(["one subject, on average", ...FORMS.map((f) => mean(subjects.map((x) => heard(x, of(f)))).toFixed(0)), mean(subjects.map((x) => heard(x, all, "faster"))).toFixed(0)]);
  }
  if (study === "calm") {
    const n = all.length;
    const at = (r: Result) => r.looks.at(-1)!;
    console.log(`\n${n} solvers without a weakness (${model}); average ${AVERAGES.map((a) => `${a / 1000}: ${(mean(all.filter((r) => r.average === a).map((r) => at(r).ms)) / 1000).toFixed(1)}`).join(", ")} s\n`);
    head(["statement", `after ${SOLVES} solves`, "at any of the looks", "% after", "example"]);
    const ids = [...new Set(all.flatMap((r) => r.looks.flatMap((l) => l.said)))].sort();
    for (const id of ids) {
      const end = all.filter((r) => at(r).said.includes(id)).length;
      const some = all.find((r) => r.looks.some((l) => l.said.includes(id)))!.looks.find((l) => l.said.includes(id))!;
      row([id, end, all.filter((r) => r.looks.some((l) => l.said.includes(id))).length, Math.round((100 * end) / n), some.titles[some.said.indexOf(id)]]);
    }
    console.log(`\nNothing named first: ${all.filter((r) => at(r).name === "nothing").length} of ${n}. First named: ${NAMES.map((x) => [x, all.filter((r) => at(r).name === x).length] as const).filter(([, k]) => k).map(([x, k]) => `${x} ${k}`).join(", ")}.`);
    const topics = [...new Set(all.flatMap((r) => Object.keys(r.topics)))].sort();
    const after = SOLVES - 47;
    console.log(`Solve page, share of solves after which a pattern stands: ${topics.map((t) => `${t} ${((100 * mean(all.map((r) => r.topics[t] ?? 0))) / after).toFixed(1)} %`).join(", ") || "none"}.`);
  }
  if (study === "plans") {
    const by = (p: Policy) => all.filter((r) => r.policy === p).sort((a, b) => a.seed - b.seed);
    const solves = by("solves");
    console.log(`\n${solves.length} learners, ${PLAN_DAYS} days of 30 minutes (${model})\n`);
    head(["plan", "won, s a solve", "over solving alone", "better than solving", "coach better than it"]);
    for (const p of POLICIES) {
      const mine = by(p);
      row([p, (mean(mine.map((r) => r.won)) / 1000).toFixed(2), (mean(mine.map((r, i) => r.won - solves[i].won)) / 1000).toFixed(2), `${mine.filter((r, i) => r.won > solves[i].won).length} of ${mine.length}`, `${by("coach").filter((r, i) => r.won > mine[i].won).length} of ${mine.length}`]);
    }
    console.log(`\nThe coach changed its subject ${mean(by("coach").map((r) => r.changes)).toFixed(1)} times in ${PLAN_DAYS} days. Its drill won ${Math.round(100 * mean(by("coach").map((r) => r.share)))} % of what the best drill of the day would have, a random one ${Math.round(100 * mean(by("random").map((r) => r.share)))} %.\n`);
    head(["days on", "coach", "oracle"]);
    const days = (p: Policy) => by(p).flatMap((r) => r.focus.map((f) => (f ? f.split(":").slice(0, f.startsWith("drill") ? 2 : 1).join(":") : "solves")));
    const [mine, best] = [days("coach"), days("oracle")];
    const kinds = [...new Set([...mine, ...best])].map((k) => [k, mine.filter((x) => x === k).length, best.filter((x) => x === k).length] as const).sort((a, b) => b[1] - a[1]);
    for (const [k, a, b] of kinds) row([k, `${Math.round((100 * a) / mine.length)} %`, `${Math.round((100 * b) / best.length)} %`]);
  }
}

// ─── one process shares the work out, the others do it ───

if (args.includes("--worker")) {
  // tasks come one a line, results go back the same way
  for await (const line of console) {
    if (!line) continue;
    const { i, t } = JSON.parse(line) as { i: number; t: Task };
    console.log(JSON.stringify({ i, r: work(t) }));
  }
} else {
  if (KEEP) mkdirSync(KEEP, { recursive: true });
  const tasks = tasksOf();
  if (!tasks.length) throw new Error("names, calm, plans, cured or calls?");
  const began = Date.now();
  // what costs the most first, so that no process is left alone with it
  const order = tasks.map((_, i) => i).sort((a, b) => Number(isSlow(tasks[b])) - Number(isSlow(tasks[a])));
  const results: Result[] = [];
  let failed = 0;
  await Promise.all(
    Array.from({ length: Math.min(JOBS, tasks.length) }, async () => {
      const child = Bun.spawn([process.execPath, import.meta.path, ...args, "--worker"], { stdin: "pipe", stdout: "pipe", stderr: "inherit" });
      const give = () => {
        const i = order.shift();
        if (i === undefined) return void child.stdin.end();
        child.stdin.write(`${JSON.stringify({ i, t: tasks[i] })}\n`);
        child.stdin.flush();
      };
      give();
      let rest = "";
      for await (const part of child.stdout.pipeThrough(new TextDecoderStream())) {
        const lines = (rest + part).split("\n");
        rest = lines.pop()!;
        for (const line of lines) {
          if (!line.startsWith("{")) continue;
          const { i, r } = JSON.parse(line);
          results[i] = r;
          give();
        }
      }
      if (await child.exited) failed++;
    })
  );
  const done = results.filter(Boolean);
  tables(done);
  if (KEEP) writeFileSync(`${KEEP}/result-${study}-${model}.json`, JSON.stringify(done));
  console.log(`\n${done.length} of ${tasks.length} runs in ${((Date.now() - began) / 60_000).toFixed(1)} minutes.`);
  if (failed || done.length < tasks.length) process.exit(1);
}
function isSlow(t: Task): boolean {
  return t.kind === "plans" && (t.policy === "coach" || t.policy === "gap");
}
