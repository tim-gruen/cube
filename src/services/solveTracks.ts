/**
 * The solves' orientation tracks in memory, for the analysis: read once from
 * IndexedDB (services/orientationTracks — all of them, a few KB each) and
 * worked out per solve on demand:
 *
 * - `rotationSpansOf(record)`: its recorded rotations with the time each
 *   took (insights/rotations rotationSpans, the track's held grips) — what
 *   the time budget's "rotation" category needs. `undefined` while the
 *   tracks are still being read (the insights wait: hooks/useSolveInsights
 *   does not cache facts computed without them), `null` for a solve without
 *   rotation data (no rotations recorded, or its track is gone / unreadable).
 * - `trackOf(id)`: the decoded samples, for the replay's gyro view.
 * - `heldSolve(record)`: the solve as it must have been held, with its two-layer
 *   turns. Its rotations are read again from the track (logic/heldTrack): through
 *   the F2L the cross is down, so a gyroscope that was set otherwise is put
 *   right, and the algorithms of its last layer say the rest. Where it is not
 *   clear the solve counts as one without a gyroscope. What is stored stays as it is. Everything that says
 *   something from rotations or holds reads solves through this; `trackOf` and
 *   `rotationSpansOf` do it by themselves.
 *
 * A solve just timed is added from memory (`addSolveTrack`) — its track's
 * IndexedDB write may not be done yet. `resetSolveTracks` (an import, the
 * tracks cleared) reads them again next time. Listeners (`onSolveTracks`)
 * hear when the tracks have been read.
 *
 * Best-effort: without IndexedDB nothing is read and every solve is "no
 * rotation data" once the (empty) read settles.
 */

import type { Face } from "@wodzik/cubecore/core";
import type { SolveRecord } from "../types/solve";
import { type TrackSample, decodeTrack, encodeTrack, tiltsAndRotations } from "../logic/orientationTrack";
import { readHeld, turned } from "../logic/heldTrack";
import { algsOf, solveCases } from "../logic/solveCases";
import { type RotationSpan, rotationSpans } from "../logic/insights/rotations";
import { allOrientationTracks } from "./orientationTracks";

let encoded: Map<string, string> | null = null;
let loading: Promise<void> | null = null;
/** Tracks added from memory (a solve just timed), kept over a (re)load. */
const added = new Map<string, string>();
const samplesCache = new Map<string, TrackSample[] | null>();
const spansCache = new Map<string, RotationSpan[] | null>();
type Held = Pick<SolveRecord, "startRotation" | "rotations">;
const NOTHING: Held = { startRotation: undefined, rotations: undefined };
/** How each solve is read; null: as it was recorded. */
const heldCache = new Map<string, Held | null>();
const listeners = new Set<() => void>();

/** Read every track (once; again after resetSolveTracks). Resolves when done. */
export function loadSolveTracks(): Promise<void> {
  if (encoded) return Promise.resolve();
  if (!loading) {
    loading = allOrientationTracks()
      .catch(() => ({}) as Record<string, string>)
      .then((all) => {
        encoded = new Map(Object.entries(all));
        for (const [id, t] of added) encoded.set(id, t);
        loading = null;
        spansCache.clear();
        samplesCache.clear();
        heldCache.clear();
        for (const l of [...listeners]) l();
      });
  }
  return loading;
}

/** The tracks have been read (or there are none to read). */
export const solveTracksReady = (): boolean => encoded !== null;

/** Called once the tracks have been read; returns the unsubscribe. */
export function onSolveTracks(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A solve just timed: its track, before IndexedDB has it. */
export function addSolveTrack(id: string, samples: readonly TrackSample[]): void {
  const t = encodeTrack(samples);
  added.set(id, t);
  encoded?.set(id, t);
  spansCache.delete(id);
  samplesCache.delete(id);
  heldCache.delete(id);
}

/** Forget what was read (an import, the tracks cleared): read again next time. */
export function resetSolveTracks(): void {
  encoded = null;
  loading = null;
  added.clear();
  spansCache.clear();
  samplesCache.clear();
  heldCache.clear();
}

/** A solve's track, decoded (null: none, unreadable; undefined: not read yet). */
export function trackOf(id: string): TrackSample[] | null | undefined {
  const hit = samplesCache.get(id);
  if (hit !== undefined) return hit;
  const enc = encoded?.get(id) ?? added.get(id);
  if (enc === undefined) return encoded ? null : undefined;
  let samples: TrackSample[] | null = null;
  try {
    samples = decodeTrack(enc);
    if (samples.length === 0) samples = null;
  } catch {
    samples = null;
  }
  samplesCache.set(id, samples);
  return samples;
}

/** The F2L of a CFOP solve: its cross, and from when to when. Null: no whole one. */
export function f2lOf(record: Pick<SolveRecord, "cfop">): { cross: Face; from: number; to: number } | null {
  const cross = record.cfop?.find((b) => b.stage === "cross");
  const end = record.cfop?.find((b) => b.stage === "f2l-4");
  return cross?.detail && end && end.timestampMs > cross.timestampMs ? { cross: cross.detail as Face, from: cross.timestampMs, to: end.timestampMs } : null;
}

/** The last layer's steps, with the algorithms their cases have. */
function lastLayer(record: SolveRecord): { from: number; algs: string[] }[] {
  const cases = solveCases(record, "CFOP", record.cfop);
  return ([["oll", "f2l-4"], ["pll", "oll"]] as const).flatMap(([stage, before]) => {
    const from = record.cfop.find((b) => b.stage === before)?.moveIndex;
    return cases[stage] && from !== undefined ? [{ from: from + 1, algs: algsOf(cases[stage]) }] : [];
  });
}

/** The solve as it must have been held (see above); the record itself where there is no whole F2L to go by, or the tracks are not read yet. */
export function heldSolve(record: SolveRecord): SolveRecord {
  if (record.startRotation === undefined || !record.hasOrientationTrack || record.method !== "CFOP") return record;
  let held = heldCache.get(record.id);
  if (held === undefined) {
    const track = trackOf(record.id);
    if (track === undefined) return record;
    held = null;
    const f2l = f2lOf(record);
    if (track && f2l)
      try {
        const inside = record.cfop.find((b) => b.stage === "cross")!.moveIndex + 1;
        const read = readHeld({ track, moves: record.moves, ...f2l, inside, steps: lastLayer(record) });
        held = read ? { startRotation: read.startRotation, rotations: read.rotations } : NOTHING;
        if (read) {
          samplesCache.set(record.id, turned(track, read.turn));
          spansCache.delete(record.id);
        }
      } catch (err) {
        console.error("Solve tracks: hold", err);
        held = null;
      }
    heldCache.set(record.id, held);
  }
  return held ? { ...record, ...held } : record;
}

/** The solve's rotations with their durations (null: no rotation data; undefined: the tracks are still being read). */
export function rotationSpansOf(recorded: SolveRecord): RotationSpan[] | null | undefined {
  const record = heldSolve(recorded);
  if (record.startRotation === undefined || !record.hasOrientationTrack) return null;
  const hit = spansCache.get(record.id);
  if (hit !== undefined) return hit;
  const samples = trackOf(record.id);
  if (samples === undefined) return undefined;
  let spans: RotationSpan[] | null = null;
  if (samples) {
    try {
      spans = rotationSpans(record.rotations ?? [], tiltsAndRotations(samples, record.moves).grips, samples);
    } catch {
      spans = null;
    }
  }
  spansCache.set(record.id, spans);
  return spans;
}
