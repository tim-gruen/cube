/**
 * An idea shown before it is practised: one example plays by itself, only the
 * edges it is about in colour, and what each turn does is said as it happens.
 * Then a second one to turn along with: the cube on the screen follows the
 * turns, wherever the one in the hands stands, so nothing has to be scrambled.
 *
 * The cube is taken over meanwhile (useSmartCube captureMoves); given back, the
 * page plans its scramble from where it is then.
 */

import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Face, parseAlg, transformMoves } from "@wodzik/cubecore/core";
import type { CubePlayer } from "@wodzik/cubecore/element";
import { useSmartCubeConnection } from "../../hooks/useSmartCube";
import { createRetryGesture } from "../../logic/crossTraining/retryGesture";
import { lessonExample } from "../../logic/crossTraining/ideaLesson";
import { DRILL_TEXT, type DrillIdea } from "../../logic/crossTraining/ideaText";
import { edgesOnly } from "../../logic/crossTraining/seen";
import { type FollowCase, type FollowState, followPlanned, followStart, followTurn, followView } from "../../logic/followCube";
import { CubeVisualisation, type CubeVisualisationRef } from "../CubeVisualisation";
import { CUBE_ROOM, PAGE, REST, SCREEN, cubeSide } from "../practice/layout";
import { NextButton } from "../practice/NextButton";
import { EdgeWords } from "./EdgeWords";
import { HoldLabel } from "./HoldLabel";
import { QUIET } from "./ui";

/** Time to read what is said of a position before the next turn. */
const READ_MS = 3200;
const TURNING_MS = 600;

interface Props {
  idea: DrillIdea;
  bottom: Face;
  /** Why it is here now: "8 of 10. Next: …" */
  note?: string | null;
  onEnd: () => void;
  /** In a block of the coach its line, with the way out. */
  line?: ReactNode;
}

