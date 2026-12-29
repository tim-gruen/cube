/**
 * Which algorithms the solves show, for every F2L, OLL and PLL case: what the
 * app's "My algorithms" says, as a table in Markdown. DEV ONLY; only reads.
 *
 *   bun scripts/my-algs.ts [file or folder] [--out=table.md] [--raw=5]
 *
 * --raw=n: under every case the newest n times it was done, with the turns as
 * the cube reported them, to check by hand. The table is private practice
 * data: not into the repository.
 */
import "../src/testSetup";
import "fake-indexeddb/auto";
import { writeFileSync } from "node:fs";
import { currentBoundaries } from "../src/hooks/useSolveInsights";
import type { LearnedCase, Way } from "../src/logic/myAlgs/learn";
import { groupUses } from "../src/logic/myAlgs/learn";
import { usesOf } from "../src/logic/myAlgs/read";
import { byName } from "../src/logic/myAlgs/view";
import { coachSolves } from "../src/services/coachData";
import { storageReady } from "../src/services/db";
import { importBackup } from "../src/services/dbBackup";
import { caseInSet, readMyAlgs } from "../src/services/myAlgs";
import { heldSolve } from "../src/services/solveTracks";
import { DATA_DIR, readInput } from "./practiceInput";

const flag = (n: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
await storageReady();
await importBackup(JSON.stringify(readInput(process.argv.slice(2).find((a) => !a.startsWith("--")) ?? DATA_DIR).backup));
const { cases, total, unplaced } = await readMyAlgs();

const raw = Number(flag("raw") ?? 0);
const uses = raw ? groupUses(coachSolves().flatMap((s) => usesOf(heldSolve(s), currentBoundaries(s)).map((u) => ({ ...u, at: s.endedAt, solve: s.id })))) : null;
const WORDS = { sure: "sure", few: "few times", varies: "no fixed way", once: "once" };
const out: string[] = [`# My algorithms`, "", `${total} solves. Left out: ${[...unplaced.values()].reduce((a, b) => a + b, 0)} pairs without a known slot (no gyroscope).`, "", `"In the app": what the set has as the case's algorithm now. "+": added to the set, it was not in it.`];
const note = (w: Way) => (w.two ? " (in two steps)" : w.open ? " (needs another open slot)" : w.listed ? "" : " (not in the set)");
const text = (w: Way) => `\`${w.alg}\`${note(w)}`;
function table(title: string, list: LearnedCase[], slot: boolean) {
  out.push("", `## ${title}`, "", `| Case |${slot ? " Slot |" : ""} Algorithm | Used / seen | Confidence | Others | In the app |`, `|---|${slot ? "---|" : ""}---|---|---|---|---|`);
  for (const c of list) {
    const m = c.main;
    const now = caseInSet(c);
    const set = now?.algList.find((v) => v.isDefault) ?? now?.algList[0];
    const others = [...c.ways.filter((w) => w !== m).map((w) => `${text(w)} ${w.uses}×`), ...(c.wrong ? [`went wrong ${c.wrong}×`] : []), ...(c.messy ? [`other turns ${c.messy}×`] : [])].join("; ");
    out.push(`| ${c.name}${c.stuck ? ` (${c.stuck})` : ""} |${slot ? ` ${c.slot} |` : ""} ${m ? text(m) : "–"} | ${m?.uses ?? 0} / ${c.seen} | ${WORDS[c.confidence]} | ${others || "–"} | ${c.chosen ? (set?.id.startsWith("m-") ? "+ " : "") + (now?.auto ? "chosen" : "was already") : "unchanged"} |`);
    for (const u of uses?.get(c.id)?.slice(0, raw) ?? []) out.push(`|   | | ${u.key} | | | held: ${u.held ?? "?"} ${u.slip ? "slip" : ""}${u.two ? " two" : ""}${u.wrong ? " wrong" : ""} | ${u.solve} |`);
  }
}
const all = [...cases.values()].sort((a, b) => byName(a.name, b.name) || (a.slot ?? "").localeCompare(b.slot ?? ""));
table("OLL", all.filter((c) => c.kind === "oll"), false);
table("PLL", all.filter((c) => c.kind === "pll"), false);
table("F2L, by case and slot as held", all.filter((c) => c.kind === "f2l"), true);
table("Advanced F2L (a piece stuck in another slot)", all.filter((c) => c.kind === "af2l"), true);
const n = (f: (c: LearnedCase) => boolean) => all.filter(f).length;
out.push("", "## Together", "", "| | Cases seen | Sure | Few times | No fixed way | Once |", "|---|---|---|---|---|---|");
for (const k of ["oll", "pll", "f2l", "af2l"] as const) out.push(`| ${k} | ${n((c) => c.kind === k)} | ${(["sure", "few", "varies", "once"] as const).map((x) => n((c) => c.kind === k && c.confidence === x)).join(" | ")} |`);

const file = flag("out");
if (file) writeFileSync(file, out.join("\n") + "\n");
else console.log(out.join("\n"));
process.exit(0);
