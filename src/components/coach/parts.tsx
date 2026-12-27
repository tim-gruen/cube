/** The Coach page's few building blocks: a section, and what opens on request. */

import { type ReactNode, useState } from "react";
import { ChevronRight } from "lucide-react";

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="text-[22px] font-semibold text-gray-100">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function More({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details>
      <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1 text-[15px] text-gray-400 hover:text-gray-100 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={16} className="[[open]>summary>&]:rotate-90" aria-hidden />
        {label}
      </summary>
      <div className="flex flex-col gap-2 pb-2 pl-5">{children}</div>
    </details>
  );
}

const ROW = "flex min-h-14 w-full cursor-pointer list-none items-baseline gap-3 py-3.5 text-left hover:text-white [&::-webkit-details-marker]:hidden";
const Line = ({ title, line }: { title: string; line: ReactNode }) => (
  <span className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-0.5">
    <span className="text-lg font-semibold text-gray-100">{title}</span>
    <span className="text-[15px] leading-snug tabular-nums text-gray-400">{line}</span>
  </span>
);
/** One subject of its own: its answer in a line, all of it on request. Nothing in it is worked out before. */
export function Fold({ title, line, children }: { title: string; line: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details open={open} onToggle={(e) => e.target === e.currentTarget && setOpen(e.currentTarget.open)} className="border-t border-white/10">
      <summary className={ROW}>
        <ChevronRight size={18} className={`shrink-0 translate-y-0.5 text-gray-400 ${open ? "rotate-90" : ""}`} aria-hidden />
        <Line title={title} line={line} />
      </summary>
      {open && <div className="flex flex-col gap-6 pb-8 pl-[30px] pt-1 max-sm:pl-0">{children}</div>}
    </details>
  );
}
/** The same for a subject with a page of its own. */
export function FoldLink({ title, line, onOpen }: { title: string; line: ReactNode; onOpen: () => void }) {
  return (
    <button className={`${ROW} border-t border-white/10`} onClick={onOpen}>
      <ChevronRight size={18} className="shrink-0 translate-y-0.5 text-gray-400" aria-hidden />
      <Line title={title} line={line} />
    </button>
  );
}

export const PRIMARY = "inline-flex min-h-14 items-center justify-center rounded-xl bg-gray-100 px-7 text-lg font-semibold text-gray-950 hover:bg-white disabled:opacity-60 max-sm:w-full";
export const QUIET = "inline-flex min-h-10 items-center rounded-lg px-3 text-[15px] font-semibold text-gray-300 hover:bg-white/[0.06] hover:text-white";
