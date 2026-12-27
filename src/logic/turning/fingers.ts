/**
 * Which finger does which turn, as it is usually taught, and what goes wrong
 * with it. For the steps of an entry (practice/howTo) and the pictures of the
 * drill (components/turning). Sources and their strength: docs/coach/09-turning.md.
 *
 * It is a suggestion: hands differ, and the cube cannot see fingers. It only
 * tells when a turn is finished.
 *
 * Pure.
 */

export interface Fingering {
  token: string;
  /** "right index finger". */
  who: string;
}

const WHO: Record<string, string> = {
  U: "right index finger",
  "U'": "left index finger",
  U2: "right index, then middle finger",
  R: "right wrist, up",
  "R'": "right wrist, down",
  R2: "right wrist, in one go",
  L: "left wrist, down",
  "L'": "left wrist, up",
  L2: "left wrist, in one go",
  F: "right index, over the top edge",
  "F'": "right thumb, or left index",
  F2: "right index, then middle finger",
  D: "left ring finger",
  "D'": "right ring finger",
  D2: "ring, then middle finger",
  B: "index finger, at the back",
  "B'": "index finger, at the back",
  B2: "index, then middle, at the back",
};

export const fingering = (sequence: readonly string[]): Fingering[] => sequence.map((token) => ({ token, who: WHO[token] ?? "" }));

/** What about a sequence has to be practised. */
export type FingerKind = "double" | "back" | "bottom" | "front" | "hands" | "trigger";

const has = (sequence: readonly string[], faces: string) => sequence.some((t) => faces.includes(t[0]));

/** `sequence`: what is slow. The hardest turn in it decides: that is where the time goes. */
export function kindOf(sequence: readonly string[], what?: "turn" | "double"): FingerKind {
  // what comes before the first gap is not what was slow
  const timed = what || sequence.length < 2 ? sequence : sequence.slice(1);
  if (what === "double") return "double";
  if (has(timed, "B")) return "back";
  if (has(timed, "D")) return "bottom";
  if (has(timed, "F")) return "front";
  if (timed.some((t) => t.endsWith("2"))) return "double";
  if (has(sequence, "B")) return "back";
  if (has(sequence, "R") && has(sequence, "L")) return "hands";
  return "trigger";
}

const DOUBLE: Record<string, string> = {
  U: "Put index and middle finger of one hand behind the same corner of the top. The index finger pulls, the middle finger follows in the same sweep.",
  D: "Put ring and middle finger of one hand behind the bottom. One pulls, the other follows in the same sweep.",
  F: "Put index and middle finger of the right hand over the top edge of the front. One pulls, the other follows in the same sweep.",
  B: "Bring the hand to the back first. Index finger pulls, middle finger follows in the same sweep.",
  R: "Turn the right hand down before it starts. Then the wrist makes the half turn in one go and needs no new grip.",
  L: "Turn the left hand down before it starts. Then the wrist makes the half turn in one go and needs no new grip.",
};

/** The first step: hands and fingers. `token`: the turn it is about. */
export function handStep(kind: FingerKind, token: string | undefined): string {
  if (kind === "double") return DOUBLE[token?.[0] ?? "U"];
  if (kind === "bottom") return "Leave both ring fingers behind the bottom layer all the time. The right one pulls D', the left one pulls D. Is that hand turned away? The other ring finger pushes.";
  if (kind === "back") return "Let one index finger reach to the back while the turn before is still going on. The other hand alone holds the cube then.";
  if (kind === "front") return "F: the right index finger pulls over the top edge. F': the right thumb pushes up, or the left index finger pulls. After R' the index finger is there already.";
  if (kind === "hands") return "Both hands stay on the cube. While one wrist turns, the other hand is already in place and starts as soon as the side is home.";
  return "Thumbs in front, index fingers behind the top corners. The wrist turns R and L. The right index finger pulls U, the left one U'.";
}
