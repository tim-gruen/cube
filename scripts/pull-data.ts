/**
 * Fetches the practice data the site saves to a private repository
 * (docs/coach/16-data.md), with the login of the GitHub CLI:
 *
 *   bun scripts/pull-data.ts <owner/name> [folder]
 *
 * It goes into a folder outside this repository (C:/Projects/cube-data), so it
 * can't get into a commit here. Once it is there, the name can be left out.
 * Then: bun scripts/day.ts [date] [device]
 */
import { existsSync, readdirSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { dayOf } from "../src/logic/coach/goal";
import { repoOf } from "../src/logic/githubSync/files";
import { DATA_DIR, readComputers } from "./practiceInput";

const stop = (why: string): never => {
  console.error(why);
  process.exit(1);
};
const run = (...cmd: string[]) => {
  const p = Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe" });
  return { ok: p.exitCode === 0, out: p.stdout.toString().trim(), err: p.stderr.toString().trim() };
};

const [asked, folder] = process.argv.slice(2);
const dir = resolve(folder ?? DATA_DIR);
const repo = asked ? repoOf(asked) : null;
if (asked && !repo) stop(`"${asked}" is not a repository: owner/name is wanted.`);
const inside = relative(resolve(import.meta.dir, ".."), dir);
if (!inside.startsWith("..") && !isAbsolute(inside)) stop(`${dir} is inside this repository, which is public. Choose a folder outside.`);

if (existsSync(join(dir, ".git"))) {
  const from = repoOf(run("git", "-C", dir, "remote", "get-url", "origin").out);
  if (repo && from?.toLowerCase() !== repo.toLowerCase()) stop(`${dir} holds ${from ?? "something else"}, not ${repo}. Give another folder as the second word.`);
  const p = run("git", "-C", dir, "-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential", "pull", "--ff-only", "--quiet");
  if (!p.ok) stop(`It could not be fetched:\n${p.err}`);
} else {
  if (!repo) stop("Which repository? bun scripts/pull-data.ts <owner/name>");
  if (existsSync(dir) && readdirSync(dir).length) stop(`${dir} is there already and is no copy of a repository. Nothing was changed.`);
  const p = run("gh", "repo", "clone", repo!, dir, "--", "--quiet", "--config", "core.autocrlf=false");
  if (!p.ok) stop(`It could not be fetched (is the GitHub CLI logged in? gh auth status):\n${p.err}`);
}

const computers = readComputers(dir);
console.log(`${dir}, ${run("git", "-C", dir, "log", "-1", "--format=newest save %cd", "--date=format-local:%Y-%m-%d %H:%M").out}`);
if (!computers.length) console.log("No computer has saved anything yet.");
const seen = new Set<unknown>();
for (const c of computers) {
  const { solves, attempts } = c.records;
  for (const r of [...solves, ...attempts]) seen.add(r.id);
  const dates = [...solves, ...attempts].map((r) => Number(r.endedAt)).filter((t) => t >= 1e12);
  const days = [...new Set(dates.map(dayOf))].sort();
  console.log(`\n${c.name} (${c.folder}): ${solves.length} solves, ${attempts.length} tries, ${c.tracks.length} gyro recordings`);
  if (days.length) console.log(`  ${days.length} days, ${days[0]} to ${days.at(-1)}; saved ${c.state.savedAt.slice(0, 16).replace("T", " ")} UTC`);
  if (c.records.solves.length + c.records.attempts.length !== c.state.solves + c.state.tries) console.log(`  its state.json says ${c.state.solves} solves and ${c.state.tries} tries: a save was not finished, or a file is damaged`);
}
if (computers.length > 1) console.log(`\n${seen.size} different solves and tries together.`);
