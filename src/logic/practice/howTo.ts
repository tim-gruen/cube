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
import { handStep, kindOf } from "../turning/fingers";

/** What can be weak. Stored with the plan: keep the ids. */
export const PRACTICE_IDS = [
  // the cross
  "cross-stops",
  "cross-moves",
  "cross-undo",
  "cross-flipped-bottom",
  "cross-flipped-top",
  "cross-swapped",
  "cross-along",
  "cross-bottom-turn",
  "plan-longer",
  "short-plan",
  "first-corner",
  "first-edge",
  "first-pair",
  // F2L
  "find-first",
  "two-in-one",
  "f2l-pauses",
  "second-pair",
  "late-pair",
  "hidden-piece",
  "stuck-piece",
  "after-long",
  "after-back",
  "pace-limit",
  "slot-slow",
  "slot-unseen",
  "rotations",
  "f2l-moves",
  "f2l-speed",
  "f2l-grip",
  "pair-stop",
  "pair-end",
  "pair-choice",
  // one case or algorithm
  "case-new",
  "case-slow",
  "case-long",
  "case-late",
  "alg-wrong",
  "misread",
  // the last layer
  "oll-before",
  "pll-before",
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
  /** slot-slow, slot-unseen; an F2L case: the slot it is done in (each has its own algorithms). */
  slots?: Slot[];
  /** late-pair: 1 to 4. */
  pair?: number;
  /** pace-limit: the beat it still goes well at, and the one it breaks down at (turns a minute). */
  holds?: number;
  breaks?: number;
  /** slow-turns: as held, ["R", "U'", "D"]. */
  sequence?: string[];
  /** The smaller exercise for it: days of the usual one changed nothing (coach/plan). */
  easier?: true;
  /** …the three to five turns it is practised in, and what of it is slow where it is not the whole: one turn, the two halves of a half turn. */
  within?: string[];
  turns?: "turn" | "double";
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
  /** Which number shows that it works. For whoever writes an entry: the review measures it and says so, the page does not promise it. */
  check: string;
  /** What to do instead when days of it changed nothing: less at once, not more of the same. `say` follows "We make it smaller:". */
  easier?: { say: string; how: string[]; cue: string };
  basis: "source" | "thumb";
}

/** "the T perm", "OLL 33", "F2L 5". */
export const caseText = (kind: DrillKind | undefined, name: string) => (kind === "pll" ? `the ${name} perm` : name);

const SLOT_WORD: Record<Slot, string> = { FR: "front right", FL: "front left", BR: "back right", BL: "back left" };
/** The turns that open and close a slot with the cube held still. */
const SLOT_TURNS: Record<Slot, string> = { FR: "R and R'", FL: "L' and L", BR: "R' and R", BL: "L and L'" };
const slotsText = (slots: readonly Slot[]) => (slots.length > 1 && slots.every((s) => s[0] === "B") ? "back" : slots.map((s) => SLOT_WORD[s]).join(" and "));

/** Said by several F2L entries, in the same words. */
const LET_GO = "As soon as a pair is joined on top, stop watching it. Your hands can put it in alone.";
const SCAN = "Scan the top, then the two front slots. A piece you find in neither is at the back.";

type Entry = (r: PracticeRef) => HowTo;

