/** A solve's analysis, loaded when one is opened (App loads it ahead once the hands are at rest). */

import { type ComponentProps, Suspense, lazy } from "react";
import type { SolveAnalysis as Analysis } from "./SolveAnalysis";

const Loaded = lazy(() => import("./SolveAnalysis").then((m) => ({ default: m.SolveAnalysis })));

export function SolveAnalysis(props: ComponentProps<typeof Analysis>) {
  return (
    <Suspense fallback={null}>
      <Loaded {...props} />
    </Suspense>
  );
}
