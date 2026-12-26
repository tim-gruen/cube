/**
 * A solution written out, in chunks: each step's label over its moves, so it
 * is read as three or four things to do and not as nine letters. The move due
 * is a solid block — the one thing on the page that looks like that.
 */

import type { ReactNode } from "react";
import type { Chunk } from "../../logic/stepPlayer";

export type TokenLook = "done" | "due" | "half" | "todo";

const LOOK: Record<TokenLook, string> = {
  done: "text-gray-500",
  due: "text-white font-bold",
  half: "text-black font-bold",
  todo: "text-gray-200",
};
const FILL: Partial<Record<TokenLook, string>> = { due: "var(--step-due)", half: "#fbbf24" };

export function TokenChunks({ tokens, chunks, look, current, onToken, actions }: {
  tokens: readonly string[];
  chunks: readonly Chunk[];
  look: (index: number) => TokenLook;
  /** The chunk the move due is in. */
  current: number;
  /** Click a move: show the position before it. */
  onToken?: (index: number) => void;
  /** Buttons beside a chunk. */
  actions?: (chunk: Chunk, index: number) => ReactNode;
}) {
  const labelled = chunks.some((c) => c.label);
  return (
    <ol className={labelled ? "space-y-1.5" : ""}>
      {chunks.map((c, n) => (
        <li
          key={c.from}
          aria-current={labelled && n === current ? "step" : undefined}
          className={`flex items-center gap-2 rounded-xl ${labelled ? `py-1.5 pl-3 pr-1.5 border-l-2 ${n === current ? "bg-white/[0.05] border-[var(--step-due)]" : "border-white/10"}` : ""}`}
        >
          <div className="min-w-0 flex-1">
            {labelled && <p className={`text-xs ${n === current ? "font-semibold text-gray-100" : "text-gray-400"}`}>{c.label ?? "Then"}</p>}
            <div className="-ml-2 flex flex-wrap gap-0.5 font-mono text-xl leading-tight">
              {tokens.slice(c.from, c.to).map((t, k) => {
                const i = c.from + k;
                const as = look(i);
                const cls = `min-w-9 rounded-lg px-2 py-1 text-center ${LOOK[as]}`;
                const style = FILL[as] ? { background: FILL[as], color: as === "due" ? "#fff" : "#000" } : undefined;
                return onToken ? (
                  <button key={i} type="button" className={`${cls} hover:ring-1 hover:ring-white/30`} style={style} aria-label={`Go to move ${i + 1}, ${t}`} aria-current={as === "due" || undefined} onClick={() => onToken(i)}>
                    {t}
                  </button>
                ) : (
                  <span key={i} className={cls} style={style}>
                    {t}
                  </span>
                );
              })}
            </div>
          </div>
          {actions && <div className="flex shrink-0">{actions(c, n)}</div>}
        </li>
      ))}
    </ol>
  );
}
