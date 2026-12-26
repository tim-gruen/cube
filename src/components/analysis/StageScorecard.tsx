/**
 * StageScorecard — the solve's stages as a table: Look | AUF | Pause |
 * Turn | Moves | Total for the cross, each F2L pair, the F2L subtotal, OLL,
 * PLL (with its AUF) and the whole solve (other methods: one row per stage),
 * and a quiet "Start / stop" row for the time outside every stage (a manual
 * stop's tail). Look + AUF + Pause + Turn + ✕ (mistakes) = Total in every
 * row; the Total column adds up to the solve time.
 *
 * Under each value: "vs you" — its difference to the user's own median,
 * shaded by how far off it is, in MADs (pale from 1, strong from 2; capped
 * pale while the baseline is provisional; gray under 5 samples), one symbol
 * (▲ / ▼) whose weight carries the step; "vs sub-X" — the level's
 * rule-of-thumb target itself ("/ 6.30", UX S10; no Pause or per-pair Moves
 * target), with a one-line reading above the table. The switch affects this
 * table only.
 *
 * Moves of an F2L pair: with the solver's numbers (useSolverFacts, after
 * first paint) "11 (opt 6 · alg 8)" — the pair's optimal from where it
 * started and the standard algorithm of its case (user feedback 5).
 *
 * A row opens (one at a time) into the stage's moves, its case and how it
 * was done, the cross's optimal length and "Practise →" — what the stage
 * list showed before.
 *
 * The pair choice (insights/pairChoice.ts): a pair row picked while an easy
 * pair was open says so ("easier: BR") when leaving it cost moves;
 * its open row lists every pair open at its start — slot, case, moves.
 *
 * A gyroscope solve: the cross and each pair carry their y regrips ("↻ 2 ·
 * 0.55", insights/rotations — the time between moves they took, which stays
 * inside the row's Look / Pause / Turn; the budget shows it as "Cube
 * rotations"), and the open row says which came before the first move and
 * which mid-pair. The Solve row's Turn adds back what the budget's rotation
 * took from turning, so its columns still add up.
 */

