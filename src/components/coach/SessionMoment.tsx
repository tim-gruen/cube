/**
 * Between two blocks of today's session (services/session), over whatever page
 * is open: what was just reached, what comes next and the one thing to think
 * of. Read from half a metre with the cube in both hands, so there is nothing
 * else on it, and one side turned all the way round goes on. The same screen
 * may ask: what stopped you, or, before the result of the solves, which part
 * cost the most. Each answer is the colour of a side.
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

import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Face } from "@wodzik/cubecore/core";
import { useSmartCube, useSmartCubeConnection } from "../../hooks/useSmartCube";
import { GUESS_TEXT } from "../../logic/coach/session";
import { GUESS_STAGES } from "../../logic/coach/types";
import { isRound, roundTurn } from "../../logic/coach/roundTurn";
import { BOTTOM_COLOURS, frameForBottom } from "../../logic/trainerCatalog";
import { type Moment, answerGuess, answerQuestion, end, goOn, leave, onSessionMoment, roundSeen, sessionFailed, sessionMoment } from "../../services/session";
import { bottomColour } from "../../services/holdColour";
import { solveTitle } from "../../logic/example/words";
import { GoThrough } from "../example/Look";
import { PRIMARY, QUIET } from "./parts";

const colourOf = (f: Face) => BOTTOM_COLOURS.find(([x]) => x === f)!;

/** The sides around you, left to right, the back last: turning the top round is a habit, so it is no answer. */
function sidesFor(n: number): Face[] {
  const { L, F, R, B } = frameForBottom(bottomColour("cross")).face;
  return n === 2 ? [L, R] : [L, F, R, B].slice(0, n);
}

interface Answer {
  id: string;
  text: string;
  give: () => void;
}
/** What is asked, the answers, and what skipping does; null: nothing is asked. */
function asked(m: Moment, connected: boolean, look: () => void): { title: string; answers: Answer[]; skip: () => void } | null {
  if (m.kind === "lesson")
    return {
      title: m.title,
      answers: [
        { id: "look", text: connected ? "Go through them on my cube" : "Go through them", give: look },
        { id: "on", text: "Straight to the exercise", give: goOn },
      ],
      skip: goOn,
    };
  if (m.kind === "question") return { title: "What stopped you most?", answers: m.choices.map((c) => ({ id: c.id, text: c.text, give: () => answerQuestion(c) })), skip: () => answerQuestion(null) };
  if (m.kind === "guess") return { title: `Which part cost you most in these ${m.solves} solves?`, answers: GUESS_STAGES.map((s) => ({ id: s, text: GUESS_TEXT[s], give: () => answerGuess(s) })), skip: () => answerGuess(null) };
  return null;
}

