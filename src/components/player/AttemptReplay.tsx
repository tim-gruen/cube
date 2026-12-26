/**
 * AttemptReplay — an attempt as it was turned: the recorded times, pauses and
 * (with a gyroscope) rotations, on the player's own controls. Opens at the
 * start, or at a move, and stands still until it is played. Same keys as the
 * StepPlayer.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { type Mask, formatMove } from "@wodzik/cubecore/core";
import { attemptPlayback } from "../../logic/trainerReview";
import type { TrainerAttempt } from "../../types/trainer";
import { HELD_CAMERA } from "./StepPlayer";
import { DUE_STYLE } from "./TokenChunks";
import { useCubePlayer } from "./useCubePlayer";
import { usePlayerKeys } from "./usePlayerKeys";

export function AttemptReplay({ attempt, mask = null, camera = HELD_CAMERA }: { attempt: TrainerAttempt; mask?: Mask | null; camera?: { latitude: number; longitude: number } }) {
  const root = useRef<HTMLDivElement>(null);
  const { host, player } = useCubePlayer({ controls: true });
  const playback = useMemo(() => attemptPlayback(attempt), [attempt]);
  const [done, setDone] = useState(0);

  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const onTime = () => setDone(p.applied);
    p.addEventListener("timeupdate", onTime);
    return () => p.removeEventListener("timeupdate", onTime);
  }, [player]);
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    p.setup = playback.setup;
    p.recording = playback.recording;
    p.toStart();
  }, [player, playback]);
  useEffect(() => {
    if (player.current) player.current.mask = mask;
  }, [player, mask]);
  useEffect(() => {
    player.current?.renderer?.setCamera({ latitude: camera.latitude, longitude: camera.longitude });
  }, [player, camera.latitude, camera.longitude]);

  usePlayerKeys(
    {
      next: () => player.current?.stepForward(),
      back: () => player.current?.stepBack(),
      toggle: () => player.current?.toggle(),
      start: () => player.current?.toStart(),
    },
    root
  );

  return (
    <div ref={root} role="group" aria-label="Your attempt" className="@container">
      <div className="grid gap-x-10 gap-y-5 @3xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div ref={host} className="drag-surface h-[clamp(17rem,50vh,29rem)] w-full" />
        <div className="-ml-2 flex flex-wrap content-start gap-0.5 text-[22px] leading-tight">
          {playback.recording.moves.map((m, i) => (
            <button
              key={i}
              type="button"
              className={`min-w-10 rounded-lg px-2 py-1.5 text-center ${i === done ? "font-bold" : i < done ? "text-gray-500 hover:bg-white/[0.08]" : "font-medium text-gray-200 hover:bg-white/[0.08]"}`}
              style={i === done ? DUE_STYLE : undefined}
              aria-label={`Go to move ${i + 1}, ${formatMove(m.move)}`}
              onClick={() => player.current?.seekToMove(i)}
            >
              {formatMove(m.move)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