import { type CSSProperties, type ReactNode, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { SolveRecord } from "../../types/solve";
import { type StageCase, caseTitle, isRealCase } from "../../logic/solveCases";
import { LEVELS, type Level, levelCells } from "../../logic/insights/levels";
import { MIN_CASE_SAMPLES, MIN_SAMPLES, PROVISIONAL_BELOW, type Baselines, type SolveFacts, type SolverFacts, type Stat, type UnitFacts } from "../../logic/insights/types";
import { sec, signed } from "../../logic/insights/verdict";
import type { PairEfficiency } from "../../logic/insights/pairEfficiency";
import { type PairChoice, caseWords, optionCost, pairChoices } from "../../logic/insights/pairChoice";
import { type UnitRotations, unitRotations } from "../../logic/insights/rotations";

const isSkipUnit = (u: UnitFacts) => u.reached && !u.xcross && (u.case?.name === "skip" || u.startMove === null);
import { stageDescription } from "../stageDescriptions";

interface StageScorecardProps {
  record: SolveRecord;
  facts: SolveFacts;
  baselines: Baselines | null;
  mode: "you" | "level";
  /** 20 | 15 | 12 | 10 */
  level: number;
  /** The level choice as stored ("auto" or a level). */
  levelChoice: Level | "auto";
  onModeChange: (m: "you" | "level") => void;
  onLevelChange: (level: number | "auto") => void;
  cases: Record<string, StageCase>;
  solverFacts: SolverFacts | null;
  /** Per F2L pair: moves against the optimal and the standard algorithm; null while the solver works. */
  pairEfficiency?: readonly PairEfficiency[] | null;
  /** One row open at a time. */
  openUnit: string | null;
  /** Also seeks the replay to the unit's start. */
  onOpenUnit: (unit: string | null) => void;
  /** The unit's moves (raw range), the replay's current move framed. */
  renderMoves: (unit: UnitFacts) => ReactNode;
  onOpenCase: (c: StageCase) => void;
  practiseFor: (stage: string) => { onClick: () => void; title: string } | undefined;
}

type Col = "look" | "auf" | "pause" | "turn" | "moves" | "total";
const COLS: readonly Col[] = ["look", "auf", "pause", "turn", "moves", "total"];
const COL_LABEL: Record<Col, string> = { look: "Look", auf: "AUF", pause: "Pause", turn: "Turn", moves: "Moves", total: "Total" };

interface Row {
  id: string;
  label: string;
  /** The unit (a stage row); none for the F2L subtotal and the solve. */
  unit?: UnitFacts;
  strong: boolean;
  values: Record<Col, number | null> & { mistake: number };
  /** Per column: the reference stat ("vs you"). */
  ref: Partial<Record<Col, Stat>>;
  /** A note next to the case: "n=4", "first time"… */
  refNote?: string;
  /** Total / Turn floor for the shading (ms). */
  floor: number;
  /** The time outside every stage: no comparison. */
  quiet?: boolean;
}

/** Where a cell is against its reference: −2 … +2 (strong / pale fast, none, pale / strong slow), null: no comparison. */
type Step = -2 | -1 | 0 | 1 | 2;

const DIFF_SYMBOL: Record<Step, string> = { [-2]: "▼", [-1]: "▼", 0: "", 1: "▲", 2: "▲" };

function stepOf(z: number): Step {
  return z <= -2 ? -2 : z <= -1 ? -1 : z < 1 ? 0 : z < 2 ? 1 : 2;
}

function cellStyle(step: Step | null): CSSProperties | undefined {
  if (step === null || step === 0) return undefined;
  const colour = step < 0 ? "var(--insight-fast)" : "var(--insight-slow)";
  return { background: `color-mix(in srgb, ${colour} ${Math.abs(step) === 2 ? 14 : 7}%, transparent)` };
}

const fmtValue = (col: Col, v: number) => (col === "moves" ? (Number.isInteger(v) ? String(v) : v.toFixed(1)) : sec(v));
const fmtDiff = (col: Col, d: number) => (col === "moves" ? `${d > 0 ? "+" : d < 0 ? "−" : "±"}${Math.abs(Math.round(d * 10) / 10)}` : signed(d));

function buildRows(record: SolveRecord, facts: SolveFacts, b: Baselines | null): Row[] {
  const rows: Row[] = [];
  const unitRef = (u: UnitFacts): Row["ref"] => {
    // an xcross's cross holds a pair too: no usual to compare with (review A2)
    const s = u.xcross ? undefined : b?.units[u.id];
    return s ? { look: s.lookMs, auf: s.aufMs, pause: s.pauseMs, turn: s.turnMs, moves: s.moves, total: s.totalMs } : {};
  };
  const valuesOf = (us: readonly UnitFacts[]) => ({
    look: us.reduce((a, u) => a + u.lookMs, 0),
    auf: us.reduce((a, u) => a + (u.aufMs ?? 0), 0),
    pause: us.reduce((a, u) => a + u.pauseMs, 0),
    turn: us.reduce((a, u) => a + u.turnMs, 0),
    moves: us.reduce((a, u) => a + u.moves, 0),
    total: us.reduce((a, u) => a + u.totalMs, 0),
    mistake: us.reduce((a, u) => a + u.mistakeMs, 0),
  });
  const cfop = record.method === "CFOP";
  for (const u of facts.units) {
    const ref = unitRef(u);
    let refNote: string | undefined;
    // OLL / PLL: the case's own numbers once it has a few, else the kind's.
    if (cfop && (u.id === "oll" || u.id === "pll") && u.case && u.case.name !== "skip" && u.case.name !== "other") {
      const own = b?.cases[`${u.case.kind}:${u.case.name}`];
      if (own && own.look.n >= MIN_CASE_SAMPLES) {
        ref.look = own.look;
        ref.total = own.total;
        refNote = `n=${own.total.n}`;
      } else refNote = !own ? "first time" : own.look.n === 1 ? "seen once" : `seen ${own.look.n}×`;
    }
    const f2l = u.id.match(/^f2l-(\d)$/);
    rows.push({
      id: u.id,
      label: cfop ? (u.id === "cross" ? "Cross" : f2l ? `Pair ${f2l[1]}` : u.id.toUpperCase()) : stageDescription(u.id),
      unit: u,
      strong: false,
      values: valuesOf([u]),
      ref,
      refNote,
      floor: f2l ? 300 : 250,
    });
    if (cfop && u.id === "f2l-4") {
      const g = b?.groups.f2l;
      rows.push({
        id: "f2l",
        label: "F2L",
        strong: true,
        values: valuesOf(facts.units.filter((x) => x.group === "f2l")),
        ref: g && !facts.units.some((x) => x.xcross) ? { look: g.lookMs, auf: g.aufMs, pause: g.pauseMs, turn: g.turnMs, moves: g.moves, total: g.totalMs } : {},
        floor: 600,
      });
    }
  }
  const all = valuesOf(facts.units);
  const other = facts.budget.idle.other;
  if (other > 0)
    rows.push({
      id: "other",
      label: "Start / stop",
      strong: false,
      quiet: true,
      values: { look: null, auf: null, pause: other, turn: null, moves: null, total: other, mistake: 0 },
      ref: {},
      floor: 0,
    });
  rows.push({
    id: "solve",
    label: "Solve",
    strong: true,
    values: { look: all.look, auf: all.auf, pause: all.pause + other, turn: facts.budget.turningMs + (facts.rotation?.fromTurning ?? 0), moves: record.moveCount, total: facts.timeMs, mistake: facts.budget.mistakesMs },
    ref: b ? { total: b.total } : {},
    floor: 600,
  });
  return rows;
}

/** A row's difference and shading against the user's usual or the level's targets. */
function compare(row: Row, col: Col, value: number | null, mode: "you" | "level", level: number, nTotal: number): { diff: number | null; step: Step | null; small: number | null; target?: number } {
  if (value === null || row.quiet) return { diff: null, step: null, small: null };
  if (mode === "level") {
    const t = levelCells(row.id, level as Level);
    // no Pause target (part of the solve row's sentence) and no per-pair Moves target (UX S10)
    if (col === "pause" || col === "auf" || (col === "moves" && /^f2l-\d$/.test(row.id))) return { diff: null, step: null, small: null };
    const target = t ? (col === "look" ? t.lookMs : col === "turn" ? t.turnMs : col === "total" ? t.totalMs : t.moves) : null;
    if (target === null) return { diff: null, step: null, small: null };
    const d = value - target;
    const floor = col === "moves" ? 1 : col === "look" ? 200 : row.floor;
    const a = Math.abs(d);
    const step = (a >= 2 * floor ? 2 : a >= floor ? 1 : 0) * Math.sign(d);
    return { diff: d, step: step as Step, small: null, target };
  }
  const s = row.ref[col];
  if (!s) return { diff: null, step: null, small: null };
  const d = value - s.median;
  if (s.n < MIN_SAMPLES) return { diff: s.n > 0 ? d : null, step: null, small: s.n };
  const floor = col === "moves" ? 1 : col === "look" || col === "pause" || col === "auf" ? 200 : row.floor;
  let step = stepOf(d / Math.max(s.mad, floor));
  if (nTotal < PROVISIONAL_BELOW || s.n < PROVISIONAL_BELOW) step = Math.max(-1, Math.min(1, step)) as Step;
  return { diff: d, step, small: null };
}

/** Which of the case's algorithms the stage's moves did (by effect), and the moves before it — or "own way". */
function DoneWith({ stageCase }: { stageCase: StageCase }) {
  const d = stageCase.done;
  if (!d) {
    return (
      <span className="text-[10px] text-gray-500 italic" title="The moves did none of this case's algorithms — intuitive, or one you haven't added to the set">
        own way
      </span>
    );
  }
  // Variant names start with the case's ("OLL 39 [Main] - (R U F)"): the rest says which.
  const short = d.variantName.startsWith(stageCase.name) ? d.variantName.slice(stageCase.name.length).replace(/^\s*-?\s*/, "") : d.variantName;
  return (
    <span className="text-[10px] text-gray-300" title={`Done with ${d.variantName}: ${d.alg}${d.setup ? ` — after ${d.setup} setup ${d.setup === 1 ? "move" : "moves"}` : ""}`}>
      done with {short || "its algorithm"}
      {d.setup > 0 && <span className="text-gray-400"> · {d.setup} setup</span>}
    </span>
  );
}

/** What the classifier found in an OLL / PLL that did not go to plan. */
function AlgLine({ unit }: { unit: UnitFacts }) {
  const a = unit.alg;
  if (!a || !unit.case) return null;
  const kind = unit.group.toUpperCase();
  const text =
    a.kind === "execution"
      ? `Went wrong at move ${a.step}: ${a.played} instead of ${a.expected} (${a.alg})${a.restart ? " — started again" : a.finalCase ? ` — then ${kind} ${a.finalCase}` : ""}`
      : a.kind === "misrecognition"
        ? `Did the ${kind} ${a.did} — the case was ${kind} ${a.was}`
        : a.kind === "twoLook"
          ? `Two looks: ${kind} ${a.did} first`
          : "Not one of your algorithms";
  return (
    <p className="text-[11px]" style={{ color: a.kind === "execution" || a.kind === "misrecognition" ? "var(--insight-slow)" : undefined }}>
      {text}
    </p>
  );
}

/** "y before the first move, y' mid-pair" (the cross: "during it"). */
function rotationWords(r: UnitRotations, cross: boolean): string {
  return [...r.before, ...r.inside]
    .sort((a, b) => a.toMs - b.toMs)
    .map((x) => `${x.move} ${x.before ? "before the first move" : cross ? "during it" : "mid-pair"} (${sec(x.ms)} s)`)
    .join(" · ");
}

/** The pairs open at a pair's start: what each would have cost next, the one solved first. */
function PairOptions({ eff, choice }: { eff: PairEfficiency; choice: PairChoice | null }) {
  const opts = [{ ...eff, chosen: true }, ...(eff.others ?? []).map((o) => ({ ...o, chosen: false }))].sort((a, b) => (optionCost(a) ?? 99) - (optionCost(b) ?? 99));
  const easier = choice?.easier ?? null;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] text-gray-400" title="Each pair still open when this one started: its case and the moves of its standard algorithm (alg, +1 for an AUF) — or the fewest moves (opt) when a piece was stuck in another slot">
          Open pairs here
        </span>
        {opts.map((o) => {
          const cost = optionCost(o);
          const isEasier = !!easier && o.slot === easier.slot;
          return (
            <span
              key={o.slot}
              className={`text-[11px] rounded-md px-1.5 py-0.5 font-mono tabular-nums ${o.chosen ? "bg-white/10 text-gray-100 font-semibold" : "bg-white/[0.04] text-gray-300"}`}
              style={isEasier ? { color: "var(--insight-fast)" } : undefined}
              title={`${o.slot}: ${caseWords(o)}${cost !== null ? ` — ${cost} moves${o.stdAlg ? ` (${o.stdAlg})` : o.optimalAlg ? ` (fewest: ${o.optimalAlg})` : ""}` : ""}${o.chosen ? " — the one you solved" : ""}`}
            >
              {o.slot} <span className="font-sans">{o.caseId ?? (o.trapped ? "stuck" : "—")}</span> · {o.stdAlgMoves !== null ? `alg ${o.stdAlgMoves}` : `opt ${o.optimal ?? "…"}`}
              {o.chosen && <span className="font-sans font-normal text-gray-400"> ← you</span>}
            </span>
          );
        })}
      </div>
      {easier && choice && (
        <p className={`text-[11px] ${choice.flag ? "" : "text-gray-400"}`} style={choice.flag ? { color: "var(--insight-slow)" } : undefined}>
          {easier.slot} was {caseWords(easier)} — {choice.easierCost} moves
          {choice.later
            ? choice.flag
              ? `; by pair ${choice.later.unit.slice(4)} it was ${choice.later.cost}.`
              : `; it was still ${choice.later.cost} by pair ${choice.later.unit.slice(4)}.`
            : "."}
        </p>
      )}
    </div>
  );
}

