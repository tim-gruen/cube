/**
 * A solution written out in chunks: each step's label over its moves, so it
 * is read as three or four things to do and not as nine letters. The move due
 * is a solid block; nothing else on the page looks like that.
 */

import type { Chunk } from "../../logic/stepPlayer";

/** The move due, filled — text in the ground colour keeps its contrast in both themes. */
export const DUE_STYLE = { background: "var(--move-current)", color: "var(--color-gray-950)" };

export function TokenChunks({ tokens, chunks, look, current, onToken, labels = true }: {
  tokens: readonly string[];
  chunks: readonly Chunk[];
  look: (index: number) => "done" | "due" | "todo";
  /** The chunk the move due is in (-1: none). */
  current: number;
  /** Click a move: show the position before it. */
  onToken?: (index: number) => void;
  /** false: the chunks only stand apart (the label is shown bigger elsewhere). */
  labels?: boolean;
}) {
  const labelled = labels && chunks.some((c) => c.label);
  return (
    <ol className={labels ? "space-y-3" : "flex flex-wrap gap-x-6 gap-y-1"}>
      {chunks.map((c, n) => (
        <li key={c.from} aria-current={labelled && n === current ? "step" : undefined}>
          {labelled && <p className={`text-[15px] leading-snug ${n === current ? "font-semibold text-gray-100" : "text-gray-400"}`}>{c.label ?? "Then"}</p>}
          <div className="-ml-2 flex flex-wrap gap-0.5 text-[22px] leading-tight">
            {tokens.slice(c.from, c.to).map((t, k) => {
              const i = c.from + k;
              const as = look(i);
              const cls = `min-w-10 rounded-lg px-2 py-1.5 text-center ${as === "due" ? "font-bold" : as === "done" ? "text-gray-500" : "font-medium text-gray-200"}`;
              const style = as === "due" ? DUE_STYLE : undefined;
              return onToken ? (
                <button key={i} type="button" className={`${cls} ${as === "due" ? "" : "hover:bg-white/[0.08]"}`} style={style} aria-label={`Go to move ${i + 1}, ${t}`} aria-current={as === "due" || undefined} onClick={() => onToken(i)}>
                  {t}
                </button>
              ) : (
                <span key={i} className={cls} style={style}>
                  {t}
                </span>
              );
            })}
          </div>
        </li>
      ))}
    </ol>
  );
}
