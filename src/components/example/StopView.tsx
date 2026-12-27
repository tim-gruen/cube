/**
 * One moment of a solve: what happened, what was there, and the turns to step
 * through, the better way first and the own way one tap away. Nothing plays by
 * itself. Whoever shows it puts the one main button under it.
 */

import { useMemo, useState } from "react";
import { FRAMES, type Face, type Frame, type State, view } from "@wodzik/cubecore/core";
import { type Line, type Stop, type StopKind, maskOf } from "../../logic/example/stops";
import type { PairSlot } from "../../logic/lookahead/turns";
import { BOTTOM_COLOURS } from "../../logic/trainerCatalog";
import { QUIET } from "../coach/parts";
import type { FollowOnCubeProps } from "../player/FollowOnCube";
import { StepPlayer } from "../player/StepPlayer";

export type FollowRequest = Pick<FollowOnCubeProps, "caseState" | "frame" | "tokens" | "mask" | "camera">;

const COLOURS = new Map(BOTTOM_COLOURS.map(([face, name, css]) => [face, { name: name.toLowerCase(), css }]));
/** A pair by its two colours: "back left" depends on the grip, these do not. */
export function PairSwatch({ faces }: { faces: readonly [Face, Face] }) {
  const [a, b] = faces.map((f) => COLOURS.get(f)!);
  return (
    <span role="img" aria-label={`${a.name} and ${b.name}`} className="inline-flex shrink-0 overflow-hidden rounded-[3px] ring-1 ring-black/40">
      <span className="size-4" style={{ background: a.css }} />
      <span className="size-4" style={{ background: b.css }} />
    </span>
  );
}
export const slotFaces = (slot: PairSlot, frame: Frame): [Face, Face] => [frame.face[slot[0] as Face], frame.face[slot[1] as Face]];

/** From above for a slot at the back, from the side it is on. */
const cameraOf = (watch: PairSlot | null) => ({ latitude: watch?.[0] === "B" ? 42 : 28, longitude: watch?.[1] === "L" ? -32 : 32 });

/** The turns of a line on the cube, and the same on the user's own. */
export function LineOnCube({ kind, state, frameId, line, onFollow }: { kind: StopKind; state: State; frameId: number; line: Line; onFollow: (f: FollowRequest) => void }) {
  const frame = FRAMES[frameId];
  const setup = useMemo(() => view(state, frame), [state, frame]);
  const mask = useMemo(() => maskOf({ kind, frameId, state }, line), [kind, frameId, state, line]);
  const camera = useMemo(() => cameraOf(line.watch), [line.watch]);
  return (
    <div className="flex flex-col gap-1">
      <StepPlayer setup={setup} tokens={line.tokens} mask={mask} camera={camera} />
      <button className={`${QUIET} -ml-3 self-start`} onClick={() => onFollow({ caseState: state, frame, tokens: line.tokens, mask, camera })}>
        Follow on my cube
      </button>
    </div>
  );
}

export function StopView({ stop, onFollow }: { stop: Stop; onFollow: (f: FollowRequest) => void }) {
  const [own, setOwn] = useState(false);
  const line = own && stop.own ? stop.own : stop.show;
  const frame = FRAMES[stop.frameId];
  const pick = (l: Line, on: boolean, choose: () => void) => (
    <button aria-pressed={on} onClick={choose} className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-[18px] ${on ? "bg-white/10 font-semibold text-white" : "text-gray-400 hover:text-white"}`}>
      {l.watch && <PairSwatch faces={slotFaces(l.watch, frame)} />}
      {l.label}
    </button>
  );
  return (
    <div className="flex flex-col gap-4" data-testid="stop">
      <div className="flex max-w-prose flex-col gap-1">
        <h3 className="text-[22px] font-semibold leading-snug text-balance text-white sm:text-[28px]">{stop.title}</h3>
        <p className="text-[18px] leading-snug text-pretty text-gray-300">{stop.text}</p>
      </div>
      {stop.own ? (
        <div role="group" aria-label="Which way" className="-ml-3 flex flex-wrap">
          {pick(stop.show, !own, () => setOwn(false))}
          {pick(stop.own, own, () => setOwn(true))}
        </div>
      ) : (
        <p className="flex flex-wrap items-center gap-2 text-[18px] text-gray-300">
          {stop.show.watch && (
            <>
              Step through {stop.n === 1 ? "your cross" : "the pair before it"} and watch only <PairSwatch faces={slotFaces(stop.show.watch, frame)} />
            </>
          )}
          {!stop.show.watch && stop.show.label}
        </p>
      )}
      <LineOnCube kind={stop.kind} state={stop.state} frameId={stop.frameId} line={line} onFollow={onFollow} />
    </div>
  );
}
