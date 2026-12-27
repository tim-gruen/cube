/**
 * Going through one solve, the way a coach does: two or three moments, one at
 * a time, then the whole solve beside an example. Nothing stands out: it opens
 * with the example. Loaded when opened (LazyLook); on a page that times solves
 * only between two of them.
 */

import { useEffect, useRef, useState } from "react";
import type { SolveRecord } from "../../types/solve";
import { type Look, type Moment, type Sides, sideBySide } from "../../services/exampleSolve";
import type { Stop } from "../../logic/example/stops";
import { maskKind } from "../../logic/example/side";
import { formatTimeMs } from "../../logic/statistics";
import { OverlayModal } from "../OverlayModal";
import { QUIET } from "../coach/parts";
import { FollowOnCube } from "../player/FollowOnCube";
import { usePlayerKeys } from "../player/usePlayerKeys";
import { type FollowRequest, LineOnCube, StopView } from "./StopView";
import { type Chosen, WholeSolve } from "./WholeSolve";

const day = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long" });

const nothing = () => undefined;
const NO_KEYS = { next: nothing, back: nothing, toggle: nothing, start: nothing };

/** The dialog around it: header, one main button, and the way to the own cube. `still`: no player in it, and one underneath must not take the keys. */
function Frame({ still = false, title, count, onClose, back, next, children }: { still?: boolean; title: string; count: string | null; onClose: () => void; back: { label: string; go: () => void } | null; next: { label: string; go: () => void }; children: (follow: (f: FollowRequest) => void, key: string) => React.ReactNode }) {
  const [following, setFollowing] = useState<FollowRequest | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const where = `${count}|${next.label}`;
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [where]);
  usePlayerKeys(NO_KEYS, body, still && !following);
  // only this one closes, not the analysis underneath as well
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (following) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [following]);
  if (following) return <FollowOnCube {...following} onClose={() => setFollowing(null)} />;
  return (
    <OverlayModal
      onClose={onClose}
      layerClassName="z-[90]"
      className="h-full w-[min(97vw,64rem)] sm:h-[min(100%,48rem)]"
      bodyClassName="flex flex-col"
      header={
        <p className="text-[18px] tabular-nums text-gray-300 sm:px-3">
          {title}
          {count && <span className="ml-4 text-gray-400">{count}</span>}
        </p>
      }
    >
      <div role="dialog" aria-modal="true" aria-label={title} className="flex min-h-0 flex-1 flex-col">
        <div ref={body} className="min-h-0 flex-1 overflow-y-auto px-5 pb-2 sm:px-8">
          {children(setFollowing, where)}
        </div>
        {/* always in reach, however small the window */}
        <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-4 pt-2 sm:px-8">
          <button className="inline-flex min-h-12 items-center justify-center rounded-xl bg-gray-100 px-7 text-[18px] font-semibold text-gray-950 hover:bg-white max-sm:flex-1 max-sm:px-3" onClick={next.go}>
            {next.label}
          </button>
          {back && (
            <button className={`${QUIET} shrink-0`} onClick={back.go}>
              {back.label}
            </button>
          )}
        </div>
      </div>
    </OverlayModal>
  );
}

/** `look`: its stops, or null while they are looked for. */
export function LookDialog({ record, look, onClose }: { record: SolveRecord; look: Look | null; onClose: () => void }) {
  const [at, setAt] = useState(0);
  const [sides, setSides] = useState<Sides | null | "failed">(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  useEffect(() => {
    let on = true;
    setSides(null);
    sideBySide(record).then(
      (s) => on && setSides(s ?? "failed"),
      () => on && setSides("failed")
    );
    return () => {
      on = false;
    };
  }, [record]);

  const stops: readonly Stop[] = look?.stops ?? [];
  const title = `Your solve of ${day(record.endedAt)}, ${formatTimeMs(record.timeMs)}`;
  if (!look) return <Frame still title={title} count={null} onClose={onClose} back={null} next={{ label: "Close", go: onClose }}>{() => <p role="status" className="min-h-40 text-[18px] text-gray-300">Going through the solve</p>}</Frame>;
  if (at < stops.length)
    return (
      <Frame
        title={title}
        count={stops.length > 1 ? `Moment ${at + 1} of ${stops.length}` : null}
        onClose={onClose}
        back={at > 0 ? { label: "Moment before", go: () => setAt(at - 1) } : null}
        next={{ label: at + 1 < stops.length ? "Next moment" : "See the whole solve", go: () => setAt(at + 1) }}
      >
        {(follow, key) => <StopView key={key} stop={stops[at]} onFollow={follow} />}
      </Frame>
    );

  const list = chosen && sides && sides !== "failed" ? sides[chosen.side] : null;
  const step = list?.[chosen!.i];
  if (step) {
    const more = chosen!.i + 1 < list!.length;
    return (
      <Frame
        title={chosen!.side === "own" ? "Your solve" : "The example"}
        count={`Step ${chosen!.i + 1} of ${list!.length}`}
        onClose={onClose}
        back={more ? { label: "Back to the list", go: () => setChosen(null) } : null}
        next={more ? { label: "Next step", go: () => setChosen({ ...chosen!, i: chosen!.i + 1 }) } : { label: "Back to the list", go: () => setChosen(null) }}
      >
        {(follow, key) => (
          <div key={key} className="flex flex-col gap-4">
            <div className="flex max-w-prose flex-col gap-1">
              <h3 className="text-[22px] font-semibold leading-snug text-white sm:text-[28px]">
                {step.name}, {step.turns} {step.turns === 1 ? "turn" : "turns"}
              </h3>
              {step.reason && <p className="text-[18px] leading-snug text-pretty text-gray-300">{step.reason}</p>}
            </div>
            <LineOnCube kind={maskKind(step)} state={step.state} frameId={step.frameId} line={step.line} onFollow={follow} />
          </div>
        )}
      </Frame>
    );
  }
  const whole = sides && sides !== "failed" ? sides : null;
  return (
    <Frame
      still
      title={title}
      count={null}
      onClose={onClose}
      back={stops.length ? { label: "Moment before", go: () => setAt(stops.length - 1) } : null}
      next={whole ? { label: "Step through the example", go: () => setChosen({ side: "example", i: 0 }) } : { label: "Close", go: onClose }}
    >
      {() => (whole ? <WholeSolve sides={whole} onOpen={setChosen} /> : <p role="status" className="min-h-40 max-w-prose text-[18px] text-gray-300">{sides === "failed" ? "No example could be worked out for this solve. Its turns cannot be followed as cross, F2L and last layer." : "Working out an example for this scramble"}</p>)}
    </Frame>
  );
}

/** Moments of several solves, one at a time. */
export function MomentsDialog({ moments, onClose }: { moments: readonly Moment[]; onClose: () => void }) {
  const [at, setAt] = useState(0);
  const m = moments[at];
  if (!m) return null;
  const last = at + 1 >= moments.length;
  return (
    <Frame
      title={m.timeMs === null ? `Your F2L of ${day(m.at)}` : `Your solve of ${day(m.at)}, ${formatTimeMs(m.timeMs)}`}
      count={moments.length > 1 ? `${at + 1} of ${moments.length}` : null}
      onClose={onClose}
      back={at > 0 ? { label: "The one before", go: () => setAt(at - 1) } : null}
      next={last ? { label: "Done", go: onClose } : { label: "Next one", go: () => setAt(at + 1) }}
    >
      {(follow, key) => <StopView key={key} stop={m} onFollow={follow} />}
    </Frame>
  );
}