export default function SessionMoment() {
  const m = useSyncExternalStore(onSessionMoment, sessionMoment);
  // a new moment starts over: focus, and the turns so far
  if (m?.kind === "round") return <Round key={m.id} text={m.text} think={m.think} />;
  return m && <Shown key={m.kind === "next" ? m.next.id : m.kind} m={m} />;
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

function Shown({ m }: { m: Exclude<Moment, { kind: "round" }> }) {
  const cube = useSmartCubeConnection();
  const failed = useSyncExternalStore(onSessionMoment, sessionFailed);
  const [turned, setTurned] = useState<{ face: string; done: number } | null>(null);
  const main = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const connected = !!cube?.session;
  const [looking, setLooking] = useState(false);
  const ask = asked(m, connected, () => setLooking(true));
  const sides = ask ? sidesFor(ask.answers.length) : [];
  const capture = cube?.captureMoves;

  const act = useRef<(face: string) => void>(() => {});
  act.current = (face) => {
    if (!ask) return goOn();
    const k = sides.indexOf(face as Face);
    if (k < 0) ask.skip();
    else ask.answers[k].give();
  };
  useEffect(() => {
    if (!capture) return;
    const round = roundTurn(performance.now());
    const release = capture((move, t) => {
      const x = round.push(move, t);
      setTurned(x.done ? x : null);
      // after the last quarter has been handled: what comes next must see where the cube is now
      if (isRound(x)) setTimeout(() => act.current(x.face), 0);
    });
    return () => void release();
  }, [capture]);
  useEffect(() => {
    (main.current ?? box.current)?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  const hint = !connected ? "" : ask ? `Turn the side of that colour all the way round. ${m.kind === "lesson" ? "Any other side goes straight to the exercise." : "Any other side skips the question."}` : "Or turn one side of the cube all the way round.";
  return (
    <>
      {looking && m.kind === "lesson" && <GoThrough moments={m.moments} follow={connected} onClose={goOn} />}
      <div ref={box} role="dialog" aria-modal="true" aria-label="Today's session" tabIndex={-1} onKeyDown={(e) => e.nativeEvent.stopPropagation()} className="app-bg fixed inset-0 z-[60] flex flex-col overflow-y-auto outline-none">
        <div className="mx-auto my-auto flex w-full max-w-4xl flex-col gap-8 px-5 py-8 sm:gap-10 sm:px-8" aria-live="polite">
          {m.kind === "end" ? (
            <div className="flex max-w-3xl flex-col gap-5">
              {m.said && <p className="text-[22px] leading-snug text-pretty text-gray-300">{m.said}</p>}
              {m.sentences.map((s, k) => (
                <p key={s} className={k === 0 ? "text-[28px] font-semibold leading-tight text-balance text-white sm:text-[40px]" : "text-[22px] leading-snug text-pretty text-gray-200 sm:text-[28px]"}>
                  {s}
                </p>
              ))}
            </div>
          ) : m.kind === "lesson" ? (
            <div className="flex max-w-[46ch] flex-col gap-3 text-[22px] leading-snug text-pretty text-gray-300">
              {(m.reached || m.better) && <p>{[m.reached, m.better].filter(Boolean).join(" ")}</p>}
              {m.why && <p className="text-white">{m.why}</p>}
            </div>
          ) : m.kind === "guess" ? null : (
            <p className="max-w-[46ch] text-[22px] leading-snug text-pretty text-gray-300">{[...(m.kind === "next" && m.said ? [m.said] : [m.reached, m.verdict]), m.kind === "next" && m.opening?.better].filter(Boolean).join(" ")}</p>
          )}
          {ask && (
            <>
              <h2 className="max-w-[24ch] text-[28px] font-semibold leading-tight text-balance text-white sm:text-[40px]">{ask.title}</h2>
              {m.kind === "lesson" && (
                <ul className="flex max-w-[52ch] flex-col gap-3">
                  {m.moments.map((x) => (
                    <li key={x.solveId} className="text-[18px] leading-snug text-pretty text-gray-200 sm:text-[22px]">
                      {x.title}
                      {x.timeMs !== null && <span className="block text-[15px] text-gray-400">{solveTitle(x.at, x.timeMs)}</span>}
                    </li>
                  ))}
                </ul>
              )}
              <Answers answers={ask.answers} sides={sides} turned={turned} />
            </>
          )}
          {m.kind === "next" && (
            <div className="flex flex-col gap-3">
              {m.opening?.why && <p className="max-w-[46ch] text-[22px] leading-snug text-pretty text-white">{m.opening.why}</p>}
              <h2 className="text-[28px] font-semibold leading-tight text-balance text-white sm:text-[40px]">Next: {m.next.title}</h2>
              <p className="max-w-[46ch] text-[18px] leading-snug text-gray-400">{m.next.goal}.</p>
              {m.next.think && <p className="mt-3 max-w-[34ch] text-[22px] leading-snug text-pretty text-white sm:text-[28px]">{m.next.think}</p>}
              {m.opening?.note && <p className="max-w-[46ch] text-[18px] leading-snug text-pretty text-gray-400">{m.opening.note}</p>}
            </div>
          )}
          <div className="flex flex-col gap-3">
            {(m.kind === "next" || m.kind === "end") && (
              <button ref={main} className={`${PRIMARY} self-start max-sm:self-stretch`} onClick={goOn}>
                {m.kind === "end" ? "Done" : `Start ${m.next.title}`}
              </button>
            )}
            <Hint text={hint} turned={ask ? null : turned} />
            {failed && <p className="text-[18px] text-gray-200">That could not be opened. Try once more.</p>}
            {m.kind !== "end" && (
              <div className="flex flex-wrap gap-2">
                {ask && m.kind !== "lesson" && (
                  <button className={`${QUIET} -ml-3`} onClick={ask.skip}>
                    Skip the question
                  </button>
                )}
                <button className={`${QUIET} ${m.kind === "next" || m.kind === "lesson" ? "-ml-3" : ""}`} onClick={() => end()}>
                  Stop for today
                </button>
                {m.kind === "next" && (
                  <button className={QUIET} onClick={leave}>
                    Later
                  </button>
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

function Answers({ answers, sides, turned }: { answers: readonly Answer[]; sides: readonly Face[]; turned: { face: string; done: number } | null }) {
  return (
    <ul className="flex flex-col gap-2">
      {answers.map((c, k) => {
        const [face, name, hex] = colourOf(sides[k]);
        return (
          <li key={c.id}>
            <button onClick={c.give} className="flex min-h-16 w-full items-center gap-5 rounded-xl bg-white/[0.04] px-5 py-3 text-left text-[22px] leading-snug text-gray-100 hover:bg-white/[0.08] sm:text-[24px]">
              <span className="flex w-20 shrink-0 flex-col items-center gap-1 text-[15px] text-gray-300">
                <span aria-hidden className="size-8 rounded-md border border-black/40" style={{ background: hex }} />
                {name}
              </span>
              <span className="min-w-0 flex-1">{c.text}</span>
              {turned?.face === face && <Quarters done={turned.done} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
