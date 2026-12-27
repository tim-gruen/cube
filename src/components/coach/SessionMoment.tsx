/**
 * Between two blocks of today's session (services/session), over whatever page
 * is open: the name of what comes next, the one thing to do, the goal. Read
 * from half a metre with the cube in both hands, so there is nothing else on
 * it. One gesture everywhere: the bottom four times does what the big button
 * says, so the button's text is the only explanation. Any other side does the
 * same, except where there is a second way: no to the question, past the
 * opening straight to the exercise.
 *
 * One question in all, before the first session: whether to talk (services/voice).
 *
 * Now and then, before the drill, it offers a look at two solves of the user's
 * own (services/lesson): on the cube in the hand, or straight on.
 *
 * Between two rounds of the same exercise it does not stop anyone: a strip over
 * the page already open, gone with the first turn.
 *
 * It takes the cube over while it is there (useSmartCube captureMoves): the
 * page below keeps its scramble, and plans it again if the cube was turned.
 * Mounted once in App; it renders only when the moment changes, never per turn
 * of a solve.
 */

import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSmartCube, useSmartCubeConnection } from "../../hooks/useSmartCube";
import { isRound, keepRest, roundTurn } from "../../logic/coach/roundTurn";
import { frameForBottom } from "../../logic/trainerCatalog";
import { type Moment, answerVoice, end, goOn, leave, onSessionMoment, roundSeen, sessionFailed, sessionMoment, skipLesson } from "../../services/session";
import { bottomColour } from "../../services/holdColour";
import { solveTitle } from "../../logic/example/words";
import { GoThrough } from "../example/Look";
import { PRIMARY, QUIET } from "./parts";

export default function SessionMoment() {
  const m = useSyncExternalStore(onSessionMoment, sessionMoment);
  // a new moment starts over: focus, and the turns so far
  if (m?.kind === "round") return <Round key={m.id} text={m.text} think={m.think} />;
  return m && <Shown key={m.kind === "next" ? m.id : m.kind} m={m} />;
}

/** Long enough to read ten words. */
const ROUND_MS = 4000;
function Round({ text, think }: { text: string; think: string }) {
  useSmartCube({ onMove: roundSeen });
  useEffect(() => {
    const id = setTimeout(roundSeen, ROUND_MS);
    return () => clearTimeout(id);
  }, []);
  return (
    <div role="status" className="app-bg pointer-events-none fixed inset-x-0 bottom-0 z-[60] border-t border-white/10 px-5 py-5 sm:px-8">
      <p className="mx-auto max-w-4xl text-[28px] font-semibold leading-tight text-white">{text}</p>
      {think && <p className="mx-auto mt-1 max-w-4xl text-[20px] leading-snug text-pretty text-gray-300">{think}</p>}
    </div>
  );
}

