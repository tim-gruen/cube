/**
 * The coach's one solution (services/crossCoach): after an attempt the one its
 * advice is about, beside your own way; before it, the easiest. It arrives
 * when it is ready and is dropped when the summary goes, so nothing waits for it.
 */

import { type ReactNode, type RefObject, useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { FRAMES, decodeState } from "@wodzik/cubecore/core";
import type { TrainerAttempt } from "../../types/trainer";
import { type CoachedSolution, type CrossComparison, coachCross, compareWithCoached } from "../../services/crossCoach";
import { HoldPicture } from "./HoldLabel";
import type { WaysBeside } from "../../logic/crossTraining/beside";
import { sideName } from "../practice/NextButton";
import { TurnRound } from "../practice/FourTimes";
import { SECONDARY } from "./ui";
import type { PlayedWay, WayPlayer } from "./useWayPlayer";

const CELL = "h-9 min-w-10 rounded-md px-1 text-[22px] max-sm:min-w-[1.55rem] max-sm:px-0 max-sm:text-[18px] font-semibold tabular-nums hover:bg-white/[0.12]";

function Row({ way, label, name, shared, player }: { way: PlayedWay; label?: string; name: string; shared: number; player: WayPlayer }) {
  const here = player.playing?.key === way.key ? player.playing : null;
  return (
    <div className="flex items-center" data-testid={way.key}>
      {label && <p className="w-16 shrink-0 text-[15px] text-gray-400 max-sm:w-12">{label}</p>}
      <div
        className="flex min-w-0 flex-wrap"
        role="group"
        aria-label={name}
        onKeyDown={(e) => {
          const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (!by) return;
          e.preventDefault();
          player.goTo(way, (here?.at ?? 0) + by);
        }}
      >
        {way.tokens.map((t, i) => (
          <span key={i} className={shared > 0 && i === shared ? "border-l-2 border-[var(--insight-slow)]" : "border-l-2 border-transparent"}>
            <button
              className={`${CELL} ${here?.at === i + 1 ? "bg-white/[0.16] text-white" : i < shared ? "text-gray-400" : "text-white"}`}
              aria-current={here?.at === i + 1 ? "step" : undefined}
              aria-label={`${name}, turn ${i + 1}: ${t}`}
              onClick={() => player.goTo(way, i + 1)}
            >
              {t}
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

interface WaysProps {
  beside: Pick<WaysBeside, "state" | "frame" | "better" | "shared"> & { yours?: WaysBeside["yours"] };
  /** "Better", "Easier": in front of it. */
  label?: string;
  /** The colour in front, where it wants another one there than the scramble. */
  front?: string;
  player: WayPlayer;
  onFollow?: () => void;
  /** Four turns of this side play it as well; null: they do something else now. */
  bottom?: string | null;
  /** For that gesture: how to play it; null: no longer there. */
  playRef?: RefObject<(() => void) | null>;
  /** In the same row as its buttons: what comes next. */
  children?: ReactNode;
}

/**
 * A way to the goal, under the user's own where there is one: turn under turn,
 * with a line where the two part. Each turn can be pressed and is then shown
 * on the page's cube; "Play it" shows all of them.
 */
export function Ways({ beside, label, front, player, onFollow, bottom = null, playRef, children }: WaysProps) {
  const { state, frame, yours, better, shared } = beside;
  const mine = yours?.tokens.length ? { ...yours, key: "yours", state, frame, caption: "Your way" } : null;
  const way = { ...better, key: "better", state, frame, caption: label ? `The ${label.toLowerCase()} way` : "The way" };
  const running = player.playing?.key === "better" && player.playing.running;
  useEffect(() => {
    if (!playRef) return;
    playRef.current = () => player.toggle(way);
    return () => void (playRef.current = null);
  });
  return (
    <div className="flex flex-col gap-3 max-sm:gap-2 [@media(max-height:42rem)]:gap-2" data-testid="ways" data-now="ways">
      <div className="flex min-w-0 flex-col gap-1">
        {front && (
          <p className="flex items-center gap-2 text-[18px] text-gray-200" data-testid="way-hold">
            <HoldPicture frame={frame} size={28} /> With {front} in front
          </p>
        )}
        {mine && <Row way={mine} label="Yours" name="Your way" shared={shared} player={player} />}
        <Row way={way} label={label} name={way.caption} shared={mine ? shared : 0} player={player} />
      </div>
      <div className="flex flex-wrap items-start gap-x-2 gap-y-2" data-now="play">
        <button className={`${SECONDARY} sm:h-12! min-w-28`} onClick={() => player.toggle(way)}>
          {running ? <Pause size={16} /> : <Play size={16} />} {running ? "Stop" : "Play it"}
        </button>
        {onFollow && (
          <button className={`${SECONDARY} sm:h-12!`} onClick={onFollow}>
            Follow it on my cube
          </button>
        )}
        {/* on a phone its line stands beside the button, not under it */}
        <div className="max-sm:w-full max-sm:[&_[data-testid=next]]:flex-row max-sm:[&_[data-testid=next]]:items-center max-sm:[&_[data-testid=next]]:gap-3 max-sm:[&_[data-testid=next]>div]:shrink-0 empty:hidden">{children}</div>
        {bottom && <p className="w-full text-[15px] text-gray-400"><TurnRound side={bottom} />Or turn the {sideName(bottom)} side four times to play it.</p>}
      </div>
    </div>
  );
}

export interface Coached {
  comparison: CrossComparison;
  all: CoachedSolution[];
}

/** The coach's solutions for a cross attempt, and how it compares. Null: not yet; "none": he has nothing (not asked, it failed, or the case can't be read). */
export function useCoached(a: TrainerAttempt, wanted: boolean): Coached | "none" | null {
  const [found, setFound] = useState<Coached | "none" | null>(wanted ? null : "none");
  useEffect(() => {
    if (!wanted) return;
    const abort = new AbortController();
    const state = a.caseState ? decodeState(a.caseState) : null;
    const frame = FRAMES.find((f) => f.id === a.frameId);
    if (!state || !frame) return setFound("none");
    coachCross(state, frame, { signal: abort.signal })
      .then((all) => {
        if (abort.signal.aborted) return;
        const comparison = compareWithCoached(state, frame, a.moves.map((m) => m.move), all);
        setFound(comparison ? { comparison, all } : "none");
      })
      .catch((err) => {
        if (abort.signal.aborted) return;
        console.error("Trainer: coach", err);
        setFound("none");
      });
    return () => abort.abort();
    // One attempt per mounted summary: a later copy of it (with the analysis) has the same moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.id]);
  return found;
}
