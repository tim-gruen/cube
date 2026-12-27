/**
 * Between two blocks of today's session (services/session), over whatever page
 * is open: what was just reached, what comes next and the one thing to think
 * of. Read from half a metre with the cube in both hands, so there is nothing
 * else on it, and one side turned all the way round goes on. After the drill
 * the same screen may ask what stopped you; each answer is the colour of a side.
 *
 * It takes the cube over while it is there (useSmartCube captureMoves): the
 * page below keeps its scramble, and plans it again if the cube was turned.
 * Mounted once in App; it renders only when the moment changes, never per turn
 * of a solve.
 */

import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Face } from "@wodzik/cubecore/core";
import { useSmartCubeConnection } from "../../hooks/useSmartCube";
import type { Choice } from "../../logic/coach/session";
import { isRound, roundTurn } from "../../logic/coach/roundTurn";
import { BOTTOM_COLOURS, frameForBottom } from "../../logic/trainerCatalog";
import { type Moment, answerQuestion, end, goOn, leave, onSessionMoment, sessionFailed, sessionMoment } from "../../services/session";
import { bottomColour } from "../../services/holdColour";
import { PRIMARY, QUIET } from "./parts";

const colourOf = (f: Face) => BOTTOM_COLOURS.find(([x]) => x === f)!;

/** The sides beside and in front of you, left to right: turning the top round is a habit, so it is no answer. */
function sidesFor(n: number): Face[] {
  const { L, F, R } = frameForBottom(bottomColour("cross")).face;
  return n === 2 ? [L, R] : [L, F, R];
}

export default function SessionMoment() {
  const m = useSyncExternalStore(onSessionMoment, sessionMoment);
  // a new moment starts over: focus, and the turns so far
  return m && <Shown key={m.kind === "next" ? m.next.id : m.kind} m={m} />;
}

function Shown({ m }: { m: Moment }) {
  const cube = useSmartCubeConnection();
  const failed = useSyncExternalStore(onSessionMoment, sessionFailed);
  const [turned, setTurned] = useState<{ face: string; done: number } | null>(null);
  const main = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const sides = m.kind === "question" ? sidesFor(m.choices.length) : [];
  const capture = cube?.captureMoves;

  const act = useRef<(face: string) => void>(() => {});
  act.current = (face) => {
    if (m.kind !== "question") return goOn();
    const k = sides.indexOf(face as Face);
    answerQuestion(k < 0 ? null : m.choices[k]);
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

  const connected = !!cube?.session;
  const hint = !connected ? "" : m.kind === "question" ? "Turn the side of that colour all the way round. Any other side skips the question." : "Or turn one side of the cube all the way round.";
  return (
    <div ref={box} role="dialog" aria-modal="true" aria-label="Today's session" tabIndex={-1} onKeyDown={(e) => e.nativeEvent.stopPropagation()} className="app-bg fixed inset-0 z-[60] flex flex-col overflow-y-auto outline-none">
      <div className="mx-auto my-auto flex w-full max-w-4xl flex-col gap-8 px-5 py-8 sm:gap-10 sm:px-8" aria-live="polite">
        {m.kind === "end" ? (
          <div className="flex max-w-[34ch] flex-col gap-5">
            {m.sentences.map((s, k) => (
              <p key={s} className={k === 0 ? "text-[28px] font-semibold leading-tight text-balance text-white sm:text-[40px]" : "text-[22px] leading-snug text-pretty text-gray-200 sm:text-[28px]"}>
                {s}
              </p>
            ))}
          </div>
        ) : (
          <p className="max-w-[46ch] text-[22px] leading-snug text-pretty text-gray-300">{m.kind === "next" && m.said ? m.said : `${m.reached} ${m.verdict}`}</p>
        )}
        {m.kind === "question" && (
          <>
            <h2 className="text-[28px] font-semibold leading-tight text-white sm:text-[40px]">What stopped you most?</h2>
            <Answers choices={m.choices} sides={sides} turned={turned} />
          </>
        )}
        {m.kind === "next" && (
          <div className="flex flex-col gap-3">
            <h2 className="text-[28px] font-semibold leading-tight text-balance text-white sm:text-[40px]">Next: {m.next.title}</h2>
            <p className="max-w-[46ch] text-[18px] leading-snug text-gray-400">{m.next.goal}.</p>
            {m.next.think && <p className="mt-3 max-w-[34ch] text-[22px] leading-snug text-pretty text-white sm:text-[28px]">{m.next.think}</p>}
          </div>
        )}
        <div className="flex flex-col gap-3">
          {m.kind !== "question" && (
            <button ref={main} className={`${PRIMARY} self-start max-sm:self-stretch`} onClick={goOn}>
              {m.kind === "end" ? "Done" : `Start ${m.next.title}`}
            </button>
          )}
          <Hint text={hint} turned={m.kind === "question" ? null : turned} />
          {failed && <p className="text-[18px] text-gray-200">That could not be opened. Try once more.</p>}
          {m.kind !== "end" && (
            <div className="flex flex-wrap gap-2">
              {m.kind === "question" && (
                <button className={`${QUIET} -ml-3`} onClick={() => answerQuestion(null)}>
                  Skip the question
                </button>
              )}
              <button className={`${QUIET} ${m.kind === "next" ? "-ml-3" : ""}`} onClick={end}>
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

function Answers({ choices, sides, turned }: { choices: readonly Choice[]; sides: readonly Face[]; turned: { face: string; done: number } | null }) {
  return (
    <ul className="flex flex-col gap-2">
      {choices.map((c, k) => {
        const [face, name, hex] = colourOf(sides[k]);
        return (
          <li key={c.id}>
            <button onClick={() => answerQuestion(c)} className="flex min-h-16 w-full items-center gap-5 rounded-xl bg-white/[0.04] px-5 py-3 text-left text-[22px] leading-snug text-gray-100 hover:bg-white/[0.08] sm:text-[24px]">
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