const caseOf = (r: PracticeRef) => (r.name ? caseText(r.kind, r.name) : r.id === "case-late" ? "the case" : r.id === "case-slow" ? (r.kind ? `your slowest ${r.kind === "pll" ? "PLL" : "OLL"}` : "the OLL or PLL you stopped in") : "the algorithm that went wrong");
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
    easier: {
      say: "shorter crosses, and you say every turn before you do it.",
      how: ["Say the turns of the cross out loud, one after the other, while you look at the cube.", "Say them once more with closed eyes.", "Turn them as you said them, as slowly as you need."],
      cue: "Say the cross turns to yourself once before you start.",
    },
  }),
  "cross-moves": () => ({
    kind: "drill",
    how: [
      "Find the edges that lie wrong: the cross colour on the side, on top or at the bottom. They need two turns each. Let a turn that puts another edge in bring one along.",
      "Is an edge one turn from the bottom, but over the wrong place? Turn the bottom under it first.",
      "Count the turns of your plan. More than 7? Look for another start.",
    ],
    cue: "Count the cross turns before you start. Over 7, look for another start.",
    exercise: { skill: "cross" },
    check: "The number of turns in your cross goes down.",
    basis: "thumb",
  }),
  "cross-undo": () => ({
    kind: "drill",
    how: ["Go through the cross in your head and say each turn, with its direction.", "Turn it at half speed with closed eyes.", "A turn was wrong? Same scramble again, until all of it is right."],
    cue: "Say the first three cross turns to yourself before you start.",
    exercise: { skill: "cross" },
    check: "Turns you take back in the cross get rarer.",
    basis: "thumb",
  }),
  "cross-flipped-bottom": () => ({
    kind: "drill",
    how: [
      "Look for it first: a cross edge in the bottom layer whose cross colour is on the side, not below.",
      "Turn that side once: the edge is in the middle layer. Turn the bottom until its place is under the next side, put it in with one turn, and turn the bottom back.",
      "Of the two ways round, take the one whose first turn also brings another cross edge closer.",
    ],
    cue: "Is a cross edge flipped at the bottom? Plan it first.",
    exercise: { skill: "cross" },
    check: "These crosses take you no more extra turns than the others.",
    basis: "thumb",
  }),
  "cross-flipped-top": () => ({
    kind: "drill",
    how: [
      "Look for it first: a cross edge on top whose cross colour is on the side, not on top.",
      "Turn the top until the edge is over the place next to its own, not over its own.",
      "One turn of that side brings it into the middle layer, one turn of the next side puts it in. Was an edge in place under the first side? Turn that side back.",
    ],
    cue: "Is a cross edge flipped on top? Bring it over the place next to its own, then in from the side.",
    exercise: { skill: "cross" },
    check: "These crosses take you no more extra turns than the others.",
    basis: "thumb",
  }),
  "cross-swapped": () => ({
    kind: "drill",
    how: [
      "Two edges side by side have changed places? No turn of the bottom puts that right. One of them has to go up, so plan these two first.",
      "Take one up with a half turn and turn the top until it is over its own place. Another half turn swaps it with the other edge.",
      "Now the other one is on top: turn it over its place and bring it down.",
    ],
    cue: "Have two edges beside each other at the bottom changed places? Plan those two first.",
    exercise: { skill: "cross" },
    check: "These crosses take you no more extra turns than the others.",
    basis: "thumb",
  }),
  "cross-along": () => ({
    kind: "drill",
    how: [
      "Find the edges that lie wrong: the cross colour on the side, on top or at the bottom. Each of them has to go through the middle layer.",
      "Look for another edge that one turn of the same side puts in. That turn brings the wrong one to the middle as well.",
      "There is none? See whether a turn of the top or the bottom brings the wrong edge to such a side.",
    ],
    cue: "Let the turn that puts one cross edge in bring a wrong one to the middle.",
    exercise: { skill: "cross" },
    check: "The number of turns in your cross goes down.",
    basis: "source",
  }),
  "cross-bottom-turn": () => ({
    kind: "drill",
    how: [
      "Find an edge that one turn would put in, and the side that does it.",
      "Is its place under that side, next to the edges that are in already? If not, turn the bottom until it is.",
      "Then put it in. The bottom need not go back: turn it home at the end.",
    ],
    cue: "Is a cross edge over the wrong place? Turn the bottom under it first.",
    exercise: { skill: "cross" },
    check: "These crosses take you no more extra turns than the others.",
    basis: "thumb",
  }),
  "plan-longer": () => ({
    kind: "drill",
    how: [
      "Take as long as you need. Do not start before you have gone through the whole cross once with closed eyes.",
      "Notice how many seconds that took. This is your planning time for now.",
      "Eight of ten passed? Give yourself two seconds less.",
    ],
    cue: "Use the whole inspection: start when you know the last turn of the cross.",
    exercise: { skill: "cross" },
    check: "More of your crosses pass, and later the same number with less planning.",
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
  "first-corner": () => ({
    kind: "drill",
    how: [
      "Plan the cross. Then follow one corner in your head to where the last cross turn leaves it.",
      "Turn the cross with closed eyes, as slowly as you like.",
      "Say where the corner is, then look. Wrong? Do the same scramble once more and watch it on the way.",
    ],
    cue: "Before you start, know where one corner of the first pair will be after the cross.",
    exercise: { skill: "first-corner" },
    check: "The wait between the cross and the first pair gets shorter.",
    basis: "source",
  }),
  "first-edge": () => ({
    kind: "drill",
    how: [
      "Follow the corner first, as before. Then go through the same cross turns once more with its edge.",
      "Turn the cross with closed eyes. Either piece can be asked for.",
      "Is a piece in a place that no cross turn moves? It stays there: follow only the other one.",
    ],
    cue: "Before you start, know where a corner and its edge will be after the cross.",
    exercise: { skill: "first-edge" },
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
  "find-first": () => ({
    kind: "drill",
    how: [
      "Find a pair and decide how it goes in. Do not turn yet.",
      "Now find the corner and the edge of another pair.",
      "Turn the first pair with your eyes only on those two pieces.",
    ],
    cue: "Find the next pair before the first turn of this one.",
    exercise: { skill: "lookahead" },
    check: "The pauses in your F2L add up to less, and your F2L as a whole is no slower.",
    basis: "source",
    // the same steps: what is smaller is the exercise itself, one without a clock
    easier: {
      say: "no beat and no clock. You turn a pair only when you have found the one after it.",
      how: ["Find a pair and decide how it goes in. Do not turn yet.", "Now find the corner and the edge of another pair.", "Turn the first pair with your eyes only on those two pieces."],
      cue: "Find the next pair before the first turn of this one.",
    },
  }),
  "two-in-one": () => ({
    kind: "drill",
    how: ["Look as long as you need, until you know how two pairs go in.", "Turn both without a stop, as slowly as you like.", "It works? Do it with closed eyes."],
    cue: "Know how two pairs go in, then turn both without a stop.",
    exercise: { skill: "lookahead" },
    check: "The pauses in your F2L add up to less, and your F2L as a whole is no slower.",
    basis: "source",
  }),
  "f2l-pauses": () => ({
    kind: "drill",
    how: [
      "Turn slower than you could, one turn a beat. Hold the cube steady.",
      "In the last three turns of a pair, look at the top and into the open slots. Look for the next corner, then for its edge.",
      "You do not see them? Stop until you do. The beat comes down by itself.",
    ],
    cue: "Once a pair is joined on top, stop watching it and look for the next corner.",
    exercise: { skill: "lookahead" },
    check: "The pauses in your F2L add up to less, and your F2L as a whole is no slower.",
    basis: "source",
  }),
  "second-pair": () => ({
    kind: "drill",
    how: [
      "Know the first pair before you start, so that your eyes are free while it goes in.",
      "Before the first pair goes in, find one corner for the second. Find its edge while the pair goes in.",
      "Lost it? Finish this one. On the next, turn the first pair slower.",
    ],
    cue: "Before the first pair goes in, find one corner for the second.",
    exercise: { skill: "two-pairs" },
    check: "The wait between the first and the second pair gets shorter.",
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
            `Before you put the ${r.pair === 3 ? "second" : "first"} pair in, find one corner for the ${r.pair === 3 ? "third" : "second"}.`,
            "Find its edge while the pair goes in.",
            "Lost it? Finish this F2L, the next one is slower.",
          ],
          cue: `Before the ${r.pair === 3 ? "second" : "first"} pair goes in, find one corner for the ${r.pair === 3 ? "third" : "second"}.`,
          exercise: { skill: "lookahead" },
          check: "This pair takes no longer than the others.",
          basis: "source",
        },
  "hidden-piece": () => ({
    kind: "drill",
    how: [
      "You see one piece but not its partner? Check the front slots. If it is not there, it is at the back left.",
      "Take another pair first if you see both of its pieces.",
      "Otherwise turn its partner next to that slot, then bring the hidden piece up: L, a turn of the top, L'.",
    ],
    cue: "A piece you see neither on top nor in the front slots is at the back left.",
    exercise: { skill: "lookahead" },
    check: "Pairs with a hidden piece come in time.",
    basis: "source",
  }),
  "stuck-piece": () => ({
    kind: "drill",
    how: [
      "While a pair goes in, look into the open slots for pieces that do not belong there.",
      "Next, take the pair whose insert opens such a slot. It brings the piece up without extra turns.",
      "No such pair? Turn the partner next to that slot first, then take the piece out, so that both meet on top.",
    ],
    cue: "A piece is stuck in another slot? Take the pair next whose insert opens it.",
    exercise: { skill: "lookahead" },
    check: "Pairs with a stuck piece come in time, with fewer turns.",
    basis: "thumb",
  }),
  "after-long": () => ({
    kind: "drill",
    how: ["Once you know how a long pair goes, take your eyes off it.", "Use its last turns to find the next corner, then its edge."],
    cue: "In a long pair, use the last turns to find the next corner.",
    exercise: { skill: "lookahead" },
    check: "The pair after a long one comes in time.",
    basis: "thumb",
  }),
  "after-back": () => ({
    kind: "drill",
    how: ["Put a back pair in without watching it. You cannot see the slot from there anyway.", "Meanwhile look at the front half of the top and at the front slots."],
    cue: "While a back pair goes in, look at the front half of the top.",
    exercise: { skill: "lookahead" },
    check: "The pair after one at the back comes in time.",
    basis: "thumb",
  }),
  "pace-limit": (r) => ({
    kind: "drill",
    how: [r.holds ? `Turn every beat at ${r.holds}, no faster, even in easy cases.` : "Turn no faster than the beat, even in easy cases.", "Between two beats, look for the next corner.", "Lost it? Finish this F2L, the next one is slower."],
    cue: "Turn no faster than you can find the next pair.",
    exercise: { skill: "lookahead" },
    check: r.breaks ? `You pass at ${r.breaks} turns a minute too.` : "You pass at a faster beat.",
    basis: "source",
  }),
  "slot-slow": (r) => {
    const slots = r.slots?.length ? r.slots : (["BR", "BL"] as Slot[]);
    return {
      kind: "drill",
      how: [
        `${slots.map((s) => `The ${SLOT_WORD[s]} slot opens and closes with ${SLOT_TURNS[s]}.`).join(" ")}`,
        "Do the first five slowly. Turn the whole cube only when you have both pieces and it saves turns.",
        "Too slow, and there is a shorter way? It is shown right after, and you do it three times.",
      ],
      cue: slots.some((s) => s[0] === "B") ? "Put back pairs in from where they are. Turn the cube only when you have both pieces and it saves turns." : `Take ${slotsText(slots)} pairs without a second look.`,
      exercise: { skill: `slots:${slots.join("+")}` },
      check: `Pairs into the ${slotsText(slots)} ${slots.length > 1 ? "slots" : "slot"} take no longer than the others.`,
      basis: "source",
    };
  },
  "slot-unseen": (r) => {
    const slots = r.slots?.length ? r.slots : (["BR", "BL"] as Slot[]);
    return {
      kind: "drill",
      how:
        slots.length > 1
          ? [LET_GO, SCAN, "Take a back pair as soon as you see both of its pieces on top. Do not save it for the end."]
          : [
              LET_GO,
              slots[0][0] === "B" ? SCAN : `Look for the ${slotsText(slots)} corner on top, then for its edge. The centres next to the slot show their colours.`,
              slots[0][0] === "B" ? `Look for the ${slotsText(slots)} corner first, then its edge, and keep your eyes on the corner until you turn it.` : "Keep your eyes on that corner until you turn it.",
            ],
      cue: slots.length > 1 ? SCAN : `While a pair goes in, look for the ${slotsText(slots)} corner.`,
      exercise: { skill: "lookahead" },
      check: `The wait before pairs into the ${slotsText(slots)} ${slots.length > 1 ? "slots" : "slot"} gets shorter.`,
      basis: "thumb",
    };
  },
  rotations: () => ({
    kind: "drill",
    how: [
      "Try the pair from where you are. The back right slot opens and closes with R' and R, the back left slot with L and L'.",
      "No way from there? After a try that was too slow you see a shorter one, and do it three times.",
      "Turn it only when you have both pieces and it saves turns.",
    ],
    cue: "Turn the cube only when you have both pieces and it saves turns.",
    exercise: { skill: "slots:BR+BL" },
    check: "You turn the whole cube less often in a solve.",
    basis: "source",
  }),
  "f2l-moves": () => ({
    kind: "drill",
    how: [
      "Take your time: decide the whole way for a pair before its first turn.",
      "After each F2L you see the pair that took too many turns, and a shorter way.",
      "Do it three times. The cube is brought there for you.",
    ],
    cue: "Decide the whole way for a pair before its first turn.",
    exercise: { skill: "slots:moves" },
    check: "The number of turns in your F2L goes down.",
    basis: "source",
  }),
  // slow turns in a solve: as often a search as a hand. Said, not drilled; the drill is for whom a check-up found slow hands
  "f2l-grip": () => ({
    kind: "aware",
    how: ["Do one F2L at normal speed and notice where a hand lets go of the cube.", "Do that pair five times without letting go, with other fingers if you have to."],
    cue: "Keep both hands on the cube through the whole pair.",
    exercise: null,
    check: "Your turns a second in F2L go up.",
    basis: "source",
  }),
  "f2l-speed": () => ({
    kind: "drill",
    how: [
      "Do one F2L at normal speed and notice where a hand lets go of the cube.",
      "Do that pair five times without letting go, with other fingers if you have to.",
    ],
    cue: "Keep both hands on the cube through the whole pair.",
    exercise: { skill: "slots:all" },
    check: "Your turns a second in F2L go up.",
    basis: "source",
  }),
  "pair-stop": (r) => ({
    kind: "drill",
    how: r.name
      ? ["Find both pieces before the first turn of the pair.", `Turn ${caseOf(r)} ten times at half speed without a stop.`, "Then ten times at full speed. It stops again? Go back to half speed."]
      : [
          "Find both pieces, then decide the whole way for the pair, before its first turn.",
          "Turn it as slowly as you need to get through without a stop.",
          "A pair took too many turns? A shorter way is shown right after, and you do it three times.",
        ],
    cue: "Find both pieces of a pair before its first turn.",
    exercise: r.name && r.kind ? { skill: `drill:${r.kind}:${r.name}` } : { skill: "slots:moves" },
    check: "The stops inside your pairs get shorter.",
    basis: "thumb",
  }),
  "pair-end": () => ({
    kind: "drill",
    how: [
      "Stop on purpose where you usually do, before the last turns of the pair, and look at your hands. Do they have to let go for the next turn?",
      "Do that pair again and hold the cube from the start so that they do not.",
      "Then turn the whole pair without a stop, slowly at first.",
    ],
    cue: "Once a pair is joined, put it in without a stop.",
    exercise: { skill: "slots:moves" },
    check: "The stops inside your pairs get shorter.",
    basis: "thumb",
  }),
  "pair-choice": () => ({
    kind: "drill",
    how: [
      "Before the first turn of a pair, look over the top once: is there a corner with its edge on top as well? That pair is next.",
      "More than one? Take the one with the fewest turns. The same number? Take the one at the back.",
      "None? Take the pair whose insert brings up a piece stuck in its slot.",
    ],
    cue: "Is there a pair with both pieces on top? Take it before one with a piece in a slot.",
    exercise: { skill: "lookahead" },
    check: "You pass over an easier pair less often.",
    basis: "thumb",
  }),
  "case-new": (r) => {
    const it = r.name ? caseText(r.kind, r.name) : "the case";
    return {
      kind: "drill",
      how: [
        "Look what the case looks like. Then turn its algorithm slowly while you read it, three times without a mistake.",
        "Now the turns are hidden: do it from memory. After a mistake you see them once more.",
        "It comes back tomorrow, then after three days and after a week. One new case at a time.",
      ],
      cue: `When ${it} comes up, use its one algorithm, even if it is slower at first.`,
      exercise: r.name && r.kind ? { skill: `learn:${r.kind}:${r.name}` } : { skill: "recog:oll" },
      check: `In your solves, ${it} takes one algorithm.`,
      basis: "thumb",
    };
  },
  "case-slow": (r) => ({
    kind: "drill",
    how: [
      `Turn ${caseOf(r)} once slowly, without a stop, then once at full speed, and so on. Only the fast ones count.`,
      "After five tries you see at which turn you are slow. Do only those three or four turns, with other fingers if you have to.",
      "Start it with the grip you have after the last pair, not after setting the cube up in your hands.",
    ],
    cue: `When ${caseOf(r)} comes up, start it a little slower and do not stop.`,
    exercise: drillOf(r, "drill"),
    check: `${caseOf(r)[0].toUpperCase()}${caseOf(r).slice(1)} takes no longer than your other cases of that length.`,
    basis: "source",
  }),
  "case-long": (r) => (r.kind === "f2l" ? {
    kind: "drill",
    how: [
      "The cases are set up on your cube, with others in between. Put each pair in the shortest way you know.",
      "Took too many turns, or stuck? You see the short way and do it three times.",
      "What did not go well comes back tomorrow, what did in 3 and then 7 days.",
    ],
    cue: r.name ? `When ${caseOf(r)} comes up, use the way you practised, even if it is slower today.` : "Use the ways you practised, even if they are slower today.",
    exercise: { skill: "f2l-cases" },
    check: r.name ? `${caseOf(r)[0].toUpperCase()}${caseOf(r).slice(1)} takes you fewer turns.` : "The F2L cases you practise take you fewer turns.",
    basis: "source",
  } : {
    kind: "drill",
    how: [
      `Do ${caseOf(r)} the way shown, always that one.`,
      "Turn it slowly and watch where the two pieces go, until you no longer have to read it.",
      "In solves too, use no other way for it, even where an old one feels faster.",
    ],
    cue: `When ${caseOf(r)} comes up, use the way you practised, even if it is slower today.`,
    exercise: drillOf(r, "drill"),
    check: `${caseOf(r)[0].toUpperCase()}${caseOf(r).slice(1)} takes you fewer turns.`,
    basis: "source",
  }),
  "case-late": (r) => ({
    kind: "drill",
    how: [
      `Before you begin, remember what ${caseOf(r)} looks like: where its corner is, and where its edge is.`,
      "Do the easy pair first. The case comes right after it: look for its two pieces while the easy pair goes in.",
      "Found both? Go straight on. If not, stop until you see them.",
    ],
    cue: `While a pair goes in, look whether ${caseOf(r)} is next.`,
    exercise: { skill: "lookahead" },
    check: `You stop less often before ${caseOf(r)}.`,
    basis: "thumb",
  }),
  "alg-wrong": (r) => ({
    kind: "drill",
    how: [
      r.name ? "Does it always go wrong at one place? The drill begins with those turns: ten times without a mistake." : "Find the turn where it goes wrong. Do it with the two before it, ten times without a mistake.",
      `Then all of ${caseOf(r)} at half speed. Only the ones without a mistake count.`,
      "Last at solving speed. It goes wrong again? Go back to half speed.",
    ],
    cue: `When ${caseOf(r)} comes up, start it slowly and let it run.`,
    exercise: drillOf(r, "fix"),
    check: r.kind === "f2l" ? `You take turns back less often in ${caseOf(r)}.` : `${caseOf(r)[0].toUpperCase()}${caseOf(r).slice(1)} goes wrong less often.`,
    basis: "thumb",
  }),
  misread: (r) => {
    const did = r.did ? caseText(r.kind, r.did) : "the other case";
    return {
      kind: "drill",
      how: [
        `Look at ${did} and ${caseOf(r)} next to each other. Find one place where they differ, and say it out loud.`,
        "They come up mixed: look at that place first, say which one it is, then do its algorithm.",
        `In a solve, check that place whenever you think you see ${did}.`,
      ],
      cue: `You think you see ${did}? Check once that it is not ${caseOf(r)}.`,
      exercise: { skill: `alike:${r.kind === "oll" ? "oll" : "pll"}:${r.name && r.did ? [r.name, r.did].sort().join("+") : ""}` },
      check: "You start the wrong algorithm less often.",
      basis: "thumb",
    };
  },
  "oll-before": () => ({
    kind: "drill",
    how: [
      "Before the last pair goes in, look at the edges on top. Work out which of them will show the top colour when the pair is in.",
      "Say it: dot, line, L or cross. Then put the pair in.",
      "Do not turn the top to look. Go straight into the OLL.",
    ],
    cue: "Before the last pair goes in, say what the edges on top will be: dot, line, L or cross.",
    exercise: { skill: "ll-flow" },
    check: "The wait before your OLL gets shorter, and the last pair no slower.",
    basis: "source",
  }),
  "pll-before": () => ({
    kind: "drill",
    how: [
      "Start the OLL and let your hands do it. In its last three turns, look at the top layer in front.",
      "As it ends, look for headlights on the front, then on the right. Say it: corners solved, adjacent swap or diagonal swap.",
      "Do not turn the top to look. Go straight into the PLL.",
    ],
    cue: "In the last three turns of the OLL, look at the corners in front.",
    exercise: { skill: "ll-flow:pll" },
    check: "The wait before your PLL gets shorter, and the OLL no slower.",
    basis: "thumb",
  }),
  "oll-see": () => ({
    kind: "drill",
    how: [
      "Look at the four edges on top first: dot, line, L or cross.",
      "Then see where the top colour of the corners points: up, to the front, or to a side.",
      "Several OLLs still fit? The stickers on the front and the right side tell. The exercise shows which ones after a miss.",
    ],
    cue: "Look at the edges on top first, then at the corners.",
    exercise: { skill: "recog:oll" },
    check: "The wait before your OLL gets shorter.",
    basis: "thumb",
  }),
  "pll-see": () => ({
    kind: "drill",
    how: [
      "Do not turn the cube. Compare the two corner stickers on the front, then the two on the right.",
      "Same colour on both sides: only edges move, U, H or Z. Opposite colours on both: E, N, V or Y. Else it is one of the others.",
      "Then look for bars: two or three equal stickers next to each other.",
    ],
    cue: "As the OLL ends, compare the two corners on the front, then the two on the right.",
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
      "Bring the PLL into its starting position and look at one sticker. After the try you see which one tells it in your algorithm.",
      "The last turn brings that sticker to the side of its colour. It is there already? Then there is no last turn.",
      "Say the last turn, then start.",
    ],
    cue: "Know the last turn before the PLL starts: one sticker shows it.",
    exercise: { skill: "last-turn" },
    check: "The wait before the last turn gets shorter, and the one before the PLL no longer.",
    basis: "source",
  }),
  "undo-start": () => ({
    kind: "drill",
    how: [
      "You do not know the next turn? Keep your hands still. That costs less than turning and taking it back.",
      "Find a corner first, then its edge, then turn.",
      "Turn the top only when you know where the pair will be joined.",
    ],
    cue: "No first turn of a pair before you see both its pieces.",
    exercise: { skill: "lookahead" },
    check: "Turns for nothing get rarer.",
    basis: "thumb",
  }),
  "undo-inside": () => ({
    kind: "drill",
    how: [
      "Decide the whole way for a pair before its first turn, as slowly as you need.",
      "Took turns back? The pair is shown right after, with a way that needs none of them.",
      "Do it three times. The cube is brought there for you.",
    ],
    cue: "Decide the whole way for a pair before its first turn.",
    exercise: { skill: "slots:moves" },
    check: "The turns you take back inside a pair get rarer.",
    basis: "thumb",
  }),
  "wrong-slot": () => ({
    kind: "aware",
    how: ["Before the first turn, compare the side colours of the corner with those of the edge.", "Before the pair goes in, compare them with the two centres next to the slot."],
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
      "After a solve with a mistake, read under the time what it was.",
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
    const drill = (r.within ?? r.sequence)?.join(" ");
    if (r.sequence?.length && drill && drill.split(" ").length > 2)
      return {
        kind: "drill",
        how: [handStep(kindOf(r.sequence, r.turns), r.sequence.at(-1)), `Turn ${drill} ten times slowly. Every turn takes as long as the next.`, "Then faster in steps, only while it stays even. Last inside an algorithm that has these turns."],
        cue: `When ${drill} comes up, let it run evenly, even if that feels slow.`,
        exercise: { skill: `turns:${drill}` },
        check: "These turns take no longer than your other turns.",
        basis: "source",
      };
    const seq = r.sequence?.join(" ") ?? "the slow turns";
    return {
      kind: "drill",
      how: [
        `Turn ${seq} slowly ten times and watch which finger does each turn.`,
        "Does a hand let go, or one finger turn twice in a row? Try another finger for that turn.",
        "With the new fingers, once slowly, once fast, and so on. Ten of each is our number.",
      ],
      cue: `Use the new fingers when ${seq} comes up.`,
      exercise: { offApp: `30 times ${seq} a day, half of them slowly. Done when it runs without a hand letting go.` },
      check: "These turns take no longer than your other turns.",
      basis: "source",
    };
  },
};

/** The one thing to hold in mind, of an entry. */
export const cueFor = (r: PracticeRef): string => howTo(r).cue;
/**
 * For right after one try or solve, where its own turns say what to do at
 * once. Everything else said there is an entry's cue.
 */
export const NOW = {
  repeat: (kind: DrillKind | undefined, name: string) => `Do ${caseText(kind, name)} three times slowly before the next solve.`,
  stillFirst: "In inspection, choose a first pair you can solve without that turn.",
  backSlots: "Before a pair goes in, check what is in the back slots.",
  planAgain: "Plan it once more without looking.",
  toTheEnd: "Go through it in your head to the last turn before you start.",
  // a stop has no cause until the same turns were done again (crossTraining/stops)
  sameTurns: "Your turns again. Does it stop there once more?",
  onceMore: (turn: number) => `Again at turn ${turn}. The same turns once more: a third stop there means it is your hands.`,
  hands: (place: string) => `Three stops at ${place}. That is your hands. Practise those turns.`,
  halfway: "That was your hands, not the plan. Do it as one movement.",
  // 10 s, and 5 as the limit for saying it (crossTraining/passMark), are rules of thumb
  lookLonger: (s: number) => `You looked for ${s.toFixed(1)} s. Take 10 s. Do not turn before you can say the last turn.`,
  followCorner: "Follow that corner in your head through one cross turn after the other.",
  followEdge: "Follow that edge in your head through one cross turn after the other.",
  halfTime: "When half the time is over, stop looking for a better way and go through the one you have.",
};

/**
 * After a missed try of the lookahead drill: what keeps happening, then what
 * to do in the next one. The first half only where it does keep happening
 * (logic/lookahead/next), else the second stands alone (`instruction`).
 */
export const NEXT = {
  slot: (slot: Slot) => `The ${SLOT_WORD[slot]} pair often comes late: look for its corner first.`,
  back: "Pairs at the back often come late: take one as soon as you see both its pieces on top.",
  hidden: "Pairs with a piece in the back left slot often come late: is a partner missing, take another pair first.",
  stuck: "Pairs with a stuck piece often come late: take the pair whose insert opens that slot.",
  order: (n: number) => `The ${["first", "second", "third", "last"][n - 1]} pair often comes late: ${n === 1 ? "take one you can turn to its end in your head." : n === 4 ? "look into the one open slot and at the top, both pieces are there." : "pick its corner while the pair before it goes in."}`,
  long: "After a long pair the next one often comes late: use the last three turns to find a corner.",
  "after-back": "After a pair at the back the next one often comes late: do not watch it go in, look at the top.",
  turned: "When you turn the whole cube, the pair often comes late: find both its pieces first, then turn the cube.",
  /** Turns for nothing. */
  lost: "You keep taking turns back: hands still until you know the whole way for the pair.",
  wrong: "Pairs keep going in wrong: hold their colours against the centres beside the slot first.",
  /** Turned the top, then stopped. */
  peek: "You keep turning the top to look: hands still until you have the pair, only then turn.",
  inside: "You keep stopping inside a pair: go through it to its end before its first turn.",
  /** Another pair taken than the one shown, or looked for again. */
  next: "You keep turning without the next pair: show one only when you see its corner and its edge.",
  asked: "You keep losing the next pair: follow only its corner, and look for the edge in the last three turns.",
  change: "You keep stopping between the two: go through the second one to its end as well before you start.",
  stop: "You keep stopping between pairs: do not watch the last three turns of a pair, find a corner in them.",
  slow: "You keep falling behind the beat: turn on every beat, also in pairs you know by heart.",
  turns: "Your F2Ls keep taking too many turns: take the pair that needs the fewest first.",
};
/** After a stop inside a pair: about that pair, by what its turns show (lookahead/insideStop). */
export const INSIDE = {
  case: (id: string) => `${id} often stops you: learn one way for it by heart, on its own first.`,
  way: (used: number, enough: number, alg: string) => `It took ${used} turns, ${enough} are enough. With the pair at the front right: ${alg}.`,
  start: "You had only just started it: decide its whole way before the first turn.",
  end: "Once a pair is joined, put it in without a stop.",
  whole: "Go through it to its end before its first turn.",
};
/** What to do, without what keeps happening. */
export const instruction = (next: string): string => next.replace(/^[^:]*: (.)/, (_, c: string) => c.toUpperCase());

/** The entry for a part of the solve when no more is known than that it costs time; null: nothing to practise. */
export const PART_PRACTICE: Record<PartId, PracticeRef | null> = {
  cross: { id: "cross-stops" },
  f2l_wait: { id: "f2l-pauses" },
  f2l_turn: { id: "f2l-moves" },
  oll_recog: { id: "oll-before" },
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
  if (skill === "first-pair" || skill === "first-corner" || skill === "first-edge") return { id: skill };
  if (skill === "two-pairs") return { id: "second-pair" };
  if (skill === "lookahead") return { id: "f2l-pauses" };
  if (skill === "slots:moves") return { id: "f2l-moves" };
  if (skill === "slots:all") return { id: "f2l-speed" };
  if (skill === "f2l-cases") return { id: "case-long", kind: "f2l" };
  if (skill.startsWith("slots:")) return { id: "slot-slow", slots: skill.slice(6).split("+") as Slot[] };
  if (skill === "ll-flow:pll") return { id: "pll-before" };
  if (skill === "ll-flow") return { id: "oll-before" };
  if (skill === "recog:oll") return { id: "oll-see" };
  if (skill === "recog:pll") return { id: "pll-see" };
  if (skill === "clean") return { id: "mistakes-mixed" };
  if (skill === "last-turn") return { id: "auf-last" };
  if (skill.startsWith("turns:")) return { id: "slow-turns", sequence: skill.slice(6).split(" ") };
  const [what, kind, ...rest] = skill.split(":");
  if (what === "learn") return { id: "case-new", kind: kind as DrillKind, name: rest.join(":") };
  if (what === "drill" || what === "fix") return { id: what === "drill" ? "case-slow" : "alg-wrong", kind: kind as DrillKind, name: rest.join(":") };
  if (what === "alike") {
    const [name, did] = rest.join(":").split("+");
    return { id: "misread", kind: kind as DrillKind, ...(did && { name, did }) };
  }
  return null;
}

/** A block's entry, also of one stored before blocks had it. */
export const howOf = (b: { skill: SkillId; how?: PracticeRef | null }): PracticeRef | null => b.how ?? refOf(b.skill);
/** One weakness on one page: the skill alone does not tell, several are trained by the same drill. */
export const practiceKey = (b: { skill: SkillId; how?: PracticeRef | null }) => {
  const how = howOf(b);
  return [b.skill, how?.easier ? "easier" : undefined, how?.id ?? "", how?.name, how?.slots?.join("+"), how?.pair].filter((x) => x !== undefined).join("|");
};

export function howTo(r: PracticeRef): HowTo {
  const h = ENTRIES[r.id](r);
  return r.easier && h.easier ? { ...h, how: h.easier.how, cue: h.easier.cue } : h;
}
/** What it trains in the app; null: there is no such drill. */
export const skillOf = (r: PracticeRef): SkillId | null => {
  const x = howTo(r).exercise;
  return x && "skill" in x ? x.skill : null;
};
