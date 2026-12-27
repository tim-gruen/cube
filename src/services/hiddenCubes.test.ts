import { describe, expect, test } from "bun:test";
import { CubeRenderer } from "@wodzik/cubecore/render";
import { type Drawer, drawOnlySeen } from "./hiddenCubes";

/** cubecore's renderer without the graphics card: its frame() draws, and asks for another one while something moves. */
class Fake {
  visible = true;
  drawn = 0;
  asked = 0;
  canvas = { checkVisibility: () => this.visible };
  frame(_now: number) {
    this.draw();
  }
  draw() {
    this.drawn++;
  }
  requestRender() {
    this.asked++;
  }
  snapshot() {
    this.draw();
  }
}
drawOnlySeen(Fake.prototype as unknown as Drawer);

describe("a hidden cube", () => {
  test("is not drawn, however many frames there are, and is drawn in the first one in which it is seen", () => {
    const cube = new Fake();
    cube.frame(0);
    expect(cube.drawn).toBe(1);
    cube.visible = false;
    for (let i = 0; i < 1000; i++) cube.frame(i);
    expect(cube.drawn).toBe(1);
    // each of them asked for the next, so that nobody has to say when it is back
    expect(cube.asked).toBe(1000);
    cube.visible = true;
    cube.frame(1001);
    expect(cube.drawn).toBe(2);
    expect(cube.asked).toBe(1000);
  });

  test("still gives a picture when asked for one", () => {
    const cube = new Fake();
    cube.visible = false;
    cube.snapshot();
    expect(cube.drawn).toBe(1);
  });

  test("a browser that cannot say is drawn for as before", () => {
    const cube = new Fake();
    (cube as unknown as Drawer).canvas = {};
    cube.frame(0);
    expect(cube.drawn).toBe(1);
  });

  test("cubecore's renderer still has the parts this takes hold of", () => {
    const names = Object.getOwnPropertyNames(CubeRenderer.prototype);
    for (const name of ["frame", "draw", "requestRender"]) expect(names).toContain(name);
    // frame() must draw by the method, else the hold is gone without a word
    expect(String(CubeRenderer.prototype.snapshot)).toContain("this.draw()");
    expect((CubeRenderer.prototype as unknown as { drawsOnlySeen?: true }).drawsOnlySeen).toBe(true);
  });
});
