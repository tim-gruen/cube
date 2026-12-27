/**
 * Between two blocks of today's session (services/session), over whatever page
 * is open: how the last one went, where in the session this is, and the next
 * one: its picture (practice/KindSymbol), its name, the one thing to do, how
 * the cube is held. Read from half a metre with the cube in both hands, so
 * there is nothing else on it. One gesture everywhere: the bottom four times does what the big button
 * says, so the button's text is the only explanation. Any other side does the
 * same, except where there is a second way: no to the question, past the
 * opening straight to the exercise.
 *
 * One question in all, before the first session: whether to talk (services/voice).
 *
 * Now and then, before the drill, it offers a look at two solves of the user's
 * own (services/lesson): on the cube in the hand, or straight on.
 *
 * Between two rounds of the same exercise it does not stop anyone, but it
 * covers the page as well: slow solves and timed ones look alike there. It goes
 * by itself or with the first turn; what it said then stands large on the page
 * until the first try (practice/SessionLine).
 *
 * It takes the cube over while it is there (useSmartCube captureMoves): the
 * page below keeps its scramble, and plans it again if the cube was turned.
 * Mounted once in App; it renders only when the moment changes, never per turn
 * of a solve.
 */

import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import { useSmartCube, useSmartCubeConnection } from "../../hooks/useSmartCube";
import { exerciseKind } from "../../logic/coach/names";
import { isDone } from "../../logic/coach/progress";
import { SETTLE_MS, isRound, keepRest, roundTurn } from "../../logic/coach/roundTurn";
import { isWarmUp } from "../../logic/coach/session";
import { type StoredBlock, type StoredPlan, isSlowSet } from "../../logic/coach/types";
import { holdText } from "../../logic/crossTraining/grip";
import { frameForBottom } from "../../logic/trainerCatalog";
import { type Moment, answerVoice, end, goOn, leave, onSessionMoment, roundSeen, sessionFailed, sessionMoment, skipLesson } from "../../services/session";
import { todaysPlan } from "../../services/coachPlan";
import { askedHold, holdAsked } from "../../services/holdAsked";
import { bottomColour, holdOfBlock } from "../../services/holdColour";
import { solveTitle } from "../../logic/example/words";
import { HoldPicture } from "../crossTraining/HoldLabel";
import { GoThrough } from "../example/Look";
import { HoldCube } from "../practice/HoldCube";
import { KindSymbol } from "../practice/KindSymbol";
import { Quarters } from "../practice/Quarters";
import { Tally } from "../practice/Tally";
import { PRIMARY, QUIET } from "./parts";
import { TurnRound } from "../practice/FourTimes";
import { sideName } from "../practice/NextButton";
import { Named } from "../practice/Named";

export default function SessionMoment() {
  const m = useSyncExternalStore(onSessionMoment, sessionMoment);
  // a new moment starts over: focus, and the turns so far
  if (m?.kind === "round") return <Round key={m.id} m={m} />;
  return m && <Shown key={m.kind === "next" ? m.id : m.kind} m={m} />;
}

/** Long enough to read ten words. */
const ROUND_MS = 4500;
/** The same exercise goes on in another way: slow or fast, drill or solve. Everything of the last one is gone from the screen until that was seen; the first turn already counts for it. */
function Round({ m }: { m: Extract<Moment, { kind: "round" }> }) {
  const from = useRef(performance.now());
  useSmartCube({ onMove: () => void (performance.now() - from.current > SETTLE_MS && roundSeen()) });
  useEffect(() => {
    const id = setTimeout(roundSeen, ROUND_MS);
    return () => clearTimeout(id);
  }, []);
  const plan = todaysPlan();
  const block = plan?.blocks.find((b) => b.id === m.block);
  return (
    <div role="status" data-testid="round" onClick={roundSeen} className="app-bg fixed inset-0 z-[60] flex overflow-y-auto">
      <div data-now="moment" className="m-auto flex w-full max-w-5xl flex-col gap-10 px-5 py-8 sm:gap-14 sm:px-8">
        {plan && <Way plan={plan} id={m.block} last={m.last} />}
        <div className="flex items-center gap-6 sm:gap-12">
          {block && <KindSymbol kind={exerciseKind(block)} size={BIG} clock={clockOf(block)} className="max-sm:hidden" />}
          {block && <KindSymbol kind={exerciseKind(block)} size={72} clock={clockOf(block)} className="self-start sm:hidden" />}
          <div className="flex min-w-0 flex-col gap-4">
            <p className={HEAD}><Named>{m.text.replace(/\.$/, "")}</Named></p>
            {m.think && <p className="max-w-[34ch] text-[22px] leading-snug text-pretty text-gray-200 sm:text-[28px]"><Named>{m.think}</Named></p>}
          </div>
        </div>
      </div>
    </div>
  );
}

