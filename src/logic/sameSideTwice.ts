/**
 * Following an algorithm in which one side is turned twice in a row, which a
 * smart cube makes of many algorithms with two-layer turns and slices: "d U2"
 * is reported as U U U, "M2 R" as R R L' L' R, "S F" as B F' F. cubecore's
 * SequenceTracker takes the turns of one axis together and knows only their
 * sum, so a turn halfway through them was called wrong, though it was done
 * exactly as written.
 *
 * Where the tracker finds nothing, the ways through such turns are tried one
 * after the other as well. This adds to cubecore's class while the app runs,
 * so that everything that follows an algorithm has it, its own move bar too.
 * (It belongs into cubecore: SequenceTracker.locate.)
 */

import { type Move, type NextTurn, SequenceTracker, type State, applyMove, statesEqual, turnArrow } from "@wodzik/cubecore/core";

interface Group {
  start: number;
  end: number;
  faces: Move["family"][];
  target: number[];
}
/** `through`: for each side how many of its turns are done, and whether the next one is half done, and which way. */
interface At {
  group: Group;
  got: number[];
  through?: { done: number; half: -1 | 0 | 1 }[];
}
interface Inside {
  steps: { move: Move; token: number }[];
  written: Move[];
  frames: Parameters<typeof turnArrow>[1][];
  path: State[];
  cur: State;
  groups: Group[];
  anchor: number;
  anchorGroup: At | null;
  offPath: Move[];
  locate(): { done: number; group: At | null } | null;
  stepStatus(i: number): string;
}

const MARK = Symbol.for("nact.sameSideTwice");
const proto = SequenceTracker.prototype as unknown as Inside & { [MARK]?: true };

/** The turns of one side in a group, by their step. */
const stepsOfSide = (t: Inside, g: Group, side: Move["family"]) => t.steps.flatMap((s, i) => (i >= g.start && i < g.end && s.move.family === side ? [i] : []));

/** Where one side can be on its way: after each of its turns, and halfway through each half turn. */
function places(t: Inside, g: Group, side: Move["family"]): { q: number; done: number; half: -1 | 0 | 1 }[] {
  const out: ReturnType<typeof places> = [{ q: 0, done: 0, half: 0 }];
  let q = 0;
  stepsOfSide(t, g, side).forEach((i, done) => {
    const { amount } = t.steps[i].move;
    if (Math.abs(amount) === 2) out.push({ q: (q + 1) & 3, done, half: 1 }, { q: (q + 3) & 3, done, half: -1 });
    q = (q + amount) & 3;
    out.push({ q, done: done + 1, half: 0 });
  });
  return out;
}

if (!proto[MARK]) {
  proto[MARK] = true;
  const { locate, stepStatus } = proto;
  const next = Object.getOwnPropertyDescriptor(SequenceTracker.prototype, "nextTurn")!.get!;

  proto.locate = function (this: Inside) {
    const found = locate.call(this);
    if (found) return found;
    for (let n = this.groups.length - 1; n >= 0; n--) {
      const group = this.groups[n];
      if (group.end - group.start === group.faces.length) continue;
      const each = group.faces.map((side) => places(this, group, side));
      const picks = each.reduce<(typeof each)[number][]>((all, xs) => all.flatMap((a) => xs.map((x) => [...a, x])), [[]]);
      const here = picks.find((pick) => {
        const s = pick.reduce((s, { q }, f) => (q ? applyMove(s, { family: group.faces[f], amount: q === 3 ? -1 : q } as Move) : s), this.path[group.start]);
        return statesEqual(s, this.cur);
      });
      if (!here) continue;
      const at: At = { group, got: here.map((x) => x.q), through: here };
      const was = this.anchorGroup;
      this.anchorGroup = at;
      let done = group.start;
      while (done < group.end && this.stepStatus(done) === "done") done++;
      this.anchorGroup = was;
      return { done, group: at };
    }
    return null;
  };

  proto.stepStatus = function (this: Inside, i: number) {
    const g = this.anchorGroup;
    if (!g?.through || i < g.group.start || i >= g.group.end) return stepStatus.call(this, i);
    const side = this.steps[i].move.family;
    const { done, half } = g.through[g.group.faces.indexOf(side)];
    const n = stepsOfSide(this, g.group, side).indexOf(i);
    return n < done ? "done" : n === done && half ? "partial" : "todo";
  };

  Object.defineProperty(SequenceTracker.prototype, "nextTurn", {
    configurable: true,
    get(this: Inside): NextTurn | null {
      const g = this.anchorGroup;
      if (!g?.through || this.offPath.length) return next.call(this);
      const step = this.steps[this.anchor];
      const f = g.group.faces.indexOf(step.move.family);
      const { half } = g.through[f];
      if (half) return { kind: "finish", arrows: [turnArrow({ family: step.move.family, amount: half } as Move)], token: step.token };
      const first = this.steps.findIndex((s) => s.token === step.token);
      // a slice of which one side is done: the other one
      if (first < this.anchor) return { kind: "next", arrows: this.steps.slice(this.anchor).filter((s) => s.token === step.token).map((s) => turnArrow(s.move)), token: step.token };
      return { kind: "next", arrows: [turnArrow(this.written[step.token], this.frames[step.token])], token: step.token };
    },
  });
}