function OpenRow({
  row,
  cases,
  solverFacts,
  renderMoves,
  onOpenCase,
  practise,
  rotations,
  pair,
}: {
  /** An F2L pair's efficiency and choice (the solver's), if any. */
  pair?: { eff: PairEfficiency; choice: PairChoice | null } | null;
  rotations: UnitRotations | null;
  row: Row;
  cases: Record<string, StageCase>;
  solverFacts: SolverFacts | null;
  renderMoves: (unit: UnitFacts) => ReactNode;
  onOpenCase: (c: StageCase) => void;
  practise?: { onClick: () => void; title: string };
}) {
  const u = row.unit!;
  const c = cases[u.id];
  const optimal = solverFacts?.cross?.optimal;
  return (
    <div className="flex flex-col gap-1.5 px-2 py-2">
      <p className="text-[11px] font-mono text-gray-400 break-all leading-relaxed">{u.startMove === null ? "—" : renderMoves(u)}</p>
      {rotations && rotations.count > 0 && (
        <p className="text-[11px] text-gray-400" title="From the gyroscope: the time between moves each took (what overlapped a move counts as turning)">
          <span className="rotation-mark font-semibold">{rotations.count === 1 ? "1 rotation" : `${rotations.count} rotations`}</span>: {rotationWords(rotations, u.id === "cross")}
        </p>
      )}
      <AlgLine unit={u} />
      {pair && (pair.eff.others?.length ?? 0) > 0 && <PairOptions eff={pair.eff} choice={pair.choice} />}
      <div className="flex flex-wrap items-center gap-2">
        <span className="sm:hidden text-[11px] text-gray-400 font-mono tabular-nums">{u.moves} moves</span>
        {isRealCase(c) && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onOpenCase(c);
            }}
            className="text-[11px] font-semibold rounded-md px-1.5 py-0.5 bg-white/[0.06] text-gray-200 hover:bg-white/[0.1] transition-colors"
            title="This case's algorithms and your stats for it"
          >
            {caseTitle(c)}
          </button>
        )}
        {c?.after ? (
          <span className="text-[10px] text-gray-400" title="A piece of the pair was stuck in another slot: the case came up once it was out">
            after {c.after} {c.after === 1 ? "move" : "moves"}
          </span>
        ) : null}
        {isRealCase(c) && c.done !== undefined && <DoneWith stageCase={c} />}
        {c?.name === "other" && <span className="text-[10px] text-gray-500">not a standard case</span>}
        {u.id === "cross" &&
          u.startMove !== null &&
          (!solverFacts ? (
            <span className="text-[10px] text-gray-400 animate-pulse">optimal …</span>
          ) : optimal === undefined ? null : u.moves <= optimal ? (
            <span className="text-[11px] font-semibold rounded-md px-1.5 py-0.5 bg-white/[0.06] text-gray-200" title={`The shortest cross here is ${optimal} moves — yours too`}>
              optimal ✓
            </span>
          ) : (
            <span className="text-[11px] font-semibold rounded-md px-1.5 py-0.5 bg-white/[0.06] text-gray-200" title={`The shortest cross here is ${optimal} moves — yours took ${u.moves}`}>
              optimal {optimal} (+{u.moves - optimal})
            </span>
          ))}
        {practise && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              practise.onClick();
            }}
            className="ml-auto text-[11px] font-semibold rounded-md px-1.5 py-0.5 text-gray-400 hover:text-white hover:bg-white/[0.06] transition-colors"
            title={practise.title}
          >
            Practise →
          </button>
        )}
      </div>
    </div>
  );
}

