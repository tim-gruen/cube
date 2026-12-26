/**
 * A stage's group and its colour: CFOP's f2l-1..f2l-4 are one "F2L", while
 * cross / oll / pll are their own. Purely for display; stage detection has no
 * concept of a group. Written against stage id patterns rather than one table
 * per method, so a new detector groups correctly as long as its stages follow
 * the "<name>-<n>" / "<name>-first" convention.
 */

const GROUP_LABELS: [pattern: RegExp, label: string][] = [
  [/^cross$/, "Cross"],
  [/^f2l/, "F2L"],
  [/^first-layer/, "First layer"],
  [/^second-layer/, "Second layer"],
  [/^oll/, "OLL"],
  [/^pll/, "PLL"],
  [/^auf$/, "AUF"],
  [/^fb$/, "FB"],
  [/^sb$/, "SB"],
  [/^cmll$/, "CMLL"],
  [/^lse$/, "LSE"],
];

export function stageGroupLabel(stage: string): string {
  return GROUP_LABELS.find(([pattern]) => pattern.test(stage))?.[1] ?? stage;
}

/**
 * Two hex shades per group label (base + a lighter alt for alternating
 * sub-segments within a multi-part group), keyed by name — not position —
 * so "Cross" reads the same violet whether it's CFOP, LBL, or
 * (hypothetically) any other face-agnostic-cross method. Values are
 * Tailwind's own violet/indigo/sky/teal/emerald 400/500, spelled out as hex
 * because these get used as inline `backgroundColor` styles (a class name
 * built with template-string interpolation, e.g. `bg-${color}-400`, isn't
 * visible to Tailwind's build-time scanner and silently produces no style).
 * Falls back to gray for an unrecognized label.
 */
const GROUP_SHADES_BY_LABEL: Record<string, [base: string, alt: string]> = {
  Cross: ["#8b5cf6", "#a78bfa"], // violet-500 / violet-400
  "First layer": ["#8b5cf6", "#a78bfa"],
  FB: ["#8b5cf6", "#a78bfa"],
  F2L: ["#6366f1", "#818cf8"], // indigo-500 / indigo-400
  "Second layer": ["#6366f1", "#818cf8"],
  SB: ["#6366f1", "#818cf8"],
  OLL: ["#0ea5e9", "#38bdf8"], // sky-500 / sky-400
  CMLL: ["#0ea5e9", "#38bdf8"],
  PLL: ["#14b8a6", "#2dd4bf"], // teal-500 / teal-400
  LSE: ["#14b8a6", "#2dd4bf"],
  AUF: ["#10b981", "#34d399"], // emerald-500 / emerald-400
};
const FALLBACK_SHADES: [string, string] = ["#6b7280", "#9ca3af"]; // gray-500 / gray-400

export function stageGroupShades(label: string): [base: string, alt: string] {
  return GROUP_SHADES_BY_LABEL[label] ?? FALLBACK_SHADES;
}

/** A unit group's shades: CFOP groups are ids ("f2l"), other methods' are labels already. */
export const shadesOf = (group: string) => stageGroupShades(stageGroupLabel(group));
