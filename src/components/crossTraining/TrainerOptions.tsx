/** Everything that is set once and left alone, behind the page's one "Options". */

import type { ReactNode } from "react";
import type { F2LSlot } from "@wodzik/cubecore/cfop";
import { OverlayModal } from "../OverlayModal";
import { CaseViewToggles } from "../CaseViewToggles";
import { CubeTools } from "../CubeTools";
import type { CaseViewPrefs } from "../../hooks/useCaseViewPrefs";
import { BOTTOM_COLOURS, SLOTS, type TrainerDef, frameForBottom } from "../../logic/trainerCatalog";
import { gripMatters, holdFrame, holdText } from "../../logic/crossTraining/grip";
import { OVER_CHOICES, PAUSE_CHOICES } from "../../logic/crossTraining/passMark";
import { PLAN_SECONDS } from "../../logic/crossTraining/planning";
import { WAIT_CHOICES } from "../../logic/crossTraining/firstPair";
import { follows } from "../../logic/crossTraining/follow";
import { CLIMB } from "../../logic/crossTraining/climb";
import { isDrill } from "../../logic/crossTraining/ideaText";
import { canPlan } from "../../logic/crossTraining/planning";
import { type TrainerSettings, difficultyOf, pairWait, secondWait, trainModeOf, variantOf } from "../../logic/crossTraining/settings";
import { QUIET, choice } from "./ui";
import { HoldPicture } from "./HoldLabel";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="grid sm:grid-cols-[11rem_1fr] gap-x-6 gap-y-1.5 items-start">
      <p className="text-[15px] text-gray-400 sm:pt-2">{label}</p>
      <div className="flex flex-wrap items-center gap-1">{children}</div>
    </div>
  );
}

function Choices<T>({ value, options, onPick }: { value: T; options: readonly (readonly [T, string])[]; onPick: (v: T) => void }) {
  return options.map(([v, label]) => (
    <button key={String(v)} aria-pressed={v === value} onClick={() => onPick(v)} className={choice(v === value)}>
      {label}
    </button>
  ));
}

interface Props {
  def: TrainerDef;
  settings: TrainerSettings;
  onChange: (patch: Partial<TrainerSettings>) => void;
  viewPrefs: CaseViewPrefs;
  /** The connected cube's name. */
  cubeName: string | null;
  onDisconnect: () => void;
  /** The same crosses in whole solves (services/crossSolves); not for every exercise. */
  onSolveOn?: () => void;
  onClose: () => void;
}