const BIG = 168;
/** Slow ones have no clock: the one thing that tells two sets of solves apart. */
const clockOf = (b: StoredBlock) => (b.spec.type !== "solves" ? undefined : isSlowSet(b) || isWarmUp(b) ? ("slow" as const) : ("timed" as const));

/** Where in the session this is, and how the exercise before it went. */
function Way({ plan, id, last }: { plan: StoredPlan; id: string; last: string | null }) {
  const at = plan.blocks.findIndex((b) => b.id === id);
  const was = last ? plan.blocks.find((b) => b.id === last) : undefined;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-5">
      {was && (
        <div className="flex min-w-0 items-center gap-3" data-testid="went">
          <KindSymbol kind={exerciseKind(was)} size={26} />
          {isWarmUp(was) || was.goal === "Normal solves" ? (
            <p className="text-[18px] text-gray-200">{was.done} {was.done === 1 ? "solve" : "solves"} done</p>
          ) : (
            <>
              <p className="shrink-0 text-[18px] text-gray-200 tabular-nums">
                {was.passed} of {was.done} passed
              </p>
              <Tally passed={was.passed} done={was.done} of={was.target} />
            </>
          )}
        </div>
      )}
      {plan.blocks.length > 1 && at >= 0 && (
        <ol className="flex items-center gap-2 sm:ml-auto" aria-label={`Exercise ${at + 1} of ${plan.blocks.length}`} data-testid="steps">
          {plan.blocks.map((b, k) => (
            <li key={b.id} aria-current={k === at ? "step" : undefined} className={`grid size-11 place-items-center rounded-xl ${k === at ? "bg-white/10 ring-2 ring-gray-100" : ""}`}>
              {isDone(b) && k !== at ? <Check size={22} strokeWidth={3} className="text-emerald-400" aria-label="Done" /> : <KindSymbol kind={exerciseKind(b)} size={24} className={k === at ? "" : "opacity-45"} />}
            </li>
          ))}
          <li className="pl-2 text-[18px] text-gray-300 tabular-nums" aria-hidden>
            {at + 1} of {plan.blocks.length}
          </li>
        </ol>
      )}
    </div>
  );
}

