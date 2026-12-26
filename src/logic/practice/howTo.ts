/**
 * How to practise it: the one catalogue behind every piece of advice.
 *
 * "Make fewer mistakes" leaves the reader with "how do I do that?". So advice
 * here is never a goal. An entry is keyed by a weakness, and says what the
 * hands and eyes do: at most three steps, the exercise that trains it, and
 * the number that shows it is working. Findings, the coach's plan, the timer
 * and the lookahead drill all point here with a PracticeRef, so the same
 * weakness is never answered in two ways.
 *
 * Two kinds. "aware": knowing it is enough, one thing to hold in mind while
 * solving. "drill": it needs repetitions, and thinking of it in a solve only
 * reminds you of them.
 *
 * The exercise is a SKILL of the coach (coach/types): how many and what
 * counts is worked out in one place, coach/plan `draftBlock`, from the
 * solver's own numbers, and services/practice opens it. Where the app has no
 * exercise for something, `offApp` says one that needs only a cube; it is
 * never dressed up as a drill of the app.
 *
 * Where it comes from: docs/coach/03-advice.md. `basis` "source": strong
 * cubers or coaches teach it. "thumb": our own rule of thumb, or it follows
 * from how the cube works.
 *
 * Pure.
 */

import type { DrillKind } from "../coach/cases";
import type { PartId, SkillId } from "../coach/types";
import type { Slot } from "../insights/types";

/** What can be weak. Stored with the plan: keep the ids. */
export const PRACTICE_IDS = [
  // the cross
  "cross-stops",
  "cross-moves",
  "cross-undo",
  "short-plan",
  "first-pair",
  // F2L
  "f2l-pauses",
  "late-pair",
  "hidden-piece",
  "slot-slow",
  "slot-unseen",
  "rotations",
  "f2l-moves",
  "f2l-speed",
  "pair-stop",
  // one case or algorithm
  "case-slow",
  "case-long",
  "alg-wrong",
  "misread",
  // the last layer
  "oll-see",
  "pll-see",
  "auf-before",
  "auf-last",
  // mistakes, by what they were
  "undo-start",
  "undo-inside",
  "wrong-slot",
  "wrong-way-round",
  "pair-broken",
  "mistakes-mixed",
  // the whole solve
  "bad-solves",
  "warm-up",
  "tired",
  "slow-turns",
] as const;
export type PracticeId = (typeof PRACTICE_IDS)[number];

/** A weakness, with what the data knows about it. Plain data: it is stored. */
export interface PracticeRef {
  id: PracticeId;
  /** One case: "pll" + "T", "oll" + "OLL 33", "f2l" + "F2L 5". */
  kind?: DrillKind;
  name?: string;
  /** misread: the case whose algorithm was done instead of `name`'s. */
  did?: string;
  /** slot-slow, slot-unseen. */
  slots?: Slot[];
  /** late-pair: 1 to 4. */
  pair?: number;
  /** slow-turns: as held, ["R", "U'", "D"]. */
  sequence?: string[];
}

export type Exercise = { skill: SkillId } | { offApp: string };

export interface HowTo {
  kind: "aware" | "drill";
  /** What to do, at most three steps. */
  how: string[];
  /** The one thing to hold in mind in a timed solve. */
  cue: string;
  /** Null: nothing to repeat, the cue is all of it. */
  exercise: Exercise | null;
  /** Which number shows that it works. */
  check: string;
  basis: "source" | "thumb";
}

/** "the T perm", "OLL 33", "F2L 5". */
export const caseText = (kind: DrillKind | undefined, name: string) => (kind === "pll" ? `the ${name} perm` : name);

const SLOT_WORD: Record<Slot, string> = { FR: "front right", FL: "front left", BR: "back right", BL: "back left" };
/** The turns that open and close a slot with the cube held still. */
const SLOT_TURNS: Record<Slot, string> = { FR: "R and R'", FL: "L' and L", BR: "R' and R", BL: "L and L'" };
const slotsText = (slots: readonly Slot[]) => (slots.length > 1 && slots.every((s) => s[0] === "B") ? "back" : slots.map((s) => SLOT_WORD[s]).join(" and "));

