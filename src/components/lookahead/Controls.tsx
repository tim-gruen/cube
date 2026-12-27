/** The step, the beat where there is one, the sound, and the rest under "Options". */

import { useState } from "react";
import { Minus, Plus, Volume2, VolumeX } from "lucide-react";
import type { Face } from "@wodzik/cubecore/core";
import { BOTTOM_COLOURS } from "../../logic/trainerCatalog";
import { MAX_PACE, MIN_PACE } from "../../logic/lookahead/pace";
import type { Step } from "../../logic/lookahead/steps";
import type { LookaheadSettings } from "../../services/lookahead";
import { StepChoice } from "./StepChoice";

const ICON = "inline-flex size-10 items-center justify-center rounded-lg text-gray-300 hover:bg-white/[0.06] hover:text-white disabled:opacity-40";
const TEXT = "inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-[15px] text-gray-300 hover:bg-white/[0.06] hover:text-white";

/** `onStep`: names of the steps to choose from; absent: before the start, where they are on the page already and all the rest is under "Options". */
export function Controls({ step, onStep, settings, pace, bottom, onPace, onChange }: { step: Step; onStep?: (step: Step) => void; settings: LookaheadSettings; pace: number | null; bottom: Face; onPace: (pace: number) => void; onChange: (patch: Partial<LookaheadSettings>) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      {onStep && <StepChoice small step={step} onStep={onStep} />}
      <div className="-ml-3 flex flex-wrap items-center gap-x-1 gap-y-1 sm:gap-x-4">
        {onStep && step === "beat" && (
        <div role="group" aria-label="Beat" className="flex items-center">
          <button className={ICON} onClick={() => onPace(pace! - 5)} disabled={pace === null || pace <= MIN_PACE} aria-label="Slower beat">
            <Minus size={18} aria-hidden />
          </button>
          <span className="min-w-24 text-center sm:min-w-36 text-[15px] tabular-nums text-gray-100">{pace} <span className="max-sm:hidden">turns </span>a minute</span>
          <button className={ICON} onClick={() => onPace(pace! + 5)} disabled={pace === null || pace >= MAX_PACE} aria-label="Faster beat">
            <Plus size={18} aria-hidden />
          </button>
        </div>
        )}
        {(onStep || open) && (
        <button className={TEXT} onClick={() => onChange({ sound: !settings.sound })}>
          {settings.sound ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}
          <span>
            Sound <span className="max-sm:sr-only">{settings.sound ? "on" : "off"}</span>
          </span>
        </button>
        )}
        <button className={TEXT} onClick={() => setOpen(!open)} aria-expanded={open}>
          Options
        </button>
      </div>
      {open && (
        <div className="flex max-w-sm flex-col gap-2 text-[15px] text-gray-300">
          <label className="flex min-h-10 items-center justify-between gap-4">
            Volume
            <input type="range" min={0.05} max={1} step={0.05} value={settings.volume} onChange={(e) => onChange({ volume: Number(e.target.value), sound: true })} className="w-44 accent-gray-100" />
          </label>
          {step === "beat" && (
          <label className="flex min-h-10 items-center justify-between gap-4">
            Page lights up on the beat
            <input type="checkbox" checked={settings.light} onChange={(e) => onChange({ light: e.target.checked })} className="size-5 accent-gray-100" />
          </label>
          )}
          {step === "find" && (
            <label className="flex min-h-10 items-center justify-between gap-4">
              <span>
                Show the next pair with the cube
                <span className="block text-gray-400">Lift its slot and put it back. Front right is R R'.</span>
              </span>
              <input type="checkbox" checked={settings.show} onChange={(e) => onChange({ show: e.target.checked, showSince: Date.now() })} className="size-5 accent-gray-100" />
            </label>
          )}
          <label className="flex min-h-10 items-center justify-between gap-4">
            Cross colour
            <select value={bottom} onChange={(e) => onChange({ bottom: e.target.value as Face })} className="min-h-10 rounded-lg bg-white/[0.06] px-3 text-gray-100">
              {BOTTOM_COLOURS.map(([face, name]) => (
                <option key={face} value={face} className="bg-gray-900">
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
