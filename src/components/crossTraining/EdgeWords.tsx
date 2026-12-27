/**
 * A sentence in which every edge has its two stickers in front of its name:
 * "white-blue" is found faster by colour than by reading. The names are the
 * ones the logic writes (crossCoach/steps edgeNames).
 */

import { BOTTOM_COLOURS } from "../../logic/trainerCatalog";

const CSS = Object.fromEntries(BOTTOM_COLOURS.map(([, name, css]) => [name.toLowerCase(), css]));
const COLOUR = Object.keys(CSS).join("|");
const EDGE = new RegExp(`\\b((?:${COLOUR})-(?:${COLOUR}))\\b`, "i");

export function EdgeWords({ text }: { text: string }) {
  return text.split(EDGE).map((part, i) =>
    i % 2 ? (
      <span key={i} className="whitespace-nowrap">
        <span className="mr-[0.3em] inline-flex gap-px rounded-[3px] bg-black p-0.5 align-[-0.1em]" aria-hidden>
          {part.toLowerCase().split("-").map((c) => (
            <span key={c} className="size-[0.7em] rounded-[2px]" style={{ background: CSS[c] }} />
          ))}
        </span>
        {part}
      </span>
    ) : (
      part
    )
  );
}
