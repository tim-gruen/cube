/**
 * An F2L of the user's shown the way a coach shows looking ahead: at their own
 * speed, without the stops, and the next pair in colour as soon as the one
 * before only has to go in (logic/example/demo). Then the same F2L on the cube
 * in the hand, as often as they like, and the stops of each try drawn under
 * those of the first one.
 *
 *   watch   stands still until it is played; step by step, slower and faster
 *   setup   the way to the same F2L, one turn at a time (FollowOnCube)
 *   turn    the user's: nothing on the page changes
 *   result  the tries as lines
 *
 * The bottom face turned four times the same way is always the main button,
 * and while turning the way back to the demonstration. The cube is taken over
 * as long as this is open. The tries are not stored: an F2L one knows says
 * nothing about looking ahead in a new one, and must not count as if it did.
 */

import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { FRAMES, applyMove, checks, statesEqual, view } from "@wodzik/cubecore/core";
import { type Demo, type Waits, SPEEDS, changed, followable, lineOf, speedText, waitsOf, waitsOfDemo, watchedAt } from "../../logic/example/demo";
import type { Shown } from "../../services/exampleSolve";
import { createRetryGesture } from "../../logic/crossTraining/retryGesture";
import { spansAround } from "../../logic/f2lPatterns/rows";
import { type TimedMove, moveOf } from "../../logic/lookahead/turns";
import { BOTTOM_COLOURS } from "../../logic/trainerCatalog";
import { useSmartCubeConnection } from "../../hooks/useSmartCube";
import { gripRecorder } from "../../services/gyroOrientation";
import { QUIET } from "../coach/parts";
import { OverlayModal } from "../OverlayModal";
import { FollowOnCube } from "../player/FollowOnCube";
import { PLAYER_BUTTON } from "../player/StepPlayer";
import { usePlayerKeys } from "../player/usePlayerKeys";
import { SolveLine } from "../SolveLine";
import { stageGroupShades } from "../stageGroups";
import { useDemoPlayer } from "./useDemoPlayer";
import { TurnRound } from "../practice/FourTimes";

const SHAPE = "inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl px-7 text-[18px] font-semibold";
const MAIN = `${SHAPE} bg-gray-100 text-gray-950 hover:bg-white`;
const OTHER = `${SHAPE} bg-white/[0.08] text-gray-100 hover:bg-white/[0.14]`;
/** Tries drawn under each other: the newest. */
const DRAWN = 5;

const TITLE = "This F2L without the stops";
const WHOSE: Record<Demo["from"], string> = {
  own: "Your own turns.",
  order: "Your own order, with the usual way where a pair took a detour.",
  example: "An example for this scramble, in fewer turns than yours.",
};
const WATCH = "Watch only the pair in colour. As soon as it only has to go in, the next one lights up: that is when your eyes should move on.";

/** The bottom side four times: `run` is whatever the page's main button does. Also takes the cube over. */
function useHands(bottom: string, run: () => void, onMove?: (move: string, t: number) => void) {
  const captureMoves = useSmartCubeConnection()?.captureMoves;
  const calls = useRef({ run, onMove });
  calls.current = { run, onMove };
  const [gesture] = useState(createRetryGesture);
  useEffect(() => gesture.arm(bottom), [gesture, bottom]);
  useEffect(() => {
    if (!captureMoves) return;
    const release = captureMoves((move, t) => {
      calls.current.onMove?.(move, t);
      if (gesture.push(move, t)) calls.current.run();
    });
    return () => void release();
  }, [captureMoves, gesture]);
}

function Shell({ onClose, children, foot }: { onClose: () => void; children: ReactNode; foot: ReactNode }) {
  const close = useRef(onClose);
  close.current = onClose;
  // only this closes, not what is under it as well
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  return (
    <OverlayModal onClose={onClose} layerClassName="z-[95]" className="h-full w-[min(97vw,64rem)] sm:h-[min(100%,54rem)]" bodyClassName="flex flex-col" header={<h2 className="text-[22px] font-semibold leading-tight text-white sm:px-3">{TITLE}</h2>}>
      <div role="dialog" aria-modal="true" aria-label={TITLE} className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-2 sm:px-8">{children}</div>
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-5 pb-4 pt-2 sm:px-8">{foot}</div>
      </div>
    </OverlayModal>
  );
}

const Sign = ({ bottom, what }: { bottom: string; what: string }) => (
  <p className="text-[15px] leading-snug text-gray-400">
    <TurnRound side={bottom} />
    Or turn the {bottom} side four times {what}.
  </p>
);

interface Common {
  shown: Shown;
  bottomName: string;
  onClose: () => void;
}

