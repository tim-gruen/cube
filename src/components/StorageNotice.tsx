/**
 * A small notice while something is wrong with the stored history: a solve
 * that could not be written, a database that can't be opened, damaged old
 * records (services/dbRecords). It stays until the cause is gone or it is
 * hidden, covers nothing the cube is used with, and never asks for anything:
 * practice goes on. Hidden, it returns only for another problem, or if this one comes back.
 */

import { useState, useSyncExternalStore } from "react";
import { TriangleAlert, X } from "lucide-react";
import { recordDb } from "../services/db";
import type { StorageProblem } from "../services/dbRecords";

export function StorageNotice() {
  const problem = useSyncExternalStore(recordDb.onProblem, recordDb.problem);
  const [hidden, setHidden] = useState<StorageProblem["kind"] | null>(null);
  if (!problem && hidden) setHidden(null);
  if (!problem || hidden === problem.kind) return null;
  return (
    <div
      role="status"
      className="fixed bottom-3 left-3 right-3 sm:right-auto sm:max-w-sm z-[90] flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-gray-900 px-3.5 py-3 text-xs text-gray-300 shadow-lg shadow-black/40"
    >
      <TriangleAlert size={15} className="mt-0.5 shrink-0 text-amber-500" />
      <div className="min-w-0">
        <p>{problem.text}</p>
        {problem.kind === "write" && (
          <button onClick={() => recordDb.retry()} className="btn-secondary mt-2">
            Try again
          </button>
        )}
        {problem.kind === "unavailable" && (
          <button onClick={() => location.reload()} className="btn-secondary mt-2">
            Reload
          </button>
        )}
      </div>
      <button onClick={() => setHidden(problem.kind)} className="-m-1 shrink-0 p-1 text-gray-500 hover:text-gray-200" title="Hide" aria-label="Hide">
        <X size={14} />
      </button>
    </div>
  );
}