export function StageScorecard({
  record,
  facts,
  baselines,
  mode,
  level,
  levelChoice,
  onModeChange,
  onLevelChange,
  cases,
  solverFacts,
  pairEfficiency = null,
  openUnit,
  onOpenUnit,
  renderMoves,
  onOpenCase,
  practiseFor,
}: StageScorecardProps) {
  const [levelMenu, setLevelMenu] = useState(false);
  const rows = buildRows(record, facts, baselines);
  const choices = pairEfficiency ? pairChoices(pairEfficiency) : [];
  const nTotal = baselines?.n ?? 0;
  const cubeStart = record.startMethod === "cube-move";
  const colClass = (col: Col) => (col === "pause" || col === "moves" || col === "auf" ? "hidden sm:table-cell" : "");
  // vs sub-X: one sentence from the solve row's numbers (UX S10)
  const levelLine = (() => {
    if (mode !== "level") return null;
    const t = levelCells("solve", level as Level);
    const solve = rows.find((r) => r.id === "solve");
    if (!t || !solve) return null;
    const turn = solve.values.turn ?? 0;
    const look = (solve.values.look ?? 0) + (solve.values.auf ?? 0) + (solve.values.pause ?? 0);
    const over = facts.timeMs - t.totalMs;
    const turnPart = turn <= t.turnMs ? `turning is fast enough (${sec(turn)} s)` : `turning is ${sec(turn - t.turnMs)} s over its ${sec(t.turnMs)} s`;
    const lookPart = look > t.lookMs + t.pauseMs ? `${sec(look - t.lookMs - t.pauseMs)} s is in looks and pauses` : "looks are on target";
    return over <= 0 ? `Within sub-${level}: ${turnPart}; ${lookPart}.` : `Against sub-${level}: ${turnPart}; ${lookPart}.`;
  })();
  const segment = (active: boolean) => `px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${active ? "bg-white/10 text-white" : "text-gray-400 hover:text-gray-200"}`;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-[10px] font-semibold text-gray-400 uppercase tracking-widest">Stages</h3>
        <div className="relative flex items-center gap-0.5 bg-white/[0.04] rounded-lg p-0.5">
          <button onClick={() => onModeChange("you")} className={segment(mode === "you")}>
            vs you{nTotal > 0 && <span className="font-mono tabular-nums text-gray-400"> · {nTotal} solves</span>}
          </button>
          <button
            onClick={() => {
              if (mode !== "level") onModeChange("level");
              else setLevelMenu((v) => !v);
            }}
            className={`${segment(mode === "level")} inline-flex items-center gap-1`}
          >
            vs sub-{level}
            <ChevronDown
              size={11}
              onClick={(e) => {
                e.stopPropagation();
                setLevelMenu((v) => !v);
              }}
            />
          </button>
          {levelMenu && (
            <div className="absolute right-0 top-full mt-1 z-20 flex flex-col bg-gray-900 border border-white/10 rounded-lg p-1 shadow-xl min-w-[7rem]">
              {(["auto", ...LEVELS] as const).map((l) => (
                <button
                  key={l}
                  onClick={() => {
                    onLevelChange(l);
                    onModeChange("level");
                    setLevelMenu(false);
                  }}
                  className={`text-left px-2 py-1 rounded-md text-xs ${levelChoice === l ? "bg-white/10 text-white" : "text-gray-300 hover:bg-white/[0.06]"}`}
                >
                  {l === "auto" ? "Auto" : `sub-${l}`}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {mode === "level" && (
        <p className="text-[11px] text-gray-400">
          {levelLine && <span className="text-gray-300">{levelLine} </span>}
          Rule of thumb — what to train, not a verdict.
        </p>
      )}
      {mode === "you" && nTotal < MIN_SAMPLES && <p className="text-[11px] text-gray-400">No comparison yet.</p>}
      <table className="w-full text-xs border-separate border-spacing-y-0.5">
        <thead>
          <tr className="text-[10px] text-gray-400 uppercase tracking-wider">
            <th className="text-left font-semibold py-1 pl-2">Stage</th>
            {COLS.map((col) => (
              <th key={col} className={`text-right font-semibold py-1 px-1.5 ${colClass(col)}`}>
                {COL_LABEL[col]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const open = !!row.unit && openUnit === row.unit.id;
            const clickable = !!row.unit && row.unit.reached;
            const pairRow = !!row.unit && /^f2l-\d$/.test(row.unit.id) && row.unit.startMove !== null && record.method === "CFOP";
            const effAt = pairRow && pairEfficiency ? pairEfficiency.findIndex((e) => e.unit === row.unit!.id) : -1;
            const eff = effAt >= 0 ? pairEfficiency![effAt] : null;
            const choice = effAt >= 0 ? choices[effAt] : null;
            const rot = row.unit ? unitRotations(facts, row.unit.id) : null;
            return [
              <tr
                key={row.id}
                onClick={clickable ? () => onOpenUnit(open ? null : row.unit!.id) : undefined}
                className={`${clickable ? "cursor-pointer hover:bg-white/[0.03]" : ""} ${open ? "bg-white/[0.04]" : ""} ${row.strong ? "border-t border-white/10" : ""} ${row.quiet ? "text-gray-400" : ""}`}
              >
                <td className={`py-1 pl-2 pr-1 align-top ${row.strong ? "font-semibold text-gray-100" : row.quiet ? "text-gray-400" : "text-gray-300"}`}>
                  <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
                    <span>{row.label}</span>
                    {row.unit?.case && isRealCase(cases[row.unit.id]) && row.unit.group !== "cross" && (
                      <span className="text-[10px] text-gray-400 font-normal">{caseTitle(cases[row.unit.id])}</span>
                    )}
                    {row.refNote && mode === "you" && <span className="text-[10px] text-gray-400 font-mono font-normal">{row.refNote}</span>}
                    {row.unit?.pairMistake && (
                      <span className="text-[10px] font-semibold" style={{ color: "var(--insight-slow)" }} title="A pair went into the wrong slot, twisted, or was taken apart: not counted in your pair average">
                        pair mistake
                      </span>
                    )}
                    {choice?.easier && choice.flag && (
                      <span
                        className={`text-[10px] font-semibold ${choice.flag ? "" : "text-gray-400"}`}
                        style={choice.flag ? { color: "var(--insight-slow)" } : undefined}
                        title={`When this pair started, ${choice.easier.slot} was ${caseWords(choice.easier)} — ${choice.easierCost} moves${choice.later ? `; by pair ${choice.later.unit.slice(4)} it was ${choice.later.cost}` : ""}`}
                      >
                        easier: {choice.easier.slot}
                      </span>
                    )}
                    {row.unit && isSkipUnit(row.unit) && <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">skip</span>}
                    {row.unit?.xcross && (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400" title="The cross and this pair were finished by the same move: not compared with your usual cross / pair">
                        xcross
                      </span>
                    )}
                    {row.values.mistake > 0 && (
                      <span className="text-[10px] font-mono tabular-nums font-semibold" style={{ color: "var(--insight-slow)" }} title="Time taken by mistakes (undone moves, an AUF fumble, an algorithm that fell apart)">
                        ✕ {sec(row.values.mistake)}
                      </span>
                    )}
                    {rot && rot.count > 0 && (
                      <span
                        className="text-[10px] font-mono tabular-nums font-semibold rotation-mark"
                        title={`${rot.count === 1 ? "1 cube rotation" : `${rot.count} cube rotations`} (from the gyroscope): ${rotationWords(rot, row.unit!.id === "cross")} — the time between moves spent turning the cube (inside Look / Pause / Turn here; Cube rotations in the budget)`}
                      >
                        ↻ {rot.count}
                        {rot.ms >= 10 && ` · ${sec(rot.ms)}`}
                      </span>
                    )}
                    {row.unit && !row.unit.reached && <span className="text-[10px] text-gray-400 font-normal">not reached</span>}
                    {!row.quiet && (row.values.pause ?? 0) > 0 && <span className="sm:hidden text-[10px] font-mono tabular-nums text-gray-400">⏸ {sec(row.values.pause!)}</span>}
                  </span>
                </td>
                {COLS.map((col) => {
                  const crossLook = col === "look" && row.id === "cross" && cubeStart;
                  const value = crossLook ? null : row.values[col];
                  const { diff, step, small, target } = compare(row, col, value, mode, level, nTotal);
                  const strongStep = step !== null && Math.abs(step) === 2;
                  return (
                    <td key={col} className={`py-1 px-1.5 text-right align-top font-mono tabular-nums rounded ${colClass(col)}`} style={cellStyle(step)}>
                      <div className={`${row.quiet ? "text-gray-400" : row.strong ? "text-gray-100 font-semibold" : "text-gray-200"} ${strongStep ? "font-bold" : ""}`}>
                        {value === null ? (row.quiet ? "" : "—") : col === "auf" && value === 0 ? "·" : fmtValue(col, value)}
                      </div>
                      {col === "moves" && pairRow && (pairEfficiency === null || eff) && (
                        <div
                          className={`text-[11px] leading-[14px] whitespace-nowrap ${pairEfficiency === null ? "text-gray-400 animate-pulse" : ""}`}
                          style={eff?.flag ? { color: "var(--insight-slow)" } : undefined}
                          title="The fewest moves for this pair from where it started · its case's standard algorithm (+1 for an AUF)"
                        >
                          {eff ? `(opt ${eff.optimal}${eff.stdAlgMoves !== null ? ` · alg ${eff.stdAlgMoves}` : ""})` : "(opt …)"}
                        </div>
                      )}
                      {diff !== null && !(value === 0 && Math.abs(diff) < 5) && (
                        <div className="text-[11px] leading-[14px] text-gray-300">
                          {target !== undefined ? (
                            // vs sub-X: the target itself; the symbol says which side
                            <>
                              {step ? (
                                <span className={strongStep ? "font-bold" : ""} style={{ color: step < 0 ? "var(--insight-fast)" : "var(--insight-slow)" }}>
                                  {DIFF_SYMBOL[step]}{" "}
                                </span>
                              ) : null}
                              / {fmtValue(col, target)}
                            </>
                          ) : (
                            <>
                              {step ? (
                                <span className={strongStep ? "font-bold" : "opacity-70"} style={{ color: step < 0 ? "var(--insight-fast)" : "var(--insight-slow)" }}>
                                  {DIFF_SYMBOL[step]}{" "}
                                </span>
                              ) : null}
                              <span className={step ? (strongStep ? "font-bold" : "") : "text-gray-400"}>{fmtDiff(col, diff)}</span>
                              {small !== null && <span className="text-gray-400"> n={small}</span>}
                            </>
                          )}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>,
              open ? (
                <tr key={`${row.id}-open`} className="bg-white/[0.04]">
                  <td colSpan={COLS.length + 1}>
                    <OpenRow row={row} cases={cases} solverFacts={solverFacts} renderMoves={renderMoves} onOpenCase={onOpenCase} practise={practiseFor(row.unit!.id)} rotations={rot} pair={eff ? { eff, choice } : null} />
                  </td>
                </tr>
              ) : null,
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}