const HEAD = "max-w-[24ch] text-[28px] font-semibold leading-tight text-balance text-white sm:text-[40px]";
function Shown({ m }: { m: Exclude<Moment, { kind: "round" }> }) {
  const cube = useSmartCubeConnection();
  const failed = useSyncExternalStore(onSessionMoment, sessionFailed);
  const [turned, setTurned] = useState<{ face: string; done: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const connected = !!cube?.session;
  const [looking, setLooking] = useState(false);
  const capture = cube?.captureMoves;

  /** What the big button says. */
  const main = m.kind === "voice" ? "Yes" : m.kind === "lesson" ? (connected ? "Go through them on my cube" : "Go through them") : m.kind === "end" ? "Done" : "Start";
  const go = () => (m.kind === "voice" ? answerVoice(true) : m.kind === "lesson" ? setLooking(true) : goOn());

  const act = useRef<(face: string) => void>(() => {});
  act.current = (face) => {
    const other = face !== frameForBottom(bottomColour("cross")).face.D;
    if (m.kind === "voice" && other) answerVoice(false);
    else if (m.kind === "lesson" && other) skipLesson();
    else go();
  };
  useEffect(() => {
    if (!capture) return;
    const round = roundTurn(performance.now());
    const release = capture((move, t) => {
      const x = round.push(move, t);
      setTurned(x.done ? x : null);
      // after the last quarter has been handled: what comes next must see where the cube is now
      if (!isRound(x)) return;
      keepRest(move, capture);
      setTimeout(() => act.current(x.face), 0);
    });
    return () => void release();
  }, [capture]);
  useEffect(() => {
    (button.current ?? box.current)?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  // Escape, and the browser's back button (hooks/usePageHistory): back to the Coach page; past the solves, straight to the exercise
  const onKey = (e: KeyboardEvent) => {
    e.nativeEvent.stopPropagation();
    if (e.key !== "Escape") return;
    if (m.kind === "lesson") skipLesson();
    else leave();
  };
  const hint = !connected ? "" : m.kind === "voice" ? "Bottom four times is yes, any other side four times is no." : m.kind === "lesson" ? "Bottom four times goes through them, any other side four times goes straight to the exercise." : "Bottom four times does the same.";
  return (
    <>
      {looking && m.kind === "lesson" && <GoThrough moments={m.moments} follow={connected} onClose={goOn} />}
      <div ref={box} role="dialog" aria-modal="true" aria-label="Today's session" tabIndex={-1} data-dialog onKeyDown={onKey} className="app-bg fixed inset-0 z-[60] flex flex-col overflow-y-auto outline-none">
        <div className="mx-auto my-auto flex w-full max-w-4xl flex-col gap-8 px-5 py-8 sm:gap-10 sm:px-8" aria-live="polite" data-now="moment">
          {m.kind === "end" ? (
            <div className="flex max-w-3xl flex-col gap-5">
              {m.sentences.map((s, k) => (
                <p key={s} className={k === 0 ? "text-[28px] font-semibold leading-tight text-balance text-white sm:text-[40px]" : "text-[22px] leading-snug text-pretty text-gray-200 sm:text-[28px]"}>
                  {s}
                </p>
              ))}
            </div>
          ) : m.kind === "voice" ? (
            <h2 className={HEAD}>Shall I talk to you while you practise?</h2>
          ) : m.kind === "lesson" ? (
            <>
              <div className="flex max-w-[46ch] flex-col gap-3 text-[22px] leading-snug text-pretty text-gray-300">
                {m.better && <p>{m.better}</p>}
                {m.why && <p className="text-white">{m.why}</p>}
              </div>
              <h2 className={HEAD}>{m.title}</h2>
              <ul className="flex max-w-[52ch] flex-col gap-3">
                {m.moments.map((x) => (
                  <li key={x.solveId} className="text-[18px] leading-snug text-pretty text-gray-200 sm:text-[22px]">
                    {x.title}
                    {x.timeMs !== null && <span className="block text-[15px] text-gray-400">{solveTitle(x.at, x.timeMs)}</span>}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="flex flex-col gap-5">
              <h2 className={HEAD}>{m.name}</h2>
              {m.say && <p className="max-w-[34ch] text-[22px] leading-snug text-pretty text-white sm:text-[28px]">{m.say}</p>}
              <p className="max-w-[40ch] text-[22px] leading-snug text-pretty text-gray-300">Goal: {m.goal}.</p>
              {m.note && <p className="max-w-[46ch] text-[18px] leading-snug text-pretty text-gray-400">{m.note}</p>}
            </div>
          )}
          <div className="flex flex-col gap-3">
            <button ref={button} data-now="go" className={`${PRIMARY} self-start max-sm:self-stretch`} onClick={go}>
              {main}
            </button>
            <Hint text={hint} turned={turned} />
            {failed && <p className="text-[18px] text-gray-200">That could not be opened. Try once more.</p>}
            {m.kind !== "end" && (
              <div className="-ml-3 flex flex-wrap gap-2">
                {m.kind === "voice" ? (
                  <button className={QUIET} onClick={() => answerVoice(false)}>
                    No
                  </button>
                ) : (
                  <>
                    {m.kind === "lesson" && (
                      <button className={QUIET} onClick={skipLesson}>
                        Straight to the exercise
                      </button>
                    )}
                    <button className={QUIET} onClick={() => end()}>
                      Stop for today
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

/** The four quarters, as far as they are done: the cube has been understood. */
function Quarters({ done }: { done: number }) {
  return (
    <span className="inline-flex gap-1.5" role="img" aria-label={`${done} of 4 turns`}>
      {[1, 2, 3, 4].map((k) => (
        <span key={k} className={`size-2.5 rounded-full ${k <= done ? "bg-white" : "bg-gray-600"}`} />
      ))}
    </span>
  );
}
function Hint({ text, turned }: { text: string; turned: { done: number } | null }): ReactNode {
  if (!text) return null;
  return (
    <p className="flex min-h-7 flex-wrap items-center gap-3 text-[18px] text-gray-300">
      {text}
      {turned && <Quarters done={turned.done} />}
    </p>
  );
}
