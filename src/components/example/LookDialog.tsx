/**
 * Going through one solve, the way a coach does: two or three moments, one at
 * a time, then the whole solve beside an example. Nothing stands out: it opens
 * with the example. Loaded when opened (LazyLook); on a page that times solves
 * only between two of them.
 *
 * On the cube in the hand it goes on by itself: a way turned to its end brings
 * the next moment or step, the bottom face turned four times goes on without
 * it (FollowOnCube `next`). After the last one the page is back.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { SolveRecord } from "../../types/solve";
import { type Look, type Moment, type Sides, sideBySide } from "../../services/exampleSolve";
import type { Stop } from "../../logic/example/stops";
import { type Step, maskKind } from "../../logic/example/side";
import { day, solveTitle } from "../../logic/example/words";
import { OverlayModal } from "../OverlayModal";
import { QUIET } from "../coach/parts";
import { FollowOnCube } from "../player/FollowOnCube";
import { usePlayerKeys } from "../player/usePlayerKeys";
import { type FollowRequest, LineOnCube, type OnCube, StopView, ofStop, requestOf } from "./StopView";
import { type AnF2l, WithoutStopsButton, useWithoutStops } from "./WithoutStops";
import { type Chosen, WholeSolve } from "./WholeSolve";
import { Named } from "../practice/Named";

const nothing = () => undefined;
const NO_KEYS = { next: nothing, back: nothing, toggle: nothing, start: nothing };

interface FrameProps {
  /** Begins on the cube in the hand. */
  follow?: boolean;
  /** No player in it, and one underneath must not take the keys. */
  still?: boolean;
  title: string;
  count: string | null;
  onClose: () => void;
  back: { label: string; go: () => void } | null;
  /** `what`: the same in the middle of a sentence. `follow`: it is followed on the cube as well. */
  next: { label: string; go: () => void; what?: string; follow?: boolean };
  /** What is followed on the cube when the one before was done there. */
  onCube?: OnCube | null;
  /** The F2L that can be seen without its stops: where a stop before a pair is the subject. */
  f2l?: AnF2l | null;
  children: (onLine: (of: OnCube) => void, key: string) => React.ReactNode;
}
/** The dialog around it: header, one main button, and the way to the own cube. */
function Frame({ follow = false, still = false, title, count, onClose, back, next, onCube = null, f2l = null, children }: FrameProps) {
  /** "shown": what the page is at, else the way that was picked on it. */
  const [following, setFollowing] = useState<FollowRequest | "shown" | null>(follow ? "shown" : null);
  const [line, setLine] = useState<OnCube | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shown = useMemo(() => onCube && requestOf(onCube), [onCube?.line]);
  const demo = useWithoutStops();
  const request = following === "shown" ? shown : following;
  const body = useRef<HTMLDivElement>(null);
  const where = `${count}|${next.label}`;
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [where]);
  usePlayerKeys(NO_KEYS, body, still && !request && !demo.dialog);
  // only this one closes, not the analysis underneath as well
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (request || demo.dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [request, demo.dialog]);
  if (demo.dialog) return demo.dialog;
  if (request)
    return (
      <FollowOnCube
        {...request}
        about={{ ...request.about!, count }}
        onClose={() => setFollowing(null)}
        next={{
          what: next.what ?? null,
          go: () => {
            setFollowing(next.follow ? "shown" : null);
            next.go();
          },
        }}
      />
    );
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
          {children(setLine, where)}
        </div>
        {/* always in reach, however small the window */}
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 px-5 pb-4 pt-2 sm:px-8">
          <button className="inline-flex min-h-12 items-center justify-center rounded-xl bg-gray-100 px-7 text-[18px] font-semibold text-gray-950 hover:bg-white max-sm:flex-1 max-sm:px-3" onClick={next.go}>
            {next.label}
          </button>
          {onCube && (
            <button className={QUIET} onClick={() => setFollowing(line?.state === onCube.state ? requestOf(line) : "shown")}>
              Follow on my cube
            </button>
          )}
          {f2l && <WithoutStopsButton is={demo.is} onClick={() => demo.open(f2l)} />}
          {back && (
            <button className={`${QUIET} ml-auto shrink-0`} onClick={back.go}>
              {back.label}
            </button>
          )}
        </div>
      </div>
    </OverlayModal>
  );
}

