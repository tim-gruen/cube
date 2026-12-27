/**
 * From one hold of the cube to another: the one turn of the whole cube that
 * gets there, for drawing it (components/practice/HoldCube).
 *
 * Pure.
 */

import { FACES, type Face, type Frame } from "@wodzik/cubecore/core";

type V = readonly [number, number, number];
/** Right, up, towards the holder. */
export const SIDE_AT: Record<Face, V> = { R: [1, 0, 0], L: [-1, 0, 0], U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1] };

/** Axis (right, up, towards the holder) and angle, counterclockwise seen from the axis' tip; 0: held the same. Turned over, it rolls sideways and the front stays in front where both would do. */
export function turnBetween(from: Frame, to: Frame): { axis: V; deg: number } {
  const goes = (f: Face): V => SIDE_AT[FACES.find((g) => to.face[g] === from.face[f])!];
  const [x, y, z] = [goes("R"), goes("U"), goes("F")];
  const cos = (x[0] + y[1] + z[2] - 1) / 2;
  if (cos > 0.99) return { axis: [0, 1, 0], deg: 0 };
  if (cos < -0.99) {
    // half a turn: the axis is what stays where it is
    const a = [x[0] + 1, y[1] + 1, z[2] + 1].map((v) => Math.sqrt(v / 2)) as [number, number, number];
    if (a[0] > 0) return { axis: [a[0], a[1] * (Math.sign(x[1]) || 1), a[2] * (Math.sign(x[2]) || 1)], deg: 180 };
    return { axis: a[1] > 0 ? [0, a[1], a[2] * (Math.sign(y[2]) || 1)] : [0, 0, 1], deg: 180 };
  }
  const s = 2 * Math.sin(Math.acos(cos));
  return { axis: [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s], deg: Math.round((Math.acos(cos) * 180) / Math.PI) };
}
