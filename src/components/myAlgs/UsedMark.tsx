/** The small mark at an algorithm the user's solves show (services/myAlgs). */

import { UserCheck } from "lucide-react";

export function UsedMark({ used, words = false }: { used?: { uses: number; seen: number } | null; words?: boolean }) {
  if (!used) return null;
  const text = `You use this: ${used.uses} of ${used.seen} times in your solves`;
  return (
    <span title={text} aria-label={text} className="inline-flex shrink-0 items-center gap-1 text-[13px] text-sky-300">
      <UserCheck size={16} aria-hidden />
      {words && "You use this"}
    </span>
  );
}