const ofStep = (s: Step): OnCube => ({ kind: maskKind(s), state: s.state, frameId: s.frameId, line: s.line, about: { title: `${s.name}, ${s.turns} ${s.turns === 1 ? "turn" : "turns"}`, text: s.reason } });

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
  const title = solveTitle(record.endedAt, record.timeMs);
  if (!look) return <Frame still title={title} count={null} onClose={onClose} back={null} next={{ label: "Close", go: onClose }}>{() => <p role="status" className="min-h-40 text-[18px] text-gray-300">Going through the solve</p>}</Frame>;
  if (at < stops.length)
    return (
      <Frame
        title={title}
        count={stops.length > 1 ? `Moment ${at + 1} of ${stops.length}` : null}
        onClose={onClose}
        back={at > 0 ? { label: "Moment before", go: () => setAt(at - 1) } : null}
        next={at + 1 < stops.length ? { label: "Next moment", go: () => setAt(at + 1), what: "the next moment", follow: true } : { label: "The whole solve", go: () => setAt(at + 1), what: "the whole solve" }}
        onCube={ofStop(stops[at])}
        f2l={stops[at].kind === "wait" ? record : null}
      >
        {(onLine, key) => <StopView key={key} stop={stops[at]} onLine={onLine} />}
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
        next={more ? { label: "Next step", go: () => setChosen({ ...chosen!, i: chosen!.i + 1 }), what: "the next step", follow: true } : { label: "Back to the list", go: () => setChosen(null), what: "the list" }}
        onCube={ofStep(step)}
      >
        {(_, key) => (
          <div key={key} className="flex flex-col gap-4">
            <div className="flex max-w-prose flex-col gap-1">
              <h3 className="text-[22px] font-semibold leading-snug text-white sm:text-[28px]">
                {step.name}, {step.turns} {step.turns === 1 ? "turn" : "turns"}
              </h3>
              {step.reason && <p className="text-[18px] leading-snug text-pretty text-gray-300"><Named>{step.reason}</Named></p>}
            </div>
            <LineOnCube {...ofStep(step)} />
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
      f2l={whole ? record : null}
    >
      {() => (whole ? <WholeSolve sides={whole} onOpen={setChosen} /> : <p role="status" className="min-h-40 max-w-prose text-[18px] text-gray-300">{sides === "failed" ? "No example could be worked out for this solve. Its turns cannot be followed as cross, F2L and last layer." : "Working out an example for this scramble"}</p>)}
    </Frame>
  );
}

/** Moments of several solves, one at a time. `follow`: at once on the cube in the hand, for whoever has no hand for the mouse. */
export function MomentsDialog({ moments, follow, onClose }: { moments: readonly Moment[]; follow?: boolean; onClose: () => void }) {
  const [at, setAt] = useState(0);
  const m = moments[at];
  if (!m) return null;
  const last = at + 1 >= moments.length;
  return (
    <Frame
      follow={follow}
      title={m.timeMs === null ? `Your F2L of ${day(m.at)}` : solveTitle(m.at, m.timeMs)}
      count={moments.length > 1 ? `Moment ${at + 1} of ${moments.length}` : null}
      onClose={onClose}
      back={at > 0 ? { label: "Moment before", go: () => setAt(at - 1) } : null}
      next={last ? { label: "Done", go: onClose } : { label: "Next moment", go: () => setAt(at + 1), what: "the next moment", follow: true }}
      onCube={ofStop(m)}
      f2l={m.kind === "wait" ? m : null}
    >
      {(onLine, key) => <StopView key={key} stop={m} onLine={onLine} />}
    </Frame>
  );
}