export function IdeaLesson({ idea, bottom, note, onEnd, line }: Props) {
  const cube = useSmartCubeConnection();
  const connected = !!cube?.session;
  const picture = useRef<CubeVisualisationRef>(null);
  const [part, setPart] = useState<"shown" | "along">("shown");
  const example = useMemo(() => lessonExample(idea, part, bottom), [idea, part, bottom]);
  const kase = useMemo<FollowCase>(() => ({ caseState: example.state, frame: example.frame, tokens: example.tokens }), [example]);
  const moves = useMemo(() => example.tokens.map((t) => transformMoves(parseAlg(t), example.frame)[0]), [example]);
  /** Turns done of the example. */
  const [at, setAt] = useState(0);
  const [run, setRun] = useState(0);
  const begun = () => followPlanned(followStart(), kase, kase.caseState, []);
  const followRef = useRef<FollowState>(begun());
  const [follow, setFollow] = useState(followRef.current);
  const player = () => picture.current?.arrowTarget() as CubePlayer | null | undefined;

  // From the beginning: the example, or once more.
  useEffect(() => {
    picture.current?.setState(example.state);
    setAt(0);
    followRef.current = begun();
    setFollow(followRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [example, run]);

  // The first one plays by itself.
  useEffect(() => {
    if (part !== "shown" || at >= moves.length) return;
    const t = window.setTimeout(() => {
      void player()?.renderer?.animate(moves[at], TURNING_MS);
      setAt(at + 1);
    }, READ_MS);
    return () => window.clearTimeout(t);
  }, [part, at, moves, run]);

  const view = useMemo(() => (follow.leg ? followView(follow.leg, example.frame) : null), [follow, example]);
  const done = part === "shown" ? at >= moves.length : follow.phase === "done";
  const on = useCallback(() => (part === "shown" ? setPart("along") : onEnd()), [part, onEnd]);
  const onRef = useRef(on);
  onRef.current = on;
  const kaseRef = useRef(kase);
  kaseRef.current = kase;
  const partRef = useRef(part);
  partRef.current = part;

  const turned = useCallback((move: string) => {
    picture.current?.addMove(move);
    followRef.current = followTurn(followRef.current, kaseRef.current, move);
    setFollow(followRef.current);
  }, []);
  const captureMoves = cube?.captureMoves;
  useEffect(() => {
    if (!captureMoves) return;
    const gesture = createRetryGesture();
    gesture.arm(bottom);
    const release = captureMoves((move, ms) => {
      if (partRef.current === "along" && followRef.current.phase !== "done") turned(move);
      if (gesture.push(move, ms)) onRef.current();
    });
    return () => void release();
  }, [captureMoves, bottom, turned]);

  const steps = part === "shown" ? at : view && view.done;
  // A wrong turn, or half of one: what was said last stays.
  const said = example.texts[steps ?? 0];
  const undoing = view?.kind === "undo";
  const lit = example.lit[steps ?? 0].join();
  const mask = useMemo(() => edgesOnly(lit.split(","), example.frame), [lit, example.frame]);
  /** Without a cube in the hands the turn on the page is pressed. */
  const press = () => {
    if (view?.turn) for (const m of transformMoves(parseAlg(view.turn), example.frame)) for (const q of m.amount === 2 ? [m.family, m.family] : [`${m.family}${m.amount === -1 ? "'" : ""}`]) turned(q);
  };

  return (
    <div className={`${PAGE} ${SCREEN} pb-4 text-white`} data-testid="idea-lesson" data-part={part} data-at={steps ?? 0}>
      {line}
      <div className={`${REST} ${line ? "mt-4" : ""} grid grid-cols-1 items-start gap-x-12 gap-y-4 md:grid-cols-[minmax(0,1fr)_min(calc(var(--room)-8rem),42%,32rem)] lg:gap-x-16`}>
        <div className="flex min-w-0 flex-col gap-4 max-md:order-last md:pt-6">
          {note && <p role="status" className="text-[18px] text-gray-300">{note}</p>}
          <div data-now="cue">
            <h1 className="text-[28px] font-semibold leading-tight">{DRILL_TEXT[idea].label}</h1>
            <p className={`mt-2 max-w-[44ch] text-pretty text-[18px] leading-snug text-gray-200 sm:text-[22px] ${part === "along" ? "max-sm:hidden" : ""}`}>{DRILL_TEXT[idea].rule}</p>
          </div>
          {part === "along" && <HoldLabel frame={example.frame} />}
          <p className="min-h-[3.75rem] max-w-[38ch] text-pretty text-[22px] font-semibold leading-snug" aria-live="polite" data-testid="lesson-says" data-now="todo">
            <EdgeWords text={undoing ? `${view.wrong} was another turn. Take it back.` : said} />
          </p>
          {part === "along" && (
            <div className="flex min-h-[4.5rem] items-center gap-4" data-now="time">
              {!done && view?.turn && (
                <p className="text-[72px] font-bold leading-none tabular-nums" style={{ color: undoing ? "var(--insight-slow)" : "var(--move-current)" }} data-testid="lesson-turn">
                  {view.turn}
                </p>
              )}
              {!done && !connected && (
                <button className={QUIET} onClick={press}>
                  Turn it
                </button>
              )}
              {done && <p className="text-[22px] text-gray-200">Now find it yourself.</p>}
            </div>
          )}
          <NextButton label={part === "shown" ? "Now turn one along" : done ? "Start" : "Skip"} main={done} onClick={on} bottom={connected ? bottom : null}>
            {(part === "shown" ? at > 0 : done) && (
              <button className={QUIET} onClick={() => setRun((n) => n + 1)}>
                Once more
              </button>
            )}
          </NextButton>
        </div>
        <div className="relative w-full self-stretch max-md:h-[clamp(11rem,calc(100svh-34rem),22rem)]" data-testid="cube">
          <div className={`${CUBE_ROOM} flex md:flex-col md:items-end`} style={{ "--side": cubeSide(1, "32rem") } as CSSProperties}>
            <div data-now="cube" className="relative min-w-0 max-md:h-full max-md:flex-1 md:size-[var(--side)]">
              <CubeVisualisation ref={picture} visualization="3D" orientation={example.frame} mask={mask} backView="top-right" cameraLatitude={25} cameraLongitude={30} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
