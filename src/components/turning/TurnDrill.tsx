/**
 * A few turns, again and again, until the fingers do them evenly: slowly, then
 * faster in steps, then inside an algorithm that has them (logic/turning/judge;
 * why in that order: docs/coach/09-turning.md).
 *
 * Nothing to press and nothing to set up. The first turn begins a repetition,
 * the last one ends it, whatever the cube looks like by then; the parts follow
 * each other by themselves. What one sees is the rhythm of the last one, and
 * after each part one sentence.
 *
 * Every repetition is saved once (TrainerAttempt "turns"): the coach counts
 * them. Those whose turns came in one Bluetooth packet have no rhythm: they
 * are neither shown nor counted.
 */

import { PAGE, SETUP } from "../practice/layout";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Face, Frame } from "@wodzik/cubecore/core";
import { type FingerKind, fingering, handStep, kindOf } from "../../logic/turning/fingers";
import { COUNT, type Judged, type Part, STEPS, type SetSays, TRIES, judgeRep, partAt, saySet, shouldTake, splitAt, startOf, stepAfter, sum } from "../../logic/turning/judge";
import { GIVEN_UP_MS, type Rep, Repeater } from "../../logic/turning/reps";
import { slowTitle } from "../../logic/turning/words";
import { evenGaps } from "../../logic/turnSpeed";
import { frameForBottom } from "../../logic/trainerCatalog";
import { setAttemptRunning } from "../../services/attemptState";
import { coachProgressChanged } from "../../services/coachPlan";
import { activeCubeId } from "../../services/cubeRegistry";
import { bottomColour } from "../../services/holdColour";
import { saveTrainerAttempt } from "../../services/trainerStore";
import { algorithmFor, useTurning } from "../../services/turning";
import { useSmartCube } from "../../hooks/useSmartCube";
import { HoldLabel } from "../crossTraining/HoldLabel";
import { NoCube } from "../crossTraining/NoCube";
import { QUIET, SELECT } from "../crossTraining/ui";
import { SessionLine } from "../practice/SessionLine";
import type { Rhythm } from "../../logic/turning/line";
import { RhythmLine } from "./RhythmLine";
import { TurnPicture } from "./TurnPicture";

/** For whoever wants to work on something nothing speaks for: the pieces most algorithms are made of. */
const COMMON = ["R U R'", "R U' R'", "R U R' U'", "L' U' L", "L' U L", "R' F R F'", "R U2 R'", "R' D' R", "R' D R", "F R U' R'", "B U B'", "R2 U' R2"];
/** Repetitions shown under the last one. */
const SHOWN_BEFORE = 5;
/** Slowly, a turn takes about twice what it does at full speed: for a user nothing is known about yet. */
const FROM_SLOW = 0.55;

interface Done {
  rep: Rep;
  judged: Judged;
  part: Part;
  step: number;
  line: Rhythm;
}

/** Whoever looks at another page in the middle of a set goes on where they were. */
const KEEP_MS = 30 * 60_000;
let left: { of: string; text: string; reps: Done[]; at: number } | null = null;

const NOTHING: Pick<Rep, "times" | "inner"> = { times: [], inner: [] };
const PART_TITLE: Record<Part, string> = { slow: "Slowly, every turn as long as the next", faster: "Faster, to end before the line", inside: "Now inside" };
const nameOf = (a: { kind: string; name: string }) => (a.kind === "pll" ? `PLL ${a.name}` : a.name);

