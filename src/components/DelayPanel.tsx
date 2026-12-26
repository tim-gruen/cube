/**
 * Check the cube, Delay: measures on the user's own cube where a late turn
 * comes from (services/turnProbe), says it in a sentence, and copies the rest
 * as text for whoever looks into it. The measurement runs on whatever page is
 * open, so what is measured is the real Solve page and not this one.
 */

import { useEffect, useState } from "react";
import { useSmartCubeConnection } from "../hooks/useSmartCube";
import { ENOUGH, reportText, turnReport, verdict } from "../logic/turnReport";
import { openTab } from "../services/tabNav";
import { lastMeasurement, startMeasuring, stopMeasuring, turnProbe } from "../services/turnProbe";

const MAIN = "min-h-12 rounded-xl bg-gray-100 px-6 text-[18px] font-semibold text-gray-950 hover:bg-white";
const SECOND = "min-h-12 rounded-xl bg-white/[0.06] px-6 text-[18px] font-medium text-gray-100 hover:bg-white/[0.12]";

/** "Chrome 140, Windows": no more than is needed. */
function browserName(): string {
  const data = (navigator as { userAgentData?: { brands: { brand: string; version: string }[]; platform: string } }).userAgentData;
  const brand = data?.brands.find((b) => !/not.?a.?brand|chromium/i.test(b.brand)) ?? data?.brands.find((b) => /chromium/i.test(b.brand));
  return brand ? `${brand.brand} ${brand.version}, ${data!.platform}` : "not known";
}

export function DelayPanel() {
  const cube = useSmartCubeConnection();
  const [, tick] = useState(0);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => turnProbe() && tick((n) => n + 1), 500);
    return () => clearInterval(timer);
  }, []);

  const running = turnProbe();
  const done = running ? null : lastMeasurement();

  if (running) {
    const r = turnReport(running.result());
    const ready = !verdict(running.result(), r).startsWith("Not enough");
    const pauses = Math.min(ENOUGH.first, r.first.shown?.n ?? 0);
    return (
      <Panel title="Measuring">
        <p>Go to Solve and scramble as usual. Leave the cube still for a few seconds before each scramble. After {ENOUGH.first} scrambles, come back here.</p>
        <p role="status" className="tabular-nums text-gray-400">
          {r.turns} turns so far, {pauses} of {ENOUGH.first} pauses.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <button className={ready ? SECOND : MAIN} onClick={() => openTab("solve")}>
            Go to Solve
          </button>
          <button
            className={ready ? MAIN : SECOND}
            onClick={() => {
              stopMeasuring();
              setCopied(false);
              tick((n) => n + 1);
            }}
          >
            Finish
          </button>
        </div>
      </Panel>
    );
  }

  const start = (label: string, className: string) => (
    <button
      className={`${className} disabled:opacity-40`}
      disabled={!cube?.connected}
      onClick={() => {
        startMeasuring();
        tick((n) => n + 1);
      }}
    >
      {label}
    </button>
  );
  if (!done)
    return (
      <Panel title="Does a turn show up late?">
        <p>This measures how long your turns take to get on the screen, and whether the cube, the radio or the app is slow. It takes about two minutes.</p>
        {!cube?.connected && <p className="text-gray-400">Connect the cube first, at the top right.</p>}
        <div className="pt-2">{start("Start measuring", MAIN)}</div>
      </Panel>
    );

  const text = reportText(done, {
    // The kind of cube only: its own name ends in a part of its address.
    cube: cube?.session?.info.protocol.name ?? "not connected now",
    battery: cube?.battery ?? null,
    browser: browserName(),
    version: __BUILD_ID__,
  });
  return (
    <Panel title={verdict(done)}>
      <div className="flex flex-wrap gap-3">
        <button
          className={MAIN}
          onClick={() =>
            void navigator.clipboard.writeText(text).then(
              () => setCopied(true),
              () => setCopied(false)
            )
          }
        >
          {copied ? "Copied" : "Copy the result"}
        </button>
        {start("Measure again", SECOND)}
      </div>
      <p className="text-[15px] text-gray-400">It holds the kind of cube, your browser, whether it uses the graphics card, and the times below. No name, no address, no solves.</p>
      <pre className="max-w-full overflow-x-auto whitespace-pre-wrap rounded-xl bg-white/[0.04] p-4 font-mono text-[15px] leading-relaxed text-gray-300">{text}</pre>
    </Panel>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-10 text-[18px] leading-snug text-gray-200 sm:px-6">
        <h1 className="max-w-[40ch] text-[28px] font-semibold leading-tight text-white">{title}</h1>
        {children}
      </div>
    </main>
  );
}