function Watch({ shown: { demo }, bottomName, onClose, onNow, played, onPlayed, speed, onSpeed }: Common & { onNow: () => void; played: boolean; onPlayed: () => void; speed: number; onSpeed: (s: number) => void }) {
  const cube = useSmartCubeConnection();
  const root = useRef<HTMLDivElement>(null);
  const p = useDemoPlayer(demo, speed, onSpeed, onPlayed);
  usePlayerKeys({ next: () => p.step(1), back: () => p.step(-1), toggle: p.toggle, start: p.start }, root);
  const connected = !!cube?.session;
  const now = played && !p.playing;
  useHands(FRAMES[demo.frameId].face.D, () => (now ? onNow() : !p.playing && p.toggle()));
  const total = demo.tokens.length;
  const small = "grid size-12 shrink-0 place-items-center rounded-lg text-gray-200 hover:bg-white/[0.08] disabled:opacity-35";
  return (
    <Shell
      onClose={onClose}
      foot={
        <>
          <button className={now && connected ? OTHER : MAIN} onClick={p.toggle} title="Space bar">
            {p.playing ? "Stop" : played ? "Play again" : "Play"}
          </button>
          {connected ? (
            <button className={now ? MAIN : OTHER} onClick={onNow}>
              Now you
            </button>
          ) : (
            <button className={QUIET} onClick={() => void cube?.connect()}>
              Connect cube to turn it yourself
            </button>
          )}
          {connected && <Sign bottom={bottomName} what={now ? "to turn it yourself" : "to play it"} />}
        </>
      }
    >
      <p className="max-w-prose text-[18px] leading-snug text-pretty text-gray-100 sm:text-[22px]">{WATCH}</p>
      <div ref={root} role="group" aria-label="The F2L on the cube" data-testid="demo" data-done={p.done} data-pair={watchedAt(demo, p.done) + 1} className="flex min-h-72 flex-1 flex-col gap-3">
        <div ref={p.host} className="drag-surface min-h-0 w-full flex-1" />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={PLAYER_BUTTON} onClick={p.start} disabled={p.done === 0 && !p.playing} title="Home key">
            From the start
          </button>
          <button type="button" className={PLAYER_BUTTON} onClick={() => p.step(-1)} disabled={p.done === 0} title="Left arrow key">
            Back
          </button>
          <button type="button" className={PLAYER_BUTTON} onClick={() => p.step(1)} disabled={p.done >= total} title="Right arrow key">
            Next
          </button>
          <div className="flex items-center gap-1 sm:ml-auto">
            <button type="button" className={small} onClick={() => p.faster(-1)} disabled={speed === SPEEDS[0]} aria-label="Slower" title="Slower">
              <Minus size={20} />
            </button>
            <span className="min-w-44 text-center text-[18px] tabular-nums text-gray-200" aria-live="polite">
              {speedText(speed)}
            </span>
            <button type="button" className={small} onClick={() => p.faster(1)} disabled={speed === SPEEDS[SPEEDS.length - 1]} aria-label="Faster" title="Faster">
              <Plus size={20} />
            </button>
          </div>
        </div>
        <p className="text-[15px] leading-snug text-gray-400">{WHOSE[demo.from]}{speed < 1 && speed === followable(demo) && " Slower than you turn, so that your eyes can follow. When they do, make it faster."}</p>
      </div>
    </Shell>
  );
}

/** The F2L in the hands. Timed by the cube's own clock; React hears of it when it is done. */
function Turn({ shown: { raw, demo }, bottomName, onClose, onDone, onWatch, onAstray }: Common & { onDone: (w: Waits | null) => void; onWatch: () => void; onAstray: () => void }) {
  const session = useSmartCubeConnection()?.session ?? null;
  const log = useRef<TimedMove[]>([]);
  const state = useRef(demo.start);
  const over = useRef(false);
  const astray = useRef(onAstray);
  astray.current = onAstray;
  // turned on before this page was there, or the cube was corrected
  useEffect(() => {
    if (!session || !statesEqual(session.state, demo.start)) astray.current();
  }, [session, demo]);
  useHands(raw.frame.face.D, onWatch, (move, t) => {
    if (over.current) return;
    log.current.push({ move, relativeMs: t });
    state.current = applyMove(state.current, moveOf(move));
    if (!checks.f2lSolved(view(state.current, raw.frame))) return;
    over.current = true;
    const t0 = log.current[0].relativeMs;
    const moves = log.current.map((m) => ({ ...m, relativeMs: m.relativeMs - t0 }));
    const recorder = session?.info.capabilities.gyroscope ? gripRecorder(session) : null;
    const first = recorder?.moveNumberAt(t0) ?? null;
    const rotations = recorder && first !== null ? spansAround(moves, recorder.forMoves(first, moves.length, t0)?.rotations ?? []) : [];
    onDone(waitsOf({ ...raw, id: "", start: demo.start, moves, crossMs: null, rotations, grip: () => null }, demo.beatMs));
  });
  return (
    <Shell
      onClose={onClose}
      foot={
        <button className={`${QUIET} -ml-3`} onClick={onWatch}>
          Watch it again
        </button>
      }
    >
      <div className="flex flex-col gap-4 pt-6" data-testid="demo-turn">
        <p className="text-[28px] font-semibold leading-tight text-white">Now you. Turn the whole F2L.</p>
        <p className="max-w-prose text-[22px] leading-snug text-gray-200">When a pair only has to go in, look for the next one. Slower is fine.</p>
        <p className="max-w-prose text-[22px] leading-snug text-gray-400">Lost? <TurnRound side={bottomName} size={28} />Turn the {bottomName} side four times, and you see it once more.</p>
      </div>
    </Shell>
  );
}

