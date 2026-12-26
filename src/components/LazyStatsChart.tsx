/**
 * The chart of times, loaded when one is shown: its library is a sixth of
 * everything the Solve page loads, and there the chart is folded away.
 */

import { type ComponentProps, Suspense, lazy } from "react";
import type { StatsChart as Chart } from "./StatsChart";

const Loaded = lazy(() => import("./StatsChart").then((m) => ({ default: m.StatsChart })));

export function StatsChart(props: ComponentProps<typeof Chart>) {
  return (
    <Suspense fallback={<div style={{ height: props.height }} />}>
      <Loaded {...props} />
    </Suspense>
  );
}