/** What comes next: its picture, its name, what is asked, and how the cube is held for it. */
function Next({ m }: { m: Extract<Moment, { kind: "next" }> }) {
  const plan = todaysPlan();
  const block = plan?.blocks.find((b) => b.id === m.id);
  const [was] = useState(askedHold);
  const hold = useMemo(() => block && holdOfBlock(block), [block]);
  // told here: the page need not stop for it once more
  useEffect(() => () => void (hold && holdAsked(hold)), [hold]);
  const turns = !!hold && !!was && was.id !== hold.id;
  return (
    <div className="flex flex-col gap-[min(3rem,5svh)]">
      {plan && <Way plan={plan} id={m.id} last={m.last} />}
      <div className="flex gap-6 sm:gap-12">
        {block && <KindSymbol kind={exerciseKind(block)} size={BIG} clock={clockOf(block)} className="max-sm:hidden" />}
        <div className="flex min-w-0 flex-col gap-4">
          {block && <KindSymbol kind={exerciseKind(block)} size={72} clock={clockOf(block)} className="sm:hidden" />}
          <h2 className={HEAD}><Named>{m.name}</Named></h2>
          {m.say && <p className="max-w-[34ch] text-[22px] leading-snug text-pretty text-white sm:text-[28px]"><Named>{m.say}</Named></p>}
          <p className="max-w-[46ch] text-[18px] leading-snug text-pretty text-gray-300">Goal: <Named>{`${m.goal}.`}</Named></p>
          {m.note && <p className="max-w-[46ch] text-[18px] leading-snug text-pretty text-gray-400"><Named>{m.note}</Named></p>}
          {hold && (
            <div className="flex items-center gap-3 text-[18px]" data-testid="hold">
              {turns ? <HoldCube frame={hold} from={was} size={104} /> : <HoldPicture frame={hold} size={30} />}
              <p className={turns ? "text-[22px] font-semibold text-white" : "text-gray-300"}>
                {turns && "Turn the cube: "}
                {turns ? holdText(hold)[0].toLowerCase() + holdText(hold).slice(1) : holdText(hold)}
              </p>
            </div>
          )}
        </div>
      </div>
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
  const bottom = sideName(frameForBottom(bottomColour("cross")).face.D);
  const hint: Says[] = !connected
    ? []
    : m.kind === "voice"
      ? [[bottom, "Bottom four times: yes"], [null, "Any other side four times: no"]]
      : m.kind === "lesson"
        ? [[bottom, "Bottom four times: go through them"], [null, "Any other side four times: straight to the exercise"]]
        : [[bottom, "Bottom four times does the same."]];
  return (
    <>
      {looking && m.kind === "lesson" && <GoThrough moments={m.moments} follow={connected} onClose={goOn} />}
      <div ref={box} role="dialog" aria-modal="true" aria-label="Today's session" tabIndex={-1} data-dialog onKeyDown={onKey} className="app-bg fixed inset-0 z-[60] flex flex-col overflow-y-auto outline-none">
        <div className="mx-auto my-auto flex w-full max-w-5xl flex-col gap-8 px-5 py-6 sm:gap-[min(2.5rem,5svh)] sm:px-8" aria-live="polite" data-now="moment">
          {m.kind === "end" ? (
            <div className="flex max-w-3xl flex-col gap-5">
              {m.sentences.map((s, k) => (
                <p key={s} className={k === 0 ? "text-[28px] font-semibold leading-tight text-balance text-white sm:text-[40px]" : "text-[22px] leading-snug text-pretty text-gray-200 sm:text-[28px]"}>
                  <Named>{s}</Named>
                </p>
              ))}
            </div>
          ) : m.kind === "voice" ? (
            <h2 className={HEAD}>Shall I talk to you while you practise?</h2>
          ) : m.kind === "lesson" ? (
            <>
              <div className="flex max-w-[46ch] flex-col gap-3 text-[22px] leading-snug text-pretty text-gray-300">
                {m.better && <p><Named>{m.better}</Named></p>}
                {m.why && <p className="text-white"><Named>{m.why}</Named></p>}
              </div>
              <h2 className={HEAD}><Named>{m.title}</Named></h2>
              <ul className="flex max-w-[52ch] flex-col gap-3">
                {m.moments.map((x) => (
                  <li key={x.solveId} className="text-[18px] leading-snug text-pretty text-gray-200 sm:text-[22px]">
                    <Named>{x.title}</Named>
                    {x.timeMs !== null && <span className="block text-[15px] text-gray-400">{solveTitle(x.at, x.timeMs)}</span>}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <Next m={m} />
          )}
          <div className="flex flex-col gap-3">
            <button ref={button} data-now="go" className={`${PRIMARY} self-start max-sm:self-stretch`} onClick={go}>
              {main}
            </button>
            <Hint says={hint} turned={turned} />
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

type Says = readonly [side: string | null, words: string];
function Hint({ says, turned }: { says: readonly Says[]; turned: { done: number } | null }): ReactNode {
  if (!says.length) return null;
  return (
    <p className="flex min-h-7 flex-wrap items-center gap-3 text-[18px] text-gray-300">
      {says.map(([side, words]) => (
        <span key={words} className="mr-3">
          <TurnRound side={side} size={26} />
          {words}
        </span>
      ))}
      {turned && <Quarters done={turned.done} />}
    </p>
  );
}