const tell = (tries: readonly Waits[], was: Waits | null): string => {
  const c = was && changed(was, tries);
  if (c === "shorter") return "In your last two tries the stops were clearly shorter. Part of that is that you know this F2L by now, so what counts is the next new one.";
  if (c === "same") return "The stops are about as long as they were. Watch it again, slower, and notice when the next pair lights up.";
  return "The gaps are the stops before a pair. One try says little: turn it a few times and see whether they close.";
};

function Result({ shown, bottomName, onClose, onAgain, onWatch, tries }: Common & { onAgain: () => void; onWatch: () => void; tries: readonly (Waits | null)[] }) {
  const { demo, raw, waits } = shown;
  const [a, b] = stageGroupShades("F2L");
  const good = tries.flatMap((w, i) => (w ? [{ w, name: `Try ${i + 1}` }] : []));
  useHands(raw.frame.face.D, onAgain);
  const rows = useMemo(
    () => [...(waits ? [{ w: waits, name: raw.src === "solve" ? "In your solve" : "In the drill" }] : []), { w: waitsOfDemo(demo), name: "Without the stops" }, ...good.slice(-DRAWN)],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [waits, demo, raw, tries]
  );
  const scale = Math.max(...rows.map((r) => r.w.ends.at(-1)!)) * 1.02;
  const s1 = (ms: number) => (ms / 1000).toFixed(1);
  const against = waits ?? good[0]?.w ?? null;
  return (
    <Shell
      onClose={onClose}
      foot={
        <>
          <button className={MAIN} onClick={onAgain}>
            Once more
          </button>
          <button className={OTHER} onClick={onWatch}>
            Watch it again
          </button>
          <Sign bottom={bottomName} what="for once more" />
        </>
      }
    >
      <div className="flex flex-col gap-6 pt-2" data-testid="demo-result">
        <p className="max-w-prose text-[22px] leading-snug text-pretty text-gray-100">{tries.at(-1) ? tell(waits ? good.map((g) => g.w) : good.slice(1).map((g) => g.w), against) : "Two pairs went in together, so there are no stops to compare. Turn it once more, one pair after the other."}</p>
        <ul className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-5 gap-y-4 max-sm:grid-cols-[minmax(0,1fr)_auto]">
          {rows.map(({ w, name }) => {
            const stops = w.before.reduce((x, y) => x + y, 0);
            return (
              <li key={name} className="contents text-[18px] tabular-nums text-gray-200">
                <span className="max-sm:col-span-2 max-sm:-mb-3">{name}</span>
                <SolveLine height={26} scaleMs={scale} parts={lineOf(w).map((p) => ({ from: p.from, to: p.to, ...(p.pair !== null && { colour: p.pair % 2 ? b : a }) }))} description={`${name}: stops before the pairs ${w.before.map((x) => `${s1(x)} s`).join(", ")}`} />
                <span className="text-right text-gray-100">{stops < 50 ? "no stop" : `${s1(stops)} s stopped`}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </Shell>
  );
}

export function DemoDialog({ shown, onClose }: { shown: Shown; onClose: () => void }) {
  const { demo, raw } = shown;
  const [at, setAt] = useState<"watch" | "setup" | "turn" | "result">("watch");
  const [played, setPlayed] = useState(false);
  const [speed, setSpeed] = useState(() => followable(demo));
  const [tries, setTries] = useState<(Waits | null)[]>([]);
  const cube = useSmartCubeConnection();
  // Taken over once for all of it: between two of its pages no turn may reach what is underneath.
  // Before the effects of the page in it: the latest taker gets the turns.
  const captureMoves = cube?.captureMoves;
  useLayoutEffect(() => {
    const release = captureMoves?.(() => undefined);
    return () => void release?.();
  }, [captureMoves]);
  const bottomName = BOTTOM_COLOURS.find(([f]) => f === raw.frame.face.D)![1].toLowerCase();
  const setup = useCallback(() => setAt("setup"), []);
  const watch = () => setAt("watch");
  const common = { shown, bottomName, onClose };
  // lost on the way: nothing to turn on
  const lost = !cube?.session && (at === "turn" || at === "setup");
  if (at === "setup" && !lost)
    return (
      <FollowOnCube
        caseState={demo.start}
        frame={FRAMES[demo.frameId]}
        tokens={[]}
        about={{ title: "The same F2L, now you", text: "Turn the scramble. The cross stays in. Then the F2L begins with your first turn." }}
        onDone={() => setAt("turn")}
        onClose={watch}
      />
    );
  if (at === "turn" && !lost)
    return (
      <Turn
        {...common}
        onWatch={watch}
        onAstray={setup}
        onDone={(w) => {
          setTries((t) => [...t, w]);
          setAt("result");
        }}
      />
    );
  if (at === "result") return <Result {...common} tries={tries} onAgain={setup} onWatch={watch} />;
  return <Watch {...common} onNow={setup} speed={speed} onSpeed={setSpeed} played={played} onPlayed={() => setPlayed(true)} />;
}