type Entry = (r: PracticeRef) => HowTo;

const caseOf = (r: PracticeRef) => (r.name ? caseText(r.kind, r.name) : r.id === "case-slow" ? `your slowest ${r.kind === "pll" ? "PLL" : "OLL"}` : "the algorithm that went wrong");
const drillOf = (r: PracticeRef, what: "drill" | "fix"): Exercise =>
  r.name && r.kind ? { skill: `${what}:${r.kind}:${r.name}` } : { offApp: `20 times ${caseOf(r)}, from a solved cube. Done when ten in a row are right.` };

const ENTRIES: Record<PracticeId, Entry> = {
  "cross-stops": () => ({
    kind: "drill",
    how: [
      "Go through the cross in your head, turn by turn, until you know the last turn.",
      "Close your eyes and turn it slowly, without a stop.",
      "Lost on the way? Do the same scramble again until it works with closed eyes.",
    ],
    cue: "No first turn before you know the last turn of the cross.",
    exercise: { skill: "cross" },
    check: "The time you stop inside the cross gets shorter.",
    basis: "source",
  }),
  "cross-moves": () => ({
    kind: "drill",
    how: [
      "Before you turn, look for two cross edges that one or two turns bring into place together. Start with those.",
      "Count the moves of your plan. More than 8? Look for another start.",
      "Afterwards, turn the shorter way the trainer shows once as well.",
    ],
    cue: "Count the cross moves before you start. Over 8, look for another start.",
    exercise: { skill: "cross" },
    check: "The number of moves in your cross goes down.",
    basis: "source",
  }),
  "cross-undo": () => ({
    kind: "drill",
    how: ["Go through the cross in your head and say each turn, with its direction.", "Turn it at half speed with closed eyes.", "A turn was wrong? Same scramble again, until all of it is right."],
    cue: "Say the first three cross turns to yourself before you start.",
    exercise: { skill: "cross" },
    check: "Turns you take back in the cross get rarer.",
    basis: "thumb",
  }),
  "short-plan": () => ({
    kind: "aware",
    how: ["Do not start when you have the cross. Start when you also know one piece of the first pair."],
    cue: "Do not start when you have the cross. Start when you also know one piece of the first pair.",
    exercise: null,
    check: "The wait between the cross and the first pair gets shorter.",
    basis: "source",
  }),
  "first-pair": () => ({
    kind: "drill",
    how: [
      "Plan the cross. Then pick one corner that is on top when the cross is done, and find its edge.",
      "Follow in your head where the cross turns take that corner.",
      "Turn the cross without looking at it: your eyes stay on the corner.",
    ],
    cue: "Pick the first corner before you start, and watch it while the cross goes in.",
    exercise: { skill: "first-pair" },
    check: "The wait between the cross and the first pair gets shorter.",
    basis: "source",
  }),
  "f2l-pauses": () => ({
    kind: "drill",
    how: [
      "Turn one turn a beat, and do not stop. It feels too slow at first.",
      "Do the last three turns of a pair without looking at it: your eyes already search for the next corner.",
      "One piece of the next pair is enough at first. Later find its edge too.",
    ],
    cue: "During the last three turns of a pair, look for the next corner.",
    exercise: { skill: "lookahead" },
    check: "The pauses in your F2L add up to less.",
    basis: "source",
  }),
  "late-pair": (r) =>
    r.pair === 4
      ? {
          kind: "aware",
          how: ["While the third pair goes in, look at the top and into the one slot still open. Both missing pieces can only be there."],
          cue: "While the third pair goes in, look at the top and into the one open slot. Both last pieces are there.",
          exercise: { skill: "lookahead" },
          check: "Your last pair takes no longer than the others.",
          basis: "thumb",
        }
      : {
          kind: "drill",
          how: [
            `Turn the pair before the ${["first", "second", "third"][(r.pair ?? 2) - 1] ?? "slow"} one slower than you could.`,
            "Use that time: once the pair before is on its way, find one corner of the next.",
            "Go straight on to that corner, without looking for an easier one.",
          ],
          cue: "Turn one pair slower, and find the next corner meanwhile.",
          exercise: { skill: "lookahead" },
          check: "This pair takes no longer than the others.",
          basis: "source",
        },
  "hidden-piece": () => ({
    kind: "aware",
    how: [
      "You see only one piece of a pair on top? The other is in a slot that is still open.",
      "Look into the open front slots first, then tilt the cube a little to see into the back.",
      "Do it while a pair goes in, not after.",
    ],
    cue: "A piece you cannot find on top is in an open slot. Look there while a pair goes in.",
    exercise: { skill: "lookahead" },
    check: "The pauses in your F2L add up to less.",
    basis: "thumb",
  }),
  "slot-slow": (r) => {
    const slots = r.slots?.length ? r.slots : (["BR", "BL"] as Slot[]);
    return {
      kind: "drill",
      how: [
        `Hold the cube still. ${slots.map((s) => `The ${SLOT_WORD[s]} slot opens and closes with ${SLOT_TURNS[s]}.`).join(" ")}`,
        "Do the first five slowly. If you had to think, or turned the whole cube, look that case up under Algorithms, F2L.",
        "Do the way you found five times, then go on at solving speed.",
      ],
      cue: slots.some((s) => s[0] === "B") ? "Hold the cube still and put back pairs in from where they are." : `Take ${slotsText(slots)} pairs without a second look.`,
      exercise: { skill: `slots:${slots.join("+")}` },
      check: `Pairs into the ${slotsText(slots)} ${slots.length > 1 ? "slots" : "slot"} take no longer than the others.`,
      basis: "source",
    };
  },
  "slot-unseen": (r) => {
    const slots = r.slots?.length ? r.slots : (["BR", "BL"] as Slot[]);
    return {
      kind: "drill",
      how: [
        `Before you start, name the two side colours of the ${slotsText(slots)} ${slots.length > 1 ? "slots" : "slot"}: you see them on the centres.`,
        "While another pair goes in, look only for the corner with those colours.",
        "Found it? Solve that pair next, even if another one looks easier.",
      ],
      cue: `Know the colours of the ${slotsText(slots)} ${slots.length > 1 ? "slots" : "slot"}, and look for that corner early.`,
      exercise: { skill: "lookahead" },
      check: `The wait before pairs into the ${slotsText(slots)} ${slots.length > 1 ? "slots" : "slot"} gets shorter.`,
      basis: "thumb",
    };
  },
  rotations: () => ({
    kind: "drill",
    how: [
      "Hold the cube still. The back right slot opens and closes with R' and R, the back left slot with L and L'.",
      "Had to turn the whole cube? Look that case up under Algorithms, F2L: every slot has its own way.",
      "Do the way you found five times slowly, then go on.",
    ],
    cue: "Hold the cube still and put back pairs in from where they are.",
    exercise: { skill: "slots:BR+BL" },
    check: "You turn the whole cube less often in a solve.",
    basis: "source",
  }),
  "f2l-moves": () => ({
    kind: "drill",
    how: [
      "Take your time: decide the whole way for a pair before its first turn.",
      "Count the turns. A pair that took more than 8: look it up under Algorithms, F2L.",
      "Do the shorter way five times before the next F2L.",
    ],
    cue: "Decide the whole way for a pair before its first turn.",
    exercise: { skill: "slots:moves" },
    check: "The number of moves in your F2L goes down.",
    basis: "source",
  }),
  "f2l-speed": () => ({
    kind: "drill",
    how: [
      "Do one F2L at normal speed and notice where a hand lets go of the cube.",
      "Do that pair five times without letting go, with other fingers if you have to.",
      "Then do whole F2Ls a little faster than feels safe.",
    ],
    cue: "Keep both hands on the cube through the whole pair.",
    exercise: { skill: "slots:all" },
    check: "Your moves a second in F2L go up.",
    basis: "source",
  }),
  "pair-stop": (r) => ({
    kind: "drill",
    how: r.name
      ? ["Find both pieces before the first turn of the pair.", `Turn ${caseOf(r)} ten times at half speed without a stop.`, "Then ten times at full speed. It stops again? Go back to half speed."]
      : [
          "Find both pieces, then decide the whole way for the pair, before its first turn.",
          "Turn it as slowly as you need to get through without a stop.",
          "Stopped anyway? Look that case up under Algorithms, F2L, and do it five times.",
        ],
    cue: "Find both pieces of a pair before its first turn.",
    exercise: r.name && r.kind ? { skill: `drill:${r.kind}:${r.name}` } : { skill: "slots:moves" },
    check: "The stops inside your pairs get shorter.",
    basis: "thumb",
  }),
  "case-slow": (r) => ({
    kind: "drill",
    how: [
      `Turn ${caseOf(r)} ten times at half speed without a stop.`,
      "Notice where you slow down or a hand lets go. Do only those three or four turns, ten times.",
      "Then all of it at full speed. It stops again? Go back to half speed.",
    ],
    cue: `When ${caseOf(r)} comes up, start it a little slower and do not stop.`,
    exercise: drillOf(r, "drill"),
    check: `${caseOf(r)[0].toUpperCase()}${caseOf(r).slice(1)} takes no longer than your other cases of that length.`,
    basis: "source",
  }),
  "case-long": (r) => ({
    kind: "drill",
    how: [
      `Open ${caseOf(r)} and compare the way shown with yours. Take the one that needs fewer turns.`,
      "Turn it ten times slowly, until you no longer have to read it.",
      "Then do it at full speed, without a mistake.",
    ],
    cue: `When ${caseOf(r)} comes up, use the new way, even if it is slower today.`,
    exercise: drillOf(r, "drill"),
    check: `${caseOf(r)[0].toUpperCase()}${caseOf(r).slice(1)} takes you fewer turns.`,
    basis: "source",
  }),
  "alg-wrong": (r) => ({
    kind: "drill",
    how: [
      `Do ${caseOf(r)} ten times at half speed. Only the ones without a mistake count.`,
      "Notice the turn where it goes wrong. Do that turn with the two before it, ten times.",
      "Then at solving speed. It goes wrong again? Go back to half speed.",
    ],
    cue: `When ${caseOf(r)} comes up, start it slowly and let it run.`,
    exercise: drillOf(r, "fix"),
    check: `${caseOf(r)[0].toUpperCase()}${caseOf(r).slice(1)} goes wrong less often.`,
    basis: "thumb",
  }),
  misread: (r) => {
    const did = r.did ? caseText(r.kind, r.did) : "the other case";
    return {
      kind: "drill",
      how: [
        `Look at the pictures of ${did} and ${caseOf(r)} next to each other, under Algorithms.`,
        "Find one place where they differ, and say it out loud.",
        `Check that one place whenever you think you see ${did}.`,
      ],
      cue: `You think you see ${did}? Check once that it is not ${caseOf(r)}.`,
      exercise: { skill: r.kind === "oll" ? "recog:oll" : "recog:pll" },
      check: "You start the wrong algorithm less often.",
      basis: "thumb",
    };
  },
  "oll-see": () => ({
    kind: "drill",
    how: [
      "Look at the four edges on top first: none, a line, a corner shape or all of them in the top colour.",
      "Then see where the top colour of the corners points: up, to the front, or to a side.",
      "Know the first turn of the algorithm before you touch the cube.",
    ],
    cue: "Look at the edges on top while the last pair goes in.",
    exercise: { skill: "recog:oll" },
    check: "The wait before your OLL gets shorter.",
    basis: "source",
  }),
  "pll-see": () => ({
    kind: "drill",
    how: [
      "Look at the front and the right side only, and do not turn the cube.",
      "First look for two corners of one colour on a side, then for equal stickers next to each other.",
      "Say the name of the PLL before you turn. Wrong? Look at the two sides again and find what you missed.",
    ],
    cue: "Look at the front and the right side as soon as the OLL ends.",
    exercise: { skill: "recog:pll" },
    check: "The wait before your PLL gets shorter.",
    basis: "source",
  }),
  "auf-before": (r) => ({
    kind: "drill",
    how: ["When you see the case, keep your hands still.", "Decide where the top has to go: not at all, a quarter one way, a quarter the other way, or half.", "Then turn the top once and go straight into the algorithm."],
    cue: "Decide where the top goes, then turn it once.",
    exercise: { skill: r.kind === "oll" ? "recog:oll" : "recog:pll" },
    check: "You turn the top back and forth less often before an OLL or PLL.",
    basis: "thumb",
  }),
  "auf-last": () => ({
    kind: "drill",
    how: [
      "Take a PLL you know well. Before you start, pick one corner on top.",
      "Turn the PLL slowly and watch where that corner ends. Compare it with the centre below: that is your last turn.",
      "Do it until you can say the last turn before the PLL ends. Then take the next PLL.",
    ],
    cue: "Watch one corner during the PLL, and know the last turn before it ends.",
    exercise: { offApp: "One PLL ten times a day, from different sides. Done when you said the last turn in time in 8 of 10." },
    check: "The wait before the last turn gets shorter.",
    basis: "thumb",
  }),
  "undo-start": () => ({
    kind: "drill",
    how: [
      "Do not turn towards a pair before you have found both its pieces.",
      "Find them while the pair before goes in. For that, turn that one slower.",
      "Not found? Keep your hands still and look. That costs less than turning and taking it back.",
    ],
    cue: "No first turn of a pair before you see both its pieces.",
    exercise: { skill: "lookahead" },
    check: "The turns you take back at the start of a pair get rarer.",
    basis: "thumb",
  }),
  "undo-inside": () => ({
    kind: "drill",
    how: [
      "Decide the whole way for a pair before its first turn, as slowly as you need.",
      "Took a turn back? Look that case up under Algorithms, F2L, right away.",
      "Do it five times, then go on.",
    ],
    cue: "Decide the whole way for a pair before its first turn.",
    exercise: { skill: "slots:moves" },
    check: "The turns you take back inside a pair get rarer.",
    basis: "thumb",
  }),
  "wrong-slot": () => ({
    kind: "aware",
    how: ["Before a pair goes in, compare its side colours with the two centres next to the slot. They have to be the same."],
    cue: "Before a pair goes in, compare its colours with the centres next to the slot.",
    exercise: { skill: "clean" },
    check: "Pairs in the wrong slot get rarer.",
    basis: "thumb",
  }),
  "wrong-way-round": () => ({
    kind: "aware",
    how: ["Before a pair goes in, check that corner and edge show the same colour next to each other, on both sides. If only one side matches, it goes in the wrong way round."],
    cue: "Before a pair goes in, check that corner and edge match on both sides.",
    exercise: { skill: "clean" },
    check: "Pairs put in the wrong way round get rarer.",
    basis: "thumb",
  }),
  "pair-broken": () => ({
    kind: "aware",
    how: ["Every R, L, F or B turn lifts a slot. If a finished pair sits in it, the reverse turn has to come before you do anything else."],
    cue: "Turned a side with a finished pair in it? Turn it back before you go on.",
    exercise: { skill: "clean" },
    check: "Finished pairs you take out again get rarer.",
    basis: "thumb",
  }),
  "mistakes-mixed": () => ({
    kind: "drill",
    how: [
      "Turn at about three quarters of your speed.",
      "After each solve with a mistake, read under the time what it was, and remember the kind.",
      "The same kind twice in the set is what to practise next.",
    ],
    cue: "Turn at three quarters of your speed.",
    exercise: { skill: "clean" },
    check: "Mistakes cost you less time a solve.",
    basis: "thumb",
  }),
  "bad-solves": () => ({
    kind: "aware",
    how: ["Something went wrong? Keep your hands still for a moment, see which pairs are still in place, and go on from there."],
    cue: "Something went wrong? Hands still, look what is still in place, then go on.",
    exercise: { skill: "clean" },
    check: "Fewer of your solves go badly wrong.",
    basis: "thumb",
  }),
  "warm-up": () => ({
    kind: "aware",
    how: ["Before the first timed solve, do three slow solves without the timer."],
    cue: "Do three slow solves without the timer first.",
    exercise: null,
    check: "Your first three solves are as fast as the rest.",
    basis: "thumb",
  }),
  tired: () => ({
    kind: "aware",
    how: ["After about twenty timed solves, put the cube down for ten minutes or do a slow drill."],
    cue: "Take a break after about twenty timed solves.",
    exercise: null,
    check: "Your last solves of a sitting are as fast as the ones before.",
    basis: "thumb",
  }),
  "slow-turns": (r) => {
    const seq = r.sequence?.join(" ") ?? "the slow turns";
    return {
      kind: "drill",
      how: [
        `Turn ${seq} slowly ten times and watch which finger does each turn.`,
        "Does a hand let go, or one finger turn twice in a row? Try another finger for that turn.",
        "Ten times with the new fingers slowly, then ten times fast.",
      ],
      cue: `Use the new fingers when ${seq} comes up.`,
      exercise: { offApp: `30 times ${seq} a day, half of them slowly. Done when it runs without a hand letting go.` },
      check: "These turns take no longer than your other turns.",
      basis: "source",
    };
  },
};

