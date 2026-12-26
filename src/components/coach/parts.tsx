/** The Coach page's few building blocks: a section, and what opens on request. */

import type { ReactNode } from "react";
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
    <details className="group">
      <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1 text-[15px] text-gray-400 hover:text-gray-100 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={16} className="group-open:rotate-90" aria-hidden />
        {label}
      </summary>
      <div className="flex flex-col gap-2 pb-2 pl-5">{children}</div>
    </details>
  );
}

export const PRIMARY = "inline-flex min-h-14 items-center justify-center rounded-xl bg-gray-100 px-7 text-lg font-semibold text-gray-950 hover:bg-white disabled:opacity-60 max-sm:w-full";
export const QUIET = "inline-flex min-h-10 items-center rounded-lg px-3 text-[15px] font-semibold text-gray-300 hover:bg-white/[0.06] hover:text-white";
