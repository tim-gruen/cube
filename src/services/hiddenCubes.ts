/**
 * A drawn cube nobody can see is not drawn.
 *
 * cubecore draws a cube again at every message of the gyroscope and every
 * frame of an arrow, wherever it is. The Solve page keeps its cube mounted and
 * hides it (`visibility`) behind the plan, the clock and the result. The
 * browser slows a page down that draws more than the graphics card can take,
 * but only for what is on the screen: the pictures of a hidden cube piled up
 * for as long as it was hidden, and the next view had to wait until all of them
 * were done. The turns were taken in meanwhile. The trainers' cube is in view,
 * so it never happened there.
 *
 * What is shown stays right: the turns are applied, only the picture waits.
 * The first frame in which the cube can be seen draws it, before the browser
 * paints. Belongs in cubecore.
 */

import { CubeRenderer } from "@wodzik/cubecore/render";

/** The parts of the renderer this needs (private in its types). */
export interface Drawer {
  canvas: { checkVisibility?: (options: Record<string, boolean>) => boolean };
  frame(now: number): void;
  draw(): void;
  requestRender(): void;
}

const seen = (d: Drawer): boolean => d.canvas.checkVisibility?.({ visibilityProperty: true, checkVisibilityCSS: true }) ?? true;

/** `snapshot()` draws outside of a frame, for a picture of its own: that goes on as it was. */
export function drawOnlySeen(proto: Drawer): void {
  const { frame, draw } = proto;
  const inFrame = new WeakSet<object>();
  proto.frame = function (now) {
    inFrame.add(this);
    try {
      frame.call(this, now);
    } finally {
      inFrame.delete(this);
    }
  };
  proto.draw = function () {
    if (inFrame.has(this) && !seen(this)) this.requestRender(); // looks again in the next frame
    else draw.call(this);
  };
}

const proto = CubeRenderer.prototype as unknown as Drawer & { drawsOnlySeen?: true };
if (!proto.drawsOnlySeen) {
  proto.drawsOnlySeen = true;
  drawOnlySeen(proto);
}
