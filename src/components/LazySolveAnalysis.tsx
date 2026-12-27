/** A solve's analysis, loaded when one is opened (App loads it ahead once the hands are at rest). */

import { type ComponentProps, Suspense } from "react";
import { lazyPage } from "./LazyPage";
import type { SolveAnalysis as Analysis } from "./SolveAnalysis";

const Loaded = lazyPage<ComponentProps<typeof Analysis>>(() => import("./SolveAnalysis").then((m) => ({ default: m.SolveAnalysis })));

export const loadSolveAnalysis = { load: Loaded.load };

export function SolveAnalysis(props: ComponentProps<typeof Analysis>) {
  return (
    <Suspense fallback={null}>
      <Loaded {...props} />
    </Suspense>
  );
}
