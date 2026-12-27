/**
 * One moment of a solve: what happened, what was there, and the turns to step
 * through, the better way first and the own way one tap away. Nothing plays by
 * itself. Whoever shows it puts the one main button under it.
 */

import { useEffect, useMemo, useState } from "react";
import { FRAMES, type Face, type Frame, type State, view } from "@wodzik/cubecore/core";
import { type Line, type Stop, type StopKind, maskOf } from "../../logic/example/stops";
import type { PairSlot } from "../../logic/lookahead/turns";
import { BOTTOM_COLOURS } from "../../logic/trainerCatalog";
import type { FollowOnCubeProps } from "../player/FollowOnCube";
import { StepPlayer } from "../player/StepPlayer";

export type FollowRequest = Pick<FollowOnCubeProps, "caseState" | "frame" | "tokens" | "steps" | "mask" | "camera" | "about">;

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

export interface OnCube {
  kind: StopKind;
  state: State;
  frameId: number;
  line: Line;
  about: { title: string; text?: string | null; see?: string[] };
}
/** The same turns for the cube in the hand. */
export function requestOf({ kind, state, frameId, line, about }: OnCube): FollowRequest {
  const now = line.watch && !line.label.startsWith("Yours") && (kind === "wait" || kind === "good") ? `${line.label}. Watch only the pair in colour:` : `${line.label}:`;
  return { caseState: state, frame: FRAMES[frameId], tokens: line.tokens, steps: line.steps, mask: maskOf({ kind, frameId, state }, line), camera: cameraOf(line.watch), about: { ...about, now } };
}

/** The turns of a line on the cube. */
export function LineOnCube({ kind, state, frameId, line }: OnCube) {
  const frame = FRAMES[frameId];
  const setup = useMemo(() => view(state, frame), [state, frame]);
  const mask = useMemo(() => maskOf({ kind, frameId, state }, line), [kind, frameId, state, line]);
  const camera = useMemo(() => cameraOf(line.watch), [line.watch]);
  return <StepPlayer setup={setup} tokens={line.tokens} mask={mask} camera={camera} steps={line.steps} />;
}

export const ofStop = (stop: Stop, line: Line = stop.show): OnCube => ({ kind: stop.kind, state: stop.state, frameId: stop.frameId, line, about: { title: stop.title, text: stop.text, see: stop.see } });

/** `onLine`: which of its ways is on show, for whoever takes it to the cube in the hand. */
export function StopView({ stop, onLine }: { stop: Stop; onLine: (of: OnCube) => void }) {
  const [own, setOwn] = useState(false);
  const line = own && stop.own ? stop.own : stop.show;
  useEffect(() => onLine(ofStop(stop, line)), [stop, line, onLine]);
  const frame = FRAMES[stop.frameId];
  const pick = (l: Line, on: boolean, choose: () => void) => (
    <button aria-pressed={on} onClick={choose} className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-[18px] ${on ? "bg-white/10 font-semibold text-white" : "text-gray-400 hover:text-white"}`}>
      {l.watch && <PairSwatch faces={slotFaces(l.watch, frame)} />}
      {l.label}
    </button>
  );
  return (
    <div className="flex flex-col gap-4" data-testid="stop">
      <div className="flex flex-col gap-1">
        <h3 className="text-[22px] font-semibold leading-snug text-balance text-white sm:text-[28px]">{stop.title}</h3>
        <p className="max-w-prose text-[18px] leading-snug text-pretty text-gray-300">{stop.text}</p>
        {stop.see && (
          <ul className="flex flex-col gap-1 text-[18px] leading-snug text-gray-100">
            {stop.see.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        )}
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
      <LineOnCube {...ofStop(stop, line)} />
    </div>
  );
}