/** The entry for a part of the solve when no more is known than that it costs time; null: nothing to practise. */
export const PART_PRACTICE: Record<PartId, PracticeRef | null> = {
  cross: { id: "cross-stops" },
  f2l_wait: { id: "f2l-pauses" },
  f2l_turn: { id: "f2l-speed" },
  oll_recog: { id: "oll-see" },
  oll_exec: { id: "case-slow", kind: "oll" },
  pll_recog: { id: "pll-see" },
  pll_exec: { id: "case-slow", kind: "pll" },
  auf: { id: "auf-before" },
  mistakes: { id: "mistakes-mixed" },
  stop: null,
};

/** The entry a skill of the coach stands for; null: solving is all there is to it. */
export function refOf(skill: SkillId): PracticeRef | null {
  if (skill === "cross") return { id: "cross-stops" };
  if (skill === "first-pair") return { id: "first-pair" };
  if (skill === "lookahead") return { id: "f2l-pauses" };
  if (skill === "slots:moves") return { id: "f2l-moves" };
  if (skill === "slots:all") return { id: "f2l-speed" };
  if (skill.startsWith("slots:")) return { id: "slot-slow", slots: skill.slice(6).split("+") as Slot[] };
  if (skill === "recog:oll") return { id: "oll-see" };
  if (skill === "recog:pll") return { id: "pll-see" };
  if (skill === "clean") return { id: "mistakes-mixed" };
  const [what, kind, ...rest] = skill.split(":");
  if (what === "drill" || what === "fix") return { id: what === "drill" ? "case-slow" : "alg-wrong", kind: kind as DrillKind, name: rest.join(":") };
  return null;
}

/** A block's entry, also of one stored before blocks had it. */
export const howOf = (b: { skill: SkillId; how?: PracticeRef | null }): PracticeRef | null => b.how ?? refOf(b.skill);
/** One weakness on one page: the skill alone does not tell, several are trained by the same drill. */
export const practiceKey = (b: { skill: SkillId; how?: PracticeRef | null }) => `${b.skill}|${howOf(b)?.id ?? ""}`;

export const howTo = (r: PracticeRef): HowTo => ENTRIES[r.id](r);
/** What it trains in the app; null: there is no such drill. */
export const skillOf = (r: PracticeRef): SkillId | null => {
  const x = howTo(r).exercise;
  return x && "skill" in x ? x.skill : null;
};