export function TrainerOptions({ def, settings: s, onChange, viewPrefs, cubeName, onDisconnect, onSolveOn, onClose }: Props) {
  const bottom = s.bottom[def.family];
  const solve = frameForBottom(bottom);
  const plan = trainModeOf(def, s) === "plan";
  // The answer is all that is judged there: no length, no pause, no clock.
  const judged = plan && !follows(def.id) && !isDrill(def.id);
  const toggleSlot = (slot: F2LSlot) => {
    const next = SLOTS.filter((x) => (x === slot ? !s.slots.includes(x) : s.slots.includes(x)));
    if (next.length) onChange({ slots: next });
  };
  return (
    <OverlayModal onClose={onClose} header={<h2 className="text-[22px] font-semibold text-white">Options</h2>} className="w-[min(100%,46rem)]" bodyClassName="px-5 pb-6 overflow-y-auto">
      <div className="flex flex-col gap-6">
        {def.id === "f2l" && (
          <Row label="Slots">
            {SLOTS.map((slot) => (
              <button key={slot} aria-pressed={s.slots.includes(slot)} onClick={() => toggleSlot(slot)} className={choice(s.slots.includes(slot))}>
                {slot}
              </button>
            ))}
          </Row>
        )}
        {def.variants && (
          <Row label={def.variants.label}>
            <Choices value={variantOf(def, s)} options={def.variants.options} onPick={(v) => onChange({ variants: { ...s.variants, [def.id]: v } })} />
          </Row>
        )}
        {!s.virtual && gripMatters(solve) && (
          <Row label="Hold it to scramble">
            {(["solve", "standard"] as const).map((grip) => {
              const frame = holdFrame("scramble", grip, solve);
              return (
                <button key={grip} aria-pressed={s.grip === grip} onClick={() => onChange({ grip, gripChosen: true })} className={`${choice(s.grip === grip)} w-full py-2 text-left justify-start!`}>
                  <HoldPicture frame={frame} size={32} />
                  <span>
                    {holdText(frame)}
                    <span className="block font-normal">{grip === "solve" ? "As you solve. You never turn it over." : "As in competition. You turn it over before you plan."}</span>
                  </span>
                </button>
              );
            })}
          </Row>
        )}
        {onSolveOn && (
          <Row label={def.pairs === 2 ? "After the pairs" : def.pairs ? "After the pair" : "After the cross"}>
            <Choices value={false} options={[[false, "Stop there"], [true, "Solve to the end"]] as const} onPick={(on) => on && onSolveOn()} />
          </Row>
        )}
        {canPlan(def.id) && !follows(def.id) && !isDrill(def.id) && (
          <Row label="Plan">
            <Choices value={s.trainMode} options={[["plan", "Plan all of it, then turn"], ["free", "Just solve"]] as const} onPick={(trainMode) => onChange({ trainMode })} />
          </Row>
        )}
        {CLIMB.includes(def.id) && plan && difficultyOf(def, s) === "auto" && (
          <Row label="When a step is easy">
            <Choices value={s.climbs} options={[[true, "Go on to the next one"], [false, "Stay with this exercise"]]} onPick={(climbs) => onChange({ climbs })} />
          </Row>
        )}
        {plan && (
          <Row label="After a miss">
            <Choices value={s.repeat} options={[[true, "The same scramble once more"], [false, "A new one"]]} onPick={(repeat) => onChange({ repeat })} />
          </Row>
        )}
        {judged && (
          <Row label="Time to plan">
            {difficultyOf(def, s) === "auto" ? (
              <p className="text-[15px] text-gray-300 sm:pt-2">As much as you like at first. When mixed crosses pass, {def.pairs ? "30 s, then 20, then 15" : "15 s, then 10, then 8"}.</p>
            ) : (
            <Choices value={s.planSeconds} options={PLAN_SECONDS.map((n) => [n, n ? `${n} s` : "No limit"] as const)} onPick={(planSeconds) => onChange({ planSeconds })} />
            )}
          </Row>
        )}
        {(judged || (!plan && difficultyOf(def, s) === "auto")) && (
          <Row label="Passes with">
            <Choices value={s.passMark.maxOver} options={OVER_CHOICES.map((n) => [n, n ? `${n} extra` : "No extra turns"] as const)} onPick={(maxOver) => onChange({ passMark: { ...s.passMark, maxOver } })} />
          </Row>
        )}
        {judged && (
          <Row label="and stops up to">
            <Choices value={s.passMark.maxPauseMs} options={PAUSE_CHOICES.map((n) => [n, `${n / 1000} s`] as const)} onPick={(maxPauseMs) => onChange({ passMark: { ...s.passMark, maxPauseMs } })} />
          </Row>
        )}
        {plan && def.pairs && (
          <Row label={def.pairs === 2 ? "and the first pair started" : "and the pair started"}>
            <Choices<number | null>
              value={s.pairWaitMs}
              options={[[null, `Adapts to you (${pairWait({ ...s, pairWaitMs: null }) / 1000} s)`], ...WAIT_CHOICES.map((n) => [n, `Within ${n / 1000} s`] as const)]}
              onPick={(pairWaitMs) => onChange({ pairWaitMs })}
            />
          </Row>
        )}
        {plan && def.pairs === 2 && (
          <Row label="and the second started">
            <Choices<number | null>
              value={s.secondWaitMs}
              options={[[null, `Adapts to you (${secondWait({ ...s, secondWaitMs: null }) / 1000} s)`], ...WAIT_CHOICES.map((n) => [n, `Within ${n / 1000} s`] as const)]}
              onPick={(secondWaitMs) => onChange({ secondWaitMs })}
            />
          </Row>
        )}
        {judged && (
          <Row label="While you turn">
            <Choices value={s.hideStickers} options={[[false, "Show the stickers"], [true, "Hide them on screen"]]} onPick={(hideStickers) => onChange({ hideStickers })} />
          </Row>
        )}
        {plan && (
          <Row label="Sounds">
            <Choices value={s.sounds} options={[[true, "On"], [false, "Off"]]} onPick={(sounds) => onChange({ sounds })} />
          </Row>
        )}
        <Row label="Cases">
          <Choices value={s.virtual} options={[[false, "Scrambled on my cube"], [true, "On the screen only"]]} onPick={(virtual) => onChange({ virtual })} />
        </Row>
        <Row label="Colour on the bottom">
          {BOTTOM_COLOURS.map(([face, name, colour]) => (
            <button key={face} aria-pressed={bottom === face} onClick={() => onChange({ bottom: { ...s.bottom, [def.family]: face } })} className={choice(bottom === face)}>
              <span className="size-4 rounded-sm border border-black/25" style={{ background: colour }} /> {name}
            </button>
          ))}
        </Row>
        <Row label="Cube on screen">
          <CaseViewToggles {...viewPrefs} />
          <CubeTools />
        </Row>
        {cubeName && (
          <Row label="Connected cube">
            <span className="text-[15px] text-gray-200 px-3">{cubeName}</span>
            <button className={QUIET} onClick={onDisconnect}>
              Disconnect
            </button>
          </Row>
        )}
      </div>
    </OverlayModal>
  );
}
