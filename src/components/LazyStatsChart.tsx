/**
 * The chart of times, loaded when one is shown: its library is a sixth of
 * everything the Solve page loads, and there the chart is folded away.
 */

import { type ComponentProps, Suspense } from "react";
import { lazyPage } from "./LazyPage";
import type { StatsChart as Chart } from "./StatsChart";

const Loaded = lazyPage<ComponentProps<typeof Chart>>(() => import("./StatsChart").then((m) => ({ default: m.StatsChart })));

export const loadStatsChart = { load: Loaded.load };

export function StatsChart(props: ComponentProps<typeof Chart>) {
  return (
    <Suspense fallback={<div style={{ height: props.height }} />}>
      <Loaded {...props} />
    </Suspense>
  );
}