export function TurnDrill({ sequence: asked, block, onAlgorithms }: { sequence?: string[]; block?: string; onAlgorithms: () => void }) {
  const { report } = useTurning();
  const slow = report?.slow.filter((s) => s.within.length > 2) ?? [];
  const of = `${block}|${asked?.join(" ")}`;
  const [resumed] = useState(() => (left?.of === of && left.reps.length < TRIES && Date.now() - left.at < KEEP_MS ? left : null));
  const [picked, setPicked] = useState<string | null>(resumed?.text ?? asked?.join(" ") ?? null);
  const [reps, setReps] = useState<Done[]>(resumed?.reps ?? []);
  const text = picked ?? slow[0]?.within.join(" ") ?? COMMON[1];
  const tokens = useMemo(() => text.split(" "), [text]);
  const found = slow.find((s) => s.within.join(" ") === text);
  const around = useMemo(() => algorithmFor(tokens), [tokens]);

  // ─── what is asked for ───

  const profile = report?.profile ?? null;
  const even = useMemo(() => {
    if (profile) return evenGaps(profile, tokens);
    const own = reps.filter((r) => r.part === "slow" && r.rep.slip === null).map((r) => sum(r.rep.gaps)).sort((a, b) => a - b);
    const each = ((own[own.length >> 1] ?? 2000) * FROM_SLOW) / (tokens.length - 1);
    return tokens.slice(1).map(() => each);
  }, [profile, tokens, reps]);
  /** A half turn should be one movement: its second half as long as one more turn at most. */
  const sweep = tokens.some((t) => t.includes("2")) ? (found?.kind === "double" ? found.expectedMs : profile ? profile.middleMs * 1.2 : null) : null;

  const over = reps.length >= TRIES;
  const n = over ? 0 : reps.length;
  const part = partAt(n, !!around);
  const step = part === "faster" ? stepAfter(reps.filter((r) => r.part === "faster").map((r) => r.judged.passed)) : 0;
  const turns = part === "inside" ? around!.tokens : tokens;
  const from = part === "inside" ? around!.at : 0;

  // ─── the turns ───

  const [frame, setFrame] = useState<Frame>(() => frameForBottom(bottomColour("ll")));
  const frameRef = useRef(frame);
  const repeater = useRef<Repeater | null>(null);
  const [going, setGoing] = useState<Pick<Rep, "times" | "inner">>(NOTHING);
  const [blind, setBlind] = useState(false);
  const raw = useRef<{ move: string; at: number }[]>([]);
  const rest = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const key = turns.join(" ");
  useEffect(() => {
    repeater.current = new Repeater(key.split(" "), frameRef.current);
    setGoing(NOTHING);
  }, [key]);
  useEffect(() => () => clearTimeout(rest.current), []);

  /** The turns that are practised, out of what was done. */
  const own = (rep: Pick<Rep, "times" | "inner">): Pick<Rep, "times" | "gaps" | "inner"> => {
    const times = rep.times.slice(from, from + tokens.length);
    return { times, inner: rep.inner.slice(from, from + tokens.length), gaps: times.slice(1).map((t, i) => t - times[i]) };
  };
  const lineOf = (rep: Pick<Rep, "times" | "gaps" | "inner">): Rhythm => ({
    times: rep.times,
    should: rep.gaps.length ? shouldTake(rep, tokens, part, even) : [],
    halves: splitAt(rep.inner, tokens, part, step, sweep),
    ...(part !== "slow" && { lead: sum(even) / even.length }),
  });

  const finish = (rep: Rep) => {
    setBlind(rep.blind);
    if (rep.blind) return;
    // what is slow may be known only later: the turns stay the ones that were begun with
    setPicked(text);
    const mine = own(rep);
    const inAll = (turn: number | null) => (turn === null ? null : turn + from);
    const judged = judgeRep({ ...rep, ...mine, over: rep.over !== null && rep.over >= from && rep.over < from + tokens.length ? rep.over - from : null }, tokens, part, even, step, sweep);
    const done: Done = { rep, judged: { ...judged, late: inAll(judged.late), split: inAll(judged.split) }, part, step, line: lineOf(mine) };
    const next = over ? [done] : [...reps, done];
    setReps(next);
    left = { of, text, reps: next, at: Date.now() };
    const t0 = rep.times[0];
    const moves = raw.current.filter((m) => m.at >= t0);
    raw.current = [];
    const timeMs = rep.times.at(-1)! - t0;
    saveTrainerAttempt({
      id: crypto.randomUUID(),
      endedAt: Date.now(),
      type: "turns",
      slot: part,
      caseName: text,
      face: repeater.current!.frame.face.D as Face,
      frameId: repeater.current!.frame.id,
      targetLength: 0,
      optimalLength: 0,
      overhead: 0,
      scramble: "",
      timeMs,
      execMs: timeMs,
      moves: moves.map((m) => ({ move: m.move, timestamp: m.at, relativeMs: m.at - t0, phase: "active" as const })),
      moveCount: rep.times.length,
      passed: judged.passed,
      virtual: true,
      isDNF: false,
      cube: activeCubeId(),
    });
    coachProgressChanged();
  };

  const cube = useSmartCube({
    onMove: (move, at) => {
      const r = repeater.current;
      if (!move || !r) return;
      raw.current = [...raw.current, { move, at }].slice(-60);
      const rep = r.push(move, at);
      if (r.frame.id !== frameRef.current.id) {
        frameRef.current = r.frame;
        setFrame(r.frame);
      }
      setGoing(r.going);
      clearTimeout(rest.current);
      // put down in the middle: that one is forgotten
      rest.current = setTimeout(() => setGoing(NOTHING), GIVEN_UP_MS);
      if (rep) finish(rep);
    },
  });
  const turning = going.times.length > 0;
  useEffect(() => {
    if (!turning) return;
    const me = {};
    setAttemptRunning(me, true);
    return () => setAttemptRunning(me, false);
  }, [turning]);

  // ─── what is said ───

  const kindAt = (all: readonly string[]) => (turn: number): FingerKind => kindOf([all[turn]]);
  /** The part that was done last: one thing about it stays until the next one is done. */
  const said = useMemo((): SetSays | null => {
    const ended = over ? reps.at(-1)!.part : part === "inside" ? "faster" : part === "faster" ? "slow" : null;
    if (!ended) return null;
    const set = reps.filter((r) => r.part === ended);
    const all = ended === "inside" ? around!.tokens : tokens;
    const says = saySet(set, all, kindAt(all));
    // the next part is going on already: which one it was about
    return over || says.what !== "good" ? says : { ...says, text: `${ended === "slow" ? "Slowly" : "Faster"}, ${says.text[0].toLowerCase()}${says.text.slice(1)}` };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reps, part, over]);

  const inPart = over ? reps.filter((r) => r.part === reps.at(-1)!.part) : reps.filter((r) => r.part === part);
  const count = part === "faster" && !around ? TRIES - COUNT.slow : COUNT[part];
  const running = own(going);
  // the last one stays until there are two turns to draw
  const now = running.times.length > 1 ? lineOf(running) : (inPart.at(-1)?.line ?? null);
  const before = (running.times.length > 1 ? inPart : inPart.slice(0, -1)).slice(-SHOWN_BEFORE).reverse().map((r) => r.line);
  const goalMs = part === "faster" && !over ? sum(even) * STEPS[step] : null;
  const last = running.times.length > 1 ? null : inPart.at(-1);
  const kind = found ? kindOf(found.sequence, found.kind === "sequence" ? undefined : found.kind) : kindOf(tokens);
  const hard = found ? found.sequence.at(-1) : tokens.slice(1).find((t) => kindOf([t]) === kind);
  const pick = (next: string) => {
    setPicked(next);
    setReps([]);
    left = null;
    setBlind(false);
  };
  const options = [...new Set([...slow.map((s) => s.within.join(" ")), ...(asked ? [asked.join(" ")] : []), ...COMMON])];
  const fingers = fingering(tokens);

  return (
    <div className={`${PAGE} pb-6`} data-testid="turn-drill" data-part={over ? "done" : part} data-reps={reps.length}>
      {block ? (
        <SessionLine block={block} noCue />
      ) : (
      <header className="flex flex-wrap items-center gap-2">
        <select aria-label="Turns" className={SELECT} value={text} onChange={(e) => pick(e.target.value)}>
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
              {slow.some((s) => s.within.join(" ") === o) ? ", slow for you" : ""}
            </option>
          ))}
        </select>
        <button className={`${QUIET} ml-auto`} onClick={onAlgorithms}>
          Whole algorithms
        </button>
      </header>
      )}

      <div className="mt-6 grid items-start gap-x-16 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,21rem)]">
        <div className="flex min-w-0 flex-col gap-6">
          <div className={block ? SETUP : "flex flex-col gap-2"}>
            <div className={block ? "flex min-h-11 flex-wrap items-center gap-x-4" : ""}>
            <h1 className="flex flex-wrap items-baseline gap-x-4 text-[28px] leading-tight font-semibold">
              {over ? "Done" : part === "inside" ? `${PART_TITLE.inside} ${nameOf(around!)}` : PART_TITLE[part]}
              {!over && (
                <span className="text-[22px] font-normal text-gray-400 tabular-nums">
                  {n - startOf(part)} of {count}
                </span>
              )}
            </h1>
            {block && cube.connected && !reps.length && <HoldLabel frame={frame} />}
            </div>
            <p className={`flex flex-wrap gap-x-4 font-semibold leading-tight ${block ? "py-2 text-[30px]" : "text-[40px]"}`} aria-label={turns.join(" ")} data-testid="turns">
              {turns.map((t, i) => (
                <span key={i} className={i < going.times.length ? "text-gray-500" : i >= from && i < from + tokens.length ? "text-white" : "text-gray-400"}>
                  {t}
                </span>
              ))}
            </p>
            {cube.connected && !block && <HoldLabel frame={frame} />}
          </div>

          {!cube.connected ? (
            <NoCube lost={reps.length ? "turns" : null} virtual first="Connect your smart cube to see the rhythm of your turns. You need not scramble or solve it." error={cube.error} onConnect={() => void cube.connect()} />
          ) : (
            <>
              <div className={`min-h-[11.5rem] ${reps.length ? "" : "max-lg:hidden"}`}>
                <RhythmLine
                  now={now}
                  before={before}
                  tokens={tokens}
                  goalMs={goalMs}
                  description={last ? (last.rep.slip !== null ? "A wrong turn" : last.judged.late === null ? "Even" : `A wait before ${(last.part === "inside" ? around!.tokens : tokens)[last.judged.late]}`) : "Nothing turned yet"}
                />
              </div>
              <p className="min-h-[4.25rem] max-w-[46ch] text-[22px] leading-snug text-pretty text-gray-100" role="status" data-testid="said">
                {blind
                  ? "These turns reached the computer all at once, so their rhythm is lost. That one does not count."
                  : last?.rep.slip != null
                    ? "A wrong turn. Begin again with the first one, nothing has to be undone."
                    : said
                      ? `${said.text}${over ? " Turn on for another round." : ""}`
                      : !reps.length
                        ? `Turn ${text} again and again. The cube need not be solved.`
                        : ""}
              </p>
            </>
          )}

        </div>
        <section className="flex flex-col gap-5" aria-label="Which finger does which turn">
          <ol className="grid grid-cols-2 gap-3 lg:grid-cols-1">
            {fingers.map((f, i) => (
              <li key={i} className="flex items-center gap-4">
                <TurnPicture token={f.token} size={tokens.length > 4 ? 64 : 80} />
                <div className="flex flex-col">
                  <span className="text-[22px] font-semibold">{f.token}</span>
                  <span className="text-[18px] leading-snug text-gray-200">{f.who}</span>
                </div>
              </li>
            ))}
          </ol>
          {/* in a block it is read once, then the pictures are enough */}
          {(!block || !reps.length) && <p className="max-w-prose text-[18px] text-pretty text-gray-200">{handStep(kind, hard ?? tokens.at(-1))}</p>}
          {!block && <p className="max-w-prose text-[15px] text-gray-400">
            The cube cannot see your fingers. It only tells when each turn is finished.
            {found && !reps.length ? ` ${slowTitle(found)}` : ""}
          </p>}
        </section>
      </div>
    </div>
  );
}
